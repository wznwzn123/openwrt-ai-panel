// 12/02 面板把打开时的一串小请求合成一个发（JSON-RPC 数组，路由器 90-rpc.uc 6.0 起就认）。
// 测试里每个文件自己起的模拟路由器只认一个一个的：这里把数组拆开，一个一个交给原来的处理函数，再拼成数组回去。
// run-all.sh 用 node -r ./batch-shim.js 加载；mock.js 也会加载一次（单独跑某个测试时）
const http = require('http');
const { Readable } = require('stream');
if (!http.__batchShim) {
	http.__batchShim = 1;
	const orig = http.createServer;
	const fakeReq = (req, buf) => Object.assign(Readable.from([buf]), { url: req.url, method: req.method, headers: req.headers, socket: req.socket, connection: req.socket, httpVersion: req.httpVersion });
	const fakeRes = (done) => {
		const h = {}; let code = 200, body = '';
		return {
			statusCode: 200, headersSent: false,
			setHeader(k, v) { h[k.toLowerCase()] = v; }, getHeader(k) { return h[k.toLowerCase()]; }, removeHeader(k) { delete h[k.toLowerCase()]; },
			writeHead(c, a, b) { code = c; const hh = typeof a === 'object' ? a : b; if (hh) for (const k in hh) h[k.toLowerCase()] = hh[k]; this.headersSent = true; return this; },
			write(c) { if (c != null) body += c; return true; },
			end(c) { if (c != null && typeof c !== 'function') body += c; done({ code: this.statusCode !== 200 ? this.statusCode : code, body }); return this; },
			on() { return this; }, once() { return this; }, flushHeaders() {},
		};
	};
	http.createServer = function (...args) {
		const i = args.findIndex((a) => typeof a === 'function');
		if (i < 0) return orig.apply(this, args);
		const h = args[i];
		args[i] = function (req, res) {
			if (req.method !== 'POST' || !/^\/cgi-bin\/mcp\//.test(req.url || '')) return h.call(this, req, res);
			const cs = [];
			req.on('data', (c) => cs.push(Buffer.from(c)));
			req.on('end', async () => {
				const buf = Buffer.concat(cs);
				let arr = null;
				try { const j = JSON.parse(buf.toString() || 'null'); if (Array.isArray(j)) arr = j; } catch (e) {}
				if (!arr) return h.call(this, fakeReq(req, buf), res);
				const outs = await Promise.all(arr.map((m) => new Promise((done) => { try { h.call(this, fakeReq(req, Buffer.from(JSON.stringify(m))), fakeRes(done)); } catch (e) { done({ code: 500, body: '' }); } })));
				const bad = outs.find((o) => o.code !== 200);
				if (bad) { if (!res.headersSent) res.writeHead(bad.code, { 'content-type': 'application/json' }); return res.end(bad.body); }
				res.writeHead(200, { 'content-type': 'application/json' });
				res.end(JSON.stringify(outs.map((o) => { try { return JSON.parse(o.body); } catch (e) { return null; } })));
			});
		};
		return orig.apply(this, args);
	};
}
// 用 Playwright 拦请求（page.route / context.route）的测试：同样把数组拆开给原来的拦截函数，结果拼成数组
try {
	const pw = require('playwright');
	if (!pw.__batchShim) {
		pw.__batchShim = 1;
		const wrap = (h) => async (route, request) => {
			const rq = route.request();
			let arr = null;
			if (rq.method() === 'POST' && /\/cgi-bin\/mcp\//.test(rq.url())) { try { const j = JSON.parse(rq.postData() || 'null'); if (Array.isArray(j)) arr = j; } catch (e) {} }
			if (!arr) return h(route, request);
			const outs = await Promise.all(arr.map((m) => new Promise((done) => {
				const body = JSON.stringify(m);
				const fr = { url: () => rq.url(), method: () => 'POST', postData: () => body, postDataJSON: () => m, postDataBuffer: () => Buffer.from(body), headers: () => rq.headers(), allHeaders: async () => rq.headers(), headerValue: async (k) => rq.headers()[k], resourceType: () => rq.resourceType(), frame: () => rq.frame(), isNavigationRequest: () => false };
				const fro = {
					request: () => fr,
					fulfill: async (o = {}) => done({ status: o.status || 200, body: o.body != null ? String(o.body) : o.json !== undefined ? JSON.stringify(o.json) : '' }),
					abort: async (e) => done({ abort: e || 'failed' }),
					continue: async () => done({ cont: true }),
					fallback: async () => done({ cont: true }),
				};
				Promise.resolve().then(() => h(fro, fr)).catch(() => done({ abort: 'failed' }));
			})));
			const ab = outs.find((o) => o.abort);
			if (ab) return route.abort(typeof ab.abort === 'string' ? ab.abort : 'failed');
			if (outs.some((o) => o.cont)) return route.continue(); // 交给真的模拟服务器（上面的 http 拆分）
			const bad = outs.find((o) => o.status !== 200);
			if (bad) return route.fulfill({ status: bad.status, contentType: 'application/json', body: bad.body });
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(outs.map((o) => { try { return JSON.parse(o.body); } catch (e) { return null; } })) });
		};
		const R = (o) => { if (!o || o.__bs) return o; o.__bs = 1; const r = o.route.bind(o); o.route = (u, h, opt) => r(u, typeof h === 'function' ? wrap(h) : h, opt); return o; };
		const P = (o, k) => { const f = o[k].bind(o); o[k] = async (...a) => R(await f(...a)); };
		// 测试加速模式（fast.js）：每个浏览器环境注入加速脚本，页面的短等待改成等动画停
		const F = require('./fast');
		const C = async (c) => { R(c); await F.ctx(c); const np = c.newPage.bind(c); c.newPage = async (...a) => { const p = R(await np(...a)); return F.page(p); }; return c; };
		for (const bt of ['chromium', 'firefox', 'webkit']) {
			const t = pw[bt]; if (!t) continue;
			const l = t.launch.bind(t);
			t.launch = async (...a) => {
				const b = await l(...a);
				const nc = b.newContext.bind(b); b.newContext = async (...x) => await C(await nc(...x));
				const np = b.newPage.bind(b); b.newPage = async (...x) => { const p = R(await np(...x)); R(p.context()); await F.ctx(p.context()); return F.page(p); };
				return b;
			};
			if (t.launchPersistentContext) { const lp = t.launchPersistentContext.bind(t); t.launchPersistentContext = async (...a) => await C(await lp(...a)); }
		}
	}
} catch (e) {}
