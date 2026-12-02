// 必须更新装失败宽限 7 天（用户 12/03）：上次没装上的原因、「先用着 还剩 N 天」（这次打开不再拦，下次打开再弹）、
// 过了 7 天「反馈问题」（反馈关了卡片再弹回来）、「再试一次」；没装失败过的照旧只有「一键更新」。320 / 390 深色 / 430 / 电脑截图
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const OUT = path.join(__dirname, 'shots');
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
const TOK = 'testtoken1234567890abc';
const WHY = '新版没能正常启动，已经退回 v6.1.1。原因：面板服务 30 秒内没有回应';
const U = { ufail: null, started: 0, fbdiag: 0 };
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), m = body.method.replace(/^panel\//, '');
		let result;
		if (m === 'update_check') result = { cur: '6.1.1', code: 'ai-full', latest: '6.2.0', notes: '• 修复了影响路由器运行的问题\n• 设置都保留', newer: true, hot: 10, force: true, auto: true, seen: '', ...(U.ufail ? { ufail: U.ufail } : {}) };
		else if (m === 'update_start') { U.started++; result = { started: true }; }
		else if (m === 'update_status') result = { state: 'idle', cur: '6.1.1' };
		else if (m === 'feedback_diag') { U.fbdiag++; result = { text: '面板版本：6.1.1\n更新没装上：v6.2.0 · 3 次 · ' + WHY, hosted: false }; }
		else if (m === 'cloud_info') result = { enabled: false };
		else result = respond(m, body.params || {});
		return res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result })); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
