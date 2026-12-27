// 测试用的官网和路由器：官网是真的 cloud 代码（临时副本里让它认电脑版，7.1.1 发完再改正式的），路由器是 tests/panel 的假路由器。
// node server.mjs <仓库> <证书 pfx>；控制：https://hub.test/__t?down=1（路由器断线）|522|off
import fs from 'fs'; import crypto from 'crypto'; import os from 'os'; import path from 'path'; import https from 'https'; import http from 'http'; import { createRequire } from 'module'; import { pathToFileURL } from 'url';
const [repo, pfx] = process.argv.slice(2), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
fs.cpSync(path.join(repo, 'cloud'), path.join(tmp, 'cloud'), { recursive: true, filter: (f) => !/node_modules|[\\/]admin[\\/]/.test(f) });
const ed = (f, L) => { const p = path.join(tmp, 'cloud', f); let s = fs.readFileSync(p, 'utf8'); for (const [a, b] of L) { if (!s.includes(a)) throw new Error(f + ' 里找不到 ' + a); s = s.split(a).join(b); } fs.writeFileSync(p, s); };
{ // 账号页改了一处脚本：页面自带的脚本校验（CSP）跟着重新算
	const p = path.join(tmp, 'cloud/site.js'); let s = fs.readFileSync(p, 'utf8'); const line = s.split('\n').find((l) => l.startsWith('export const APP = ')), h0 = JSON.parse(line.slice(19).replace(/;?\s*$/, '')), h1 = h0.replace('APP6 = /RouterPanelApp', 'APP6 = /RouterPanel(?:App|PC)'); if (h0 === h1) throw new Error('账号页里找不到 APP6');
	const H = (h) => [...h.matchAll(/<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi)].filter((m) => !/\ssrc\s*=/i.test(m[1] || '')).map((m) => crypto.createHash('sha256').update(m[2]).digest('base64')), a = H(h0), b = H(h1);
	s = s.replace(line, () => 'export const APP = ' + JSON.stringify(h1) + ';'); a.forEach((x, i) => { if (x !== b[i]) { if (!s.includes(x)) throw new Error('找不到脚本校验'); s = s.split(x).join(b[i]); } }); fs.writeFileSync(p, s);
} ed('appauth.js', [['/RouterPanelApp\\/(', '/RouterPanel(?:App|PC)\\/(']]); ed('hub.js', [["/RouterPanelApp/.test(ua) ? '路由器面板 App'", "/RouterPanelPC/.test(ua) ? 'OpenWrt AI Panel' : /RouterPanelApp/.test(ua) ? '路由器面板 App'"]]);
const { load, memStorage } = await import(pathToFileURL(path.join(tmp, 'cloud/test/load.mjs')).href), mod = await load();
globalThis.fetch = async () => new Response('{}');
const env = { BASE_DOMAIN: 'hub.test', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (C) => { const o = new Map(); return { idFromName: (n) => n, get(id) { if (!o.has(id)) o.set(id, new C({ storage: memStorage() }, env)); return o.get(id); } }; }; env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const S = { net: 'video', fast: true }, T = { down: 0, log: [], pc: null }, require = createRequire(import.meta.url);
await require('./router.cjs')(repo, 8461, S);
const D = (n, m, s) => ({ sub: s, name: n, host: s + '.hub.test', role: 'main', ed: 'ai', model: m, ver: '7.2.0', last: Date.now() - 3e4, bound: Date.now() - 9e8 });
http.createServer((q, s) => { T.log.push('http ' + q.headers.host + ' ' + q.url); s.end('x'); }).listen(80, '127.0.0.1').on('error', () => {});
https.createServer({ pfx: fs.readFileSync(pfx), passphrase: 'test' }, async (q, s) => {
	const ch = []; for await (const c of q) ch.push(c); const body = Buffer.concat(ch), host = String(q.headers.host || '').split(':')[0], J = (o, st = 200) => { s.writeHead(st, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); s.end(JSON.stringify(o)); };
	if (q.url.startsWith('/__t')) { const p = new URL(q.url, 'https://x').searchParams; for (const [k, v] of p) if (k !== 'log') T[k] = v; if (p.has('log')) { const l = T.log; T.log = []; return J(l); } return J({ ok: 1 }); }
	T.log.push(host + ' ' + q.url.replace(/#.*/, '') + (/RouterPanelPC\/[\d.]+/.exec(q.headers['user-agent'] || '') ? ' PC' : ''));
	if (host === 'evil.test') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<h1>evil</h1>'); }
	if (host !== 'hub.test') { // 路由器
		if (T.down === '1') return q.socket.destroy(); if (T.down === '522') { s.writeHead(522, { 'content-type': 'text/html' }); return s.end('error code: 522'); }
		if (q.url.startsWith('/ui/')) { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return s.end('<title>控制面板</title><h1>远程页面</h1>'); }
		const r = http.request({ host: '127.0.0.1', port: 8461, path: q.url, method: q.method, headers: q.headers }, (x) => { s.writeHead(x.statusCode, x.headers); x.pipe(s); }); r.on('error', () => s.destroy()); return r.end(body);
	}
	if (q.url === '/api/pc/version') return T.pc === 'off' ? q.socket.destroy() : T.pc ? J(JSON.parse(fs.readFileSync(T.pc, 'utf8'))) : J({ ok: false }, 404);
	if (q.url.startsWith('/__dl/')) { const f = path.resolve('upd/pc-setup.exe'); s.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="OpenWrt-AI-Panel-Setup.exe"', 'content-length': fs.statSync(f).size }); return fs.createReadStream(f).pipe(s); }
	if (q.url.startsWith('/app/pc-setup.exe')) { const f = path.join(path.dirname(T.pc || '.'), 'pc-setup.exe'); if (!fs.existsSync(f)) return J({}, 404); s.writeHead(200, { 'content-length': fs.statSync(f).size }); return fs.createReadStream(f).pipe(s); }
	if (q.url === '/api/account/fam/open') return J({ ok: true, url: 'https://' + JSON.parse(body).sub + '.hub.test/panel/#login=testtoken1234567890' });
	const h0 = { ...q.headers }; delete h0.connection; const r = await mod.default.fetch(new Request('https://hub.test' + q.url, { method: q.method, headers: h0, body: ['GET', 'HEAD'].includes(q.method) ? undefined : body }), env);
	const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; }); const sc = r.headers.getSetCookie(); if (sc.length) h['set-cookie'] = sc; let out = Buffer.from(await r.arrayBuffer());
	if (q.url === '/api/account/me' && r.status === 200) { const j = JSON.parse(out); if (j.ok) { j.name = '林小月'; j.devs = [D('家里', 'Xiaomi AX3000T', 'k7m3p9xa'), D('公司', 'Redmi AX6000', 'w4t8n2hc')]; out = Buffer.from(JSON.stringify(j)); delete h['content-length']; } }
	s.writeHead(r.status, h); s.end(out);
}).listen(443, '127.0.0.1', () => console.log('ready'));
