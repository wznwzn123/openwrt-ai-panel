// 12/04「访客和被限速设备进 OpenClash」的面板接口：guest_get 带代理插件的情况（没装 / 其他插件暂不支持 / OpenClash 设置过没有、生效没有），
// ocf_setup 装面板那两段（挡家里地址的规则放在所有规则最前面、不走代理、自定义防火墙脚本里调 cmcp-ratelimit oc）然后重启 OpenClash，
// 访客「走代理」开关（要先设置过、改了马上刷新规则集、断开访客现有连接），以前建的访客网络补上挡光猫那条，rl_set 第一次带 ocf 一起设置，
// AI 整份改了自定义规则补回去；「不走代理」后加的也不能排到挡家里地址那条前面。
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_ocf.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const sleep = (ms) => new Promise((z) => setTimeout(z, ms));
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpocfc-'));
const CFG = D + '/config', SB = D + '/sbin', OC = D + '/openclash', RUN = D + '/reload.log', RLOG = D + '/rl.log';
for (const d of [CFG, SB, OC + '/custom', OC + '/rule_provider']) fs.mkdirSync(d, { recursive: true });
fs.copyFileSync(path.resolve('../src/bin/cmcp-proxy'), SB + '/cmcp-proxy'); fs.chmodSync(SB + '/cmcp-proxy', 0o755);
fs.writeFileSync(SB + '/cmcp-ratelimit', `#!/bin/sh\nif [ "$1" = caps ]; then echo '{"ok":true,"mode":"ipt","warn":null}'; else echo "$@" >> ${RLOG}; [ "$1" = apply ] && echo '{"ok":true}'; fi\n`); fs.chmodSync(SB + '/cmcp-ratelimit', 0o755);
for (const b of ['cmcp-notify', 'cmcp-compat']) { fs.writeFileSync(SB + '/' + b, '#!/bin/sh\nexit 0\n'); fs.chmodSync(SB + '/' + b, 0o755); }
fs.writeFileSync(D + '/wifi', '#!/bin/sh\n'); fs.chmodSync(D + '/wifi', 0o755);
// 假的 Clash 控制接口：live 时有 cmcp_guard；记下刷新的规则集、断开的连接
const CL = { live: false, put: [], del: [] };
const srv = http.createServer((q, s) => {
	const u = q.url.split('?')[0];
	if (q.method === 'GET' && u === '/providers/rules') return s.end(JSON.stringify({ providers: CL.live ? { cmcp_guard: {}, cmcp_blacklist: {} } : { cmcp_blacklist: {} } }));
	if (q.method === 'GET' && u === '/configs') return s.end(JSON.stringify({ mode: 'rule' }));
	if (q.method === 'GET' && u === '/connections') return s.end(JSON.stringify({ connections: [{ id: 'g1', metadata: { sourceIP: '192.168.66.120' } }, { id: 'h1', metadata: { sourceIP: '192.168.1.50' } }, { id: 'g2', metadata: { sourceIP: '192.168.66.121' } }] }));
	if (q.method === 'DELETE' && u.startsWith('/connections/')) { CL.del.push(u.slice(13)); s.statusCode = 204; return s.end(); }
	if (q.method === 'PUT' && u.startsWith('/providers/rules/')) { CL.put.push(u.slice(17)); s.statusCode = 204; return s.end(); }
	s.statusCode = 404; s.end('{}');
});
await new Promise((z) => srv.listen(0, '127.0.0.1', z));
const PORT = srv.address().port;
const UCI = 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG;
const WL = `config wifi-device 'radio0'\n\toption type 'mac80211'\n\toption band '2g'\n\nconfig wifi-iface 'default_radio0'\n\toption device 'radio0'\n\toption network 'lan'\n\toption mode 'ap'\n\toption ssid 'Home'\n\toption encryption 'psk2'\n\toption key 'Home-Pass-2024!'\n\nconfig wifi-iface 'cmcp_guest_radio0'\n\toption device 'radio0'\n\toption network 'cmcpguest'\n\toption mode 'ap'\n\toption ssid 'Home-Guest'\n\toption encryption 'psk2'\n\toption key 'abcd-efgh-jkmn'\n\toption isolate '1'\n\toption cmcp_guest '1'\n\toption disabled '0'\n`;
const NET = `config interface 'lan'\n\toption proto 'static'\n\toption ipaddr '192.168.1.1'\n\toption netmask '255.255.255.0'\n\nconfig interface 'cmcpguest'\n\toption proto 'static'\n\toption ipaddr '192.168.66.1'\n\toption netmask '255.255.255.0'\n\nconfig interface 'wan'\n\toption proto 'dhcp'\n`;
// 以前（12/04 之前）建的访客网络：没有挡私网那条
const FW = `config zone\n\toption name 'lan'\n\tlist network 'lan'\n\nconfig zone\n\toption name 'wan'\n\tlist network 'wan'\n\nconfig zone 'cmcp_guest_zone'\n\toption name 'cmcpguest'\n\toption network 'cmcpguest'\n\toption input 'REJECT'\n\toption forward 'REJECT'\n\nconfig forwarding 'cmcp_guest_fwd'\n\toption src 'cmcpguest'\n\toption dest 'wan'\n`;
const DH = `config dhcp 'lan'\n\toption interface 'lan'\n\nconfig dhcp 'cmcpguest'\n\toption interface 'cmcpguest'\n`;
const OCU = `config openclash 'config'\n\toption enable '1'\n\toption enable_custom_clash_rules '0'\n`;
const USER_RULES = 'rule-providers:\n  mine:\n    type: http\n    behavior: domain\n    url: https://example.com/x.yaml\n    path: ./rule_provider/mine.yaml\nrules:\n- DOMAIN-SUFFIX,example.com,DIRECT\n- RULE-SET,mine,Proxy\n- MATCH,Proxy\n';
const FWSH = '#!/bin/sh\n. /usr/share/openclash/log.sh\n\n# This script is called by /etc/init.d/openclash\n\nLOG_OUT "Tip: Start Add Custom Firewall Rules..."\n\nexit 0\n';
const reset = () => {
	for (const [f, c] of [['wireless', WL], ['network', NET], ['firewall', FW], ['dhcp', DH], ['openclash', OCU]]) fs.writeFileSync(CFG + '/' + f, c);
	fs.writeFileSync(OC + '/custom/openclash_custom_rules.list', USER_RULES);
	fs.writeFileSync(OC + '/custom/openclash_custom_firewall_rules.sh', FWSH);
	for (const f of ['guest.json', 'ocf.json', 'ratelimit.json', 'blacklist.json']) fs.rmSync(D + '/' + f, { force: true });
	for (const f of [RUN, RLOG]) fs.rmSync(f, { force: true });
	fs.rmSync(OC + '/rule_provider', { recursive: true, force: true }); fs.mkdirSync(OC + '/rule_provider');
	CL.live = false; CL.put = []; CL.del = [];
};
fs.writeFileSync(D + '/config.json', JSON.stringify({ token: 'tok' + 'q'.repeat(30), uci: UCI, uci_dir: CFG, wifi_bin: D + '/wifi', api_base: 'http://127.0.0.1:' + PORT, api_secret: '', custom_dir: OC + '/custom', init_dir: D + '/init.d' }));
const MI = D + '/meminfo', memi = (mb) => fs.writeFileSync(MI, `MemTotal:  415968 kB\nMemAvailable:   ${mb * 1024} kB\n`);
memi(200);
const ENV = { CMCP_MEMINFO: MI, CMCP_SBIN: SB, CMCP_NG_RUN: RUN, CMCP_GUEST_ETC: D, CMCP_UCI: UCI, CMCP_UCI_DIR: CFG, CMCP_OC_DIR: OC, CMCP_GNET: '192.168.66.1', CMCP_GON: '1', CMCP_GADDR4: '', CMCP_GROUTE6: '', FAKE_PX: 'openclash:111' };
const cgi = (method, params, env = {}) => new Promise((z) => {
	const msg = { jsonrpc: '2.0', id: 1, method: method.includes('/') ? method : 'panel/' + method, params: params || {}, client: 'panel' }, body = JSON.stringify(msg);
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, ...ENV, ...env, CLAUDE_MCP_CONF: D + '/config.json', PATH_INFO: '/tok' + 'q'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)) } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const R = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
const runs = () => (fs.existsSync(RUN) ? R(RUN) : '');
const waitFor = async (f, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(100); } return false; };
const rulesOf = (s) => { const ls = s.split('\n'), i = ls.findIndex((l) => /^rules:/.test(l)); return ls.slice(i + 1).filter((l) => /^- /.test(l)); };
try {
	reset();
	let r = await cgi('guest_get', {}, { FAKE_PX: '' });
	ok('没装代理插件：px 是 none', r.result?.px?.kind === 'none' && r.result.proxy === false, JSON.stringify(r).slice(0, 400));
	r = await cgi('guest_get', {}, { FAKE_PX: 'passwall:111 openclash:100' });
	ok('PassWall 在跑（OpenClash 装着没开）：px 是 other，名字 PassWall', r.result?.px?.kind === 'other' && r.result.px.name === 'PassWall', JSON.stringify(r.result?.px));
	r = await cgi('guest_cfg', { proxy: true }, { FAKE_PX: 'passwall:111' });
	ok('其他插件：访客走代理「暂不支持该功能」', r.error?.message === '暂不支持该功能', JSON.stringify(r));
	r = await cgi('ocf_setup', {}, { FAKE_PX: 'passwall:111' });
	ok('其他插件：ocf_setup 也是「暂不支持该功能」，什么都没改', r.error?.message === '暂不支持该功能' && R(OC + '/custom/openclash_custom_rules.list') === USER_RULES);
	r = await cgi('guest_get');
	ok('OpenClash 在跑、还没设置：px oc，ready / live 都是 false', r.result?.px?.kind === 'oc' && r.result.px.run === true && r.result.px.ready === false && r.result.px.live === false, JSON.stringify(r.result?.px));
	ok('内存够：px.low 是 null（面板照常让设置）', r.result?.px?.low === null, JSON.stringify(r.result?.px));
	// 12/05 内存保护第 3 层：可用内存不到 60 MB 不让设置
	memi(55);
	r = await cgi('guest_get');
	ok('可用内存不到 60 MB：px.low 带剩多少（面板写「内存不够」、不让点）', r.result?.px?.low === 55, JSON.stringify(r.result?.px));
	r = await cgi('ocf_setup');
	ok('可用内存不到 60 MB：ocf_setup 不设置，说剩多少、要多少，什么都没改', r.error?.message === '内存只剩 55 MB，至少要 60 MB 才能设置' && R(OC + '/custom/openclash_custom_rules.list') === USER_RULES && !runs(), JSON.stringify(r));
	memi(200);
	r = await cgi('guest_cfg', { proxy: true });
	ok('没设置过：不能开走代理（先设置一次）', /要先设置一次/.test(r.error?.message || '') && !fs.existsSync(D + '/guest.json'));
	// ---- 设置 ----
	r = await cgi('ocf_setup');
	ok('ocf_setup：要重启', r.result?.ok === true && r.result.restarting === true, JSON.stringify(r));
	const cr = R(OC + '/custom/openclash_custom_rules.list'), rl = rulesOf(cr);
	ok('自定义规则：挡家里地址那条是第一条，「不走代理」第二条，你自己的规则原样跟在后面', rl[0] === '- RULE-SET,cmcp_guard,REJECT # [cmcp-ocf]' && rl[1] === '- RULE-SET,cmcp_blacklist,DIRECT # [cmcp-blacklist]' && JSON.stringify(rl.slice(2)) === JSON.stringify(rulesOf(USER_RULES)), cr);
	ok('自定义规则：两个规则集的声明加上了，你自己的 mine 还在', /  cmcp_guard: # \[cmcp-ocf\][^\n]*\n    type: file\n    behavior: classical\n    path: \.\/rule_provider\/cmcp_guard\.yaml/.test(cr) && /  cmcp_blacklist: # \[cmcp-blacklist\]/.test(cr) && /  mine:\n    type: http/.test(cr), cr);
	const fw = R(OC + '/custom/openclash_custom_firewall_rules.sh');
	ok('自定义防火墙脚本：在 exit 0 前面加两行，后台调 cmcp-ratelimit oc', /\[ -x \/usr\/sbin\/cmcp-ratelimit \] && \( \/usr\/sbin\/cmcp-ratelimit oc >\/dev\/null 2>&1 & \) # \[cmcp-ocf\]\nexit 0\n$/.test(fw) && fw.startsWith(FWSH.replace(/exit 0\n$/, '')), fw);
	ok('打开了自定义规则开关', /option enable_custom_clash_rules '1'/.test(R(CFG + '/openclash')));
	ok('记下设置过（ocf.json）、建了 ratelimit.json（看门狗按它核对）', fs.existsSync(D + '/ocf.json') && fs.existsSync(D + '/ratelimit.json'));
	ok('两个规则集写好了：挡家里地址（访客 Wi-Fi 开着）、访客直连', /AND,\(\(SRC-IP-CIDR,192\.168\.66\.0\/24\),\(IP-CIDR,192\.168\.0\.0\/16\)\)/.test(R(OC + '/rule_provider/cmcp_guard.yaml')) && /SRC-IP-CIDR,192\.168\.66\.0\/24\n/.test(R(OC + '/rule_provider/cmcp_blacklist.yaml')));
	const fwc = R(CFG + '/firewall');
	ok('以前建的访客网络补上挡私网那条（到外网区的私网地址拒绝）', /config rule 'cmcp_guest_lan'/.test(fwc) && /option src 'cmcpguest'/.test(fwc.split("config rule 'cmcp_guest_lan'")[1] || '') && ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10', '169.254.0.0/16'].every((x) => fwc.includes(`list dest_ip '${x}'`)) && /option target 'REJECT'/.test(fwc.split("config rule 'cmcp_guest_lan'")[1] || ''), fwc);
	ok('先重新加载防火墙再重启 OpenClash', await waitFor(() => /firewall reload[\s\S]*init\.d\/openclash restart/.test(runs())), runs());
	r = await cgi('ocf_setup');
	ok('再设置一次：自定义规则和脚本不重复加', R(OC + '/custom/openclash_custom_rules.list') === cr && R(OC + '/custom/openclash_custom_firewall_rules.sh') === fw);
	// 「不走代理」后来又加一遍（black_setup）：挡家里地址那条照样第一
	fs.writeFileSync(OC + '/custom/openclash_custom_rules.list', USER_RULES.replace('rules:\n', 'rules:\n- RULE-SET,cmcp_guard,REJECT # [cmcp-ocf]\n'));
	r = await cgi('ocf_setup');
	const r2 = rulesOf(R(OC + '/custom/openclash_custom_rules.list'));
	ok('只有挡家里那条、没有「不走代理」时：补上「不走代理」也排在它后面', r2[0] === '- RULE-SET,cmcp_guard,REJECT # [cmcp-ocf]' && r2[1] === '- RULE-SET,cmcp_blacklist,DIRECT # [cmcp-blacklist]', r2.join('\n'));
	// ---- 生效了 ----
	CL.live = true;
	r = await cgi('guest_get');
	ok('生效了：px.live = true', r.result?.px?.live === true && r.result.px.ready === true);
	fs.rmSync(RLOG, { force: true }); CL.del = [];
	r = await cgi('guest_cfg', { proxy: true });
	ok('访客走代理：存下、马上刷新规则集（cmcp-ratelimit sync）', r.result?.proxy === true && JSON.parse(R(D + '/guest.json')).proxy === true && /^sync/m.test(fs.existsSync(RLOG) ? R(RLOG) : ''), JSON.stringify(r).slice(0, 300));
	ok('访客走代理：只断开访客的连接（家里的不动）', JSON.stringify(CL.del.sort()) === JSON.stringify(['g1', 'g2']), JSON.stringify(CL.del));
	r = await cgi('guest_cfg', { proxy: false });
	ok('改回直连（默认）：guest.json 里不留 proxy', r.result?.proxy === false && !('proxy' in JSON.parse(R(D + '/guest.json'))));
	// ---- AI 整份改了自定义规则 ----
	r = await cgi('tools/call', { name: 'set_custom_rules', arguments: { content: 'rules:\n- MATCH,DIRECT\n', apply: false, force: true } });
	const ai = R(OC + '/custom/openclash_custom_rules.list');
	ok('AI 整份覆盖：面板这一段补回去，还在最前面', rulesOf(ai)[0] === '- RULE-SET,cmcp_guard,REJECT # [cmcp-ocf]' && /访客 Wi-Fi/.test(JSON.stringify(r)), ai + JSON.stringify(r).slice(0, 300));
	// ---- 访客 Wi-Fi 开关：规则集跟着改 ----
	fs.rmSync(RUN, { force: true });
	r = await cgi('guest_set', { on: false });
	ok('关访客 Wi-Fi：后台刷新规则集', r.result?.on === false && await waitFor(() => fs.existsSync(RLOG) && /sync/.test(R(RLOG))));
	// ---- 以前的访客网络、再打开时补挡私网那条（没设置 OpenClash 的用户也补）----
	reset();
	r = await cgi('guest_set', { on: true, hours: 2 }, { FAKE_PX: '' });
	const fw2 = R(CFG + '/firewall');
	ok('再打开访客 Wi-Fi：补上挡私网那条，重新加载防火墙和 Wi-Fi', r.result?.on === true && /config rule 'cmcp_guest_lan'/.test(fw2) && await waitFor(() => /firewall reload; wifi reload/.test(runs())), runs() + fw2.slice(-400));
	fs.rmSync(RUN, { force: true });
	r = await cgi('guest_set', { on: true, hours: 24 }, { FAKE_PX: '' });
	ok('已经有了：只重新加载 Wi-Fi', await waitFor(() => /wifi reload/.test(runs())) && !/firewall/.test(runs()), runs());
	// ---- 设备限速第一次带 ocf ----
	reset();
	fs.writeFileSync('/tmp/dhcp.leases.cmcpocf', '');
	r = await cgi('rl_set', { mac: 'aa:bb:cc:00:00:01', down: 10000, up: 0, ocf: true });
	ok('设备限速带 ocf：存下限速，同时设置（要重启）', r.result?.devs?.['aa:bb:cc:00:00:01']?.down === 10000 && r.result.setup?.restarting === true && /cmcp_guard/.test(R(OC + '/custom/openclash_custom_rules.list')), JSON.stringify(r).slice(0, 400));
	reset(); memi(55);
	r = await cgi('rl_set', { mac: 'aa:bb:cc:00:00:01', down: 10000, up: 0, ocf: true });
	ok('设备限速带 ocf、内存不够：限速照存，不设置，带上原因（面板提示）', r.result?.devs?.['aa:bb:cc:00:00:01']?.down === 10000 && !r.result.setup && r.result.setup_why === '内存只剩 55 MB，至少要 60 MB 才能设置' && R(OC + '/custom/openclash_custom_rules.list') === USER_RULES, JSON.stringify(r).slice(0, 400));
	memi(200);
	reset();
	r = await cgi('rl_set', { mac: 'aa:bb:cc:00:00:01', down: 10000, up: 0 });
	ok('不带 ocf：只限速，不动 OpenClash', !r.result?.setup && R(OC + '/custom/openclash_custom_rules.list') === USER_RULES);
} finally {
	srv.close();
	fs.rmSync(D, { recursive: true, force: true });
	fs.rmSync('/tmp/dhcp.leases.cmcpocf', { force: true });
}
let pass = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n    ' + String(note).slice(0, 900))); if (c) pass++; }
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
