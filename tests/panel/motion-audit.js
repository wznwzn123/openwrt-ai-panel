// 动效和打开速度体检（12/02 用户「还有很多地方动效都只有一个方框，然后点进去还开又慢还不止这一个地方，你全部检查一遍」）
// 用模拟路由器把面板每一页都打开（每个请求加 DELAY 毫秒，接近真实网络），量三样：
//  1. 按压波纹的形状：能按的行 / 按钮自己是直角，却放在圆角卡片里（不贴着卡片的角）→ 按下去是个方块；贴着卡片的角却没跟着圆 → 角上冒出直角
//  2. 每页打开要等几趟请求：后一个请求要等前一个回来才发（一趟接一趟）就慢
//  3. 每页第一个能点进去的行：点了以后多久出来（弹窗 / 换页）、中间等了几趟请求
// 用法：node motion-audit.js [输出目录] [页面,页面…]；环境变量 DELAY（默认 300）、W（宽，默认 390）
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const OUT = process.argv[2] || path.join(__dirname, 'shots', 'audit'); fs.mkdirSync(OUT, { recursive: true });
const DELAY = +(process.env.DELAY || 300), WID = +(process.env.W || 390);
let log = [];
// mock.js 里没有的：上网统计（开着、一台设备，点进去有每小时流量和网站）
const UREC = [['www.bing.com', 12, 30 * 1048576, 4, 600, 700], ['claude.ai', 30, 200 * 1048576, 9, 600, 700]];
const EXTRA = {
	usage_get: (p) => { const d = { on: true, dns: true, why: null, oaf: null, hw: true, busy: false, at: Math.floor(Date.now() / 1000), day: '2026-12-02', owner: true, devs: [{ mac: 'aa:00:00:00:00:01', name: 'Xiaomi-14', act: 24, b: 338 * 1048576, top: UREC }] }; if (p.mac) d.det = { mac: p.mac, doms: UREC, x: [], h: Array.from({ length: 24 }, (_, i) => (i === 0 ? 300 * 1048576 : 0)), apps: null }; return d; },
	usage_ips: () => ({ v: 'i1', orgs: [] }),
	split_apps: () => ({ v: 'v1', cats: {}, apps: [] }),
};
const server = http.createServer((req, res) => {
	const u = new URL(req.url, 'http://x'); let b = '';
	req.on('data', (d) => (b += d));
	req.on('end', () => {
		const J = (o, st = 200) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const body = JSON.parse(b || '{}'), e = { m: (body.method || '').replace(/^panel\//, ''), t0: Date.now(), t1: 0 };
			log.push(e);
			let r; try { r = EXTRA[e.m] ? { jsonrpc: '2.0', id: body.id, result: EXTRA[e.m](body.params || {}) } : mock.reply(body.id, e.m, body.params || {}); } catch (x) { r = { jsonrpc: '2.0', id: body.id, error: { code: -1, message: String(x.message || x) } }; }
			return setTimeout(() => { e.t1 = Date.now(); J(r); }, DELAY);
		}
		if (u.pathname.startsWith('/cloud/')) return J({ error: 'x' }, 403);
		const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
		if (!fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
		res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
		res.end(fs.readFileSync(f));
	});
});
const W = (ms) => new Promise((r) => setTimeout(r, ms));
// 一串请求里最长的「一趟接一趟」：请求 B 在请求 A 回来以后 120 毫秒内才发，算 B 依赖 A
function depth(L) {
	const d = L.map(() => 1);
	for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) if (L[j].t1 && L[i].t0 >= L[j].t1 && L[i].t0 - L[j].t1 < 120) d[i] = Math.max(d[i], d[j] + 1);
	return L.length ? Math.max(...d) : 0;
}
const chain = (L) => { // 最长的那条链上的请求名
	const d = L.map(() => 1), from = L.map(() => -1);
	for (let i = 0; i < L.length; i++) for (let j = 0; j < i; j++) if (L[j].t1 && L[i].t0 >= L[j].t1 && L[i].t0 - L[j].t1 < 120 && d[j] + 1 > d[i]) { d[i] = d[j] + 1; from[i] = j; }
	let k = d.indexOf(Math.max(...d)), out = []; while (k >= 0) { out.unshift(L[k].m); k = from[k]; } return out.join(' → ');
};
// 页面里所有能按出波纹的东西：自己的圆角、跟外面最近的圆角卡片比
const RIP_AUDIT = (sel) => {
	const rad = (cs) => ['borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius'].map((k) => parseFloat(cs[k]) || 0);
	const out = [];
	let idx = -1;
	for (const el of document.querySelectorAll(sel)) {
		idx++;
		const r = el.getBoundingClientRect(); if (r.width < 20 || r.height < 16) continue;
		const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || el.closest('.hidden,[hidden]')) continue;
		let card = null, p = el.parentElement;
		for (let n = 0; p && n < 6; n++, p = p.parentElement) { const pc = getComputedStyle(p); if (Math.max(...rad(pc)) >= 8 && (pc.backgroundColor !== 'rgba(0, 0, 0, 0)' || pc.boxShadow !== 'none')) { card = p; break; } }
		const er = rad(cs);
		let why = '';
		if (Math.max(...er) < 4 && card) {
			const c = card.getBoundingClientRect(), cr = rad(getComputedStyle(card));
			const touch = [Math.abs(r.left - c.left) < 2 && Math.abs(r.top - c.top) < 2, Math.abs(r.right - c.right) < 2 && Math.abs(r.top - c.top) < 2, Math.abs(r.right - c.right) < 2 && Math.abs(r.bottom - c.bottom) < 2, Math.abs(r.left - c.left) < 2 && Math.abs(r.bottom - c.bottom) < 2];
			if (touch.some((t, i) => t && cr[i] >= 4)) why = '贴着卡片的圆角，自己是直角（角上冒出直角）';
			else why = '在圆角卡片里、自己是直角（按下去是个方块）';
		}
		if (!why) continue;
		const txt = (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 24);
		const cls = el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '');
		out.push({ idx, cls, txt, why, x: Math.round(r.left + r.width * 0.3), y: Math.round(r.top + r.height / 2), cardCls: card ? card.className : '' });
	}
	return out;
};
(async () => {
	await new Promise((r) => server.listen(8143, r));
	const browser = await chromium.launch();
	const ctx = await browser.newContext({ viewport: { width: WID, height: 844 }, isMobile: true, hasTouch: true, colorScheme: 'dark', deviceScaleFactor: 2 });
	await ctx.addInitScript(() => { if (!localStorage.getItem('__i')) { localStorage.setItem('__i', '1'); localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tour', 'done'); } });
	const page = await ctx.newPage();
	const errs = []; page.on('pageerror', (e) => errs.push(e.message));
	await page.goto('http://localhost:8143/panel/'); await W(2500);
	const pages = process.argv[3] ? process.argv[3].split(',') : await page.evaluate(() => [...document.querySelectorAll('#sidenav button[data-p]')].map((b) => b.dataset.p).concat(['main', 'home', 'dev', 'usage', 'me', 'notice', 'more']).filter((v, i, a) => a.indexOf(v) === i));
	const RIP_SEL = await page.evaluate(() => 'button.file,.file[role=button],.file[data-n],.pfrow,.strow,.stgrp,.kv[role=button],.mact,.qnn,.spcn,.tfrow,.dock button,.sidenav button');
	const rep = { delay: DELAY, width: WID, pages: [] };
	for (const p of pages) {
		if (/^k:/.test(p) || ['term', 'lfull', 'chat'].includes(p)) continue;
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m.remove()));
		log = [];
		const t0 = Date.now();
		await page.evaluate((p) => { try { history.replaceState(null, '', '?p=' + p); } catch (e) {} }, p);
		await page.goto('http://localhost:8143/panel/?p=' + p); // 每页都从头打开（App 里点菜单也是重新加载这一页的数据）
		// 等到 1.5 秒没有新请求
		let last = 0; for (let k = 0; k < 40; k++) { await W(250); const pend = log.filter((e) => !e.t1).length; if (!pend && Date.now() - Math.max(t0, ...log.map((e) => e.t1 || 0)) > 1500) break; last = k; }
		const L = log.filter((e) => e.t0 >= t0), boot = ['pass_new', 'pass_login', 'whoami', 'remote_flags', 'jobs', 'update_check', 'notices', 'fb_replies', 'svc_info', 'luci_menu', 'ai_asks', 'initialize', 'hot_checks', 'cloud_info', 'push_tag'];
		const own = L.filter((e) => !boot.includes(e.m));
		const ripples = await page.evaluate(RIP_AUDIT, RIP_SEL);
		const item = { p, title: await page.evaluate(() => document.getElementById('pageTitle')?.textContent || ''), reqs: own.map((e) => e.m), depth: depth(L), chain: chain(L), ripples };
		// 按一下第一个「方块」截图看
		if (ripples.length) {
			const f = await page.evaluate(([sel, i]) => { const el = [...document.querySelectorAll(sel)][i]; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.3), y: Math.round(r.top + r.height / 2) }; }, [RIP_SEL, ripples[0].idx]);
			await W(300);
			try { await page.mouse.move(f.x, f.y); await page.mouse.down(); await W(260); await page.screenshot({ path: path.join(OUT, `rip-${p}.png`), clip: { x: 0, y: Math.max(0, f.y - 90), width: WID, height: 180 } }); } catch (e) {}
			await page.mouse.up(); await W(450);
		}
		rep.pages.push(item);
	}
	// 点进去多久：每页第一个能点开详情的行（设备、上网统计、连接、节点…）
	const OPEN = [['dev', '.dvcard, [data-dv], .dev'], ['usage', '[data-usdev]'], ['conn', '.cnrow, #cnList .file'], ['apps', '#apList .file'], ['store', '#stList .strow, #stList .file'], ['proxy', '.qnn, .nodes .file'], ['notice', '.ntev'], ['wd', '#wdBody .file, #wdBody .ntev'], ['traf', '.tfrow'], ['files', '#fsList .file, .file[data-n]'], ['pf', '.pfrow'], ['split', '#splBody .splrow']];
	rep.open = [];
	for (const [p, sel] of OPEN) {
		await page.goto('http://localhost:8143/panel/?p=' + p); await W(2600);
		const has = await page.$(sel); if (!has) { rep.open.push({ p, sel, miss: true }); continue; }
		const before = await page.evaluate(() => ({ m: document.querySelectorAll('.modal').length, t: document.getElementById('pageTitle')?.textContent }));
		log = []; const t0 = Date.now();
		await has.click().catch(() => {});
		let shownAt = 0, k = 0;
		for (; k < 60; k++) { await W(50); const s = await page.evaluate(() => { const m = [...document.querySelectorAll('.modal')].pop(); return { m: document.querySelectorAll('.modal').length, t: document.getElementById('pageTitle')?.textContent, loading: !!(m && /读取中|加载中|正在读取/.test(m.innerText) ) || !!document.querySelector('.modal .skel, .modal .spin') }; }); if (s.m > before.m || s.t !== before.t) { if (!shownAt) shownAt = Date.now() - t0; if (!s.loading) break; } }
		const done = Date.now() - t0, L = log.filter((e) => e.t0 >= t0);
		await page.screenshot({ path: path.join(OUT, `open-${p}.png`) });
		rep.open.push({ p, sel, shown: shownAt, ready: done, reqs: L.map((e) => e.m), depth: depth(L), chain: chain(L) });
	}
	rep.errs = errs.slice(0, 20);
	fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(rep, null, 1));
	console.log('页面数 ' + rep.pages.length);
	for (const x of rep.pages) console.log(`${x.p}（${x.title}）一趟接一趟 ${x.depth} 趟：${x.chain}${x.ripples.length ? '\n   方块 ' + x.ripples.length + '：' + [...new Set(x.ripples.map((r) => r.cls + '「' + r.txt + '」' + r.why))].slice(0, 6).join('；') : ''}`);
	console.log('\n点进去：'); for (const o of rep.open) console.log(o.miss ? `${o.p} 没找到可点的行（${o.sel}）` : `${o.p} 出来 ${o.shown} ms，内容齐 ${o.ready} ms，等了 ${o.depth} 趟：${o.chain}`);
	if (errs.length) console.log('\n页面错误：' + errs.slice(0, 5).join(' | '));
	await browser.close(); server.close();
})();
