// 假路由器（从私有仓库 tools/1227/home/srv.cjs 拷来的）：router(代码目录, 端口, S)。S.net = quiet / video / dl
process.env.PANEL_REAL = process.env.PANEL_REAL || '1'; // mock.js 会带上测试加速（动画 1 毫秒），截图和录屏要真动画
const http = require('http'), fs = require('fs'), path = require('path');
module.exports = (code, port, S) => {
	const { respond } = require(path.join(code, 'tests/panel/mock.js')), ROOT = path.join(code, 'src/www/panel');
	const T0 = Date.now(), up = () => (Date.now() - T0) / 1000 + 5000; let k = 0;
	const rate = (t) => { const r = (a, b, s) => a + (b - a) * (Math.abs(Math.sin(t * 12.9898 + s) * 43758.5453) % 1);
		if (S.net === 'quiet') { const p = Math.floor(t) % 18 < 2 ? r(9e3, 2e4, 1) : 0; return [r(350, 2600, 2) + p, r(280, 1900, 3) + p * .6]; }
		if (S.net === 'dl') { const v = 9.6e6 + Math.sin(t / 6.2) * 1.5e6 + r(-7e5, 7e5, 4); return [v, v * .045 + r(2e4, 9e4, 5)]; }
		const q = Math.floor(t / 2) % 7, v = q < 2 ? r(1.9e6, 3.1e6, 6) : q === 2 ? r(5e5, 9e5, 7) : r(4e4, 2.2e5, 8); return [v, v * .035 + r(6e3, 3e4, 9)]; };
	// 累计字节：按 0.25 秒一格加起来（跟真的一样只增不减）
	let cu = { t: 4900, rb: 1e9, tb: 2e8 }; const cum = (t) => { while (cu.t < t) { const [a, b] = rate(cu.t); cu = { t: cu.t + .25, rb: cu.rb + a / 4, tb: cu.tb + b / 4 }; } return cu; };
	const live = () => { const t = up(), [rx, tx] = rate(t), c = cum(t); return S.old ? { dev: 'eth1', rx: Math.round(rx), tx: Math.round(tx) } : { dev: 'eth1', rx: k++ ? Math.round(rx) : null, tx: k > 1 ? Math.round(tx) : null, rb: Math.round(c.rb), tb: Math.round(c.tb), t: +t.toFixed(2), fast: !!S.fast }; };
	const api = (m, p) => { S.calls.push([m, Date.now()]); const x = S.api && S.api(m, p); if (x !== undefined) return x;
		if (m === 'live') return live();
		if (m === 'mon') { const t = up(), l = live(); return { ...l, rx: l.rx ?? 1e5, tx: l.tx ?? 1e4, load: S.hot ? [5.2, 3.1, 1.2] : [.42 + Math.sin(t / 9) * .3, .38, .31], cpus: 4, cpu: Math.round(20 + Math.sin(t) * 8), conn: S.hot ? 14000 : Math.round(1200 + Math.sin(t / 6) * 180), conn_max: 16384, mem: 60 }; }
		if (m === 'cloud_info') return { enabled: false }; return respond(m, p); };
	S.calls = [];
	const sv = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => setTimeout(() => {
		const u = new URL(req.url, 'http://x'), O = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
		if (u.pathname.startsWith('/cgi-bin/mcp/')) { if (S.off) return O(530, 'error code: 1033'); const Y = JSON.parse(b || '{}'), one = (y) => { try { return { jsonrpc: '2.0', id: y.id, result: api(y.method.replace(/^panel\//, ''), y.params || {}) }; } catch (e) { return { jsonrpc: '2.0', id: y.id, error: { code: -32000, message: e.message } }; } }; return O(200, Array.isArray(Y) ? Y.map(one) : one(Y)); }
		if (u.pathname.startsWith('/cloud/')) return O(200, '{"ok":true,"subs":[]}');
		const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
		res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
		res.end(p === 'index.html' ? fs.readFileSync(f, 'utf8').replace('const LVC = [];', 'window.__T = { get MH() { return MH; }, get MN() { return MN; }, get LVN() { return LVN; }, go: (p) => go(p), get KM() { return KM; }, get KO() { return KO; }, kmDraw: () => kmDraw(), koSnap: () => koSnap(), lyWho: () => lyWho(), get KM_() { return KM; } };\nconst LVC = [];') : fs.readFileSync(f)); }, S.lag || 40)); });
	return new Promise((r) => sv.listen(port, () => r(sv)));
};
