// 按压波纹截图（12/02 按压方块修复用）：指定页面、宽度、深浅色，按住第一个能按的行截一张；侧边菜单、底栏也按一下
// 用法：node rip-shots.js 输出目录 宽度 dark|light 页面,页面…
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const [OUT, WS, MODE, PS] = process.argv.slice(2); fs.mkdirSync(OUT, { recursive: true });
const WID = +WS || 390, dark = MODE !== 'light', pages = (PS || 'more').split(',');
const UREC = [['www.bing.com', 12, 30 * 1048576, 4, 600, 700]];
const EXTRA = { usage_get: () => ({ on: true, dns: true, oaf: null, hw: true, at: Math.floor(Date.now() / 1000), day: '2026-12-02', owner: true, devs: [{ mac: 'aa:00:00:00:00:01', name: 'Xiaomi-14', act: 24, b: 338 * 1048576, top: UREC }] }), usage_ips: () => ({ v: 'i1', orgs: [] }), split_apps: () => ({ v: 'v1', cats: {}, apps: [] }) };
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
	const u = new URL(req.url, 'http://x'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), m = body.method.replace(/^panel\//, ''); return J(EXTRA[m] ? { jsonrpc: '2.0', id: body.id, result: EXTRA[m](body.params || {}) } : mock.reply(body.id, m, body.params || {})); }
	if (u.pathname.startsWith('/cloud/')) return J({ error: 'x' });
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
	if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(fs.readFileSync(f));
}); });
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const SEL = 'button.file,.file[role=button],.file[data-n],.pfrow,.strow,.stgrp,.kv[role=button],.mact,.qnn,.spcn,.tfrow';
(async () => {
	await new Promise((r) => server.listen(8144, r));
	const browser = await chromium.launch();
	const mob = WID < 900, ctx = await browser.newContext({ viewport: { width: WID, height: 844 }, isMobile: mob, hasTouch: mob, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: 2 });
	await ctx.addInitScript(() => { if (!localStorage.getItem('__i')) { localStorage.setItem('__i', '1'); localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tour', 'done'); } });
	const page = await ctx.newPage();
	const press = async (name, sel, i = 0) => {
		const f = await page.evaluate(([sel, i]) => { const el = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().width > 0)[i]; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: Math.round(r.left + r.width * 0.35), y: Math.round(r.top + r.height / 2) }; }, [sel, i]);
		if (!f) return console.log(name + ' 没找到');
		await W(250); await page.mouse.move(f.x, f.y); await page.mouse.down(); await W(420);
		const info = await page.evaluate(() => { const w = document.querySelector('x-rip'), i = w && w.firstElementChild; if (!w) return null; const a = getComputedStyle(w), b = getComputedStyle(i); return { tag: i.tagName, wr: a.borderRadius, ir: b.borderRadius, bg: b.backgroundColor, op: b.opacity }; });
		await page.screenshot({ path: path.join(OUT, `${name}-${WID}${dark ? 'd' : ''}.png`), clip: { x: 0, y: Math.max(0, f.y - 80), width: WID, height: 160 } });
		await page.mouse.up(); await W(700);
		console.log(name, JSON.stringify(info));
	};
	for (const p of pages) { await page.goto('http://localhost:8144/panel/?p=' + p); await W(2200); await press(p, SEL); }
	if (mob) { await page.goto('http://localhost:8144/panel/?p=main'); await W(2000); await press('dock', '.dock button', 1); await page.click('#menuBtn'); await W(600); await press('sidenav', '.sidenav button[data-p]', 2); }
	else { await press('sidenav', '.sidenav button[data-p]', 2); }
	await browser.close(); server.close();
})();
