// #96 开发者给这台推了版本（用户 11/30 03:17 弹窗定）：打开面板弹小卡片「开发者给这台推了 vX」（开发者那句话、现在 → 推的版本）；
// 「不装」告诉官网；「装」走一键更新的进度；跟别的弹窗排队、这次打开只弹一次；「检查更新」里有一行「看看」；推送点进来（?ask=vpush）直接弹；
// 推的正式新版本跟平常的新版本卡片一样时不重复弹；320 / 390 深色 / 430 / 电脑：小卡片、不横向滚动、按钮看得到
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel');
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
const VP = { id: 'abcd2345', ch: 'beta', ver: '6.0.4', tag: 'v6.0.4', note: '修了你反馈的覆写设置自定义规则打不开的问题', exp: Date.now() + 6 * 864e5, up: true };
const S = { vp: null, latest: '6.0.2', calls: [], seq: [] };
function handle(m, p) {
	S.calls.push({ m, p });
	if (m === 'update_check') return { cur: '6.0.2', pv: '6.0.2-h5', hot: 5, code: 'hosted-ai', latest: S.latest, notes: '- 修了一些问题', newer: S.latest !== '6.0.2', force: false, seen: '', auto: true, ...(S.vp ? { vpush: S.vp } : {}) };
	if (m === 'vpush_answer') { if (p.ok) { S.seq = [{ state: 'downloading', msg: '正在下载新版安装包' }, { state: 'installing', msg: '正在安装 v6.0.4' }, { state: 'done', msg: '已更新到 v6.0.4' }]; return { started: true }; } S.vp = null; return { ok: true }; }
	if (m === 'update_status') return S.seq.shift() || { state: 'idle' };
	if (m === 'notices') return { ...mock.respond('notices', {}), ann: [] };
	if (m === 'fb_replies') return { list: [] };
	return mock.respond(m, p);
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
	const u = new URL(req.url, 'http://x'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'); try { return J({ jsonrpc: '2.0', id: body.id, result: handle(body.method.replace(/^panel\//, ''), body.params || {}) }); } catch (e) { return J({ jsonrpc: '2.0', id: body.id, error: { code: -32000, message: e.message } }); } }
	if (u.pathname.startsWith('/cloud/')) return J({ ok: true, subs: [] });
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
	if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f));
}); });
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const SHOT = path.join(__dirname, 'shots');
const geo = (page) => page.evaluate(() => {
	const m = document.querySelector('.modal[data-vp] .modalbox'); if (!m) return null;
	const r = m.getBoundingClientRect(), Wd = document.documentElement.clientWidth, H = innerHeight;
	const btns = [...m.querySelectorAll('.cfoot .btn')].map((b) => b.getBoundingClientRect());
	const h3 = m.querySelector('h3').getBoundingClientRect();
	return { h: r.height, left: r.left, right: r.right, Wd, H, sw: document.documentElement.scrollWidth, btnIn: btns.length === 2 && btns.every((b) => b.bottom <= r.bottom + 0.5 && b.right <= r.right + 0.5 && b.left >= r.left - 0.5), h3In: h3.right <= r.right + 0.5 };
});
const fakePop = (pg, on) => pg.evaluate((on) => { if (on) { const d = document.createElement('div'); d.className = 'modal'; d.id = 'fakepop'; document.body.appendChild(d); } else { document.getElementById('fakepop').remove(); dispatchEvent(new Event('cmcp-popfree')); } }, on);
const open = async (browser, w, h, dark, url, init) => {
	const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' });
	const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误［' + w + '］：' + e.message));
	await page.addInitScript((init) => { localStorage.setItem('rp_token', 'testtoken1234567890abc'); if (matchMedia('(prefers-color-scheme: dark)').matches) localStorage.setItem('rp_dark', '1'); if (init) eval(init); }, init || '');
	await page.goto('http://localhost:8179/panel/' + (url || '')); return { ctx, page };
};
(async () => {
	await new Promise((r) => server.listen(8179, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of [[320, 568, false], [390, 844, true], [430, 932, false], [1280, 800, false]]) {
		const T = `［${w}${dark ? ' 深色' : ''}］`;
		Object.assign(S, { vp: { ...VP }, latest: '6.0.2', calls: [], seq: [] });
		let { ctx, page } = await open(browser, w, h, dark);
		await W(3500);
		ok('打开面板：弹「开发者给这台推了 v6.0.4」' + T, (await page.locator('.modal[data-vp]').count()) === 1);
		const txt = (await page.textContent('.modal[data-vp]')) || '';
		ok('卡片：现在 → 推的版本、尝鲜版、开发者那句话、不断网；按钮「不装」「装 v6.0.4」' + T, /开发者给这台推了 v6\.0\.4/.test(txt) && /v6\.0\.2/.test(txt) && /尝鲜版/.test(txt) && txt.includes(VP.note) && /不会断网/.test(txt) && /不装/.test(txt) && /装 v6\.0\.4/.test(txt), txt.slice(0, 200));
		const g = await geo(page);
		ok('小卡片：手机上不超过屏幕的 70%、左右不贴边、不横向滚动、标题和按钮都在卡片里' + T, g && (w >= 900 || g.h <= g.H * 0.7 + 1) && g.left >= 8 && g.Wd - g.right >= 8 && g.sw <= g.Wd && g.btnIn && g.h3In, JSON.stringify(g));
		await page.screenshot({ path: path.join(SHOT, `vpush-${w}${dark ? '-dark' : ''}.png`) });
		if (w === 320 || w === 1280) {
			// 点「装」：告诉路由器装推的版本，出一键更新的进度
			await page.click('.modal[data-vp] [data-go]'); await W(2500);
			ok('点「装」：路由器装推的版本（vpush_answer ok）、出更新进度' + T, S.calls.some((c) => c.m === 'vpush_answer' && c.p.ok === true && c.p.id === VP.id) && (await page.locator('.modal[data-upd]').count()) === 1 && !S.calls.some((c) => c.m === 'update_start'));
			await W(5000);
			ok('装好：进度显示已更新' + T, /已更新到 v6\.0\.4/.test((await page.textContent('.modal[data-upd]')) || ''));
			await page.screenshot({ path: path.join(SHOT, `vpush-go-${w}.png`) });
		} else {
			await page.click('.modal[data-vp] [data-no]'); await W(900);
			ok('点「不装」：告诉路由器（vpush_answer ok:false）、卡片关掉、提示' + T, S.calls.some((c) => c.m === 'vpush_answer' && c.p.ok === false) && (await page.locator('.modal[data-vp]').count()) === 0 && /已告诉开发者：不装/.test(await page.textContent('body')));
		}
		await ctx.close();
	}
	// 这次打开只弹一次；别的弹窗开着时排队；「检查更新」里有一行「看看」
	{
		const T = '［390］';
		Object.assign(S, { vp: { ...VP }, latest: '6.0.2', calls: [], seq: [] });
		let { ctx, page } = await open(browser, 390, 844, false, '', "sessionStorage.setItem('rp_vp', 'abcd2345')");
		await W(3500);
		ok('这次打开已经弹过（同一个推送）：不再弹' + T, (await page.locator('.modal[data-vp]').count()) === 0);
		await page.click('[data-p="more"]').catch(() => {}); await page.evaluate(() => { const b = document.querySelector('#sidenav button[data-p="more"]'); if (b) b.click(); }); await W(1200);
		await page.click('[data-t="update"]'); await W(1800);
		const t = (await page.textContent('.modal')) || '';
		ok('「检查更新」里：开发者给这台推了 v6.0.4（尝鲜版）、那句话、「看看」' + T, /开发者给这台推了 v6\.0\.4（尝鲜版）/.test(t) && t.includes(VP.note) && await page.isVisible('.modal [data-vpgo]'), t.slice(0, 200));
		const rowOk = await page.evaluate(() => { const r = document.querySelector('.vprow'), b = r.querySelector('.btn').getBoundingClientRect(), x = r.getBoundingClientRect(); return b.right <= x.right + 0.5 && document.documentElement.scrollWidth <= document.documentElement.clientWidth; });
		ok('那一行：按钮在框里、不横向滚动' + T, rowOk);
		await page.screenshot({ path: path.join(SHOT, 'vpush-sheet-390.png') });
		await page.click('.modal [data-vpgo]'); await W(1000);
		ok('点「看看」：弹出推送卡片（只剩这一个弹窗）' + T, (await page.locator('.modal[data-vp]').count()) === 1 && (await page.locator('.modal').count()) === 1);
		await ctx.close();
		// 排队
		Object.assign(S, { vp: { ...VP }, calls: [] });
		({ ctx, page } = await open(browser, 390, 844, false, '', "window.__fp = 1"));
		await page.evaluate(() => { const d = document.createElement('div'); d.className = 'modal'; d.id = 'fakepop'; document.body.appendChild(d); });
		await W(3500);
		ok('别的弹窗开着：先不弹' + T, (await page.locator('.modal[data-vp]').count()) === 0);
		await fakePop(page, false); await W(1200);
		ok('前一个关掉：接着弹' + T, (await page.locator('.modal[data-vp]').count()) === 1);
		await ctx.close();
		// 推送点进来
		Object.assign(S, { vp: { ...VP }, calls: [] });
		({ ctx, page } = await open(browser, 390, 844, false, '?p=home&ask=vpush', "sessionStorage.setItem('rp_vp', 'abcd2345')"));
		await W(3500);
		ok('推送点进来（?ask=vpush）：就算这次弹过也弹' + T, (await page.locator('.modal[data-vp]').count()) === 1);
		await ctx.close();
		Object.assign(S, { vp: null, calls: [] });
		({ ctx, page } = await open(browser, 390, 844, false, '?p=home&ask=vpush'));
		await W(3500);
		ok('推送点进来但已经撤回或过期：提示一下，不弹' + T, (await page.locator('.modal[data-vp]').count()) === 0 && /开发者的推送已经撤回或过期了/.test(await page.textContent('body')));
		await ctx.close();
		// 推的就是新的正式版：平常的新版本卡片已经弹了，不重复弹
		Object.assign(S, { vp: { ...VP, ch: 'stable', ver: '6.0.3', tag: 'v6.0.3' }, latest: '6.0.3', calls: [] });
		({ ctx, page } = await open(browser, 390, 844, false));
		await W(3500);
		ok('推的是新的正式版：只弹平常的新版本卡片，不重复' + T, (await page.locator('.modal[data-vp]').count()) === 0 && (await page.locator('.modal[data-upd]').count()) === 1);
		await ctx.close();
	}
	await browser.close(); server.close();
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
	if (problems.length) console.log('\n问题：\n' + problems.join('\n'));
	console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	process.exit(problems.length ? 1 : 0);
})();
