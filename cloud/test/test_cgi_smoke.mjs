// #113 补测试（用户 11/30 00:42「测试要补」）：以前没有测试真调过的接口（tools/apicov.py 列出来的 76 个面板接口、22 个 AI 工具），
// 每个都用真的接口程序在假环境里调一遍（常见参数 + 不对的参数），至少要保证不出「路由器程序出错了」（ucode 自己的错：oc_file_sum 那种）；
// 能在假环境里做完的（文件管理、自定义规则、OpenClash 设置、进程）再核对结果。
// 假环境：假 uci 命令和假 uci 模块（test/fake/uci.uc）、假的 /usr/sbin/cmcp-*（只记参数）、reboot / poweroff / sysupgrade 这些换成只记一笔的假命令；
// 不碰真系统（文件只在临时目录里，结束进程只结束自己起的 sleep），不连外网（nonet.mjs）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_smoke.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpsm-')), CFG = E + '/config', SB = E + '/sbin', BIN = E + '/bin', CUS = E + '/custom', FS = E + '/files', LOG = E + '/calls.log';
for (const d of [CFG, SB, BIN, CUS, FS]) fs.mkdirSync(d);
const TOK = 'tok' + 's'.repeat(30);
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOK, uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG, custom_dir: CUS }));
fs.writeFileSync(CFG + '/openclash', "config openclash 'config'\n\toption enable '0'\n\toption cn_port '9090'\n\toption config_path '/etc/openclash/config/a.yaml'\n\toption default_dashboard 'metacubexd'\n\nconfig config_subscribe\n\toption name 'sub1'\n\toption address 'https://example.invalid/sub'\n\toption enabled '1'\n\nconfig dns_servers\n\toption group 'nameserver'\n\toption ip '223.5.5.5'\n");
fs.writeFileSync(CFG + '/appfilter', "config global 'global'\n\toption enable '0'\n");
fs.writeFileSync(CFG + '/dhcp', "config dnsmasq\n\toption domainneeded '1'\n");
fs.writeFileSync(CUS + '/openclash_custom_rules.list', 'rules:\n- DOMAIN,keep.me,DIRECT\n');
// 假的路由器小工具：只记参数
for (const n of fs.readdirSync('../src/bin')) fs.writeFileSync(SB + '/' + n, `#!/bin/sh\necho "${n} $*" >> ${LOG}\necho '{}'\n`, { mode: 0o755 });
// 会关机、刷机、恢复出厂的命令：换成只记一笔的假命令（PATH 最前面）
for (const n of ['reboot', 'poweroff', 'halt', 'sysupgrade', 'firstboot', 'jffs2reset']) fs.writeFileSync(BIN + '/' + n, `#!/bin/sh\necho "DANGER ${n} $*" >> ${LOG}\nexit 1\n`, { mode: 0o755 });
const SUDO = 'm'.repeat(24), SUDOF = '/tmp/cmcp_sudo.json', S0 = fs.existsSync(SUDOF) ? fs.readFileSync(SUDOF) : null;
fs.writeFileSync(SUDOF, JSON.stringify({ [SUDO]: { exp: Math.floor(Date.now() / 1000) + 3600, dev: '', kind: 'local' } }));
const UCX = UC + " -L '" + path.resolve('test/fake') + "/*.uc'"; // 假 uci 模块
const cgi = (msg) => new Promise((z) => {
	const body = JSON.stringify(msg);
	const p = spawn('sh', ['-c', UCX + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, PATH: BIN + ':' + process.env.PATH, CLAUDE_MCP_CONF: E + '/config.json', CMCP_SBIN: SB, CMCP_PE_F: E + '/pe.json', CMCP_UCI_DIR: CFG, CMCP_UCI_PY: path.resolve('test/fake/uci.py'), PATH_INFO: '/' + TOK, REQUEST_METHOD: 'POST', CONTENT_TYPE: 'application/json', CONTENT_LENGTH: String(Buffer.byteLength(body)) } });
	let out = ''; const t = setTimeout(() => p.kill('SIGKILL'), 90000);
	p.stdout.on('data', (x) => (out += x));
	p.on('close', () => { clearTimeout(t); const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out.slice(0, 300) }); });
	p.stdin.end(body);
});
const P = (m, a) => cgi({ jsonrpc: '2.0', id: 1, method: 'panel/' + m, params: { sudo: SUDO, ...(a || {}) }, client: 'panel' });
const T = (n, a) => cgi({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: n, arguments: a || {} }, client: 'panel' });
const msgOf = (r) => (r.error ? r.error.message : r.result && r.result.isError ? String(r.result.content?.[0]?.text || '') : '');
const BUG = /路由器程序出错了/;
const sane = (r) => r && r.jsonrpc === '2.0' && (r.result !== undefined || (r.error && typeof r.error.message === 'string'));
// 一个方法一组参数：回得来、没有程序错误
const seen = new Set();
const smoke = async (kind, name, args, check) => {
	seen.add(kind + ':' + name);
	const r = kind === 'p' ? await P(name, args) : await T(name, args);
	const m = msgOf(r), good = sane(r) && !BUG.test(m) && (!check || check(r));
	ok(`[${kind === 'p' ? '面板' : 'AI'}] ${name} ${JSON.stringify(args || {}).slice(0, 60)}`, good, good ? '' : JSON.stringify(r).slice(0, 300));
	return r;
};
const res = (r) => r.result;
try {
	// ---- 面板接口：只读、汇总类 ----
	for (const m of ['autosw', 'beta_who', 'client_error', 'core_ps', 'daily', 'feedback_diag', 'home_stats', 'jobs', 'lock_check', 'lock_state', 'logs', 'myip', 'procs', 'providers', 'px', 'remote_flags', 'site_check', 'slog', 'speed_last', 'unlock', 'update_status', 'wd', 'wd_check', 'versions', 'dashboard_state', 'oc_state', 'groups', 'sub_update', 'speedtest', 'tun_route']) await smoke('p', m, {});
	await smoke('p', 'client_error', { msg: 'TypeError: x is undefined', src: 'panel', line: 3 });
	await smoke('p', 'procs', {}, (r) => Array.isArray(res(r)?.list) && res(r).list.some((x) => x.pid === 1));
	await smoke('p', 'versions', {}, (r) => res(r) && typeof res(r) === 'object');
	await smoke('p', 'oc_state', {}, (r) => res(r) && typeof res(r) === 'object');
	await smoke('p', 'lock_state', {}, (r) => res(r)?.on === false);
	await smoke('p', 'wd_clear', {}, (r) => res(r)?.ok === true);
	await smoke('p', 'sudo_drop', {}, (r) => res(r)?.ok === true);
	fs.writeFileSync(SUDOF, JSON.stringify({ [SUDO]: { exp: Math.floor(Date.now() / 1000) + 3600, dev: '', kind: 'local' } })); // sudo_drop 把确认本人清掉了，接着用
	// ---- 备份、OpenClash 设置（假 uci 模块）----
	await smoke('p', 'backup', {}, (r) => /^openclash-backup-\d{8}-\d{6}\.tar\.gz$/.test(res(r)?.name || '') && res(r).b64.length > 10);
	await smoke('p', 'backup_file', {}, (r) => /^dl\//.test(res(r)?.url || ''));
	await smoke('p', 'black_setup', {});
	await smoke('p', 'oc_sections', { type: 'config_subscribe' }, (r) => JSON.stringify(res(r)).includes('sub1'));
	await smoke('p', 'oc_sections', { type: 'nope' }, (r) => /不支持的类型/.test(msgOf(r)));
	for (const page of ['settings', 'dns', 'nope']) await smoke('p', 'oc_schema', { page });
	await smoke('p', 'oc_schema', { page: 'settings', sid: '../x' });
	await smoke('p', 'oc_button', { page: 'settings', option: 'bad name!' });
	await smoke('p', 'oc_move', { type: 'config_subscribe', sid: '@config_subscribe[0]', to: 0 });
	await smoke('p', 'oc_move', { type: 'config_subscribe', sid: 'nope', to: 0 });
	await smoke('p', 'oc_reset', {}, (r) => /需要确认/.test(msgOf(r)));
	await smoke('p', 'cfg_switch', { name: 'nope.yaml' }, (r) => /不存在|不合法/.test(msgOf(r)));
	await smoke('p', 'cfg_switch', { name: '../x.yaml' }, (r) => /不合法/.test(msgOf(r)));
	await smoke('p', 'dashboard', { name: 'Yacd', op: 'default' });
	await smoke('p', 'dashboard', { name: 'nope' }, (r) => /未知面板/.test(msgOf(r)));
	await smoke('p', 'run_mode', { mode: 'fake-ip' });
	await smoke('p', 'run_mode', { mode: 'x' }, (r) => /运行模式不对/.test(msgOf(r)));
	await smoke('p', 'set_mode', { mode: 'rule' });
	await smoke('p', 'set_mode', { mode: 'x' }, (r) => /模式只能是/.test(msgOf(r)));
	await smoke('p', 'sub_info', { sid: '@config_subscribe[0]' });
	await smoke('p', 'sub_info', { sid: 'nope' });
	await smoke('p', 'provider_update', { kind: 'rules', name: 'x' });
	await smoke('p', 'provider_update', { kind: 'bad' }, (r) => /kind 只能是/.test(msgOf(r)));
	await smoke('p', 'node_check', { node: 'HK01' });
	await smoke('p', 'node_check', {}, (r) => /需要 node/.test(msgOf(r)));
	await smoke('p', 'age', {});
	for (const action of ['flush_dns', 'restart', 'nope']) await smoke('p', 'quick', { action });
	// ---- 代理插件（没装）：说清楚原因，不出错 ----
	for (const m of ['px_ctl', 'px_delay', 'px_nodes', 'px_switch']) { await smoke('p', m, { id: 'passwall', op: 'restart', nodes: ['a'], node: 'a' }); await smoke('p', m, { id: '../x' }); }
	// ---- OpenClash 文件（自定义规则在临时目录里）----
	await smoke('p', 'file_download', { kind: 'custom', name: 'openclash_custom_rules.list' }, (r) => res(r) && JSON.stringify(res(r)).length > 10);
	await smoke('p', 'file_download', { kind: 'custom', name: 'nope.list' }, (r) => /不存在/.test(msgOf(r)));
	await smoke('p', 'file_download', { kind: 'bad', name: 'x' }, (r) => /未知目录/.test(msgOf(r)));
	await smoke('p', 'file_rename', { kind: 'custom', name: 'openclash_custom_rules.list', to: 'x.yaml' }, (r) => /只能重命名配置文件/.test(msgOf(r)));
	await smoke('p', 'file_rename', { kind: 'config', name: 'a.yaml', to: 'b.txt' });
	// ---- 文件管理：在临时目录里走一遍 ----
	const f1 = FS + '/a.txt', f2 = FS + '/b.txt', d1 = FS + '/sub';
	await smoke('p', 'fs_write', { path: f1, content: '你好', create: true });
	ok('fs_write：写进去了', fs.existsSync(f1) && fs.readFileSync(f1, 'utf8') === '你好');
	await smoke('p', 'fs_read', { path: f1 }, (r) => JSON.stringify(res(r)).includes('你好'));
	await smoke('p', 'fs_read', { path: FS + '/nope' }, (r) => /不存在/.test(msgOf(r)));
	await smoke('p', 'fs_read', { path: 'rel/x' }, (r) => /绝对路径/.test(msgOf(r)));
	await smoke('p', 'fs_download', { path: f1 });
	await smoke('p', 'fs_copy', { path: f1, to: f2 });
	ok('fs_copy：复制了', fs.existsSync(f2));
	await smoke('p', 'fs_copy', { path: f1, to: f2 }, (r) => /已存在/.test(msgOf(r)));
	await smoke('p', 'fs_chmod', { path: f2, mode: '600' });
	ok('fs_chmod：权限改成 600', (fs.statSync(f2).mode & 0o777) === 0o600, (fs.statSync(f2).mode & 0o777).toString(8));
	await smoke('p', 'fs_chmod', { path: f2, mode: 'abc' }, (r) => /权限格式不对/.test(msgOf(r)));
	await smoke('p', 'fs_mkdir', { path: d1 });
	ok('fs_mkdir：建了文件夹', fs.statSync(d1).isDirectory());
	await smoke('p', 'fs_mkdir', { path: d1 }, (r) => /已经存在/.test(msgOf(r)));
	await smoke('p', 'fs_rename', { path: f2, to: d1 + '/c.txt' });
	ok('fs_rename：挪过去了', fs.existsSync(d1 + '/c.txt') && !fs.existsSync(f2));
	await smoke('p', 'fs_delete', { path: d1, recursive: true });
	ok('fs_delete：删掉了', !fs.existsSync(d1));
	await smoke('p', 'fs_delete', { path: FS + '/nope' }, (r) => /不存在/.test(msgOf(r)));
	// ---- 结束进程：只结束自己起的 sleep ----
	const child = spawn('sleep', ['300']);
	await smoke('p', 'kill', { pid: child.pid });
	await new Promise((z) => setTimeout(z, 300));
	ok('kill：自己起的 sleep 结束了', child.exitCode !== null || child.signalCode !== null, String(child.signalCode));
	await smoke('p', 'kill', { pid: 1 }, (r) => /不能结束/.test(msgOf(r)));
	// ---- 需要确认的、托管版才有的、云端备份（这台是自建版，没设云端）----
	await smoke('p', 'ckey_rotate', {}, (r) => /需要确认|纯面板版/.test(msgOf(r)));
	await smoke('p', 'update_start', {}, (r) => /需要确认/.test(msgOf(r)));
	await smoke('p', 'update_start', { confirm: true });
	for (const m of ['bk_list', 'bk_now', 'bk_del']) await smoke('p', m, { name: 'x' }, (r) => /还没有设置云端/.test(msgOf(r)));
	await smoke('p', 'bk_dl', { name: '../x' }, (r) => /不对/.test(msgOf(r)));
	for (const m of ['hub_accounts', 'hub_pair']) await smoke('p', m, {}, (r) => /没有用托管服务/.test(msgOf(r)));
	await smoke('p', 'hub_unbind', { uid: 'x' }, (r) => /账号编号不对/.test(msgOf(r)));
	await smoke('p', 'device_approve', { code: 'ABCD2345' }, (r) => /只有托管版/.test(msgOf(r)));
	await smoke('p', 'fb_seen', { code: 'ABCD2345' });
	await smoke('p', 'fb_seen', { code: 'x' }, (r) => /编号不对/.test(msgOf(r)));
	await smoke('p', 'ban_del', { ip: '192.0.2.5' });
	await smoke('p', 'ban_del', { ip: 'x' }, (r) => /地址不对/.test(msgOf(r)));
	await smoke('p', 'diag', { addr: 'example.com', type: 'ping' });
	await smoke('p', 'diag', { addr: 'a;b' });
	// ---- AI 工具 ----
	for (const t of ['firewall_overview', 'list_services', 'net_speed', 'network_info', 'oaf_show', 'openclash_log', 'system_info', 'system_log', 'list_connections', 'list_proxy_groups', 'list_rules', 'uci_show']) await smoke('t', t, {});
	await smoke('t', 'get_logs', { seconds: 1, level: 'info' });
	await smoke('t', 'uci_show', { config: 'openclash' }, (r) => /cn_port/.test(msgOf(r) || r.result?.content?.[0]?.text || ''));
	await smoke('t', 'uci_show', { config: '../x' });
	await smoke('t', 'close_connections', { id: 'abc' });
	await smoke('t', 'test_delay', { name: 'HK01', timeout: 1000 });
	await smoke('t', 'test_delay', {}, (r) => /缺少 name/.test(msgOf(r)));
	await smoke('t', 'oaf_find_app', { keyword: '微信' });
	await smoke('t', 'oaf_find_app', {}, (r) => /缺少 keyword/.test(msgOf(r)));
	await smoke('t', 'oaf_uci', { operations: [{ op: 'set', key: 'network.lan.ipaddr', value: '1.2.3.4' }] }, (r) => /只允许修改 appfilter/.test(msgOf(r)) || /非法/.test(msgOf(r)));
	await smoke('t', 'oaf_uci', { operations: [{ op: 'set', key: 'appfilter.global.enable', value: '0' }] });
	await smoke('t', 'set_mode', { mode: 'x' }, (r) => /mode 只能是/.test(msgOf(r)));
	await smoke('t', 'set_mode', { mode: 'rule' });
	await smoke('t', 'service_control', { name: 'cmcp-smoke-nope', action: 'status' });
	await smoke('t', 'service_control', { name: 'claude-mcp', action: 'stop' }, (r) => /失去连接|服务不存在/.test(msgOf(r))); // 测试机上没有 claude-mcp 服务：先报不存在
	await smoke('t', 'get_custom_rules', {}, (r) => /keep\.me/.test(r.result?.content?.[0]?.text || ''));
	const NEW = 'rules:\n- DOMAIN,keep.me,DIRECT\n- DOMAIN,new.me,DIRECT\n';
	await smoke('t', 'set_custom_rules', { content: NEW });
	ok('set_custom_rules：写进自定义规则（临时目录），旧的留了备份', fs.readFileSync(CUS + '/openclash_custom_rules.list', 'utf8') === NEW && fs.existsSync(CUS + '/openclash_custom_rules.list.bak'));
	await smoke('t', 'restore_custom_rules', {});
	ok('restore_custom_rules：还原成原来的', !/new\.me/.test(fs.readFileSync(CUS + '/openclash_custom_rules.list', 'utf8')));
	await smoke('t', 'set_custom_rules', {}, (r) => /content 必须是/.test(msgOf(r)));
	// ---- 没碰危险命令、没把接口程序的错报出去 ----
	const calls = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '';
	ok('没有跑重启、关机、刷机、恢复出厂', !/DANGER/.test(calls), calls.split('\n').filter((l) => /DANGER/.test(l)).join(' | '));
	ok('没有一处「程序出错」（cmcp-compat fail bug）', !/fail bug/.test(calls), calls.split('\n').filter((l) => /fail bug/.test(l)).join(' | '));
	// ---- apicov：上面这些都算进去以后，没测过的应该是 0 ----
	const src = fs.readFileSync('../src/www/cgi-bin/mcp', 'utf8');
	const panel = [...new Set([...src.matchAll(/^P\.([a-z_0-9]+) = /gm)].map((m) => m[1]))], tools = [...new Set([...src.matchAll(/^\t\{ name: '([a-z_0-9]+)'/gm)].map((m) => m[1]))];
	const tested = fs.readdirSync('test').filter((f) => f.endsWith('.mjs') && f !== 'test_cgi_smoke.mjs').map((f) => fs.readFileSync('test/' + f, 'utf8')).filter((t) => t.includes('cgi-bin/')).join('\n');
	const has = (n) => new RegExp("['\"`/]" + n + "['\"`]").test(tested) || seen.has('p:' + n) || seen.has('t:' + n);
	const miss = [...panel.filter((n) => !has(n)), ...tools.filter((n) => !has(n))];
	ok('面板接口和 AI 工具全部至少被一个测试真调过', miss.length === 0, miss.join(' '));
} catch (e) { ok('没跑完：' + e.message, false); } finally {
	if (S0) fs.writeFileSync(SUDOF, S0); else fs.rmSync(SUDOF, { force: true });
	fs.rmSync(E, { recursive: true, force: true });
}
let pass = 0;
for (const [n, c, note] of results) { if (!c) console.log('✗ ' + n + (note ? '  ← ' + String(note).slice(0, 300) : '')); if (c) pass++; }
console.log((pass === results.length ? '通过 ' : '失败 ') + pass + '/' + results.length);
process.exit(pass === results.length ? 0 : 1);
