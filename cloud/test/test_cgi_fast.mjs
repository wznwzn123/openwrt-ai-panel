// 12/05 面板加载慢 C（用户定）：客服回复、开发者单独推送不再当场问官网（先回上次的，后台问）；首页统计查 Wi-Fi 设备读 debugfs，不跑 iw
// 假 curl 每次等 3 秒（模拟大陆路由器连官网慢），看接口是不是还在等它
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_fast.mjs（在 cloud 目录里运行）
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpfast-')), BIN = E + '/bin', SB = E + '/sbin', LOG = E + '/calls.log', DBG = E + '/dbg';
for (const d of [BIN, SB, DBG + '/phy0/netdev:phy0-ap0/stations/aa:bb:cc:00:00:01', DBG + '/phy1/netdev:phy1-ap0/stations', DBG + '/phy0/netdev:phy0-ap0/stations/AA:BB:CC:00:00:02']) fs.mkdirSync(d, { recursive: true });
const TOK = 'k'.repeat(32);
fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOK }));
// 托管版不认登录地址、手机钥匙还要查账号：用路由器自己的小工具那把钥匙（跟看门狗一样；共用库固定读 /etc/claude-mcp/local.key）
const LKF = '/etc/claude-mcp/local.key', LK0 = fs.existsSync(LKF) ? fs.readFileSync(LKF) : null, LK = 'l'.repeat(40);
fs.mkdirSync('/etc/claude-mcp', { recursive: true }); fs.writeFileSync(LKF, LK + '\n');
fs.writeFileSync(E + '/hub.conf', 'HUB=https://hub.example\nSUB=abcd2345\nRKEY=' + 'r'.repeat(32) + '\n');
fs.writeFileSync(BIN + '/curl', `#!/bin/sh\necho "curl $*" >> ${LOG}\nsleep 3\necho '{}'\n`);
fs.writeFileSync(BIN + '/iw', `#!/bin/sh\necho "iw $*" >> ${LOG}\n[ "$1" = dev ] && [ -z "$2" ] && echo "	Interface phy0-ap0"\n[ "$3" = station ] && echo "Station aa:bb:cc:00:00:09 (on phy0-ap0)"\nexit 0\n`);
for (const f of ['curl', 'iw']) fs.chmodSync(BIN + '/' + f, 0o755);
const TMPF = ['/tmp/cmcp_chatpeek.json', '/tmp/cmcp_vpush.json', '/tmp/cmcp_latest.json', '/tmp/cmcp_swr.chatpeek', '/tmp/cmcp_swr.upd', '/tmp/cmcp_ann.json'];
const BAK = {}; for (const f of TMPF) if (fs.existsSync(f)) BAK[f] = fs.readFileSync(f);
const cgi = (method, params, env = {}) => new Promise((z) => {
	const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel', dev: 'local.' + LK });
	const t0 = Date.now();
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, PATH: BIN + ':' + process.env.PATH, CLAUDE_MCP_CONF: E + '/config.json', CMCP_SBIN: SB, PATH_INFO: '/' + TOK, REQUEST_METHOD: 'POST', CONTENT_TYPE: 'application/json', CONTENT_LENGTH: String(Buffer.byteLength(body)), ...env } });
	let out = ''; p.stdout.on('data', (x) => (out += x));
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z({ ...(j || { raw: out.slice(0, 300) }), ms: Date.now() - t0 }); });
	p.stdin.end(body);
});
const now = () => Math.floor(Date.now() / 1000);
try {
	for (const f of TMPF) fs.rmSync(f, { force: true });
	// ---- 客服回复 ----
	fs.writeFileSync('/tmp/cmcp_chatpeek.json', JSON.stringify({ at: now() - 600, unread: 2 }));
	fs.writeFileSync('/tmp/cmcp_ann.json', JSON.stringify({ at: now(), list: [] }));
	let r = await cgi('notices');
	ok('notices：客服回复超过 50 秒：先回上次的（2 条没看），不等官网', r.result?.chat?.unread === 2 && r.ms < 2500, `${r.ms} 毫秒 ${JSON.stringify(r.result?.chat || r.error)}`);
	ok('notices：后台去问了一次客服回复', fs.existsSync('/tmp/cmcp_swr.chatpeek'));
	// ---- 开发者单独推送 ----
	fs.writeFileSync('/tmp/cmcp_latest.json', JSON.stringify({ at: now(), latest: '6.2.0', notes: '' }));
	fs.writeFileSync('/tmp/cmcp_vpush.json', JSON.stringify({ at: now() - 2 * 86400, v: '', push: null }));
	r = await cgi('update_check');
	ok('update_check：单独推送超过一天没问：不当场问官网，后台问', r.result && r.ms < 2500 && fs.existsSync('/tmp/cmcp_swr.upd'), `${r.ms} 毫秒 ${JSON.stringify(r.error || '')}`);
	fs.rmSync('/tmp/cmcp_vpush.json', { force: true }); fs.rmSync('/tmp/cmcp_swr.upd', { force: true });
	r = await cgi('update_check');
	ok('update_check：从来没问过单独推送：也是后台问', r.result && r.ms < 2500 && fs.existsSync('/tmp/cmcp_swr.upd'), `${r.ms} 毫秒`);
	// 接口程序自己设了 PATH，假 curl 用不上：真 curl 连不上（测试不许连外网），官网算连不上（stale），跟以前一样不问
	fs.writeFileSync('/tmp/cmcp_vpush.json', JSON.stringify({ at: now() - 2 * 86400, v: '', push: null })); fs.rmSync('/tmp/cmcp_swr.upd', { force: true });
	r = await cgi('update_check', { force: true, nohot: true });
	let vc = null; try { vc = JSON.parse(fs.readFileSync('/tmp/cmcp_vpush.json', 'utf8')); } catch (e) {}
	ok('update_check force（自己点「检查更新」）：照旧当场处理，不交给后台', r.result && !fs.existsSync('/tmp/cmcp_swr.upd'), JSON.stringify(vc) + ' ' + JSON.stringify(r.error || ''));
	// ---- 查 Wi-Fi 设备 ----
	fs.rmSync(LOG, { force: true });
	r = await cgi('home_stats', {}, { CMCP_WIFI_DBG: DBG });
	const lg = fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : '';
	ok('home_stats：有 debugfs：读目录算出 2 台无线设备（大小写都认），不跑 iw', r.result?.devices?.wifi === 2 && !/station dump/.test(lg), JSON.stringify(r.result?.devices) + ' ' + lg);
	fs.rmSync(LOG, { force: true });
	r = await cgi('home_stats', {}, { CMCP_WIFI_DBG: E + '/nope' });
	ok('home_stats：没有 debugfs（闭源驱动）：照旧用 iw', r.result?.devices?.wifi === 1 && /station dump/.test(fs.existsSync(LOG) ? fs.readFileSync(LOG, 'utf8') : ''), JSON.stringify(r.result?.devices));
	fs.mkdirSync(E + '/empty', { recursive: true });
	r = await cgi('home_stats', {}, { CMCP_WIFI_DBG: E + '/empty' });
	ok('home_stats：debugfs 里没有无线接口（Wi-Fi 关着之类）：退回 iw，不当成 0 台', r.result?.devices?.wifi === 1, JSON.stringify(r.result?.devices));
} finally {
	await new Promise((z) => setTimeout(z, 4000)); // 等后台那一半跑完再清
	for (const f of TMPF) { fs.rmSync(f, { force: true }); if (BAK[f]) fs.writeFileSync(f, BAK[f]); }
	fs.rmSync(E, { recursive: true, force: true });
	if (LK0) fs.writeFileSync(LKF, LK0); else fs.rmSync(LKF, { force: true });
}
console.log(results.map(([n, c, note]) => (c ? '✓ ' : '✗ ') + n + (!c && note ? '  ' + String(note).slice(0, 300) : '')).join('\n'));
const pass = results.filter((r) => r[1]).length;
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
