// 12/07 特色功能页（A 一页看完）截图：320 / 390 深色 / 430 / 电脑，各种状态。只截图、查页面错误和横向溢出，不算通过不通过
// 用法：node -r ./batch-shim.js auto-shots.js [320|390|430|1280 ...]   截图在 shots/auto7-*.png
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { respond, AUTO, WD, ASW } = require('./mock');
const ROOT = (process.env.PANEL_WWW || path.join(__dirname, '..', '..', 'src', 'www'));
const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const probs = [];
const SCHD = { owner: true, sta: false, reboot: { on: true, days: [1, 2, 3, 4, 5, 6], at: '04:30' }, wifi: { on: true, days: [1, 2, 3, 4, 5], off: '23:30', on_at: '07:00' } };
async function open(browser, vp, dark) {
	const pc = vp.width >= 900;
	const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: !pc, hasTouch: !pc, colorScheme: dark ? 'dark' : 'light' });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => probs.push(vp.width + ' 页面错误：' + e.message));
	page.on('console', (m) => { if (m.type() === 'error' && !/serviceWorker|sw\.js|Failed to load resource/.test(m.text())) probs.push(vp.width + ' 控制台：' + m.text()); });
	await page.route('http://panel.test/**', async (route) => {
		const u = new URL(route.request().url());
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const raw = JSON.parse(route.request().postData() || '{}');
			const one = (body) => { let res; try { res = { result: /sched_get$/.test(body.method) ? SCHD : respond(body.method, body.params || {}) }; } catch (e) { res = { error: { code: e.code || -32000, message: e.message } }; } return { jsonrpc: '2.0', id: body.id, ...res }; };
			await new Promise((r) => setTimeout(r, 30));
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Array.isArray(raw) ? raw.map(one) : one(raw)) });
		}
		if (u.pathname === '/cloud/s') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"now":0,"s":{"state":"ok"},"label":{},"events":[]}' });
		let f = path.join(ROOT, u.pathname); if (f.endsWith('/')) f += 'index.html';
		if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
		return route.fulfill({ status: 200, contentType: f.endsWith('.html') ? 'text/html' : 'text/javascript', body: fs.readFileSync(f) });
	});
	await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tour6', '1'); localStorage.setItem('rp_aic1', '1'); });
	await page.goto('http://panel.test/panel/'); await page.waitForTimeout(1300);
	return { page, ctx };
}
async function goAuto(page) {
	if ((page.viewportSize() || {}).width < 900) { await page.click('#menuBtn'); await page.waitForTimeout(400); }
	await page.click('#sidenav [data-p="auto"]'); await page.waitForTimeout(1600);
}
async function check(page, tag) {
	const r = await page.evaluate(() => {
		const W = document.documentElement.clientWidth, bad = [];
		if (document.documentElement.scrollWidth > W + 1) bad.push('横向溢出 ' + document.documentElement.scrollWidth);
		for (const e of document.querySelectorAll('#p-auto b, #p-auto .aust2, #p-auto .auevt>span, #p-auto .aut b')) {
			const r = e.getBoundingClientRect(); if (!r.width) continue;
			if (r.right > W + 1) bad.push('出屏：' + e.textContent.slice(0, 20));
		}
		for (const e of document.querySelectorAll('#p-auto .aurn>b')) { const lh = parseFloat(getComputedStyle(e).lineHeight); const h = e.getBoundingClientRect().height; if (h > lh * 1.5) { const t = e.textContent; bad.push('两行：' + t); } }
		for (const e of document.querySelectorAll('#p-auto .aut b, #p-auto .aust2')) if (e.scrollWidth > e.clientWidth + 1) bad.push('省略：' + e.textContent);
		return bad;
	});
	if (r.length) probs.push(tag + '：' + r.join('；'));
}
async function shot(page, name, full = true) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(OUT, 'auto7-' + name + '.png'), fullPage: full }); }
(async () => {
	const W = process.argv.slice(2).map(Number).filter(Boolean);
	const sizes = (W.length ? W : [320, 390, 430, 1280]).map((w) => ({ w, dark: w === 390 }));
	const browser = await chromium.launch();
	const n = Math.floor(Date.now() / 1000);
	// 最近自动做过的事
	WD.base = n;
	WD.extra = [{ t: n - 1200, lvl: 'warn', kind: 'node', msg: '节点自动切换：香港 01 → 香港 03', detail: '', from: 0, to: 0 }, { t: n - 86400 - 3600, lvl: 'warn', kind: 'mem', msg: '内存只剩 38MB（清理缓存后还是不够），已自动重启 OpenClash 释放内存，会断网十几秒', detail: '', from: 0, to: 0 }, { t: n - 86400 - 30000, lvl: 'warn', kind: 'ban', msg: '已自动封禁 45.83.*.*', detail: '这个外网地址 10 分钟内后台或 SSH 密码错了 5 次，封 1 小时（到期自动解开）', from: 0, to: 0 }];
	AUTO.tr = { via: 'direct', edges: ['东京'], stray: false };
	AUTO.rlpx = { on: true, n: 2, guest: true };
	AUTO.ban.ips = { '45.83.12.7': { until: n + 3000, at: n - 600, n: 5 } };
	for (const { w, dark } of sizes) {
		const vp = { width: w, height: w >= 900 ? 860 : w === 320 ? 640 : 844 };
		const { page, ctx } = await open(browser, vp, dark);
		await goAuto(page);
		await check(page, w + ' 默认');
		await shot(page, w + '-a');
		// 展开节点挂了自动换、自动拉黑
		for (const k of ['autosw', 'autoban']) { const b = page.locator(`[data-auex="${k}"]`); await b.evaluate((e) => e.scrollIntoView({ block: 'center' })); await b.click(); await page.waitForTimeout(700); }
		await check(page, w + ' 展开');
		await shot(page, w + '-b');
		// 要处理的：面板线路没起作用
		AUTO.route_ready = false;
		await page.evaluate(() => scrollTo(0, 0)); await page.click('#statusPill'); await page.waitForTimeout(1500);
		await shot(page, w + '-w', false);
		await page.click('[data-aufix="route"]'); await page.waitForTimeout(900);
		await check(page, w + ' 要处理');
		await shot(page, w + '-c', false);
		delete AUTO.route_ready;
		await ctx.close();
	}
	if (!W.length || W.includes(390)) {
		// Nikki 还没生效（要处理的）、没装代理插件、第一次打开（骨架）、读失败
		Object.assign(AUTO, { px: 'Nikki', tb: { on: true, want: true, status: '还没生效' }, tr: null, rlpx: null });
		let { page, ctx } = await open(browser, { width: 390, height: 844 }, false);
		await goAuto(page); await check(page, 'Nikki'); await shot(page, 'nikki', false);
		await page.click('[data-aufix="tunbypass"]'); await page.waitForTimeout(900); await shot(page, 'nikki-x', false);
		await ctx.close();
		Object.assign(AUTO, { oc: false, px: '', cloud: false, tb: { on: true, auto: false, at: 0, status: '已开启' } });
		({ page, ctx } = await open(browser, { width: 390, height: 844 }, true));
		await goAuto(page); await check(page, '没装代理插件'); await shot(page, 'nopx');
		await ctx.close();
		Object.assign(AUTO, { oc: true, px: 'OpenClash', cloud: true });
		({ page, ctx } = await open(browser, { width: 390, height: 844 }, false));
		await page.route('**/cgi-bin/mcp/**', async (r) => { await new Promise((x) => setTimeout(x, 2500)); r.fallback(); });
		await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (/^rp_(auto|wd|daily|pc:)/.test(k)) localStorage.removeItem(k); });
		await page.click('#menuBtn'); await page.waitForTimeout(400); await page.click('#sidenav [data-p="auto"]'); await page.waitForTimeout(500);
		await shot(page, 'skel', false);
		await ctx.close();
	}
	await browser.close();
	console.log(probs.length ? probs.join('\n') : '没有发现问题');
})();
