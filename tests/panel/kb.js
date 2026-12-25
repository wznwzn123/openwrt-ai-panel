// 输入法挡住弹窗（12/03 晚，用户截图：访客 / 设备限速弹窗的输入框被输入法挡住）
// 两种浏览器都模拟：
//   A. 安卓 Chrome / Edge（interactive-widget=resizes-content）和 App：键盘弹出时页面本身变矮
//   B. iOS Safari 等：页面高度不变，只有可见区域（visualViewport）变矮
// 查：弹窗整个在键盘上面、正在输入的框看得见、底部导航淡出；键盘收起后都恢复
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const ROOT = (process.env.PANEL_WWW || path.join(__dirname, '..', '..', 'src', 'www'));
const OUT = path.join(__dirname, 'shots');
fs.mkdirSync(OUT, { recursive: true });
const results = [], problems = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };
const KB = 300; // 模拟的键盘高度

async function open(browser, opt) {
	const ctx = await browser.newContext({ viewport: { width: opt.w, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: opt.dark ? 'dark' : 'light' });
	const page = await ctx.newPage();
	page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
	await page.route('http://panel.test/**', async (route) => {
		const u = new URL(route.request().url());
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const body = JSON.parse(route.request().postData() || '{}');
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(require('./mock').reply(body.id, body.method, body.params || {})) });
		}
		let f = path.join(ROOT, u.pathname);
		if (f.endsWith('/')) f += 'index.html';
		if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
		return route.fulfill({ status: 200, contentType: f.endsWith('.html') ? 'text/html' : 'text/javascript', body: fs.readFileSync(f) });
	});
	await page.addInitScript((ios) => {
		localStorage.setItem('rp_token', 'testtoken1234567890');
		if (!ios) return;
		// iOS 那样：可见区域单独变矮，页面不变。用假的 visualViewport，__vvCut 是键盘挡住的高度
		const t = new EventTarget(); window.__vvCut = 0;
		Object.defineProperty(t, 'height', { get: () => innerHeight - window.__vvCut });
		Object.defineProperty(t, 'width', { get: () => innerWidth });
		Object.defineProperty(t, 'offsetTop', { get: () => 0 });
		Object.defineProperty(t, 'offsetLeft', { get: () => 0 });
		Object.defineProperty(t, 'scale', { get: () => 1 });
		Object.defineProperty(window, 'visualViewport', { get: () => t, configurable: true });
		window.__vvSet = (h) => { window.__vvCut = h; t.dispatchEvent(new Event('resize')); };
	}, !!opt.ios);
	await page.goto('http://panel.test/panel/?p=wifi'); await page.waitForTimeout(2200);
	return { page, ctx };
}

const state = (page) => page.evaluate(() => {
	const box = [...document.querySelectorAll('.modal .modalbox')].pop(), inp = document.activeElement, dock = document.querySelector('.dock');
	const vis = window.visualViewport ? visualViewport.height : innerHeight;
	const b = box && box.getBoundingClientRect(), r = inp && inp.getBoundingClientRect();
	return { kbon: document.documentElement.classList.contains('kbon'), kb: getComputedStyle(document.documentElement).getPropertyValue('--kb').trim(), vis, boxTop: b && Math.round(b.top), boxBottom: b && Math.round(b.bottom), inTop: r && Math.round(r.top), inBottom: r && Math.round(r.bottom), focus: inp && inp.tagName, dockOp: dock && getComputedStyle(dock).opacity, dockVis: dock && getComputedStyle(dock).visibility };
});

(async () => {
	const browser = await chromium.launch();
	for (const [w, dark, ios] of [[320, true, false], [390, false, false], [430, false, false], [390, true, true], [320, false, true]]) {
		const T = `[${w}${dark ? ' 深色' : ''} ${ios ? 'iOS 方式' : '安卓方式'}] `;
		const { page, ctx } = await open(browser, { w, dark, ios });
		if (w === 320 && !ios) ok('viewport 带 interactive-widget=resizes-content（安卓 Chrome / Edge 108 起靠它让页面跟着键盘变矮）', /interactive-widget=resizes-content/.test(await page.getAttribute('meta[name="viewport"]', 'content')));
		await page.locator('#wfGuest .wfg [data-gu="lim"]').click(); await page.waitForTimeout(800);
		const inp = page.locator('.modal [data-r="up"]').last();
		await inp.focus(); await page.waitForTimeout(100);
		let s0 = await state(page);
		ok(T + '只是点进输入框、键盘还没出来：不算键盘开着', !s0.kbon && s0.dockOp === '1', JSON.stringify(s0));
		// 键盘弹出
		if (ios) await page.evaluate((h) => window.__vvSet(h), KB); else await page.setViewportSize({ width: w, height: 844 - KB });
		await page.waitForTimeout(500);
		let s = await state(page);
		ok(T + '键盘开着：标出来（kbon）', s.kbon, JSON.stringify(s));
		ok(T + '弹窗整个在键盘上面', s.boxBottom <= s.vis + 1 && s.boxTop >= 0, JSON.stringify(s));
		ok(T + '正在输入的框看得见', s.focus === 'INPUT' && s.inTop >= 0 && s.inBottom <= s.vis, JSON.stringify(s));
		ok(T + '底部导航淡出', s.dockOp === '0' && s.dockVis === 'hidden', JSON.stringify(s));
		if (ios) ok(T + '页面没变矮：弹窗底下垫了键盘的高度（--kb）', s.kb === KB + 'px', s.kb);
		else ok(T + '页面跟着变矮：不用再垫（--kb 0）', s.kb === '0px', s.kb);
		await page.screenshot({ path: path.join(OUT, `kb-${w}${dark ? '-dark' : ''}${ios ? '-ios' : ''}.png`), clip: { x: 0, y: 0, width: w, height: s.vis } });
		// 键盘收起（输入框还聚焦着：安卓按返回键收键盘就是这样）
		if (ios) await page.evaluate(() => window.__vvSet(0)); else await page.setViewportSize({ width: w, height: 844 });
		await page.waitForTimeout(500);
		s = await state(page);
		ok(T + '键盘收起：恢复（不垫、弹窗回到中间）', !s.kbon && s.kb === '0px' && Math.abs((s.boxTop + s.boxBottom) / 2 - 422) < 14, JSON.stringify(s));
		// 关掉弹窗：底部导航回来
		await page.evaluate(() => document.activeElement && document.activeElement.blur());
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => (x._close ? x._close(null) : x.remove()))); await page.waitForTimeout(500);
		s = await state(page);
		ok(T + '关掉弹窗：底部导航回来', s.dockOp === '1' && s.dockVis === 'visible', JSON.stringify(s));
		// 转屏 / 窗口变小（没在打字）：不能当成键盘
		await page.setViewportSize({ width: w, height: 600 }); await page.waitForTimeout(400);
		s = await state(page);
		ok(T + '没在打字时页面变矮（转屏、分屏）：不当成键盘', !s.kbon && s.dockOp === '1', JSON.stringify(s));
		await ctx.close();
	}
	await browser.close();
	let pass = 0; for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '  ' + note.slice(0, 400))); if (c) pass++; }
	console.log(`\n通过 ${pass}/${results.length}`);
	process.exit(pass === results.length ? 0 : 1);
})();
