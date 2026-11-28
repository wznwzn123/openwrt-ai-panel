// 覆写设置 / 插件设置里的文件框（规则、Hosts 这类）读失败时（用户 11/29 02:10 报「覆写设置 → 规则设置」两个框是空的）：
// 以前当成空文件显示，在空框里写了再保存会把真的规则文件盖掉。现在：读到以前不能改；读失败先自动再试一次，
// 还不行写原因 +「重试」，不能改也不能保存；点「重试」读到了恢复正常
// 用法：node owfile.js [--shots]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { respond } = require('./mock');

const ROOT = (process.env.PANEL_WWW || path.join(__dirname, '..', '..', 'src', 'www'));
const OUT = path.join(__dirname, 'shots');
const SHOTS = process.argv.includes('--shots');
const results = [], problems = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };

async function open(browser, ctl, vp, dark) {
	const ctx = await browser.newContext({ viewport: vp || { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: !vp || vp.width < 900, hasTouch: !vp || vp.width < 900, colorScheme: dark ? 'dark' : 'light' });
	const page = await ctx.newPage();
	const calls = [];
	page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
	page.on('console', (m) => { if (m.type() === 'error' && !/serviceWorker|sw\.js|Failed to load resource/.test(m.text())) problems.push('控制台：' + m.text()); });
	await page.route('http://panel.test/**', async (route) => {
		const u = new URL(route.request().url());
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const body = JSON.parse(route.request().postData() || '{}');
			const p = body.params || {};
			calls.push({ m: body.method, p });
			if (body.method === 'panel/file_read' && /openclash_custom_rules/.test(p.name || '')) {
				ctl.reads++;
				if (ctl.mode === 'hang') return; // 一直不回：面板自己超时
				if (ctl.mode === 'fail') return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: -32000, message: '路由器忙，稍后再试' } }) });
				if (ctl.mode === 'flaky' && ctl.reads === 1) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: -32000, message: '路由器忙' } }) });
				if (ctl.delay) await new Promise((r) => setTimeout(r, ctl.delay));
			}
			const result = respond(body.method, p);
			await new Promise((r) => setTimeout(r, 20));
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: body.id, result }) });
		}
		let f = path.join(ROOT, u.pathname);
		if (f.endsWith('/')) f += 'index.html';
		if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
		const ct = f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'application/octet-stream';
		return route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(f) });
	});
	await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_owtab', 'rules'); window.confirmQueue = []; });
	await page.goto('http://panel.test/panel/?p=ow');
	await page.waitForTimeout(1500);
	return { page, ctx, calls };
}
// 「规则设置」那一栏：打开自定义规则的开关，文件框才出来
async function rulesTab(page) {
	const chip = page.locator('#owSeg .chip', { hasText: '规则设置' });
	if (await chip.count()) { await chip.first().click(); await page.waitForTimeout(400); }
	const sw = page.locator('#owBody [data-o="enable_custom_clash_rules"] .sw input');
	if (!(await sw.isChecked())) { await sw.click({ force: true }); await page.waitForTimeout(300); }
}
const ROW = '#owBody [data-o="custom_rules"]';

