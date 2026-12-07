// 12/07 左上角返回按钮：从菜单进的是菜单按钮，从别的页面点进来的是返回按钮；截图 shots/back7-*.png
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'); const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW || path.join(__dirname, '..', '..', 'src', 'www')), OUT = path.join(__dirname, 'shots');
const res = [], ok = (n, c, x) => { res.push(n); console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : ' ' + (x || ''))); if (!c) res.bad = (res.bad || 0) + 1; };
async function open(b, vp, dark) {
	const pc = vp.width >= 900, ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: !pc, hasTouch: !pc, colorScheme: dark ? 'dark' : 'light' }), page = await ctx.newPage();
	page.on('pageerror', (e) => ok('页面错误 ' + e.message, false));
	await page.route('http://panel.test/**', async (route) => { const u = new URL(route.request().url());
		if (u.pathname.startsWith('/cgi-bin/mcp/')) { const raw = JSON.parse(route.request().postData() || '{}'); const one = (body) => { let r; try { r = { result: respond(body.method, body.params || {}) }; } catch (e) { r = { error: { code: -32000, message: e.message } }; } return { jsonrpc: '2.0', id: body.id, ...r }; }; return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(Array.isArray(raw) ? raw.map(one) : one(raw)) }); }
		if (u.pathname === '/cloud/s') return route.fulfill({ status: 200, contentType: 'application/json', body: '{"now":0,"s":{"state":"ok"},"label":{},"events":[]}' });
		let f = path.join(ROOT, u.pathname); if (f.endsWith('/')) f += 'index.html'; if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' }); return route.fulfill({ status: 200, contentType: f.endsWith('.html') ? 'text/html' : 'text/javascript', body: fs.readFileSync(f) }); });
	await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tour6', '1'); localStorage.setItem('rp_aic1', '1'); });
	await page.goto('http://panel.test/panel/'); await page.waitForTimeout(1300);
	return { page, ctx, pc };
}
const sub = (page) => page.evaluate(() => document.getElementById('tbl').classList.contains('sub'));
const title = (page) => page.textContent('#pageTitle');
(async () => {
	const b = await chromium.launch();
	for (const [w, dark] of [[390, false], [320, false], [390, true], [430, false], [1280, false]]) {
		const T = `［${w}${dark ? ' 深色' : ''}］`;
		const { page, ctx, pc } = await open(b, { width: w, height: w > 900 ? 820 : 760 }, dark);
		ok(T + '刚打开：左上角是菜单按钮', !(await sub(page)));
		if (!pc) { await page.click('#menuBtn'); await page.waitForTimeout(400); }
		await page.click('#sidenav [data-p="auto"]'); await page.waitForTimeout(1200);
		ok(T + '从菜单进特色功能：还是菜单按钮', !(await sub(page)) && /特色功能/.test(await title(page)));
		await page.click('#auGo [data-augo="traf"]'); await page.waitForTimeout(1200);
		ok(T + '从特色功能点进流量统计：左上角变成返回', (await sub(page)) && /流量统计/.test(await title(page)) && await page.isVisible('#backBtn'));
		await page.screenshot({ path: path.join(OUT, `back7-${w}${dark ? 'd' : ''}.png`), clip: { x: 0, y: 0, width: w, height: 90 } });
		await page.click('#backBtn'); await page.waitForTimeout(1200);
		ok(T + '点返回：回到特色功能，变回菜单按钮', !(await sub(page)) && /特色功能/.test(await title(page)));
		if (!pc) {
			await page.click('#menuBtn'); await page.waitForTimeout(500);
			ok(T + '菜单按钮照旧打开菜单', await page.evaluate(() => document.getElementById('side').classList.contains('open')));
			await page.locator('#scrim').click({ position: { x: 5, y: 300 }, force: true }).catch(() => {}); await page.evaluate(() => document.getElementById('scrim').click()); await page.waitForTimeout(500);
		}
		// 首页卡片点进去也是返回；底部快捷栏进的是菜单
		await page.click('#auGo [data-augo="wd"]'); await page.waitForTimeout(1000);
		await page.click('#wdBody [data-goauto]'); await page.waitForTimeout(1000);
		ok(T + '断线记录里点「特色功能」：返回按钮，返回两次回到特色功能', (await sub(page)) && /特色功能/.test(await title(page)));
		await page.goBack(); await page.waitForTimeout(900);
		ok(T + '浏览器返回：回到断线记录，还是返回按钮', (await sub(page)) && /断线记录/.test(await title(page)));
		await page.goBack(); await page.waitForTimeout(900);
		ok(T + '再返回：特色功能，菜单按钮', !(await sub(page)) && /特色功能/.test(await title(page)));
		await ctx.close();
	}
	await b.close();
	console.log(res.bad ? `✗ ${res.bad} 项没过` : `通过 ${res.length}/${res.length}`);
})();
