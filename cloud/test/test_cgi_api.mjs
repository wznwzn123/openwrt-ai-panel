// 6.7 第 13 项：开放 API（src/mcp/57-openapi.uc）——密钥、权限、次数、在家限制、手机确认、每条命令的结果、不该给的东西给没给
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_api.mjs（在 cloud 目录里运行；会写 /tmp/dhcp.leases、/etc/claude-mcp/pause.json，跑完还原）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => { results.push([n, !!c, note]); if (process.env.V) console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '  → ' + String(note ?? '').slice(0, 400))); };
const E = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpoa-')), CFG = E + '/config', SB = E + '/sbin', LOG = E + '/calls.log', PUSH = E + '/push.log';
for (const d of [CFG, SB]) fs.mkdirSync(d);
const TOK = 'tok' + 'o'.repeat(30), CKEY = 'k'.repeat(40);
const conf = (x) => fs.writeFileSync(E + '/config.json', JSON.stringify({ token: TOK, ckey: CKEY, uci: 'python3 ' + path.resolve('test/fake/uci.py') + ' -c ' + CFG, uci_dir: CFG, ...x }));
conf({});
fs.writeFileSync(E + '/version', 'VER=6.7.0\n');
fs.writeFileSync(CFG + '/openclash', "config openclash 'config'\n\toption enable '1'\n\nconfig config_subscribe 's1'\n\toption name '宝可梦'\n\toption enabled '1'\n\toption address 'http://127.0.0.1:9090/sub'\n");
fs.writeFileSync(CFG + '/network', "config interface 'lan'\n\toption proto 'static'\n\toption ipaddr '192.168.9.1'\n");
fs.writeFileSync(CFG + '/dhcp', "config dnsmasq\n\toption domainneeded '1'\n");
fs.writeFileSync(CFG + '/wireless', "config wifi-iface 'w0'\n\toption ssid 'HomeWifi'\n\toption key 'SecretPw123'\n");
for (const n of fs.readdirSync('../src/bin')) fs.writeFileSync(SB + '/' + n, `#!/bin/sh\necho "${n} $*" >> ${LOG}\necho '{}'\n`, { mode: 0o755 });
fs.writeFileSync(SB + '/cmcp-notify', `#!/bin/sh\nprintf '%s|%s|%s|%s|%s' "$1" "$2" "$3" "$4" "$5" | tr '\\n' ' ' >> ${PUSH}; echo >> ${PUSH}\n`, { mode: 0o755 });
fs.writeFileSync(SB + '/fping', `#!/bin/sh\necho "$*" >> ${E}/ping.log\n`, { mode: 0o755 });
const PXJ = (o) => fs.writeFileSync(SB + '/cmcp-proxy', `#!/bin/sh\n[ "$1" = json ] && echo '${JSON.stringify(o)}'\nexit 0\n`, { mode: 0o755 });
const OCJ = { active: 'openclash', list: [{ id: 'openclash', name: 'OpenClash', kind: 'clash', enabled: true, running: true }] };
PXJ(OCJ);
const rd = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '');
const pushes = () => rd(PUSH).trim().split('\n').filter(Boolean);
// 会动到的公用文件：先存起来，跑完放回
const KEEPF = ['/tmp/dhcp.leases', '/etc/claude-mcp/pause.json', '/tmp/cmcp_sudo.json', '/tmp/cmcp_ai_ask.json', '/tmp/cmcp_devseen.json', '/tmp/cmcp_px.json', '/tmp/cmcp_maingrp.json', '/tmp/cmcp_svc.json', '/tmp/cmcp_fam.json', '/tmp/cmcp_speed_proxy.json', '/tmp/cmcp_speed_direct.json', '/tmp/cmcp_submanual', '/tmp/cmcp_autosw_manual'];
const SAVE = {}; for (const f of KEEPF) SAVE[f] = fs.existsSync(f) ? fs.readFileSync(f) : null;
const TMP = ['/tmp/cmcp_api_log.json', '/tmp/cmcp_api_rate.json', '/tmp/cmcp_api_fail.json', '/tmp/cmcp_api_subs.json', '/tmp/cmcp_nbping'];
const wipe = () => { for (const f of [...KEEPF.slice(2), ...TMP]) try { fs.rmSync(f); } catch (e) {} };
wipe();
fs.mkdirSync('/etc/claude-mcp', { recursive: true });
fs.writeFileSync('/etc/claude-mcp/pause.json', '{}');
const M = (n) => 'aa:bb:cc:00:00:0' + n;
fs.writeFileSync('/tmp/dhcp.leases', `1 ${M(1)} 192.168.9.11 My-Phone *\n1 ${M(2)} 192.168.9.12 KidPad *\n1 ${M(3)} 192.168.9.13 TV *\n1 ${M(4)} 192.168.9.14 Same *\n1 ${M(5)} 192.168.9.15 Same *\n`);
const ARP = E + '/arp', NEI = E + '/neigh', WD = E + '/dbg';
const arpl = (l) => fs.writeFileSync(ARP, 'IP address       HW type     Flags       HW address            Mask     Device\n' + l.map(([ip, m, f]) => `${ip}     0x1         ${f || '0x2'}         ${m}     *        br-lan`).join('\n') + '\n');
arpl([['192.168.9.11', M(1)], ['192.168.9.12', M(2)], ['192.168.9.13', M(3)]]);
fs.writeFileSync(NEI, `192.168.9.11 dev br-lan lladdr ${M(1)} STALE \n192.168.9.12 dev br-lan lladdr ${M(2)} REACHABLE \n192.168.9.13 dev br-lan  FAILED \n`);
fs.mkdirSync(WD + '/phy0/netdev:wlan0/stations/' + M(1), { recursive: true });
// 假的 Clash
const C = { now: '香港01', mode: 'rule', puts: [], patch: [], tests: 0, delay: { 香港01: 200, 日本01: 90, 台湾01: 60, 坏的: 0 }, sub: 0 };
const srv = http.createServer((req, res) => {
	let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
		const u = new URL(req.url, 'http://x'), p = decodeURIComponent(u.pathname), J = (o, st = 200, h = {}) => { res.writeHead(st, { 'content-type': 'application/json', ...h }); res.end(st === 204 ? '' : JSON.stringify(o)); };
		const nodes = Object.keys(C.delay), G = { type: 'Selector', now: C.now, all: ['自动', ...nodes, 'DIRECT'] };
		if (p === '/sub') { C.sub++; return J({}, 200, { 'subscription-userinfo': 'upload=1000; download=2000; total=10000; expire=1893456000' }); }
		if (p === '/version') return J({ version: 'v1' });
		if (p === '/configs' && req.method === 'PATCH') { C.patch.push(JSON.parse(b)); C.mode = JSON.parse(b).mode; return J({}, 204); }
		if (p === '/configs') return J({ mode: C.mode });
		if (p === '/rules') return J({ rules: [{ type: 'Match', proxy: '节点选择' }] });
		if (p === '/connections') return J({ connections: [] });
		if (p === '/group/节点选择/delay') { C.tests++; const o = { 自动: 10, DIRECT: 5 }; for (const n of nodes) if (C.delay[n]) o[n] = C.delay[n]; return J(o); }
		if (p === '/proxies/节点选择' && req.method === 'PUT') { C.now = JSON.parse(b).name; C.puts.push(C.now); return J({}, 204); }
		if (p === '/proxies/节点选择') return J(G);
		if (p === '/proxies') { const o = { GLOBAL: { type: 'Selector', all: ['节点选择', '自动'] }, 节点选择: G, 自动: { type: 'URLTest', now: nodes[0], all: nodes }, DIRECT: { type: 'Direct' } }; for (const n of nodes) o[n] = { type: 'Shadowsocks', history: C.delay[n] ? [{ delay: C.delay[n] }] : [] }; return J({ proxies: o }); }
		J({}, 404);
	});
});
await new Promise((z, bad) => { srv.on('error', bad); srv.listen(9090, '127.0.0.1', z); });
const UCX = UC + " -L '" + path.resolve('test/fake') + "/*.uc'";
const run = (env, body) => new Promise((z) => {
	const p = spawn('sh', ['-c', UCX + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CMCP_SBIN: SB, CMCP_ARP: ARP, CMCP_NEIGH: NEI, CMCP_WIFI_DBG: WD, CMCP_PING: SB + '/fping', CMCP_PAUSE_NFT: '1', CMCP_UCI_DIR: CFG, CMCP_UCI_PY: path.resolve('test/fake/uci.py'), CMCP_SELF_IPS: '', CLAUDE_MCP_CONF: E + '/config.json', CMCP_PE_F: E + '/pe.json', CONTENT_LENGTH: String(Buffer.byteLength(body || '')), ...env } });
	let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'), hd = out.slice(0, i); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z({ st: +(hd.match(/Status: (\d+)/) || [])[1], hd, j, raw: out }); });
	p.stdin.end(body || '');
});
const LAN = '192.168.9.12', OUT = '127.0.0.1';
const api = (m, cmd, key, o = {}) => run({ PATH_INFO: '/api' + (cmd ? '/' + cmd : ''), REQUEST_METHOD: m, REMOTE_ADDR: o.from || LAN, QUERY_STRING: o.q || '', ...(key ? { HTTP_AUTHORIZATION: 'Bearer ' + key } : {}) }, o.b == null ? '' : typeof o.b === 'string' ? o.b : JSON.stringify(o.b));
const panel = async (method, params, client = 'panel') => (await run({ PATH_INFO: '/' + TOK, REQUEST_METHOD: 'POST', CONTENT_TYPE: 'application/json' }, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client }))).j;
const SUDO = 'm'.repeat(24), sudo = () => fs.writeFileSync('/tmp/cmcp_sudo.json', JSON.stringify({ [SUDO]: { exp: Math.floor(Date.now() / 1000) + 3600, dev: '', kind: 'local' } }));
sudo();
const norate = () => { try { fs.rmSync('/tmp/cmcp_api_rate.json'); } catch (e) {} };
const err = (r) => r?.error?.message || '';
try {
	// ---- 没有密钥 = 关着 ----
	let r = await api('GET', 'status', null);
	ok('没建密钥：回 404，跟不存在的地址一样', r.st === 404 && r.j.error === 'not found', r.raw);
	r = await panel('api_get');
	ok('面板：还没有密钥，给家里地址和命令名单', r.result && r.result.keys.length === 0 && r.result.lan === 'http://192.168.9.1:906/cgi-bin/mcp/api' && r.result.cmds.length >= 24, JSON.stringify(r).slice(0, 300));
	ok('新建要先验证身份', /验证身份/.test(err(await panel('api_new', { name: 'HA' }))));
	ok('名称不能空', /名称/.test(err(await panel('api_new', { name: ' <> ', sudo: SUDO }))));
	r = await panel('api_new', { name: 'Home Assistant', sudo: SUDO });
	const K1 = r.result.key, ID1 = r.result.id;
	ok('新建：密钥 rp_编号_32 位，默认仅查看、在家在外都能用', /^rp_[a-z0-9]{8}_[a-z0-9]{32}$/.test(K1) && r.result.keys[0].ctl === false && r.result.keys[0].lan === false, K1);
	ok('路由器只存哈希，文件只有 root 能读', !rd(E + '/api.json').includes(K1.split('_')[2]) && /"h": ?"[0-9a-f]{64}"/.test(rd(E + '/api.json')) && (fs.statSync(E + '/api.json').mode & 0o777) === 0o600, rd(E + '/api.json'));
	await new Promise((z) => setTimeout(z, 300));
	ok('新建时推送，写着怎么删', pushes().some((x) => /已新建开放 API 密钥「Home Assistant」/.test(x) && /工具 → 开放 API/.test(x)), pushes().join('\n'));
	ok('再查看时不再给密钥', !JSON.stringify(await panel('api_get')).includes(K1));
	ok('不能同名', /同名/.test(err(await panel('api_new', { name: 'Home Assistant', sudo: SUDO }))));
	// ---- 认密钥 ----
	r = await api('GET', 'status', null);
	ok('没带密钥 401，写明放在哪', r.st === 401 && /Authorization/.test(r.j.error) && /WWW-Authenticate/.test(r.hd), r.raw);
	ok('密钥放在网址里不认', (await api('GET', 'status', null, { q: 'key=' + K1 })).st === 401);
	ok('路径后面再加东西、别的写法都不会进到面板接口', (await api('GET', '../' + TOK, K1)).st === 404 && (await api('POST', 'panel/overview', K1, { b: {} })).st === 404);
	ok('编号不存在 401', (await api('GET', 'status', 'rp_zzzzzzzz_' + 'a'.repeat(32))).st === 401);
	ok('没有 Bearer、多一截、换行：都不认', (await api('GET', 'speed', K1 + 'x')).st === 401 && (await api('GET', 'speed', K1 + '\nx')).st === 401);
	r = await api('POST', 'speed', null, { b: { key: K1 } });
	ok('不会设请求头的程序：可以放在请求内容里', r.st === 200 && r.j.ok === true, r.raw);
	r = await api('GET', '', K1);
	ok('只写 /api：列出这把密钥能用的命令，仅查看的看不到操作类', r.st === 200 && r.j.can === 'read' && r.j.commands.some((c) => c.name === 'status') && !r.j.commands.some((c) => c.name === 'pause'), r.raw);
	// ---- 看 ----
	r = await api('GET', 'status', K1);
	ok('status：型号、版本、内存、代理状态', r.st === 200 && r.j.panel === '6.7.0' && r.j.proxy.name === 'OpenClash' && r.j.proxy.running === true && r.j.proxy.mode === 'rule' && r.j.proxy.node === '香港01' && r.j.proxy.delay === 200 && r.j.uptime > 0 && r.j.mem_total > 0, r.raw);
	ok('回的是 JSON、不让缓存、没有允许跨域', /application\/json/.test(r.hd) && /no-store/.test(r.hd) && !/Access-Control/i.test(r.hd), r.hd);
	r = await api('GET', 'devices', K1);
	const D = Object.fromEntries((r.j.devices || []).map((d) => [d.mac, d]));
	ok('devices：连着 Wi-Fi 的在线', D[M(1)]?.online === true && D[M(1)].wifi === true && D[M(1)].name === 'My-Phone', JSON.stringify(D[M(1)]));
	ok('devices：邻居表还回应的在线，走了的（FAILED）不在线，没有记录的不在线', D[M(2)]?.online === true && D[M(3)]?.online === false && D[M(4)]?.online === false && r.j.online === 2, r.raw.slice(0, 900));
	r = await api('GET', 'device', K1, { q: 'device=' + encodeURIComponent('kidpad') });
	ok('device：按名字查一台，不分大小写', r.st === 200 && r.j.mac === M(2) && r.j.online === true && r.j.paused === false && r.j.limit_down === 0 && r.j.bypass === false, r.raw);
	ok('device：按 MAC（横线也行）、按 IP', (await api('GET', 'device', K1, { q: 'device=AA-BB-CC-00-00-02' })).j.name === 'KidPad' && (await api('GET', 'device', K1, { q: 'device=192.168.9.13' })).j.mac === M(3));
	r = await api('GET', 'device', K1, { q: 'device=Same' });
	ok('两台同名：不猜，让他用 MAC', r.st === 400 && /2 台设备都叫「Same」 请改用 MAC/.test(r.j.error), r.raw);
	r = await api('GET', 'device', K1, { q: 'device=Nobody' });
	ok('没有这台设备：说清楚', r.st === 400 && /没有找到设备「Nobody」/.test(r.j.error));
	fs.writeFileSync(NEI, `192.168.9.11 dev br-lan lladdr ${M(1)} STALE \n192.168.9.12 dev br-lan lladdr ${M(2)} STALE \n`); try { fs.rmSync('/tmp/cmcp_nbping'); } catch (e) {}
	r = await api('GET', 'device', K1, { q: 'device=KidPad' });
	ok('好久没动静、又没连 Wi-Fi 的：先按在线回，后台去 ping 一下', r.j.online === true && fs.existsSync('/tmp/cmcp_nbping'), r.raw);
	await new Promise((z) => setTimeout(z, 400));
	ok('只 ping 没连 Wi-Fi 的那台', rd(E + '/ping.log').trim() === '-c 1 -W 1 192.168.9.12', rd(E + '/ping.log'));
	r = await api('GET', 'proxy', K1); ok('proxy', r.st === 200 && r.j.group === '节点选择' && r.j.installed === true, r.raw);
	r = await api('GET', 'nodes', K1);
	ok('nodes：节点、延迟、当前的', r.j.group === '节点选择' && r.j.nodes.find((n) => n.name === '香港01').current === true && r.j.nodes.find((n) => n.name === '日本01').delay === 90 && r.j.nodes.find((n) => n.name === '坏的').delay === null, r.raw);
	r = await api('GET', 'subs', K1);
	ok('subs：用了多少、剩多少、几号到期', r.j.subs?.[0]?.name === '宝可梦' && r.j.subs[0].used === 3000 && r.j.subs[0].left === 7000 && r.j.subs[0].expire === 1893456000, r.raw);
	await api('GET', 'subs', K1); ok('subs：一小时内不再去问机场，也不把订阅地址给出去', C.sub === 1 && !/127\.0\.0\.1:9090\/sub/.test(r.raw), C.sub);
	r = await api('GET', 'guest', K1); ok('guest：开没开、名字，没有密码', r.st === 200 && r.j.on === false && !('key' in r.j) && !/password|密码/.test(r.raw), r.raw);
	r = await api('GET', 'traffic', K1); ok('traffic', r.st === 200 && Array.isArray(r.j.devices) && 'down' in r.j, r.raw);
	r = await api('GET', 'outages', K1); ok('outages', r.st === 200 && r.j.days === 7 && Array.isArray(r.j.list), r.raw);
	fs.writeFileSync('/tmp/cmcp_speed_proxy.json', JSON.stringify({ kind: 'proxy', down: 88.5, up: 12, ping: 60, via: '香港01', t: Math.floor(Date.now() / 1000) - 1000 }));
	r = await api('GET', 'speedtest', K1); ok('speedtest：上次的结果', r.j.running === false && r.j.proxy.down === 88.5 && r.j.direct === null && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(r.j.proxy.time), r.raw);
	// ---- 仅查看的密钥不能操作 ----
	norate();
	for (const c of ['pause', 'resume', 'limit', 'bypass', 'node', 'fastest', 'mode', 'sub_update', 'guest_set', 'led', 'speedtest_run', 'proxy_start', 'proxy_stop', 'proxy_restart', 'reboot']) {
		r = await api('POST', c, K1, { b: { device: 'KidPad', on: true, node: '日本01', mode: 'global' } });
		if (r.st !== 403 && r.st !== 429) { ok('仅查看的密钥不能 ' + c, false, r.raw); break; }
	}
	ok('仅查看的密钥：15 条操作都回 403', r.st === 403 && !C.puts.length && !C.patch.length && rd('/etc/claude-mcp/pause.json').trim() === '{}', r.raw);
	// ---- 改权限 ----
	ok('放宽权限要验证身份', /验证身份/.test(err(await panel('api_set', { id: ID1, ctl: true }))));
	r = await panel('api_new', { name: '手机', ctl: true, sudo: SUDO }); const K2 = r.result.key, ID2 = r.result.id;
	ok('新建时直接允许操作', r.result.keys.find((k) => k.id === ID2).ctl === true);
	norate();
	ok('操作类用 GET 不认（网页里放个图片链接触发不了）', (await api('GET', 'pause', K2, { q: 'device=KidPad' })).st === 405);
	r = await api('POST', 'pause', K2, { b: { device: 'KidPad', minutes: 30 } });
	let pz = JSON.parse(rd('/etc/claude-mcp/pause.json'));
	ok('pause：暂停 30 分钟', r.st === 200 && /已暂停「KidPad」上网 30 分钟/.test(r.j.msg) && Math.abs(pz[M(2)].until - Date.now() / 1000 - 1800) < 10 && /cmcp-pause apply/.test(rd(LOG)), r.raw + rd('/etc/claude-mcp/pause.json'));
	r = await api('POST', 'pause', K2, { b: { device: 'TV' } }); pz = JSON.parse(rd('/etc/claude-mcp/pause.json'));
	ok('pause：不写时间就一直暂停', r.st === 200 && r.j.until === null && pz[M(3)].until > Date.now() / 1000 + 9 * 31536000);
	ok('pause：时间不对不做', (await api('POST', 'pause', K2, { b: { device: 'TV', minutes: -5 } })).st === 400 && (await api('POST', 'pause', K2, { b: { device: 'TV', minutes: 'abc' } })).st === 400);
	r = await api('POST', 'resume', K2, { b: { device: M(3) } }); ok('resume', r.st === 200 && !JSON.parse(rd('/etc/claude-mcp/pause.json'))[M(3)], r.raw);
	r = await api('POST', 'mode', K2, { b: { mode: 'global' } }); ok('mode：切换模式', r.st === 200 && C.patch[0]?.mode === 'global' && /全局模式/.test(r.j.msg), r.raw);
	ok('mode：乱写不做', (await api('POST', 'mode', K2, { b: { mode: 'x; reboot' } })).st === 400 && C.patch.length === 1);
	r = await api('POST', 'node', K2, { b: { node: '日本01' } }); ok('node：切换节点', r.st === 200 && C.puts[0] === '日本01', r.raw);
	r = await api('POST', 'node', K2, { b: { node: '没有的' } }); ok('node：没有的节点', r.st === 400 && /没有找到节点「没有的」/.test(r.j.error) && C.puts.length === 1);
	fs.writeFileSync(E + '/autosw.json', JSON.stringify({ skip: ['台湾01'] }));
	r = await api('POST', 'fastest', K2); ok('fastest：跳过不切换名单、直连和策略组；已经最快就不动', r.st === 200 && r.j.changed === false && r.j.node === '日本01' && C.puts.length === 1, r.raw);
	fs.rmSync(E + '/autosw.json');
	r = await api('POST', 'fastest', K2); ok('fastest：换到最快的', r.j.changed === true && C.now === '台湾01', r.raw);
	r = await api('POST', 'led', K2, { b: {} }); ok('led：缺 on 说清楚', r.st === 400 && /on 应为 true 或 false/.test(r.j.error), r.raw);
	r = await api('POST', 'sub_update', K2); ok('sub_update：没装 OpenClash 的程序也不出程序错误', !/程序出错/.test(r.raw), r.raw);
	ok('请求内容不是 JSON', (await api('POST', 'pause', K2, { b: 'device=KidPad' })).st === 400 && (await api('POST', 'pause', K2, { b: '[1]' })).st === 400);
	r = await api('POST', 'pause', K2, { b: { device: { a: 1 } } }); ok('参数是对象：当没写', r.st === 400 && /缺少 device/.test(r.j.error), r.raw);
	r = await api('POST', 'pause', K2, { b: { device: "x'; touch " + E + "/pwn; '" } }); ok('设备名里带命令：不会执行', r.st === 400 && !fs.existsSync(E + '/pwn'));
	norate();
	r = await api('POST', 'nope', K2); ok('没有的命令 404', r.st === 404 && /没有这个命令 nope/.test(r.j.error));
	r = await api('POST', 'run_command', K2, { b: { command: 'id' } }); ok('AI 的工具名在这里不能用', r.st === 404);
	r = await api('POST', 'toString', K2); ok('怪名字不出程序错误', r.st === 404 && !/程序出错/.test(r.raw), r.raw);
	// ---- 每次要在手机上允许 ----
	const n0 = pushes().length;
	r = await api('POST', 'proxy_restart', K2);
	ok('重启代理：先不做，推到手机，回 202', r.st === 202 && r.j.wait === true && /已发送到手机/.test(r.j.msg), r.raw);
	await new Promise((z) => setTimeout(z, 300));
	ok('推送写着哪个程序、要做什么', pushes().length === n0 + 1 && /「手机」请求重启代理/.test(pushes().at(-1)) && /全家断网/.test(pushes().at(-1)), pushes().at(-1));
	r = await api('POST', 'proxy_restart', K2); ok('同一件事再叫：不重复推送', r.st === 202 && /正在等待/.test(r.j.msg) && pushes().length === n0 + 1);
	let L = (await panel('ai_asks')).result;
	const A1 = L.list.find((x) => x.k === 'api' && x.st === 'wait');
	ok('面板的确认卡：来源、标题、后果；让面板定时来问', A1 && A1.from === '手机' && A1.title === '重启代理' && /全家断网/.test(A1.detail) && L.api === true, JSON.stringify(L));
	ok('whoami 告诉面板有能操作的密钥', (await panel('whoami')).result.api === true);
	const oc0 = rd(CFG + '/openclash');
	r = await panel('ai_answer', { id: A1.id, ok: true, all: true, always: true });
	ok('点允许：马上执行，不受「始终允许」影响', r.result?.st === 'done' && /正在重启/.test(r.result.msg || '') && !/ai_mode|ai_allow/.test(rd(E + '/config.json')), JSON.stringify(r));
	r = await panel('ai_answer', { id: A1.id, ok: true }); ok('一次允许只执行一次', /已处理/.test(err(r)), JSON.stringify(r));
	r = await api('POST', 'reboot', K2); L = (await panel('ai_asks')).result;
	const A2 = L.list.find((x) => x.k === 'api' && x.st === 'wait'); await panel('ai_answer', { id: A2.id, ok: false });
	ok('点拒绝：不执行，记下来', (await panel('ai_asks')).result.list.find((x) => x.id === A2.id).st === 'no' && (await panel('api_get')).result.log.some((x) => /拒绝了 重启路由器/.test(x.m)));
	r = await api('POST', 'reboot', K2); ok('刚拒绝过：10 分钟内不再推送', r.st === 403 && /10 分钟后/.test(r.j.error), r.raw);
	await api('POST', 'proxy_stop', K2); const A3 = (await panel('ai_asks')).result.list.find((x) => x.k === 'api' && x.st === 'wait');
	await panel('api_set', { id: ID2, ctl: false });
	r = await panel('ai_answer', { id: A3.id, ok: true }); ok('等的时候改成仅查看：点了允许也不做', /未执行/.test(err(r)), JSON.stringify(r));
	ok('改成仅查看不用验证身份，马上生效', (await api('POST', 'pause', K2, { b: { device: 'TV' } })).st === 403);
	await panel('api_set', { id: ID2, ctl: true, sudo: SUDO });
	// ---- 仅在家 ----
	norate();
	ok('默认：在外面（从隧道来的）也能用', (await api('GET', 'speed', K2, { from: OUT })).st === 200);
	r = await panel('api_set', { id: ID2, lan: true }); ok('改成仅在家：不用验证身份', r.result?.keys.find((k) => k.id === ID2).lan === true);
	r = await api('GET', 'speed', K2, { from: OUT }); ok('仅在家：在外面 403', r.st === 403 && /仅限在家使用/.test(r.j.error), r.raw);
	ok('仅在家：外网地址 403，家里 200', (await api('GET', 'speed', K2, { from: '8.8.8.8' })).st === 403 && (await api('GET', 'speed', K2, { from: '::ffff:192.168.9.12' })).st === 200);
	ok('改回在外面也能用：要验证身份', /验证身份/.test(err(await panel('api_set', { id: ID2, lan: false }))));
	await panel('api_set', { id: ID2, lan: false, sudo: SUDO });
	// ---- 记录 ----
	L = (await panel('api_get')).result;
	ok('操作记录：写着哪把密钥、做了什么；看的不记', L.log.some((x) => x.n === '手机' && /已暂停「KidPad」上网 30 分钟/.test(x.m)) && L.log.some((x) => /已切换到「日本01」/.test(x.m)) && !L.log.some((x) => /查看/.test(x.m)), JSON.stringify(L.log.slice(0, 5)));
	ok('记下最近使用时间', L.keys.find((k) => k.id === ID1).seen > 0 && fs.existsSync(E + '/api_log.json'));
	// ---- 次数 ----
	norate(); const m0 = Math.floor(Date.now() / 60000);
	fs.writeFileSync('/tmp/cmcp_api_rate.json', JSON.stringify({ m: m0, n: { [ID2]: [50, 20] } }));
	r = await api('POST', 'resume', K2, { b: { device: 'TV' } }); const same = Math.floor(Date.now() / 60000) === m0;
	ok('操作一分钟超过 20 次：429，写明多久再来', !same || (r.st === 429 && /1 分钟后重试/.test(r.j.error) && /Retry-After: 60/.test(r.hd)), r.raw);
	ok('这时照样能看', (await api('GET', 'speed', K2)).st === 200);
	norate();
	const bad = K1.slice(0, 12) + 'b'.repeat(32); let last;
	for (let i = 0; i < 10; i++) last = await api('GET', 'speed', bad);
	ok('编号对、密钥错：401', last.st === 401);
	last = await api('GET', 'speed', bad); ok('错 10 次：停 15 分钟', last.st === 429 && /15 分钟后重试/.test(last.j.error), last.raw);
	ok('停的时候对的也不给进（同一个来源），别的来源不受影响', (await api('GET', 'speed', K1)).st === 429 && (await api('GET', 'speed', K1, { from: '192.168.9.50' })).st === 200);
	await new Promise((z) => setTimeout(z, 300));
	ok('输错太多会推送一次', pushes().filter((x) => /连续输错/.test(x)).length === 1);
	// ---- 托管到期、换主账号 ----
	fs.writeFileSync(E + '/hub.conf', 'HUB=http://127.0.0.1:1\nSUB=abc\nRKEY=def\n');
	fs.writeFileSync('/tmp/cmcp_svc.json', JSON.stringify({ off: true, why: 'exp' }));
	r = await api('GET', 'speed', K2); ok('托管到期：不能用', r.st === 403 && /已到期/.test(r.j.error), r.raw);
	fs.rmSync('/tmp/cmcp_svc.json');
	const J = JSON.parse(rd(E + '/api.json')); J[ID2].uid = 'olduser'; fs.writeFileSync(E + '/api.json', JSON.stringify(J));
	fs.writeFileSync('/tmp/cmcp_fam.json', JSON.stringify({ ok: true, owner: 'newowner', subs: {} }));
	r = await api('GET', 'speed', K2); ok('换了主账号：以前的主账号建的密钥不认', r.st === 401 && /更换主账号/.test(r.j.error), r.raw);
	fs.writeFileSync('/tmp/cmcp_fam.json', JSON.stringify({ ok: true, owner: 'olduser', subs: {}, kick: { olduser: Date.now() + 5000 } }));
	r = await api('GET', 'speed', K2); ok('官网「退出所有设备」：之前建的密钥不认', r.st === 401 && /退出所有设备/.test(r.j.error), r.raw);
	fs.writeFileSync('/tmp/cmcp_fam.json', JSON.stringify({ ok: true, owner: 'olduser', subs: {}, kick: { olduser: Date.now() - 86400e3 } }));
	ok('退出以后新建的照常用', (await api('GET', 'speed', K2)).st === 200);
	fs.rmSync('/tmp/cmcp_fam.json'); fs.rmSync(E + '/hub.conf');
	// ---- 纯面板版也能用 ----
	conf({ ai: false }); ok('纯面板版也能用', (await api('GET', 'speed', K2)).st === 200); conf({});
	// ---- 没装代理插件、PassWall ----
	PXJ({ active: '', list: [] }); try { fs.rmSync('/tmp/cmcp_px.json'); } catch (e) {}
	r = await api('GET', 'status', K2); ok('没装代理插件：status 照样回', r.st === 200 && r.j.proxy.installed === false, r.raw);
	r = await api('POST', 'fastest', K2); ok('没装代理插件：切节点说清楚', r.st === 400 && /未安装代理插件/.test(r.j.error), r.raw);
	r = await api('GET', 'subs', K2); ok('没装代理插件：订阅不报错', r.st === 200, r.raw);
	fs.writeFileSync(CFG + '/passwall', "config global\n\toption enabled '1'\n\toption tcp_node 'n1'\n\nconfig nodes 'n1'\n\toption remarks 'JP 1'\n\toption type 'Xray'\n\nconfig nodes 'n2'\n\toption remarks 'US 1'\n\toption type 'Xray'\n");
	PXJ({ active: 'passwall', list: [{ id: 'passwall', name: 'PassWall', kind: 'other', enabled: true, running: true }] }); try { fs.rmSync('/tmp/cmcp_px.json'); } catch (e) {}
	r = await api('GET', 'proxy', K2); ok('PassWall：当前节点', r.j.name === 'PassWall' && r.j.mode === null && !/程序出错/.test(r.raw), r.raw);
	r = await api('POST', 'mode', K2, { b: { mode: 'rule' } }); ok('PassWall：不支持切换模式', r.st === 400 && /不支持切换模式/.test(r.j.error), r.raw);
	r = await api('GET', 'nodes', K2); ok('PassWall：节点列表', r.j.nodes?.some((n) => n.name === 'US 1'), r.raw);
	PXJ(OCJ);
	// ---- 不该给的东西 ----
	norate(); let all = '';
	for (const c of ['status', 'speed', 'devices', 'traffic', 'outages', 'proxy', 'nodes', 'subs', 'guest', 'speedtest']) all += (await api('GET', c, K2)).raw;
	ok('所有查看类的结果里没有 Wi-Fi 密码、登录密钥、AI 地址、哈希', !all.includes('SecretPw123') && !all.includes(TOK) && !all.includes(CKEY) && !all.includes(J[ID2].h));
	ok('没有出过程序错误', !/程序出错/.test(all) && !fs.existsSync(E + '/pe.json'), rd(E + '/pe.json'));
	// ---- 已登录的设备、删除 ----
	L = (await panel('device_list', { sudo: SUDO })).result;
	ok('「已登录的设备」里列出来', L.list.some((x) => x.id === 'a:' + ID1 && x.name === '开放 API（Home Assistant）' && x.kind === 'api'), JSON.stringify(L));
	await panel('device_remove', { id: 'a:' + ID1, sudo: SUDO }); ok('从那里移除：密钥马上失效', (await api('GET', 'speed', K1, { from: '192.168.9.50' })).st === 401);
	r = await panel('api_del', { id: ID2 }); ok('全删完：又变回 404', r.result?.keys.length === 0 && (await api('GET', 'speed', K2)).st === 404);
	await panel('api_new', { name: 'x', sudo: SUDO }); await panel('device_remove', { all_others: true, sudo: SUDO });
	ok('「退出其他设备」：密钥一起删', (await panel('api_get')).result.keys.length === 0);
	for (let i = 0; i < 10; i++) await panel('api_new', { name: 'k' + i, sudo: SUDO });
	ok('最多 10 把', /最多 10 把/.test(err(await panel('api_new', { name: 'k10', sudo: SUDO }))));
	// ---- AI 连接器碰不到 ----
	const ai = async (name, args) => (await run({ PATH_INFO: '/' + CKEY, REQUEST_METHOD: 'POST', CMCP_AI_WAIT: '1' }, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }))).j;
	r = await ai('run_command', { command: 'cat ' + E + '/api.json' }); ok('AI 看这个文件要确认（算密钥文件）', r.result?.isError && !/"h"/.test(JSON.stringify(r)), JSON.stringify(r).slice(0, 300));
} catch (e) { ok('测试自己出错 ' + e.stack, false); }
srv.close();
wipe(); for (const f of KEEPF) if (SAVE[f] != null) fs.writeFileSync(f, SAVE[f]); else try { fs.rmSync(f); } catch (e) {}
fs.rmSync(E, { recursive: true, force: true });
const badl = results.filter((x) => !x[1]);
for (const [n, , note] of badl) console.log('✗ ' + n + '\n   ' + String(note ?? '').slice(0, 700));
console.log(`开放 API：${results.length - badl.length}/${results.length} 通过`);
process.exit(badl.length ? 1 : 0);