(async () => {
	const browser = await chromium.launch();
	if (SHOTS) fs.mkdirSync(OUT, { recursive: true });

	// 1. 读得到：内容显示出来，能改、能保存（带打开时的摘要）
	{
		const ctl = { mode: 'ok', reads: 0 };
		const { page, ctx, calls } = await open(browser, ctl);
		await rulesTab(page); await page.waitForTimeout(500);
		const v = await page.inputValue(ROW + ' textarea').catch(() => '');
		ok('读得到：规则内容显示出来', v.includes('DOMAIN-SUFFIX,douyin.com'), v.slice(0, 60));
		ok('读得到：框能改', !(await page.locator(ROW + ' textarea').evaluate((t) => t.readOnly)));
		await page.fill(ROW + ' textarea', v + '- DOMAIN,a.com,DIRECT\n'); await page.waitForTimeout(200);
		ok('改了出现保存条', await page.locator('#owBody .savebar:not(.hidden)').count() === 1);
		await ctx.close();
	}
	// 2. 读得慢：读到以前框是只读的，打字进不去；读到以后正常
	{
		const ctl = { mode: 'ok', reads: 0, delay: 2500 };
		const { page, ctx } = await open(browser, ctl);
		await rulesTab(page);
		const busy = await page.locator(ROW + ' textarea').evaluate((t) => [t.readOnly, t.placeholder]).catch(() => [false, '']);
		ok('读取中：框只读、写「读取中…」', busy[0] === true && busy[1] === '读取中…', JSON.stringify(busy));
		await page.locator(ROW + ' textarea').type('abc', { timeout: 1000 }).catch(() => {});
		ok('读取中打字不算改动（不出保存条）', await page.locator('#owBody .savebar:not(.hidden)').count() === 0);
		await page.waitForTimeout(3200);
		const v = await page.inputValue(ROW + ' textarea').catch(() => '');
		ok('读到以后显示真的内容、能改', v.includes('douyin.com') && !v.includes('abc') && !(await page.locator(ROW + ' textarea').evaluate((t) => t.readOnly)), v.slice(0, 40));
		await ctx.close();
	}
	// 3. 第一次失败、自动再试一次成功：正常显示
	{
		const ctl = { mode: 'flaky', reads: 0 };
		const { page, ctx } = await open(browser, ctl);
		await rulesTab(page); await page.waitForTimeout(2600);
		const v = await page.inputValue(ROW + ' textarea').catch(() => '');
		ok('第一次读失败自动再试一次就读到了', v.includes('douyin.com') && ctl.reads === 2, 'reads=' + ctl.reads);
		await ctx.close();
	}
	// 4. 一直失败：写原因 +「重试」，没有可编辑的框，不出保存条；点「重试」读到了恢复
	for (const [w, dark] of [[320, false], [390, true], [430, false], [1280, false]]) {
		const T = '［' + w + (dark ? ' 深色' : '') + '］';
		const ctl = { mode: 'fail', reads: 0 };
		const { page, ctx, calls } = await open(browser, ctl, w === 390 && dark ? null : { width: w, height: 844 }, dark);
		await rulesTab(page); await page.waitForTimeout(2600);
		const err = page.locator(ROW + ' .ferr');
		ok('读失败' + T + '：显示原因和「重试」', (await err.count()) === 1 && /没读到：路由器忙/.test(await err.innerText()) && (await err.locator('[data-fretry]').count()) === 1);
		ok('读失败' + T + '：自动再试过一次（共读 2 次）', ctl.reads === 2, 'reads=' + ctl.reads);
		ok('读失败' + T + '：没有能写的框、没有保存条', (await page.locator(ROW + ' textarea').count()) === 0 && (await page.locator('#owBody .savebar:not(.hidden)').count()) === 0);
		const box = await err.boundingBox(), vw = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
		ok('读失败' + T + '：不超出屏幕', box && box.x >= 0 && box.x + box.width <= w + 1 && vw[0] <= vw[1], JSON.stringify(box) + ' ' + vw);
		if (SHOTS) { await err.scrollIntoViewIfNeeded(); await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, 'owfile-fail-' + w + (dark ? '-dark' : '') + '.png') }); }
		// 别的设置照样能改、保存时不会动规则文件
		await page.selectOption('#owBody [data-o="log_level"] select', 'info').catch(() => {});
		const lvl = page.locator('#owSeg .chip', { hasText: '规则设置' });
		ctl.mode = 'ok';
		await err.locator('[data-fretry]').click(); await page.waitForTimeout(900);
		const v = await page.inputValue(ROW + ' textarea').catch(() => '');
		ok('点「重试」' + T + '：读到了、框恢复', v.includes('douyin.com') && (await page.locator(ROW + ' .ferr').count()) === 0, v.slice(0, 40));
		ok('读失败期间没有保存过规则文件' + T, !calls.some((c) => c.m === 'panel/file_save' && /openclash_custom_rules/.test(c.p.name || '')));
		if (SHOTS && w === 390) { await page.locator(ROW).scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, 'owfile-ok-390-dark.png') }); }
		void lvl;
		await ctx.close();
	}
	// 5. 换到别的分组再回来：读失败的那个会重新读
	{
		const ctl = { mode: 'fail', reads: 0 };
		const { page, ctx } = await open(browser, ctl);
		await rulesTab(page); await page.waitForTimeout(2600);
		ctl.mode = 'ok';
		await page.locator('#owSeg .chip').first().click(); await page.waitForTimeout(300);
		await rulesTab(page); await page.waitForTimeout(400);
		ok('读失败的显示一直留着，点「重试」才再读（不会悄悄读一次又空着）', (await page.locator(ROW + ' .ferr').count()) === 1);
		await ctx.close();
	}
	await browser.close();
	let fail = 0;
	for (const [n, c, note] of results) { if (!c) fail++; console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  → ' + note)); }
	if (problems.length) console.log('\n问题：\n' + [...new Set(problems)].join('\n'));
	console.log(`\n通过 ${results.length - fail}/${results.length}`);
	process.exit(fail || problems.some((p) => /页面错误|控制台/.test(p)) ? 1 : 0);
})();
