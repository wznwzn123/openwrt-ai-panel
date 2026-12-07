// 12/07「限速也管直连」开关（特色功能 → 网络）：截图看样子、开关能用
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { respond, WD, cloudStatus, AUTO, WIFI } = require('./mock');

const ROOT = (process.env.PANEL_WWW || path.join(__dirname, '..', '..', 'src', 'www'));
const OUT = path.join(__dirname, 'shots');
const results = [], problems = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };

async function open(browser, opt = {}) {
	const ctx = await browser.newContext({ viewport: opt.vp || { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: opt.mobile ?? !opt.vp, hasTouch: opt.mobile ?? !opt.vp, colorScheme: opt.dark ? 'dark' : 'light' });
	if (opt.storage) await ctx.addInitScript((st) => { for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); if (st.rp_page) sessionStorage.setItem('rp_page', st.rp_page); /* 面板默认打开首页；测试里模拟「同一个标签页里刷新，停在原来那页」 */ }, opt.storage);
	const page = await ctx.newPage();
	const calls = [];
	page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
	page.on('console', (m) => { if (m.type() === 'error' && !/serviceWorker|sw\.js|Failed to load resource/.test(m.text())) problems.push('控制台：' + m.text()); });
	const ctl = { mode: opt.mode || 'ok', cloud: opt.cloud, tablet: opt.tablet };
	await page.route('http://panel.test/**', async (route) => {
		const u = new URL(route.request().url());
		if (u.pathname === '/cloud/s') {
			calls.push('cloud');
			const body = JSON.parse(route.request().postData() || '{}');
			if (ctl.cloud === 'down') return route.abort('connectionrefused');
			if (body.token !== 'testtoken1234567890') return route.fulfill({ status: 403, body: '{"error":"bad token"}' });
			if (body.clear) ctl.cloudCleared = true;
			const st = cloudStatus(ctl.cloud || 'ok', ctl.tablet !== false);
			if (ctl.cloudCleared) st.events = [];
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(st) });
		}
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const body = JSON.parse(route.request().postData() || '{}');
			calls.push(body.method);
			if (ctl.mode === '530') return route.fulfill({ status: 530, contentType: 'text/html', body: 'error code: 1033' });
			if (ctl.mode === '502') return route.fulfill({ status: 502, contentType: 'text/html', body: 'Bad gateway' });
			if (ctl.mode === 'down') return route.abort('connectionrefused');
			await new Promise((r) => setTimeout(r, 30));
			let res; try { res = { result: respond(body.method, body.params || {}) }; } catch (e) { res = { error: { code: e.code || -32000, message: e.message, data: e.data } }; }
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: body.id, ...res }) });
		}
		let f = path.join(ROOT, u.pathname);
		if (f.endsWith('/')) f += 'index.html';
		if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
		return route.fulfill({ status: 200, contentType: f.endsWith('.html') ? 'text/html' : 'text/javascript', body: fs.readFileSync(f) });
	});
	await page.addInitScript(() => localStorage.setItem('rp_token', 'testtoken1234567890'));
	return { page, ctx, calls, ctl };
}
const txt = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent || '', sel);
const goWd = async (page) => { await page.click('#menuBtn'); await page.waitForTimeout(400); await page.click('#sidenav [data-p="auto"]'); await page.waitForTimeout(900); };
const loadAgain = async (page) => { await page.reload(); await page.waitForTimeout(1200); await goWd(page); };
const goWdReal = async (page) => { await page.click('#menuBtn'); await page.waitForTimeout(400); await page.click('#sidenav [data-p="wd"]'); await page.waitForTimeout(900); };
const st = (page) => page.evaluate(() => ({ pill: document.querySelector('#auPill')?.textContent, rows: [...document.querySelectorAll('#auCard [data-au]')].map((l) => l.dataset.au + ':' + l.querySelector('.aurh input').checked), txt: document.querySelector('#auCard')?.textContent || '' }));

