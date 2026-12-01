// 完整原版后台、原版页面在家里局域网入口（http://路由器地址:906，不是 HTTPS）上能不能登录（用户 12/01 20:52 转来的反馈：
// ImmortalWrt 25.12 从 906 打开面板，完整原版后台输对密码又回到登录页）。真浏览器：Secure 的 Cookie 在 http 网址上存不下来。
// 用真的门禁脚本 luci-gate + cmcp-lfull，假的 ubus（rpcd 会话）和假的 LuCI（没登录给登录页，登录了显示「已登录」）。
// 网址用 router.lan（浏览器只把 localhost / 127.0.0.1 当安全来源，所以不能用它们）；另起一份当隧道那条（127.0.0.1:18765 + X-Forwarded-Proto: https）看 Cookie 还带 Secure。
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_lfull_http_ui.mjs
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
import { createRequire } from 'module';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const { chromium } = createRequire(import.meta.url)('playwright');
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const mk = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const E = mk('lfh-'), BIN = mk('lfhbin-'), G = mk('lfhgate-');
const STATE = E + '/lfull.json', SIDF = E + '/sids', NOTES = E + '/notes';
fs.mkdirSync(E + '/sess');
const ROOTPW = 'Str0ng-Router!Pass';
fs.writeFileSync(E + '/rootpw', ROOTPW);
// 假 ubus（跟 test_cgi_lfull 一样）
fs.writeFileSync(BIN + '/ubus', `#!/usr/bin/env node
const fs = require('fs'), a = process.argv.slice(2), D = ${JSON.stringify(E)};
if (a[0] !== 'call' || a[1] !== 'session') process.exit(1);
const p = JSON.parse(a[3] || '{}'), f = (s) => D + '/sess/' + s;
if (a[2] === 'login') { if (p.password !== fs.readFileSync(D + '/rootpw', 'utf8') && !(p.username === 'cmcp' && p.password === 'luci-pass-xxxxxxxxxxxxxxxxxxxxxxx')) process.exit(6); const s = require('crypto').randomBytes(16).toString('hex'); fs.writeFileSync(f(s), JSON.stringify({ values: {} })); console.log(JSON.stringify({ ubus_rpc_session: s, timeout: p.timeout })); process.exit(0); }
if (a[2] === 'get') { if (!fs.existsSync(f(p.ubus_rpc_session))) process.exit(4); const o = JSON.parse(fs.readFileSync(f(p.ubus_rpc_session))); console.log(JSON.stringify({ ubus_rpc_session: p.ubus_rpc_session, values: o.values })); process.exit(0); }
if (a[2] === 'set') { const o = JSON.parse(fs.readFileSync(f(p.ubus_rpc_session))); Object.assign(o.values, p.values); fs.writeFileSync(f(p.ubus_rpc_session), JSON.stringify(o)); process.exit(0); }
if (a[2] === 'destroy') { try { fs.rmSync(f(p.ubus_rpc_session)); } catch (e) {} process.exit(0); }
`, { mode: 0o755 });
fs.writeFileSync(BIN + '/jsonfilter', '#!/bin/sh\nsed -n \'s/.*"ubus_rpc_session":"\\([0-9a-f]*\\)".*/\\1/p\'\n', { mode: 0o755 });
fs.writeFileSync(BIN + '/notify', `#!/bin/sh\necho "$1|$3|$4" >> ${NOTES}\n`, { mode: 0o755 });
fs.writeFileSync(E + '/luci_key', 'k'.repeat(32));
fs.writeFileSync(E + '/luci_pass', 'luci-pass-xxxxxxxxxxxxxxxxxxxxxxx');
// 假 LuCI：HTTPS=on 时认 sysauth_https，不然认 sysauth_http（跟 25.12 的 LuCI 一样）；会话在才算登录了，不然给登录页
fs.writeFileSync(G + '/real-luci', `#!/bin/sh
n=sysauth_http; [ "$HTTPS" = on ] && n=sysauth_https
sid=$(printf '; %s;' "$HTTP_COOKIE" | sed -n "s/.*; *$n=\\([0-9a-f]*\\);.*/\\1/p")
body=$(cat)
if [ -n "$sid" ] && [ -f ${E}/sess/$sid ]; then printf 'Status: 200 OK\\r\\nContent-Type: text/html\\r\\n\\r\\n<title>LuCI</title><h1 id="in">已登录 %s</h1>' "$sid"; exit 0; fi
err=''; [ -n "$body" ] && err='<p id="bad">无效的用户名或密码！请重试。</p>'
printf 'Status: 200 OK\\r\\nContent-Type: text/html; charset=utf-8\\r\\n\\r\\n<title>LuCI</title>%s<form method="post"><input name="luci_username" value="root"><input name="luci_password" type="password" id="pw"><button id="go">登录</button></form>' "$err"
`, { mode: 0o755 });
fs.writeFileSync(G + '/lfull', `#!/bin/sh\nexec sh -c "${UC.replace(/"/g, '\\"')} ${path.resolve('../src/bin/cmcp-lfull')} \\"\\$@\\"" -- "$@"\n`, { mode: 0o755 });
const gsrc = fs.readFileSync(path.resolve('../src/etc/luci-gate'), 'utf8').replaceAll('/etc/claude-mcp/', E + '/').replaceAll('/www/cgi-bin/luci', G + '/real-luci').replaceAll('/tmp/cmcp_luci_sid', SIDF);
fs.mkdirSync(G + '/d'); fs.writeFileSync(G + '/d/luci', gsrc, { mode: 0o755 });
// 入口票：直接写进状态文件（发票的那段由 test_cgi_lfull 测）
const TK = 'a'.repeat(32);
const resetState = () => fs.writeFileSync(STATE, JSON.stringify({ t: { [TK]: { dev: 'd1', name: '我的电脑', exp: Math.floor(Date.now() / 1000) + 3600 } }, fail: { n: 0, until: 0 }, act: {} }));
resetState();

