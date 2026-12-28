// 测试用的官网和路由器：官网是真的 cloud 代码，路由器是 tests/panel 的假路由器。
// node server.mjs <仓库> <证书 pfx>；控制：https://hub.test/__t?down=1（路由器断线）|522|off
import fs from 'fs'; import crypto from 'crypto'; import os from 'os'; import path from 'path'; import https from 'https'; import http from 'http'; import { createRequire } from 'module'; import { pathToFileURL } from 'url';
const [repo, pfx] = process.argv.slice(2), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-'));
fs.cpSync(path.join(repo, 'cloud'), path.join(tmp, 'cloud'), { recursive: true, filter: (f) => !/node_modules|[\\/]admin[\\/]/.test(f) });
{ const p = path.join(tmp, 'cloud/golive.js'), g = fs.readFileSync(p, 'utf8'), n = g.replace(/2027-01-01T00/, '2026-01-01T00'); if (n === g) throw new Error('golive.js 里找不到时间'); fs.writeFileSync(p, n); } // 照公开以后的样子测
const { load, memStorage } = await import(pathToFileURL(path.join(tmp, 'cloud/test/load.mjs')).href), mod = await load();
globalThis.fetch = async () => new Response('{}');
const env = { BASE_DOMAIN: 'hub.test', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (C) => { const o = new Map(); return { idFromName: (n) => n, get(id) { if (!o.has(id)) o.set(id, new C({ storage: memStorage() }, env)); return o.get(id); } }; }; env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const S = { net: 'video', fast: true }, T = { down: 0, log: [], pc: null }, require = createRequire(import.meta.url);
// 在家直接连、托盘网速要的几个接口（真路由器在 36-lan.uc、47-widget.uc）；家里那边另开一个 906 端口
const LKEY = 'k'.repeat(32), sha = (t) => crypto.createHash('sha256').update(t).digest('hex'), LIP = Object.values(os.networkInterfaces()).flat().find((x) => x.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address))?.address, WK = 'abcd1234.' + 'w'.repeat(32);
S.api = (m, p) => m === 'lan_pass' ? { ip: LIP, port: 906, lp: 'l'.repeat(32), chk: sha(LKEY + ':' + p.n), exp: Date.now() + 36e5 } : m === 'widget_new' ? (T.log.push('widget_new'), { k: WK, name: 'OpenWrt' }) : m === 'widget' ? (() => { T.log.push('widget'); if (T.wgone === '1' || p.k !== WK) throw new Error('小组件已失效 请在 App 中重新添加'); return { rx: 1062500, tx: 56875, n: 9, name: 'OpenWrt', t: 1 }; })() : undefined;
await require('./router.cjs')(repo, 8461, S);
http.createServer(async (q, s) => { const ch = []; for await (const c of q) ch.push(c); const b = Buffer.concat(ch).toString(); let y = null; try { y = JSON.parse(b); } catch (e) {} T.log.push('lan ' + q.url + ' ' + (Array.isArray(y) ? y : [y]).map((x) => x && x.method).join('+') + (/RouterPanelPC\//.test(q.headers['user-agent'] || '') ? ' PC' : ''));
	if (T.landown === '1') return q.socket.destroy(); s.setHeader('content-type', 'application/json'); if (q.url === '/cgi-bin/mcp/lan') return s.end(JSON.stringify({ jsonrpc: '2.0', id: y.id, result: { chk: sha((T.fake === '1' ? 'x' : LKEY) + ':' + y.params.n) } }));
	const r = http.request({ host: '127.0.0.1', port: 8461, path: q.url, method: 'POST', headers: { 'content-type': 'application/json' } }, async (x) => { const o = []; for await (const c of x) o.push(c); s.writeHead(x.statusCode, { 'content-type': 'application/json' }); s.end(Buffer.concat(o).toString()); }); r.on('error', () => s.end('')); r.end(b); }).listen(906, '0.0.0.0').on('error', (e) => console.log('906', e.message));
const D = (n, m, s) => ({ sub: s, name: n, host: s + '.hub.test', role: 'main', ed: 'ai', model: m, ver: '7.1.1', last: Date.now() - 3e4, bound: Date.now() - 9e8 });
http.createServer((q, s) => { T.log.push('http ' + q.headers.host + ' ' + q.url); s.end('x'); }).listen(80, '127.0.0.1').on('error', () => {});
https.createServer({ pfx: fs.readFileSync(pfx), passphrase: 'test' }, async (q, s) => {
	const ch = []; for await (const c of q) ch.push(c); const body = Buffer.concat(ch), host = String(q.headers.host || '').split(':')[0].replace('yrlove520.com', 'hub.test'), J = (o, st = 200) => { s.writeHead(st, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); s.end(JSON.stringify(o)); };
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
	const h0 = { ...q.headers }; delete h0.connection; for (const k of ['host', 'origin', 'referer']) if (h0[k]) h0[k] = h0[k].replace('yrlove520.com', 'hub.test'); const r = await mod.default.fetch(new Request('https://hub.test' + q.url, { method: q.method, headers: h0, body: ['GET', 'HEAD'].includes(q.method) ? undefined : body }), env);
	const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; }); const sc = r.headers.getSetCookie(); if (sc.length) h['set-cookie'] = sc; let out = Buffer.from(await r.arrayBuffer());
	if (q.url === '/api/account/me' && r.status === 200) { const j = JSON.parse(out); if (j.ok) { j.name = '林小月'; j.devs = [D('家里', 'Xiaomi AX3000T', 'k7m3p9xa'), D('公司', 'Redmi AX6000', 'w4t8n2hc')]; out = Buffer.from(JSON.stringify(j)); delete h['content-length']; } }
	s.writeHead(r.status, h); s.end(out);
}).listen(443, '127.0.0.1', () => console.log('ready'));