(async () => {
	const browser = await chromium.launch();
	fs.mkdirSync(OUT, { recursive: true });
	Object.assign(AUTO, { oc: true, px: 'OpenClash', tr: { on: true, via: 'proxy', edges: ['香港'], d: 177, p: 55, grp: 'Final', manual: false, cool: null }, rlpx: { on: true, n: 2, guest: true, mem: null, live: true } });
	AUTO.on.tunroute = true;
	const cases = [['on', { on: true, n: 2, guest: true, mem: null, live: true }, '2 台设备 · 访客'], ['mem', { on: true, n: 1, guest: false, mem: { until: Math.floor(Date.UTC(2026, 11, 7, 13, 22) / 1000), n: 1 }, live: true }, '内存不够 · 21:22 再试'], ['off', { on: false, n: 1, guest: false, mem: null, live: true }, '']];
	for (const [w, h, dark, tag] of [[320, 640, true, '320 深色'], [390, 844, false, '390'], [390, 844, true, '390 深色'], [430, 932, false, '430'], [1280, 800, false, '电脑']]) {
		for (const [cn, x, want] of cases) {
			if (cn !== 'on' && w !== 390) continue;
			AUTO.rlpx = x;
			let page, ctx;
			({ page, ctx } = await open(browser, { vp: { width: w, height: h }, mobile: w < 800, dark, storage: { rp_page: 'auto' } }));
			await page.goto('http://panel.test/panel/?p=auto'); await page.waitForTimeout(1500);
			const it = page.locator('#auCard [data-au="rlpx"]');
			const st = (await it.locator('.aust2').count()) ? (await it.locator('.aust2').textContent()).trim() : '';
			ok(`［${tag} ${cn}］在「网络」里，开关 ${x.on ? '开' : '关'}，标题后面写「${want}」`, (await it.count()) === 1 && (await it.locator('.aurh input').isChecked()) === (x.on !== false) && st === want, st);
			ok(`［${tag} ${cn}］不横向滚动、开关不被挤出去`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && await it.evaluate((e) => { const s = e.querySelector('.aurh > .sw').getBoundingClientRect(), r = e.getBoundingClientRect(); return s.right <= r.right + 1 && s.left > r.left; }));
			await it.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
			await page.screenshot({ path: path.join(OUT, `rlpx-${cn}-${w}${dark ? '-dark' : ''}.png`) });
			await ctx.close();
		}
	}
	// 12/07 打开开关：有被限速的、OpenClash 里那段没设置过（need）→ 先问再重启 OpenClash；不用设置的不问；子账号不问
	for (const [cn, need, click] of [['要设置、点重启', true, 'true'], ['要设置、点取消', true, 'false'], ['不用设置', false, null]]) {
		WIFI.reset(); WIFI.g.px = { kind: 'oc', name: 'OpenClash', run: true, ready: false, live: false, low: null };
		AUTO.rlpx = { on: false, n: 1, guest: false, mem: null, live: false, need };
		const { page, ctx } = await open(browser, { vp: { width: 390, height: 844 }, mobile: true, storage: { rp_page: 'auto' } });
		await page.goto('http://panel.test/panel/?p=auto'); await page.waitForTimeout(1500);
		const it = page.locator('#auCard [data-au="rlpx"]');
		await it.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
		await it.locator('.aurh > .sw').click(); await page.waitForTimeout(1200);
		const box = await page.locator('.modal h3').count() ? (await page.locator('.modal h3').first().textContent()).trim() : '';
		ok(`［打开 ${cn}］${need ? '弹「重启 OpenClash」' : '不弹框'}`, need ? box === '重启 OpenClash' : box === '', box);
		if (click) { await page.click(`.modal [data-v="${click}"]`); await page.waitForTimeout(800); }
		ok(`［打开 ${cn}］${click === 'true' ? '调了 ocf_setup' : '没调 ocf_setup'}，开关开着`, WIFI.ocf.length === (click === 'true' ? 1 : 0) && (await it.locator('.aurh input').isChecked()), 'ocf ' + WIFI.ocf.length);
		await ctx.close();
	}
	await browser.close();
	for (const [n, c, note] of results) console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '（' + note + '）'));
	if (problems.length) console.log('问题：\n' + [...new Set(problems)].join('\n'));
	console.log(`通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	process.exit(problems.length || results.some((r) => !r[1]) ? 1 : 0);
})();