// 两个「uhttpd」：家里入口（SERVER_ADDR=局域网地址）和隧道那个（SERVER_ADDR=127.0.0.1，cloudflared 带 X-Forwarded-Proto: https）
const mkServer = (saddr, sport) => http.createServer(async (req, res) => {
	const chunks = []; for await (const c of req) chunks.push(c);
	const body = Buffer.concat(chunks), u = new URL(req.url, 'http://x');
	if (!u.pathname.startsWith('/cgi-bin/luci')) { res.writeHead(404); return res.end(); }
	const env = { ...process.env, PATH: BIN + ':' + process.env.PATH, HTTP_COOKIE: req.headers.cookie || '', REQUEST_METHOD: req.method, REQUEST_URI: req.url, PATH_INFO: u.pathname.replace('/cgi-bin/luci', ''), QUERY_STRING: u.search.slice(1), CONTENT_LENGTH: String(body.length), CONTENT_TYPE: req.headers['content-type'] || '', SERVER_ADDR: saddr, SERVER_PORT: String(sport), REMOTE_ADDR: '192.168.22.100', CMCP_LFULL: G + '/lfull', CMCP_LF_STATE: STATE, CMCP_LF_SID: SIDF, CMCP_NOTIFY: BIN + '/notify' };
	if (req.headers['x-forwarded-proto']) env.HTTP_X_FORWARDED_PROTO = req.headers['x-forwarded-proto'];
	const out = await new Promise((z) => { const p = spawn('sh', [G + '/d/luci'], { env }); const o = []; p.stdout.on('data', (d) => o.push(d)); p.on('close', () => z(Buffer.concat(o))); p.stdin.end(body); });
	const i = out.indexOf('\r\n\r\n'), head = out.slice(0, i < 0 ? 0 : i).toString(), rest = i < 0 ? out : out.slice(i + 4);
	let status = 200; const hs = {}, cks = [];
	for (const l of head.split('\r\n')) { const m = /^([^:]+):\s*(.*)$/.exec(l); if (!m) continue; const k = m[1].toLowerCase(); if (k === 'status') status = +m[2].split(' ')[0]; else if (k === 'set-cookie') cks.push(m[2]); else hs[k] = m[2]; }
	if (cks.length) hs['set-cookie'] = cks;
	res.writeHead(status, hs); res.end(rest);
});
const LAN = mkServer('192.168.22.1', 906), TUN = mkServer('127.0.0.1', 18765);
await new Promise((z) => LAN.listen(8906, z));
await new Promise((z) => TUN.listen(8907, z));
// 云端环境有代理（环境变量）：浏览器别走代理，router.lan 直接指到本机
const benv = { ...process.env }; for (const k of ['HTTPS_PROXY', 'https_proxy', 'HTTP_PROXY', 'http_proxy', 'ALL_PROXY', 'all_proxy']) delete benv[k];
const browser = await chromium.launch({ env: benv, args: ['--host-resolver-rules=MAP router.lan 127.0.0.1', '--no-proxy-server'] });
const ctxFor = async (base, extraCk) => {
	const c = await browser.newContext();
	const cookies = [{ name: 'cmcp_l', value: 'k'.repeat(32), url: base + '/cgi-bin/' }];
	if (extraCk) cookies.push({ name: 'cmcp_f', value: TK, url: base + '/cgi-bin/' });
	await c.addCookies(cookies);
	return c;
};
const BASE = 'http://router.lan:8906';

