// 6.7 第 30 项：AI 把网改断了自动恢复（src/bin/cmcp-netguard 的 ai-*、src/mcp/33-ng.uc）
// 三种权限（每次确认、始终允许、完全放开）、外网 / DNS / 防火墙 / 家里设备、改了没生效的、断电以后、跟面板的 90 秒确认撞上、告诉 AI
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_ainet.mjs（在 cloud 目录里运行）
// 测网换成读文件（CMCP_AN_T 目录里 net dns fwd home，写 0 就是不通）；重启服务只记下来不真跑；时间都缩短
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, execSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => { results.push([n, !!c, note]); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : JSON.stringify(note)); };
const sleep = (ms) => new Promise((z) => setTimeout(z, ms));
const waitFor = async (f, ms = 20000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(120); } return false; };
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpan-'));
const E = D + '/etc', CFG = D + '/config', SB = D + '/sbin', NG = D + '/ng', AN = D + '/an', T = D + '/t', RUN = D + '/run.log', NOTE = D + '/note.log', INI = D + '/init.d', RCD = D + '/rc.d', OC = D + '/oc';
for (const d of [E, CFG, SB, T, INI, RCD, OC + '/custom']) fs.mkdirSync(d, { recursive: true });
const exe = (f, s) => { fs.writeFileSync(f, s); fs.chmodSync(f, 0o755); };
// BB=老版 BusyBox 的路径：用它的 sh 跑（tools/1223/old-busybox.sh 编的那几版）
exe(SB + '/cmcp-netguard', fs.readFileSync(path.resolve('../src/bin/cmcp-netguard'), 'utf8').replace(/^#!\/bin\/sh/, process.env.BB ? '#!' + process.env.BB + ' sh' : '#!/bin/sh'));
exe(SB + '/cmcp-notify', `#!/bin/sh\nprintf '%s|' "$CMCP_RETRY" "$@" | tr '\\n' ' ' >> ${NOTE}; echo >> ${NOTE}\n`);
exe(D + '/wifi', '#!/bin/sh\n');
for (const s of ['network', 'firewall', 'dnsmasq', 'odhcpd', 'openclash']) { exe(INI + '/' + s, `#!/bin/sh\n[ -f ${D}/cut ] && [ "$1" != stop ] && echo 0 > ${T}/net\nexit 0\n`); if (s !== 'openclash') fs.symlinkSync(INI + '/' + s, RCD + '/S19' + s); }
const TOKEN = 'tok' + 'q'.repeat(30), CKEY = 'k'.repeat(40);
const setConf = (x) => fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOKEN, ckey: CKEY, uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG, wifi_bin: D + '/wifi', init_dir: INI, ...x }));
const NET0 = "config interface 'lan'\n\toption proto 'static'\n\toption ipaddr '192.168.1.1'\n\nconfig interface 'wan'\n\toption proto 'dhcp'\n";
const WL0 = "config wifi-device 'radio0'\n\toption band '2g'\n\toption channel '6'\n\nconfig wifi-iface 'w0'\n\toption device 'radio0'\n\toption network 'lan'\n\toption mode 'ap'\n\toption ssid 'Home'\n\toption encryption 'psk2'\n\toption key 'Home-Pass-2024!'\n";
const FW0 = "config zone 'z_lan'\n\toption name 'lan'\n", DH0 = "config dnsmasq 'd'\n\toption port '53'\n";
const cf = (n) => fs.readFileSync(CFG + '/' + n, 'utf8');
const set = (k, v) => fs.writeFileSync(T + '/' + k, String(v));
const ENV = { CLAUDE_MCP_CONF: E + '/config.json', CMCP_SBIN: SB, CMCP_NG: NG, CMCP_AN: AN, CMCP_AN_T: T, CMCP_AN_STEP: '1', CMCP_AN_DOWN: '4', CMCP_AN_BDOWN: '4', CMCP_AN_HOME: '12', CMCP_AN_H0: '2', CMCP_AN_MIN: '3', CMCP_AN_W1: '4', CMCP_AN_W2: '4', CMCP_NG_RUN: RUN, CMCP_NG_WAIT: '3', CMCP_INITD: INI, CMCP_RCD: RCD, CMCP_OC_DIR: OC, CMCP_AI_WAIT: '6', CMCP_GUEST_ETC: E, CMCP_UCI_DIR: CFG };
const kill = () => { try { process.kill(+fs.readFileSync(AN + '/pid', 'utf8')); } catch (e) {} };
const reset = async (x) => {
	kill(); await sleep(150);
	for (const f of [NG, AN, AN + '.res', AN + '.told', AN + '.lk', E + '/ainet', E + '/netguard', RUN, NOTE, D + '/cut', '/tmp/cmcp_ai_ask.json']) fs.rmSync(f, { recursive: true, force: true });
	fs.writeFileSync(CFG + '/network', NET0); fs.writeFileSync(CFG + '/wireless', WL0); fs.writeFileSync(CFG + '/firewall', FW0); fs.writeFileSync(CFG + '/dhcp', DH0); fs.writeFileSync(CFG + '/openclash', "config openclash 'config'\n\toption enable '1'\n");
	fs.writeFileSync(OC + '/custom/openclash_custom_rules.list', 'rules:\n- MATCH,DIRECT\n');
	for (const k of ['net', 'dns', 'fwd', 'home']) set(k, 1); set('svc', 'openclash\n');
	setConf({ ai_mode: 'full', ...x });
};
const cgi = (pi, msg, env) => new Promise((z) => {
	const b = JSON.stringify(msg), p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, ...ENV, ...env, PATH_INFO: pi, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(b)) } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(b);
});
const ai = async (name, a) => { const r = await cgi('/' + CKEY, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: a || {} } }); return r.result?.content?.[0]?.text ?? JSON.stringify(r); };
const P = async (m, a) => { const r = await cgi('/' + TOKEN, { jsonrpc: '2.0', id: 1, method: 'panel/' + m, params: a || {}, client: 'panel' }); return r.error ? { err: r.error.message } : r.result ?? r; };
const st = () => { try { return fs.readFileSync(AN + '/st', 'utf8').trim(); } catch (e) { return ''; } };
const res = () => { try { return fs.readFileSync(AN + '.res', 'utf8').trim().split('\n').pop().split('|'); } catch (e) { return null; } };
const runs = () => { try { return fs.readFileSync(RUN, 'utf8').trim().split('\n').map((x) => x.replace(INI + '/', '')); } catch (e) { return []; } };
const note = () => { try { return fs.readFileSync(NOTE, 'utf8'); } catch (e) { return ''; } };
const settled = () => waitFor(() => st() === 'ok');
const boot = () => { fs.rmSync(AN, { recursive: true, force: true }); fs.rmSync(NG, { recursive: true, force: true }); spawn(SB + '/cmcp-netguard', ['boot'], { env: { ...process.env, ...ENV }, stdio: 'ignore', detached: true }).unref(); };
const lan = (ip) => ({ operations: [{ op: 'set', key: 'network.lan.ipaddr', value: ip }], reload: 'network' });
const gw = { operations: [{ op: 'set', key: 'network.wan.proto', value: 'none' }], reload: 'network' };
try {
	/* ---- 完全放开 ---- */
	await reset();
	let t = await ai('uci_set', { operations: [{ op: 'set', key: 'dhcp.d.port', value: '54' }], reload: 'dhcp' });
	ok('改完网没断：照常执行', /已提交 dhcp/.test(t) && /54/.test(cf('dhcp')), t);
	ok('在看着：存了一份原来的，闪存里也有', st() === 'watch' && fs.readFileSync(AN + '/pre/dhcp', 'utf8') === DH0 && fs.readFileSync(E + '/ainet/files/dhcp', 'utf8') === DH0, st());
	ok('闪存那份别人看不了', (fs.statSync(E + '/ainet').mode & 0o777) === 0o700);
	let r = await P('wifi_set', { radios: [{ id: 'radio0', channel: 11 }] });
	ok('这时候用户改 Wi-Fi：提示稍后', /AI 修改的设置正在检查/.test(r.err || ''), r);
	ok('测完没事就收工，改的留着', await settled() && /54/.test(cf('dhcp')) && !res(), [st(), res()]);
	ok('生效过的：闪存里不留', !fs.existsSync(E + '/ainet'));
	ok('没断过就不重启任何服务、不推送', runs().length === 0 && note() === '', [runs(), note()]);

	/* ---- 外网断了 ---- */
	await reset(); t = await ai('uci_set', gw); set('net', 0);
	ok('断了先不动，等一等', st() === 'watch' && /none/.test(cf('network')));
	setTimeout(() => { fs.watchFile(RUN, { interval: 100 }, () => { if (runs().includes('network restart')) set('net', 1); }); }, 0);
	ok('一直不通：放回原来的设置', await waitFor(() => res()) && cf('network') === NET0, [res(), cf('network')]);
	fs.unwatchFile(RUN);
	ok('记下了：谁做的、网回来了、为什么、放回了哪些、断了多久', res()[1] === 'ext' && res()[2] === '1' && res()[3] === 'net' && res()[4] === 'network' && +res()[5] >= 4, res());
	ok('重启了网络、防火墙、DNS', ['network restart', 'firewall restart', 'dnsmasq restart'].every((x) => runs().includes(x)), runs());
	ok('代理插件一直在跑就不动它', !runs().some((x) => /openclash/.test(x)), runs());
	ok('通知：说清楚断了什么、恢复了什么，没发出去会再发', await waitFor(() => note()) && /^1\|warn\|net\|AI 的修改导致断网 已恢复原来的设置\|修改后无法访问外网 已恢复 网络\|/.test(note()), note());
	ok('闪存里那份清掉了', !fs.existsSync(E + '/ainet'));
	t = await ai('system_info');
	ok('外面接的 AI 下次来就告诉它', /已经自动撤回，放回的配置：network/.test(t) && /现在网络正常/.test(t) && t.length > 200, t.slice(0, 300));
	t = await ai('system_info'); ok('只说一次', !/自动撤回/.test(t));

	/* ---- 又要做同一件事 ---- */
	await reset(); fs.writeFileSync(AN + '.res', Math.floor(Date.now() / 1000) + '|ext|1|net|network|95\n');
	t = await ai('uci_set', gw);
	ok('还不知道撤回过就又来改：先告诉它，这一步不做', /这一步先没有执行/.test(t) && cf('network') === NET0 && st() === '', t);
	t = await ai('uci_set', { operations: [{ op: 'set', key: 'dhcp.d.port', value: '55' }] });
	ok('知道以后再改就照做', /已提交/.test(t) && /55/.test(cf('dhcp')), t);

	/* ---- 放回去还是不通 ---- */
	await reset(); await ai('uci_set', gw); set('net', 0);
	ok('放回去、都重启过还不通：只通知，不重启路由器', await waitFor(() => res(), 30000) && res()[2] === '0' && cf('network') === NET0 && !runs().some((x) => /reboot/.test(x)), [res(), runs()]);
	ok('第二遍连代理插件一起重启', runs().filter((x) => x === 'network restart').length === 2 && runs().includes('openclash restart'), runs());
	ok('通知写清楚仍无法上网', await waitFor(() => note()) && /err\|net\|AI 的修改已恢复 仍无法上网\|.*请检查宽带和光猫/.test(note()), note());

	/* ---- 只有 DNS 坏 / 防火墙挡住 ---- */
	await reset(); await ai('uci_set', { operations: [{ op: 'set', key: 'dhcp.d.port', value: '0' }], reload: 'dhcp' }); set('dns', 0);
	ok('域名解析不了也放回去', await waitFor(() => res(), 30000) && res()[3] === 'dns' && cf('dhcp') === DH0 && runs()[0] === 'dnsmasq restart', [res(), runs()]);
	await reset(); await ai('run_command', { command: `echo > ${CFG}/firewall; echo iptables` }); set('fwd', 0);
	ok('命令改坏了防火墙文件：家里设备出不去，也放回去', await waitFor(() => res(), 30000) && res()[3] === 'fwd' && res()[4] === 'firewall' && cf('firewall') === FW0 && runs()[0] === 'firewall restart', [res(), runs()]);

	/* ---- 命令没改文件，只是把服务停了 ---- */
	await reset(); await ai('service_control', { name: 'network', action: 'stop' }); set('net', 0);
	ok('没改设置、只是停了服务：重启服务', await waitFor(() => res(), 30000) && res()[4] === '' && runs().includes('network restart'), [res(), runs()]);
	ok('通知写重启了网络服务', await waitFor(() => note()) && /已重启网络服务/.test(note()), note());
	await reset(); await ai('service_control', { name: 'openclash', action: 'stop' }); set('svc', ''); set('dns', 0);
	ok('把代理插件停了导致 DNS 坏：重新开起来', await waitFor(() => res(), 30000) && runs().includes('openclash restart'), runs());
	await reset(); set('svc', ''); await ai('service_control', { name: 'openclash', action: 'start' }); set('svc', 'openclash\n'); set('net', 0);
	ok('本来没开的代理插件，开了以后断网：停掉', await waitFor(() => res(), 30000) && runs().includes('openclash stop'), runs());
	await reset(); t = await ai('service_control', { name: 'dnsmasq', action: 'disable' }); fs.rmSync(RCD + '/S19dnsmasq', { force: true });
	ok('关掉了开机启动：留着记号，重启以后接着看', await settled() && fs.existsSync(E + '/ainet/held'), t);
	fs.symlinkSync(INI + '/dnsmasq', RCD + '/S19dnsmasq');

	/* ---- 只看的、换节点、只暂存的：不管 ---- */
	await reset(); await ai('uci_show', { config: 'network' }); await ai('run_command', { command: 'cat /proc/uptime' });
	await ai('uci_set', { operations: [{ op: 'set', key: 'system.a', value: '1' }], commit: false });
	ok('只看的、只暂存的不存也不测', st() === '');
	await ai('run_command', { command: `cat ${CFG}/network 2>/dev/null; logread | grep dnsmasq` });
	ok('带分号的查看命令：看着但不用等它', st() === 'watch' && +fs.readFileSync(AN + '/min', 'utf8') < 30, st());
	r = await P('wifi_set', { radios: [{ id: 'radio0', channel: 11 }] });
	ok('这种时候用户照样能改 Wi-Fi', r.changed === true, r);

	/* ---- 本来就没网 ---- */
	await reset(); set('net', 0); set('dns', 0); await ai('uci_set', { operations: [{ op: 'set', key: 'network.wan.proto', value: 'pppoe' }], reload: 'network' });
	ok('本来就没网的不管，改的留着', await settled() && !res() && /pppoe/.test(cf('network')), [st(), res()]);

	/* ---- 网抖一下 ---- */
	await reset(); await ai('restart_openclash'); set('net', 0); await sleep(2200); set('net', 1);
	ok('断一会儿就好了的（插件重启）：不算', await settled() && !res(), [st(), res()]);

	/* ---- 家里设备连不上 ---- */
	await reset(); await ai('uci_set', { operations: [{ op: 'set', key: 'wireless.w0.key', value: 'New-Pass-9988' }], reload: 'wireless' }); set('home', 0);
	await sleep(3500); r = await P('net_pending');
	ok('改了 Wi-Fi 还没有设备连上来：面板给「保留」的卡片', r.pending?.what === 'AI' && /^ai\d+$/.test(r.pending.token || '') && r.pending.left > 0 && r.pending.left <= 12, r);
	r = await P('ai_asks'); ok('别的页面也能问到这张卡片', r.net?.what === 'AI', r.net);
	ok('一直没有设备连上来：放回去', await waitFor(() => res(), 30000) && res()[3] === 'home' && cf('wireless') === WL0, [res()]);
	ok('通知写没有设备连接', await waitFor(() => note()) && /AI 修改后设备无法连接 已恢复原来的设置/.test(note()), note());
	r = await P('net_pending'); ok('卡片收起来、写已恢复', r.pending === null && r.back === true, r);
	await reset(); await ai('uci_set', { operations: [{ op: 'set', key: 'wireless.w0.key', value: 'New-Pass-9988' }], reload: 'wireless' }); set('home', 0); await sleep(3000); set('home', 1);
	ok('有一台连上来就算成功', await settled() && !res() && /New-Pass-9988/.test(cf('wireless')), [st(), res()]);
	await reset(); await ai('uci_set', { operations: [{ op: 'set', key: 'wireless.w0.key', value: 'New-Pass-9988' }], reload: 'wireless' }); set('home', 0);
	await sleep(3500); r = await P('net_pending'); const tk = r.pending?.token;
	r = await P('net_confirm', { token: tk });
	ok('人在外面自己点「保留」：改的留着', r.ok === true && await settled() && !res() && /New-Pass-9988/.test(cf('wireless')) && !fs.existsSync(E + '/ainet'), [r, st(), res()]);
	await reset(); await ai('uci_set', { operations: [{ op: 'set', key: 'wireless.w0.key', value: 'New-Pass-9988' }], reload: 'wireless' }); set('home', 0);
	await sleep(3500); r = await P('net_pending'); r = await P('net_revert', { token: r.pending?.token });
	ok('点「恢复」：马上放回去，不推送', r.ok === true && await waitFor(() => res()) && res()[3] === 'user' && cf('wireless') === WL0 && note() === '', [r, res(), note()]);
	t = await ai('system_info'); ok('告诉 AI 是用户点的恢复', /用户在面板里点了「恢复」/.test(t), t.slice(0, 200));
	await reset(); set('home', 0); await ai('uci_set', { operations: [{ op: 'set', key: 'wireless.w0.channel', value: '1' }], reload: 'wireless' });
	ok('家里本来就没有设备连着：不按这条判断', await settled() && !res(), res());

	/* ---- 改了没生效，下一步才断 ---- */
	await reset(); await ai('uci_set', { operations: [{ op: 'set', key: 'network.wan.proto', value: 'none' }] });
	ok('改了没重新加载：网没断，留着原来那份', await settled() && fs.readFileSync(E + '/ainet/files/network', 'utf8') === NET0 && fs.existsSync(E + '/ainet/held'), st());
	await ai('service_control', { name: 'network', action: 'restart' }); set('net', 0);
	ok('下一步重启网络才断：放回最早那份', await waitFor(() => res(), 30000) && cf('network') === NET0, [res(), cf('network')]);
	await reset(); await ai('uci_set', { operations: [{ op: 'set', key: 'network.wan.proto', value: 'none' }] }); await settled();
	fs.writeFileSync(CFG + '/network', NET0.replace("'dhcp'", "'pppoe'")); // 用户自己又改过
	await ai('service_control', { name: 'network', action: 'restart' }); set('net', 0);
	ok('中间用户自己又改过：不拿更早那份盖掉', await waitFor(() => res(), 30000) && /pppoe/.test(cf('network')), cf('network'));

	/* ---- 断电、重启 ---- */
	await reset(); await ai('uci_set', gw); set('net', 0); kill(); await sleep(200); boot();
	ok('改完马上断电：开机后接着看，还不通就放回去', await waitFor(() => res(), 30000) && cf('network') === NET0 && res()[1] === 'ext', [res(), cf('network')]);
	await reset(); await ai('uci_set', { operations: [{ op: 'set', key: 'network.wan.proto', value: 'pppoe' }] }); await settled(); boot();
	ok('改了没生效、后来重启：开机后网是好的就算过', await waitFor(() => st() === 'ok') && /pppoe/.test(cf('network')) && !fs.existsSync(E + '/ainet'), st());
	await reset(); boot(); await sleep(600); ok('平时开机：什么都不做', st() === '' && !fs.existsSync(AN));
	await reset(); await ai('uci_set', { operations: [{ op: 'set', key: 'network.wan.proto', value: 'pppoe' }] }); await settled();
	execSync(SB + '/cmcp-netguard boot', { env: { ...process.env, ...ENV } });
	ok('看门狗自己重启、路由器没重启过：不当成开机', st() === 'ok' && fs.existsSync(E + '/ainet/held'), st());

	/* ---- 跟面板的 90 秒确认撞上 ---- */
	await reset(); r = await P('wifi_set', { radios: [{ id: 'radio0', channel: 11 }] });
	t = await ai('uci_set', gw);
	ok('用户正在等点「保留」：外面的 AI 让它过会儿再来', /用户刚在面板里改了Wi-Fi 设置/.test(t) && /没有执行/.test(t) && cf('network') === NET0, t);
	await P('net_confirm', { token: r.token });
	t = await ai('uci_set', { operations: [{ op: 'set', key: 'dhcp.d.port', value: '56' }] }); ok('点完「保留」就能做了', /已提交/.test(t), t);
	const wd = (env) => execSync(`sh -c "$(grep '^netchg' ${path.resolve('../src/bin/cmcp-watchdog')}); netchg && echo skip || echo run"`, { env: { ...process.env, CMCP_NG: NG + 'x', ...env } }).toString().trim();
	ok('看门狗在测的时候不去修网络', wd({ CMCP_AN: AN }) === 'skip', st()); await settled();
	ok('测完了看门狗照常', wd({ CMCP_AN: AN }) === 'run');

	/* ---- 执行的程序中途没了 ---- */
	await reset(); { const m = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'run_command', arguments: { command: `sed -i s/dhcp/none/ ${CFG}/network; sleep 30`, timeout: 40 } } });
		const p = spawn('sh', ['-c', 'exec ' + (UC.startsWith('LD_') ? 'env ' : '') + UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, ...ENV, PATH_INFO: '/' + CKEY, REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(m)) }, stdio: ['pipe', 'ignore', 'ignore'] }); p.stdin.end(m);
		await waitFor(() => /none/.test(cf('network'))); set('net', 0); p.kill('SIGKILL'); }
	ok('请求断了、程序被停：照样看着、照样放回去', await waitFor(() => res(), 30000) && cf('network') === NET0, [res(), cf('network')]);

	/* ---- 自定义规则 ---- */
	await reset(); await ai('run_command', { command: `echo bad > ${OC}/custom/openclash_custom_rules.list; echo openclash restart` }); set('net', 0);
	ok('改坏了 OpenClash 自定义规则：一起放回去', await waitFor(() => res(), 30000) && /MATCH,DIRECT/.test(fs.readFileSync(OC + '/custom/openclash_custom_rules.list', 'utf8')) && runs().includes('openclash restart'), [res(), runs()]);

	/* ---- 每次确认、始终允许 ---- */
	for (const [n, x] of [['每次确认', {}], ['始终允许', { ai_allow: [] }]]) {
		await reset({ ai_mode: 'ask', ...x });
		const go = ai('uci_set', gw); let a = null;
		await waitFor(() => { try { a = JSON.parse(fs.readFileSync('/tmp/cmcp_ai_ask.json', 'utf8')).list.find((y) => y.st === 'wait'); } catch (e) {} return a; });
		ok(n + '：没点之前不存也不测', st() === '');
		const y = await P('ai_answer', { id: a.id, ok: true, ...(n === '始终允许' ? { always: true } : {}) });
		t = await go; ok(n + '：点了允许才做，做了就看着', /已提交/.test(t) && st() === 'watch', [t, y]);
		if (n === '始终允许') { await settled(); fs.writeFileSync(CFG + '/network', NET0); t = await ai('uci_set', gw); ok('始终允许：第二次不问，直接做，照样看着', /已提交/.test(t) && st() === 'watch', t); }
		set('net', 0); ok(n + '：断了也放回去', await waitFor(() => res(), 30000) && cf('network') === NET0, res());
	}

	/* ---- 真的怎么测网（命令换成假的，输出照真路由器抄的） ---- */
	const B = D + '/bin'; fs.mkdirSync(B);
	const probe = (x = {}) => { const o = execSync(SB + '/cmcp-netguard probe', { env: { ...process.env, CMCP_SBIN: SB, CMCP_INITD: INI, CMCP_FW4: D + '/nofw4', PATH: B + ':' + process.env.PATH, ...x } }).toString(); return Object.fromEntries(o.trim().split('\n').map((l) => l.split(' ').slice(0, 2))); };
	exe(SB + '/cmcp-watchdog', `#!/bin/sh\n[ "$1" = probe ] && [ ! -f ${B}/no$2 ]\n`); exe(SB + '/cmcp-proxy', '#!/bin/sh\necho "openclash 1 1 OpenClash"; echo "nikki 1 0 Nikki"\n');
	exe(B + '/curl', '#!/bin/sh\nexit 7\n'); exe(B + '/ping', '#!/bin/sh\nexit 1\n');
	exe(B + '/ubus', `#!/bin/sh\ncase "$*" in *lan*) echo '{"l3_device":"br-lan"}' ;; esac\n`); exe(B + '/jsonfilter', '#!/bin/sh\ncat >/dev/null; echo br-lan\n');
	const NB = (s) => exe(B + '/ip', `#!/bin/sh\ncase "$*" in *br-lan*) echo '10.0.0.7 dev br-lan lladdr aa:bb:cc:dd:ee:ff ${s} ' ;; esac\n`); NB('REACHABLE');
	const F3 = (fwd, nat) => exe(B + '/iptables', `#!/bin/sh\n[ "$1" = -w ] && shift 2\ncase "$*" in\n'-S FORWARD') echo '-P FORWARD DROP'; echo '-A FORWARD -i br-lan -m comment --comment "!fw3" -j zone_lan_forward' ;;\n'-S zone_lan_forward') echo '-N zone_lan_forward'; ${fwd ? "echo '-A zone_lan_forward -m comment --comment \"!fw3: Zone lan to wan forwarding policy\" -j zone_wan_dest_ACCEPT'" : ':'} ;;\n'-t nat -S zone_wan_postrouting') echo '-N zone_wan_postrouting'; ${nat ? "echo '-A zone_wan_postrouting -m comment --comment \"!fw3\" -j MASQUERADE'" : ':'} ;;\n*) exit 1 ;; esac\n`);
	F3(1, 1); r = probe(); ok('fw3：都好', r.net === '1' && r.dns === '1' && r.fwd === '1' && r.home === '1' && r.svc === 'openclash', r);
	F3(0, 1); ok('fw3：家里到外网没放行', probe().fwd === '0'); F3(1, 0); ok('fw3：没有地址转换', probe().fwd === '0');
	NB('STALE'); ok('设备只剩以前的记录：不算连着', probe().home === '0');
	fs.writeFileSync(B + '/nonet', ''); ok('ping 不通、网页端口也不通：断网', probe().net === '0'); exe(B + '/curl', '#!/bin/sh\nexit 0\n'); ok('不让 ping 但网页端口通：算有网', probe().net === '1');
	const F4 = (f, n, t = 1) => exe(B + '/nft', `#!/bin/sh\n${t ? '' : '[ "$1" = -t ] && exit 1'}\n[ "$1" = -t ] && shift\ncase "$*" in\n'list tables') echo 'table inet fw4' ;;\n'list chain inet fw4 forward') echo 'iifname "br-lan" jump forward_lan' ;;\n'list chain inet fw4 forward_lan') ${f ? "echo 'jump accept_to_wan comment x'" : "echo 'jump accept_to_lan'"} ;;\n'list chain inet fw4 srcnat_wan') ${n ? "echo 'meta nfproto ipv4 masquerade comment x'" : ':'} ;;\n*) exit 1 ;; esac\n`);
	exe(D + '/fw4', '#!/bin/sh\n'); const X4 = { CMCP_FW4: D + '/fw4' };
	F4(1, 1); ok('fw4：都好', probe(X4).fwd === '1'); F4(0, 1); ok('fw4：家里到外网没放行', probe(X4).fwd === '0'); F4(1, 0); ok('fw4：没有地址转换', probe(X4).fwd === '0');
	F4(1, 1, 0); ok('fw4：老版 nft 不认 -t 也行', probe(X4).fwd === '1');

	/* ---- AI 改了路由器地址：家里入口（:906）跟着换 ---- */
	exe(B + '/uci', `#!/bin/sh\n[ "$3" = network.lan.ipaddr ] && sed -n "s/.*ipaddr '\\([^']*\\)'.*/\\1/p" ${CFG}/network\n`);
	await reset(); const old = ENV.PATH; ENV.PATH = B + ':' + process.env.PATH; await ai('uci_set', lan('10.0.0.1'));
	ok('改了路由器地址：面板的家里入口换到新地址', await waitFor(() => runs().includes('claude-mcp reload')) && /10\.0\.0\.1/.test(cf('network')), runs());
	set('net', 0); ok('撤回以后再换回来', await waitFor(() => res(), 30000) && cf('network') === NET0 && runs().filter((x) => x === 'claude-mcp reload').length === 2, runs());
	if (old) ENV.PATH = old; else delete ENV.PATH;

	/* ---- 面板改的：90 秒内断电 ---- */
	await reset(); r = await P('wifi_set', { radios: [{ id: 'radio0', channel: 11 }] });
	ok('面板改 Wi-Fi：闪存里也存一份', await waitFor(() => fs.existsSync(E + '/netguard/files/wireless')) && fs.readFileSync(E + '/netguard/files/wireless', 'utf8') === WL0);
	const kg = () => { for (const p of fs.readdirSync('/proc')) if (/^\d+$/.test(p)) try { if (fs.readFileSync('/proc/' + p + '/cmdline', 'utf8').includes(SB + '/cmcp-netguard\0run')) process.kill(+p, 'SIGKILL'); } catch (e) {} }; kg(); boot();
	ok('没点「保留」就断电：开机后放回去、重新加载、推送', await waitFor(() => cf('wireless') === WL0 && /Wi-Fi 设置已恢复\|修改未确认时路由器重启 已自动恢复原来的设置/.test(note())) && runs().includes('wifi reload') && !fs.existsSync(E + '/netguard'), [note(), runs()]);
	await reset(); r = await P('wifi_set', { radios: [{ id: 'radio0', channel: 11 }] }); await waitFor(() => fs.existsSync(E + '/netguard/token')); await P('net_confirm', { token: r.token }); kg();
	ok('点过「保留」：闪存那份删掉', !fs.existsSync(E + '/netguard')); boot(); await sleep(800); ok('点过「保留」再断电：不动', /'11'/.test(cf('wireless')) && note() === '', note());
	await reset(); r = await P('wifi_set', { radios: [{ id: 'radio0', channel: 11 }] });
	ok('没点「保留」：时间到放回去，推送没发出去会再发', await waitFor(() => /^1\|warn\|net\|Wi-Fi 设置已恢复\|/.test(note())) && cf('wireless') === WL0 && !fs.existsSync(E + '/netguard'), note());

	/* ---- 网还没通时的推送 ---- */
	fs.writeFileSync(D + '/note.sh', fs.readFileSync(path.resolve('../src/bin/cmcp-notify'), 'utf8').replace('D=/etc/claude-mcp', 'D=' + E).replace(/^export PATH=.*$/m, 'export PATH=' + B + ':$PATH')); fs.writeFileSync(E + '/cloud.conf', 'URL=http://127.0.0.1:9\nRKEY=x\n');
	exe(B + '/curl', `#!/bin/sh\necho x >> ${D}/sent; [ "$(wc -l < ${D}/sent)" -ge 3 ]\n`); exe(B + '/logger', '#!/bin/sh\n');
	const nt = (env) => { fs.rmSync(D + '/sent', { force: true }); execSync(`sh ${D}/note.sh warn net 标题 内容`, { env: { ...process.env, ...env }, stdio: 'ignore' }); }, sent = () => fs.readFileSync(D + '/sent', 'utf8').trim().split('\n').length;
	nt({}); await sleep(500); ok('平时推送只发一次', sent() === 1, sent());
	nt({ CMCP_RETRY: '1', CMCP_RETRY_S: '0.2' }); ok('刚恢复完网络：没发出去在后台再发，发出去就停', await waitFor(() => sent() === 3, 4000) && (await sleep(700), sent() === 3), sent());
} catch (e) { ok('测试没跑完：' + e.stack, false); }
kill(); await sleep(200);
fs.rmSync(D, { recursive: true, force: true }); try { fs.rmSync('/tmp/cmcp_ai_ask.json'); } catch (e) {}
const bad = results.filter((x) => !x[1]);
for (const [n, , note] of bad) console.log('✗', n, note === undefined ? '' : typeof note === 'string' ? note : JSON.stringify(note));
console.log(`AI 改断网自动恢复：${results.length - bad.length} / ${results.length} 通过`);
process.exit(bad.length ? 1 : 0);
