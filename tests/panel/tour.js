// 6.0 新手引导：第一次打开（含升级的老用户；6.4 起所有人重新出一遍，用户 12/23 21:45）出 5 步——左上角图标是菜单、菜单里的「AI 助手」（自己打开菜单）、下拉刷新、铃铛、底部快捷栏；
// 每步高亮那一处、卡片不出屏幕；能跳过；看过不再出；有弹窗时不出；电脑宽屏换成「点 ● 在线 刷新」。
// 同时测：下拉刷新（拉够了刷新、拉一点不刷新、有弹窗不刷新）、点「● 在线」刷新、左上角图标打开菜单
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots'); fs.mkdirSync(SHOT, { recursive: true });
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
const S = { n: 0, ann: null, pop: [] };
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
	const u = new URL(req.url, 'http://x'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'); const m = body.method.replace(/^panel\//, ''); if (m === 'overview') S.n++;
		// 重要公告 弹过的记在「路由器」上（S.pop），同一条不再弹
		if (m === 'notices' && S.ann) { const r = mock.respond(m, {}); return J({ jsonrpc: '2.0', id: body.id, result: { ...r, ann: [S.ann], seen: { ...r.seen, pop: S.pop.slice() } } }); }
		if (m === 'notices_seen' && body.params && body.params.pop) S.pop.push(body.params.pop);
		try { return J({ jsonrpc: '2.0', id: body.id, result: mock.respond(m, body.params || {}) }); } catch (e) { return J({ jsonrpc: '2.0', id: body.id, error: { code: -32000, message: e.message } }); } }
	if (u.pathname.startsWith('/cloud/')) return J({ error: 'x' });
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
	if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(fs.readFileSync(f));
}); });
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const inView = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1 && r.top >= 0 && r.bottom <= innerHeight + 1; }, sel);
// 用 CDP 模拟手指从 y0 拉到 y1
async function drag(page, x, y0, y1) {
	const c = await page.context().newCDPSession(page);
	await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: y0 }] });
	for (let i = 1; i <= 10; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y0 + ((y1 - y0) * i) / 10 }] }); await W(16); }
	await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}