// 1. 完整原版后台（带入口票），家里入口 http：输对密码要进得去
{
	resetState();
	const c = await ctxFor(BASE, true), p = await c.newPage();
	await p.goto(BASE + '/cgi-bin/luci/');
	ok('家里入口：完整原版后台先给 LuCI 的登录页', await p.locator('#pw').count() === 1);
	await p.fill('#pw', ROOTPW); await Promise.all([p.waitForLoadState('load'), p.click('#go')]); await p.waitForTimeout(300);
	const inn = await p.locator('#in').count();
	const ck = (await c.cookies(BASE + '/cgi-bin/luci/')).find((x) => x.name === 'sysauth_https' || x.name === 'sysauth_http');
	ok('家里入口：输对路由器密码就进去了，不再回到登录页（12/01 反馈）', inn === 1, await p.content().then((h) => h.slice(0, 200)));
	ok('家里入口：会话 Cookie 存下了，HttpOnly、只在 /cgi-bin/luci/', !!ck && ck.httpOnly && ck.path === '/cgi-bin/luci/', JSON.stringify(ck));
	ok('家里入口：http 上发的会话 Cookie 不带 Secure（带了浏览器存不下）', !!ck && ck.secure === false, JSON.stringify(ck));
	await p.goto(BASE + '/cgi-bin/luci/admin/status/overview');
	ok('家里入口：换一页还是登录着', await p.locator('#in').count() === 1);
	await c.close();
}
// 2. 密码错：还是 LuCI 自己说密码不对
{
	resetState();
	const c = await ctxFor(BASE, true), p = await c.newPage();
	await p.goto(BASE + '/cgi-bin/luci/');
	await p.fill('#pw', 'wrong-pass'); await Promise.all([p.waitForLoadState('load'), p.click('#go')]);
	ok('家里入口：密码错显示「无效的用户名或密码」，没登录', await p.locator('#bad').count() === 1 && await p.locator('#in').count() === 0);
	await c.close();
}
// 3. 面板「原版页面」（只有门禁钥匙，自动登录），家里入口：不能一直跳转
{
	const c = await ctxFor(BASE, false), p = await c.newPage();
	let err = '';
	try { await p.goto(BASE + '/cgi-bin/luci/admin/status/overview'); } catch (e) { err = e.message; }
	ok('家里入口：原版页面自动登录能打开（不会一直跳转）', !err && await p.locator('#in').count() === 1, err.slice(0, 200));
	const ck = (await c.cookies(BASE + '/cgi-bin/luci/')).find((x) => x.name === 'sysauth_https');
	ok('家里入口：原版页面的会话 Cookie 不带 Secure', !!ck && ck.secure === false, JSON.stringify(ck));
	await c.close();
}
// 4. 隧道那条（cloudflared 进来的，HTTPS）：会话 Cookie 照旧带 Secure（直接看门禁的输出，浏览器这边是 http 测不了）
{
	resetState();
	const post = (uri, body, ck) => new Promise((z) => {
		const r = http.request({ host: '127.0.0.1', port: 8907, path: uri, method: 'POST', headers: { cookie: ck, 'content-type': 'application/x-www-form-urlencoded', 'x-forwarded-proto': 'https', 'content-length': Buffer.byteLength(body) } }, (s) => { s.resume(); s.on('end', () => z(s)); });
		r.end(body);
	});
	const s = await post('/cgi-bin/luci/', 'luci_username=root&luci_password=' + encodeURIComponent(ROOTPW), 'cmcp_l=' + 'k'.repeat(32) + '; cmcp_f=' + TK);
	const sc = [].concat(s.headers['set-cookie'] || []);
	ok('隧道那条：登录成功的会话 Cookie 照旧带 Secure', s.statusCode === 302 && sc.length >= 2 && sc.every((x) => /;\s*secure/i.test(x)), JSON.stringify(sc));
	const g = await new Promise((z) => http.get({ host: '127.0.0.1', port: 8907, path: '/cgi-bin/luci/admin/status/overview', headers: { cookie: 'cmcp_l=' + 'k'.repeat(32), 'x-forwarded-proto': 'https' } }, (r) => { r.resume(); r.on('end', () => z(r)); }));
	const gc = [].concat(g.headers['set-cookie'] || []);
	ok('隧道那条：原版页面自动登录的 Cookie 照旧带 Secure', g.statusCode === 302 && gc.length >= 2 && gc.every((x) => /;\s*secure/i.test(x)), JSON.stringify(gc));
}
await browser.close(); LAN.close(); TUN.close();
for (const d of [E, BIN, G]) fs.rmSync(d, { recursive: true, force: true });
let pass = 0; for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n    ' + note)); if (c) pass++; }
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