// 卡片里的字和按钮：不重叠、不超出卡片和屏幕
const layout = (p) => p.evaluate(() => {
	const m = document.querySelector('.modal[data-upd]'); if (!m) return 'no modal';
	const box = m.querySelector('.sheet, .box') || m.firstElementChild, B = box.getBoundingClientRect(), bad = [];
	if (B.height > innerHeight * 0.7 + 1) bad.push('卡片超过屏幕 70% 高');
	const els = [...box.querySelectorAll('h3, .cver, .ufail, .cfoot p, .btngrid > .btn')].filter((e) => e.getBoundingClientRect().width);
	for (const e of els) { const r = e.getBoundingClientRect(); if (r.left < B.left - 1 || r.right > B.right + 1 || r.right > innerWidth + 1) bad.push('超出：' + e.textContent.trim().slice(0, 10)); if (e.scrollWidth > e.clientWidth + 1 && e.matches('.btn')) bad.push('按钮字截断：' + e.textContent.trim()); }
	for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { if (els[i].contains(els[j]) || els[j].contains(els[i])) continue; const a = els[i].getBoundingClientRect(), c = els[j].getBoundingClientRect(); if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) bad.push('重叠：' + els[i].textContent.trim().slice(0, 8) + ' × ' + els[j].textContent.trim().slice(0, 8)); }
	return bad.join('；');
});
const card = (p) => p.locator('.modal[data-upd]');
(async () => {
	await new Promise((r) => server.listen(8231, r));
	const browser = await chromium.launch();
	const open = async (vp = { width: 390, height: 844 }, dark = false, mobile = true) => {
		const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
		await page.addInitScript(([t, d]) => { localStorage.setItem('rp_token', t); localStorage.setItem('rp_dark', d ? '1' : '0'); localStorage.setItem('rp_tour6', '1'); }, [TOK, dark]);
		await page.goto('http://localhost:8231/panel/');
		await page.waitForSelector('.modal[data-upd]', { state: 'visible', timeout: 8000 }).catch(() => {});
		await page.waitForTimeout(700);
		return { ctx, page };
	};
	// 1 没装失败过：跟以前一样只有「一键更新」
	U.ufail = null;
	let { ctx, page } = await open();
	let t = await card(page).textContent().catch(() => '');
	ok('没装失败过：标题「需要更新才能继续使用」，只有「一键更新」', (await card(page).count()) === 1 && (await page.textContent('.modal[data-upd] h3')) === '需要更新才能继续使用' && (await page.locator('.modal[data-upd] .btngrid > .btn').count()) === 1 && /一键更新/.test(t) && !/上次没装上|先用着|这个版本必须更新/.test(t) && (t.match(/继续使用/g) || []).length === 1, t);
	await ctx.close();
	// 2 装失败过、7 天宽限里
	U.ufail = { n: 2, why: WHY, left: 6, exp: false };
	({ ctx, page } = await open());
	t = await card(page).textContent().catch(() => '');
	ok('宽限里：写「上次没装上」和原因', /上次没装上/.test(t) && t.includes(WHY), t);
	ok('宽限里：按钮「先用着 还剩 6 天」「再试一次」', /先用着 还剩 6 天/.test(await page.textContent('.modal[data-upd] [data-later]')) && /再试一次/.test(await page.textContent('.modal[data-upd] [data-go]')), t);
	ok('宽限里：排版不重叠、不超出（390）', (await layout(page)) === '', await layout(page));
	await page.screenshot({ path: path.join(OUT, 'ufail-grace-390.png') });
	await page.mouse.click(10, 10); await page.waitForTimeout(500);
	ok('宽限里：点背景关不掉（只能点按钮）', (await card(page).count()) === 1);
	await page.click('.modal[data-upd] [data-later]'); await page.waitForTimeout(800);
	ok('点「先用着」：卡片关掉，面板能用', (await card(page).count()) === 0 && await page.isVisible('#menuBtn'));
	await page.reload(); await page.waitForTimeout(3500);
	ok('同一次打开里刷新：不再拦', (await card(page).count()) === 0);
	await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1500);
	ok('切回面板：也不再拦', (await card(page).count()) === 0);
	await ctx.close();
	({ ctx, page } = await open());
	ok('下次打开（新的一次）：又弹出来', (await card(page).count()) === 1 && /先用着 还剩 6 天/.test(await card(page).textContent()));
	const s0 = U.started;
	await page.click('.modal[data-upd] [data-go]'); await page.waitForTimeout(1200);
	ok('点「再试一次」：开始一键更新', U.started === s0 + 1);
	await ctx.close();
	U.ufail = { n: 1, why: WHY, left: 0, exp: false };
	({ ctx, page } = await open());
	ok('最后几个小时（还剩 0 天也没过期）：写「还剩 1 天」，不写 0 天', /先用着 还剩 1 天/.test(await card(page).textContent()));
	await ctx.close();
	// 3 过了 7 天
	U.ufail = { n: 5, why: WHY, left: 0, exp: true };
	({ ctx, page } = await open());
	t = await card(page).textContent().catch(() => '');
	ok('过了 7 天：按钮「反馈问题」「再试一次」，没有「先用着」', await page.isVisible('.modal[data-upd] [data-fb]') && /反馈问题/.test(await page.textContent('.modal[data-upd] [data-fb]')) && !/先用着/.test(t), t);
	ok('过了 7 天：排版不重叠、不超出（390）', (await layout(page)) === '', await layout(page));
	await page.screenshot({ path: path.join(OUT, 'ufail-exp-390.png') });
	await page.evaluate(() => sessionStorage.setItem('rp_ufok', '6.2.0'));
	await page.click('.modal[data-upd] [data-fb]');
	await page.waitForSelector('.modal textarea[data-tx]', { state: 'visible', timeout: 5000 }).catch(() => {});
	await page.waitForTimeout(600);
	ok('点「反馈问题」：打开问题反馈，写好了版本和原因', (await page.inputValue('.modal textarea[data-tx]').catch(() => '')).includes('v6.2.0 必须更新一直装不上：' + WHY) && (await card(page).count()) === 0, await page.inputValue('.modal textarea[data-tx]').catch(() => ''));
	await page.screenshot({ path: path.join(OUT, 'ufail-fb-390.png') });
	await page.click('.modal [data-v="close"]');
	await page.waitForSelector('.modal[data-upd]', { state: 'visible', timeout: 6000 }).catch(() => {});
	await page.waitForTimeout(500);
	ok('关掉反馈：卡片又弹回来（过了 7 天点过「先用着」也不算）', (await card(page).count()) === 1 && await page.isVisible('.modal[data-upd] [data-fb]'));
	await ctx.close();
	// 4 各种屏幕：320 / 390 深色 / 430 / 电脑
	for (const [nm, vp, dark, mob] of [['320', { width: 320, height: 640 }, false, true], ['390-dark', { width: 390, height: 844 }, true, true], ['430', { width: 430, height: 932 }, false, true], ['pc', { width: 1280, height: 800 }, false, false]]) {
		for (const exp of [false, true]) {
			U.ufail = { n: 3, why: WHY, left: 6, exp };
			({ ctx, page } = await open(vp, dark, mob));
			const lay = await layout(page);
			ok(`${nm}：${exp ? '过了 7 天' : '宽限里'}的卡片排版不重叠、不超出、不截断`, (await card(page).count()) === 1 && lay === '', lay);
			await page.screenshot({ path: path.join(OUT, `ufail-${exp ? 'exp' : 'grace'}-${nm}.png`) });
			await ctx.close();
		}
	}
	await browser.close(); server.close();
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
	if (problems.length) console.log('\n问题：\n' + problems.join('\n'));
	console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	process.exit(results.every((r) => r[1]) && !problems.some((x) => /页面错误/.test(x)) ? 0 : 1);
})();