(async () => {
	await new Promise((r) => server.listen(8173, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of [[320, 640, false], [390, 844, true], [430, 932, false]]) {
		const T = `（${w}${dark ? ' 深色' : ''}）`;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tourtest', '1'); localStorage.setItem('rp_ckat', String(Date.now())); /* 刚自动检查过：它也读概览，会数进去 */ });
		// 用户 11/26：一进去就出来
		await page.goto('http://localhost:8173/panel/?p=home'); await W(2500);
		ok('一打开：2 秒内出引导' + T, await page.isVisible('.tour'), JSON.stringify(await page.evaluate(() => ({ dot: document.getElementById('statusDot').className, modal: [...document.querySelectorAll('.modal')].map((m) => m.textContent.slice(0, 40)), url: location.href }))));
		if (!(await page.isVisible('.tour'))) break;
		let t = await page.textContent('.tourcard');
		ok('第 1 步：左上角图标是菜单，写着从这里切换' + T, /点按这里打开菜单/.test(t) && /切换/.test(t) && /1 \/ 6/.test(t), t);
		const hb = await page.locator('.tourhole').boundingBox(), mb = await page.locator('#menuBtn').boundingBox();
		ok('高亮框罩住左上角图标' + T, hb && mb && hb.x <= mb.x && hb.y <= mb.y && hb.x + hb.width >= mb.x + mb.width && hb.y + hb.height >= mb.y + mb.height);
		ok('卡片在屏幕里' + T, await inView(page, '.tourcard'));
		await page.screenshot({ path: path.join(SHOT, `tour-1-${w}${dark ? '-dark' : ''}.png`) });
		await page.click('.tournext'); await W(900);
		t = await page.textContent('.tourcard');
		const ab = await page.locator('#sidenav .navtop[data-p="aic"]').boundingBox(), hb2 = await page.locator('.tourhole').boundingBox();
		ok('第 2 步：自己打开菜单，圈住「AI 助手」' + T, /AI 助手/.test(t) && await page.evaluate(() => document.getElementById('side').classList.contains('open')) && ab && hb2 && hb2.x <= ab.x + 1 && hb2.y <= ab.y && hb2.x + hb2.width >= ab.x + ab.width - 1 && hb2.y + hb2.height >= ab.y + ab.height && hb2.height < ab.height + 20, JSON.stringify([ab, hb2]));
		ok('第 2 步：卡片在屏幕里，不挡住「AI 助手」' + T, await inView(page, '.tourcard') && (await page.locator('.tourcard').boundingBox()).y >= ab.y + ab.height);
		await page.screenshot({ path: path.join(SHOT, `tour-ai-${w}${dark ? '-dark' : ''}.png`) });
		await page.click('.tournext'); await W(700);
		ok('下一步：菜单自己收起' + T, await page.evaluate(() => !document.getElementById('side').classList.contains('open')) && await page.isVisible('.tour'));
		t = await page.textContent('.tourcard');
		const box = (q) => page.locator(q).boundingBox(), cover = (o, i) => o && i && o.x <= i.x + 1 && o.y <= i.y + 1 && o.x + o.width >= Math.min(w - 5, i.x + i.width) - 1 && o.y + o.height >= i.y + i.height - 1;
		{ const hole = await box('.tourhole'), a1 = await box('#ltT'), a2 = await box('#statusPill'); ok('第 3 步：点标题刷新，圈住大标题和「在线」那行' + T, /点按标题刷新/.test(t) && /下拉也可刷新/.test(t) && await inView(page, '.tourcard') && cover(hole, a1) && cover(hole, a2) && hole.height < a1.height + a2.height + 40, JSON.stringify([hole, a1, a2])); }
		await page.screenshot({ path: path.join(SHOT, `tour-2-${w}${dark ? '-dark' : ''}.png`) });
		await page.click('.tournext'); await W(1000);
		ok('第 4 步：自己滑下去，标题收到顶部' + T, /上滑时标题收到顶部/.test(await page.textContent('.tourcard')) && await inView(page, '.tourcard') && await page.evaluate(() => scrollY > 40 && document.getElementById('topbar').classList.contains('col')), String(await page.evaluate(() => scrollY)));
		await page.screenshot({ path: path.join(SHOT, `tour-3-${w}${dark ? '-dark' : ''}.png`) });
		await page.click('.tournext'); await W(900);
		ok('第 5 步：滑回去了，铃铛是通知' + T, /通知在这里/.test(await page.textContent('.tourcard')) && await inView(page, '.tourcard') && await page.evaluate(() => scrollY === 0));
		await page.click('.tournext'); await W(400);
		t = await page.textContent('.tourcard');
		ok('第 6 步：底部快捷栏，卡片在它上面，按钮是「知道了」，没有「跳过」' + T, /常用操作/.test(t) && /按住左右滑动/.test(t) && /知道了/.test(t) && !(await page.isVisible('.tourskip')) && (await page.locator('.tourcard').boundingBox()).y < (await page.locator('#dock').boundingBox()).y);
		await page.screenshot({ path: path.join(SHOT, `tour-4-${w}${dark ? '-dark' : ''}.png`) });
		await page.click('.tournext'); await W(300);
		ok('看完：关掉，记下来' + T, !(await page.isVisible('.tour')) && (await page.evaluate(() => localStorage.getItem('rp_tour711'))) === '1');
		await page.reload(); await W(6000);
		ok('再打开：不再出' + T, !(await page.isVisible('.tour')));
		// 下拉刷新
		const n0 = S.n;
		await drag(page, w / 2, 120, 160); await W(800);
		ok('拉一点点：不刷新' + T, S.n === n0, `${n0} → ${S.n}`);
		await page.evaluate(() => { window.__ptrSeen = false; new MutationObserver(() => { if (document.getElementById('ptr').classList.contains('run')) window.__ptrSeen = true; }).observe(document.getElementById('ptr'), { attributes: true }); });
		await drag(page, w / 2, 120, 320); await W(200);
		ok('拉够了：顶上出现转圈' + T, await page.evaluate(() => window.__ptrSeen));
		await W(1500);
		ok('拉够了：刷新，转圈收起' + T, S.n > n0 && !(await page.evaluate(() => document.getElementById('ptr').classList.contains('run'))), `${n0} → ${S.n}`);
		const n1 = S.n;
		await page.click('#statusPill'); await W(1500);
		ok('点「● 在线」：刷新' + T, S.n > n1);
		await page.click('#menuBtn'); await W(500);
		ok('点左上角图标：打开菜单' + T, await page.evaluate(() => document.getElementById('side').classList.contains('open')));
		const n2 = S.n;
		await drag(page, w - 20, 120, 360); await W(1200);
		ok('菜单开着时下拉：不刷新' + T, S.n === n2);
		ok('不横向滚动' + T, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
		ok('浏览器自己的下拉重新加载关掉了' + T, await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY === 'contain'));
		await ctx.close();
	}
	// 老用户（以前看过 rp_tour64 的）：重新出一遍；停在「AI 助手」那步点跳过，菜单也收起；家人账号没有这一步
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误（老用户）：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tourtest', '1'); localStorage.setItem('rp_tour6', '1'); localStorage.setItem('rp_tour64', '1'); localStorage.setItem('rp_tour', '9'); });
		await page.goto('http://localhost:8173/panel/?p=home'); await W(2500); ok('看过老引导的：重新出一遍', await page.isVisible('.tour'));
		await page.click('.tournext'); await W(900); await page.click('.tourskip'); await W(600);
		ok('停在 AI 助手那步点「跳过」：菜单也收起，停在原来的页面', !(await page.isVisible('.tour')) && await page.evaluate(() => !document.getElementById('side').classList.contains('open') && !document.getElementById('scrim').classList.contains('open')) && await page.isVisible('#p-home'));
		await page.reload(); await W(3000); ok('只出这一遍', !(await page.isVisible('.tour'))); await ctx.close();
	}
	// 有 AI 连接器、没看过「AI 助手」小卡片的：引导开着时小卡片不叠上来，看完引导也不再弹（用户 12/23 21:54）
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const page = await ctx.newPage();
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tourtest', '1'); localStorage.setItem('rp_ai', '1'); });
		await page.goto('http://localhost:8173/panel/?p=home'); await W(6000);
		ok('引导开着：「AI 助手」小卡片不叠上来', await page.isVisible('.tour') && !(await page.$('.aiintro')));
		await page.click('.tourskip'); await W(9000); ok('看完引导：小卡片也不再弹', !(await page.$('.aiintro')) && !(await page.isVisible('.tour'))); await ctx.close();
	}
	// 家人账号：用不了 AI 助手，不出那一步
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const page = await ctx.newPage();
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tourtest', '1'); localStorage.setItem('rp_role', JSON.stringify({ role: 'sub', perms: ['sys', 'net'] })); });
		await page.route('**/cgi-bin/mcp/**', async (r) => { const b = JSON.parse(r.request().postData() || '{}'); if (b.method === 'panel/whoami') return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: b.id, result: { ...mock.respond('whoami', {}), role: 'sub', perms: ['sys', 'net'] } }) }); r.continue(); });
		await page.goto('http://localhost:8173/panel/?p=home'); await W(2500); const t = await page.textContent('.tourcard'); await page.click('.tournext'); await W(700);
		ok('家人账号：没有「AI 助手」那步', /1 \/ 5/.test(t) && /点按标题刷新/.test(await page.textContent('.tourcard')), t); await ctx.close();
	}
	// 跳过
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const page = await ctx.newPage();
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tourtest', '1'); });
		// 新打开默认是首页；一键升级是在「系统操作」点的，刷新后停在那页：都马上出
		await page.goto('http://localhost:8173/panel/'); await W(2500);
		ok('默认首页：也马上出引导', await page.isVisible('.tour'));
		await page.goto('http://localhost:8173/panel/?p=more'); await W(2500);
		ok('在别的页面（升级完刷新后）：也马上出引导', await page.isVisible('.tour'));
		await page.goto('http://localhost:8173/panel/?p=home'); await W(2500);
		await page.click('.tourskip'); await W(300);
		ok('点「跳过」：关掉，以后不再出', !(await page.isVisible('.tour')) && (await page.evaluate(() => localStorage.getItem('rp_tour711'))) === '1');
		await ctx.close();
	}
	// 电脑宽屏：没有菜单那一步，刷新是「点这里」
	{
		const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } }); const page = await ctx.newPage();
		page.on('pageerror', (e) => problems.push('页面错误（电脑）：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tourtest', '1'); });
		await page.goto('http://localhost:8173/panel/?p=home'); await W(6500);
		const t = await page.textContent('.tourcard');
		ok('电脑：第 1 步圈住左边菜单里的「AI 助手」，共 5 步', /AI 助手/.test(t) && /1 \/ 5/.test(t) && await inView(page, '.tourcard'), t);
		await page.screenshot({ path: path.join(SHOT, 'tour-desktop-ai.png') }); await page.click('.tournext'); await W(500);
		ok('电脑：第 2 步「点按标题刷新」，不写下拉', /点按标题刷新/.test(await page.textContent('.tourcard')) && !/下拉/.test(await page.textContent('.tourcard')));
		await page.screenshot({ path: path.join(SHOT, 'tour-desktop.png') });
		await ctx.close();
	}
	// 电脑窗口拉窄：鼠标拉不动页面，还是教「点按这里刷新」（用户 12/23 14:36 问「有教电脑怎么刷新吗」，以前按宽度判断，窄窗口写成往下拉）
	for (const [w, h] of [[700, 800], [390, 800]]) {
		const ctx = await browser.newContext({ viewport: { width: w, height: h } }); const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误（窄窗口）：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tourtest', '1'); });
		await page.goto('http://localhost:8173/panel/?p=home'); await W(6500); await page.click('.tournext'); await W(900); await page.click('.tournext'); await W(900);
		{ const o = await page.evaluate(() => { const h = document.querySelector('.tourhole').getBoundingClientRect(), t = document.querySelector('#ltT').getBoundingClientRect(), p = document.querySelector('#statusPill').getBoundingClientRect(); return [t.top - h.top, h.width - p.width, getComputedStyle(document.querySelector('.tourhole')).borderRadius, h.top <= t.top + 1 && h.bottom >= p.bottom - 1]; }); ok(`电脑窄窗口 ${w}：框是圆角、圈住大标题和「● 在线」`, o[0] >= -3 && o[2] !== '0px' && o[3], JSON.stringify(o)); }
		const t = await page.textContent('.tourcard'); ok(`电脑窄窗口 ${w}：第 3 步是「点按标题刷新」，不写下拉`, /点按标题刷新/.test(t) && !/下拉/.test(t) && /3 \/ 6/.test(t), t);
		await page.screenshot({ path: path.join(SHOT, `tour-narrow-${w}.png`) }); await ctx.close();
	}
	// 自动化环境默认不出（不挡别的测试）
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage();
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		await page.goto('http://localhost:8173/panel/?p=home'); await W(6500);
		ok('自动化测试环境：不出引导', !(await page.isVisible('.tour')));
		await ctx.close();
	}
	// 引导和重要公告 一个接一个，都马上出；同一条公告弹过就不再弹
	{
		S.ann = { id: 'a60', level: 'important', title: '6.0 更新了什么', body: '新手引导、远程页面、分流……', at: Math.floor(Date.now() / 1000) - 60 };
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }); const page = await ctx.newPage();
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tourtest', '1'); });
		await page.goto('http://localhost:8173/panel/'); await W(2500);
		ok('引导和公告不叠在一起：先出引导', await page.isVisible('.tour') && !(await page.$('.modal')));
		await page.click('.tourskip'); await W(1500);
		ok('引导一关，公告马上弹出来', /6\.0 更新了什么/.test((await page.$('.modal')) ? await page.textContent('.modal') : ''), String(S.pop));
		await page.click('.modal [data-v="close"]'); await W(600);
		await page.reload(); await W(3000);
		ok('同一条公告弹过一次，再打开不弹', !(await page.$('.modal')) && S.pop.length === 1);
		await ctx.close();
		S.ann = null;
	}
	await browser.close(); server.close();
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
	console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	if (problems.length) console.log('\n问题：\n - ' + problems.join('\n - '));
	process.exit(problems.length ? 1 : 0);
})();
