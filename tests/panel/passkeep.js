// 12/02 用户弹窗「两样都做」：面板一打开就去换通行证（不等页面画完）；安卓 App 里 1 小时内重开沿用上次的通行证
// 开了面板锁、托管版家里地址只放这次打开的（rp_once）不沿用；快过期的不用；开面板锁时删掉
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { PASSM } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const results = [];
const ok = (name, cond, note) => results.push([name, !!cond, note || '']);
let calls = [];
const server = http.createServer((req, res) => {
	const u = new URL(req.url, 'http://x'); let b = '';
	req.on('data', (d) => (b += d));
	req.on('end', () => {
		const J = (o, st = 200) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
		if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'); calls.push({ m: body.method, pass: body.pass || '', t: Date.now() }); return J(require('./mock').reply(body.id, body.method.replace(/^panel\//, ''), body.params || {})); }
		if (u.pathname.startsWith('/cloud/')) return J({ error: 'x' }, 403);
		const p = u.pathname.replace(/^\/panel\//, '') || 'index.html';
		const f = path.join(ROOT, p);
		if (!fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
		res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
		res.end(fs.readFileSync(f));
	});
});
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const DEV = 'abcd1234.' + 'k'.repeat(32);
const APP_UA = 'Mozilla/5.0 (Linux; Android 14; 23127PN0CC) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 RouterPanelApp/6.1.3';
const news = () => calls.filter((c) => c.m === 'panel/pass_new').length;
(async () => {
	await new Promise((r) => server.listen(8141, r));
	const browser = await chromium.launch();
	// init：每个新标签页（= App 重开）开始前放进存储的东西（只放一次）；mark：#app 露出来的时刻、第一次请求通行证的时刻
	const mk = async (ua, init) => {
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ua || undefined });
		await ctx.addInitScript((init) => {
			if (!localStorage.getItem('__init')) { localStorage.setItem('__init', '1'); localStorage.setItem('rp_dev', 'abcd1234.' + 'k'.repeat(32)); for (const [k, v] of Object.entries(init.ls || {})) localStorage.setItem(k, v); }
			for (const [k, v] of Object.entries(init.ss || {})) sessionStorage.setItem(k, v);
			const f = window.fetch; window.__passAt = 0; window.__appAt = 0;
			window.fetch = function (u, o) { if (!window.__passAt && String(u).includes('cgi-bin/mcp/pass') && o && /pass_new/.test(String(o.body))) window.__passAt = performance.now(); return f.apply(this, arguments); };
			// 面板露出来（start() 里去掉 #app 的 hidden）那一刻：同步记下，好跟换通行证的先后比
			const rm = DOMTokenList.prototype.remove; DOMTokenList.prototype.remove = function (...a) { try { if (!window.__appAt && a.includes('hidden') && this === (document.getElementById('app') || {}).classList) window.__appAt = performance.now(); } catch (e) {} return rm.apply(this, a); };
		}, init || {});
		return ctx;
	};
	const open = async (ctx) => { const pg = await ctx.newPage(); const errs = []; pg.on('pageerror', (e) => errs.push(e.message)); await pg.goto('http://localhost:8141/panel/'); await W(1500); return { pg, errs }; };

	// 1. 浏览器：一打开就去换通行证（在页面画出来以前），会话存储里有、不长期存
	{
		calls = []; PASSM.lock = null; PASSM.passOk = false;
		const ctx = await mk('', {});
		const { pg, errs } = await open(ctx);
		const r = await pg.evaluate(() => ({ passAt: window.__passAt, appAt: window.__appAt, ss: sessionStorage.getItem('rp_pass'), ls: localStorage.getItem('rp_pass_app'), on: document.getElementById('topSub') ? document.getElementById('topSub').textContent : '' }));
		ok('[浏览器] 一打开就去换通行证：比面板画出来还早', r.passAt > 0 && r.appAt > 0 && r.passAt <= r.appAt, JSON.stringify(r));
		ok('[浏览器] 只换一次通行证，首页的请求都用它', news() === 1 && calls.filter((c) => c.m !== 'panel/pass_new' && c.m !== 'panel/pass_login').every((c) => c.pass === 'p'.repeat(32)), JSON.stringify(calls.map((c) => c.m)));
		ok('[浏览器] 通行证只放这次打开里（会话存储），不长期存', !!r.ss && !r.ls, JSON.stringify(r));
		ok('[浏览器] 没有页面错误', !errs.length, errs.join(' | '));
		await ctx.close();
	}
	// 2. App：第一次打开换一张，存到下次；重开（新标签页 = 会话存储是空的）直接用，不再换
	{
		calls = []; PASSM.lock = null; PASSM.passOk = false;
		const ctx = await mk(APP_UA, {});
		const a = await open(ctx);
		const ls1 = await a.pg.evaluate(() => localStorage.getItem('rp_pass_app'));
		ok('[App] 第一次打开换一张通行证，存到下次打开', news() === 1 && !!ls1 && JSON.parse(ls1).exp > Date.now() + 3000e3, ls1);
		await a.pg.close();
		const before = news();
		const b = await open(ctx);
		const r = await b.pg.evaluate(() => ({ ss: sessionStorage.getItem('rp_pass'), passAt: window.__passAt }));
		ok('[App] 1 小时内重开：沿用上次的通行证，不再换（少一趟来回）', news() === before && r.passAt === 0 && calls.slice(-3).every((c) => c.pass === 'p'.repeat(32)), JSON.stringify({ before, now: news(), r }));
		ok('[App] 重开后首页照常拿到数据', await b.pg.evaluate(() => !document.getElementById('app').classList.contains('hidden')) && calls.some((c) => c.m === 'panel/live' && c.t > Date.now() - 3000), JSON.stringify(calls.slice(-5).map((c) => c.m)));
		ok('[App] 没有页面错误', !a.errs.length && !b.errs.length, a.errs.concat(b.errs).join(' | '));
		await ctx.close();
	}
	// 3. App：存着的通行证快过期（不到 1 分钟）：不用，重新换
	{
		calls = []; PASSM.lock = null;
		const ctx = await mk(APP_UA, { ls: { rp_pass_app: JSON.stringify({ pass: 'q'.repeat(32), exp: Date.now() + 30e3 }) } });
		const { pg } = await open(ctx);
		ok('[App] 存着的通行证快过期：不用，重新换一张', news() === 1 && !calls.some((c) => c.pass === 'q'.repeat(32)), JSON.stringify(calls.map((c) => c.m + ':' + c.pass.slice(0, 1))));
		await ctx.close();
	}
	// 4. App：开了面板锁：一打开不去换通行证（先锁着），存着的旧通行证删掉，也不存新的
	{
		calls = []; PASSM.lock = { salt: 's', len: 6, fp: false }; PASSM.passOk = false;
		const ctx = await mk(APP_UA, { ls: { rp_lock: JSON.stringify({ on: 1, salt: 's', len: 6 }), rp_pass_app: JSON.stringify({ pass: 'q'.repeat(32), exp: Date.now() + 3000e3 }) } });
		const { pg } = await open(ctx);
		const r = await pg.evaluate(() => ({ ls: localStorage.getItem('rp_pass_app'), locked: document.body.classList.contains('locked'), passAt: window.__passAt }));
		ok('[App 面板锁] 开了面板锁：存着的通行证删掉、不拿来用', !r.ls && !calls.some((c) => c.pass === 'q'.repeat(32)), JSON.stringify(r));
		ok('[App 面板锁] 锁着的时候不去换通行证', r.locked && news() === 0, JSON.stringify({ r, news: news() }));
		PASSM.lock = null;
		await ctx.close();
	}
	// 5. App：托管版家里地址只放这次打开的（rp_once）：不存到下次
	{
		calls = []; PASSM.lock = null; PASSM.passOk = false;
		const ctx = await mk(APP_UA, { ss: { rp_once: '1', rp_dev: DEV } });
		const { pg } = await open(ctx);
		const r = await pg.evaluate(() => ({ ls: localStorage.getItem('rp_pass_app'), ss: sessionStorage.getItem('rp_pass') }));
		ok('[App 家里地址只放这次] 通行证不存到下次', !r.ls && !!r.ss, JSON.stringify(r));
		await ctx.close();
	}
	// 6. App：开面板锁那一刻把存着的通行证删掉（lkSave）
	{
		calls = []; PASSM.lock = null; PASSM.passOk = false;
		const ctx = await mk(APP_UA, {});
		const { pg } = await open(ctx);
		const had = await pg.evaluate(() => !!localStorage.getItem('rp_pass_app'));
		await pg.evaluate(() => { const r = { lock: { on: true, salt: 's2', len: 6 } }; localStorage.setItem('rp_lock', JSON.stringify({ on: 1, salt: 's2', len: 6 })); });
		await pg.reload(); await W(1200);
		const gone = await pg.evaluate(() => !localStorage.getItem('rp_pass_app'));
		ok('[App] 开了面板锁以后再打开：存着的通行证没了', had && gone, JSON.stringify({ had, gone }));
		await ctx.close();
	}
	await browser.close(); server.close();
	for (const [n, c, note] of results) console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '（' + note.slice(0, 300) + '）'));
	console.log(`\n通过 ${results.filter((x) => x[1]).length}/${results.length}`);
	process.exit(results.every((x) => x[1]) ? 0 : 1);
})();
