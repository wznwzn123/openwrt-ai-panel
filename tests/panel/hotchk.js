// #109 尝鲜「调查问卷」（用户 11/29–11/30 定）：补丁带了要点，只给尝鲜通过的看；
// 用过要点里说的那一页、离开时弹小卡片（装好 2 天都没去过，打开面板时弹）；跟别的弹窗排队；点过（包括「以后再说」、点外面关掉）不再自己弹；
// 「帮助改进、尝鲜」里能再点；这台用不了的页面不列；没选的算没用到；320 / 390 深色 / 430 / 电脑：小卡片、不横向滚动、按钮看得到
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel');
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
const CK = [{ p: 'ow', t: '覆写设置里打开自定义规则' }, { p: 'mon', t: '首页点网速进实时监控' }, { p: 'nksub', t: 'Nikki 订阅页更新订阅' }];
const S = { beta: true, at: 0, done: false, later: false, res: null, calls: [] };
const hc = () => (S.beta ? { base: S.base || '6.0.2', n: 5, at: S.at, checks: CK, done: S.done, later: S.later, res: S.res } : { none: true });
function handle(m, p) {
	S.calls.push({ m, p });
	if (m === 'hot_checks') return hc();
	if (m === 'hot_check_answer') {
		if (p.later) { S.later = true; return { ok: true, later: true }; }
		S.done = true; S.res = p.res; S.note = p.note; return { ok: true, bad: p.res.filter((x) => x === false).length };
	}
	if (m === 'compat_info') return { on: true, beta: S.beta ? { want: true, st: 'ok', ok: true, ver: '', tag: '' } : { want: false, st: 'none' }, last: Math.floor(Date.now() / 1000) - 60, hc: hc() };
	if (m === 'notices') return { ...mock.respond('notices', {}), ann: [] };
	if (m === 'fb_replies') return { list: [] };
	if (m === 'update_check') return { cur: '6.0.2', latest: '6.0.2', newer: false, notes: '' };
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
// 面板脚本包在函数里（没有全局的 go）：点侧边栏换页；折起来的分组用搜索框找出来再点
const nav = (pg, p) => pg.evaluate((p) => {
	let b = document.querySelector('#sidenav button[data-p="' + p + '"]');
	if (!b) { const q = document.getElementById('sideQ'); q.value = { mon: '实时监控', home: '概览', more: '系统操作' }[p] || p; q.dispatchEvent(new Event('input')); b = document.querySelector('#sidenav button[data-p="' + p + '"]'); q.value = ''; }
	if (!b) throw new Error('找不到页面 ' + p);
	b.click(); document.getElementById('sideQ').dispatchEvent(new Event('input'));
}, p);
// 假装有别的弹窗开着（公告这类）：放一个 .modal；关掉 = 拿掉它再发「弹窗空了」
const fakePop = (pg, on) => pg.evaluate((on) => { if (on) { const d = document.createElement('div'); d.className = 'modal'; d.id = 'fakepop'; document.body.appendChild(d); } else { document.getElementById('fakepop').remove(); dispatchEvent(new Event('cmcp-popfree')); } }, on);
const SHOT = path.join(__dirname, 'shots');
const geo = (page) => page.evaluate(() => {
	const m = document.querySelector('.modal[data-hc] .modalbox'); if (!m) return null;
	const r = m.getBoundingClientRect(), Wd = document.documentElement.clientWidth, H = innerHeight;
	const btns = [...m.querySelectorAll('.cfoot .btn')].map((b) => b.getBoundingClientRect());
	const rows = [...m.querySelectorAll('.hck')].map((x) => { const t = x.querySelector('span').getBoundingClientRect(), b = x.querySelector('.hckb').getBoundingClientRect(); return { over: t.right > b.left + 1 && t.bottom > b.top + 1 && b.bottom > t.top + 1, out: b.right > r.right + 0.5 }; });
	return { h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right, Wd, H, sw: document.documentElement.scrollWidth, btnIn: btns.length === 2 && btns.every((b) => b.bottom <= r.bottom + 0.5 && b.right <= r.right + 0.5), rowsOk: rows.every((x) => !x.over && !x.out) };
});
(async () => {
	await new Promise((r) => server.listen(8233, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of [[320, 568, false], [390, 844, true], [430, 932, false], [1280, 800, false]]) {
		const T = `［${w}${dark ? ' 深色' : ''}］`;
		Object.assign(S, { beta: true, at: Math.floor(Date.now() / 1000) - 600, done: false, later: false, res: null, calls: [] });
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		// 只装了 OpenClash：Nikki 的页面这台用不了，不问
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890abc'); localStorage.setItem('rp_px', JSON.stringify({ active: 'openclash', list: [{ id: 'openclash', name: 'OpenClash', kind: 'clash', enabled: true, running: true }] })); if (matchMedia('(prefers-color-scheme: dark)').matches) localStorage.setItem('rp_dark', '1'); });
		await page.goto('http://localhost:8233/panel/'); await W(4500);
		ok('刚装好（不到 2 天）、还没去过要点那一页：打开面板不弹' + T, (await page.locator('.modal[data-hc]').count()) === 0 && S.calls.some((c) => c.m === 'hot_checks'));
		// 去实时监控，离开以后再用一会儿才问（用户 11/30 11:46「我用都没用就弹了」）：再换一次页、或者待满 30 秒
		await nav(page, 'mon'); await W(900);
		ok('在要点那一页上：不弹' + T, (await page.locator('.modal[data-hc]').count()) === 0);
		await nav(page, 'home'); await W(1500);
		ok('刚离开要点那一页：先不问（让你看清楚）' + T, (await page.locator('.modal[data-hc]').count()) === 0);
		// 别的弹窗开着（比如公告）：排队，关掉以后再弹
		await fakePop(page, true);
		await nav(page, 'more'); await W(1200);
		ok('再换一次页、但别的弹窗开着：先不弹' + T, (await page.locator('.modal[data-hc]').count()) === 0);
		await fakePop(page, false); await W(1400);
		ok('前一个关掉：马上弹「调查问卷」' + T, (await page.locator('.modal[data-hc]').count()) === 1);
		const txt = (await page.textContent('.modal[data-hc]')) || '';
		ok('标题、补丁号、要点；这台用不了的页面（Nikki）不列' + T, /调查问卷/.test(txt) && /补丁 V5 更新内容/.test(txt) && !/这次帮我看一下|改了这些地方/.test(txt) && txt.includes(CK[0].t) && txt.includes(CK[1].t) && !txt.includes(CK[2].t), txt.slice(0, 200));
		ok('文案：匿名上报给开发者；按钮「以后再说」「提交」' + T, /匿名上报给开发者/.test(txt) && /以后再说/.test(txt) && /提交/.test(txt));
		ok('一条都没选：「提交」点不了' + T, await page.isDisabled('.modal[data-hc] [data-send]'));
		const g = await geo(page);
		ok('小卡片：高度不超过屏幕的 70%（手机）、左右不贴边、不横向滚动' + T, g && (w >= 900 || g.h <= g.H * 0.7 + 1) && g.left >= 8 && g.Wd - g.right >= 8 && g.sw <= g.Wd, JSON.stringify(g));
		ok('要点和「正常 / 不正常」不重叠、不超出；按钮在卡片里' + T, g && g.rowsOk && g.btnIn, JSON.stringify(g));
		await page.screenshot({ path: path.join(SHOT, `hotchk-${w}${dark ? '-dark' : ''}.png`) });
		// 选「不正常」：出来一个选填的框
		await page.click('.modal[data-hc] .chip[data-i="1"][data-ok="0"]'); await W(300);
		ok('选了「不正常」：出来「异常情况（选填）」' + T, await page.isVisible('#hcNote') && (await page.getAttribute('#hcNote', 'placeholder')) === '异常情况（选填）' && !(await page.isDisabled('.modal[data-hc] [data-send]')));
		await page.click('.modal[data-hc] .chip[data-i="0"][data-ok="1"]'); await W(150);
		await page.fill('#hcNote', '点了没反应');
		await page.screenshot({ path: path.join(SHOT, `hotchk-bad-${w}${dark ? '-dark' : ''}.png`) });
		const g2 = await geo(page);
		ok('展开选填框后：还是小卡片、按钮看得到' + T, g2 && (w >= 900 || g2.h <= g2.H * 0.7 + 1) && g2.btnIn && g2.sw <= g2.Wd, JSON.stringify(g2));
		await page.click('.modal[data-hc] [data-send]'); await W(900);
		const ans = S.calls.find((c) => c.m === 'hot_check_answer' && !c.p.later);
		ok('提交：每条正常 / 不正常，没列的（Nikki）算没用到，带上那句话' + T, ans && ans.p.n === 5 && JSON.stringify(ans.p.res) === '[true,false,null]' && ans.p.note === '点了没反应', JSON.stringify(ans && ans.p));
		ok('提交后：卡片关掉、提示「已提交」' + T, (await page.locator('.modal[data-hc]').count()) === 0 && /已提交/.test(await page.textContent('body')));
		await nav(page, 'mon'); await W(400); await nav(page, 'home'); await W(1300);
		ok('答过了：再用那一页也不弹' + T, (await page.locator('.modal[data-hc]').count()) === 0);
		await ctx.close();
		// 装好 2 天了一直没去过：打开面板就弹；点外面关掉 = 以后再说，不再自己弹；「帮助改进、尝鲜」里还能点
		if (w === 320 || w === 1280) {
			Object.assign(S, { at: Math.floor(Date.now() / 1000) - 3 * 86400, done: false, later: false, calls: [] });
			const c2 = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900 });
			const p2 = await c2.newPage(); p2.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
			await p2.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890abc'); });
			await p2.goto('http://localhost:8233/panel/'); await W(5000);
			ok('装好 2 天了一直没去过要点那一页：打开面板时弹' + T, (await p2.locator('.modal[data-hc]').count()) === 1);
			await p2.click('.modal[data-hc] [data-later]'); await W(800);
			ok('「以后再说」：告诉路由器，卡片关掉' + T, S.calls.some((c) => c.m === 'hot_check_answer' && c.p.later === true) && (await p2.locator('.modal[data-hc]').count()) === 0);
			await p2.reload(); await W(4500);
			await nav(p2, 'mon'); await W(400); await nav(p2, 'home'); await W(1300);
			ok('点过「以后再说」：重新打开、再用那一页都不自己弹' + T, (await p2.locator('.modal[data-hc]').count()) === 0);
			await nav(p2, 'more'); await W(1200);
			await p2.click('[data-t="compat"]'); await W(900);
			const ct = (await p2.textContent('.modal')) || '';
			ok('「帮助改进、尝鲜」里：调查问卷 · 补丁 V5 更新内容 · 去看看' + T, /调查问卷/.test(ct) && /补丁 V5 更新内容/.test(ct) && await p2.isVisible('.modal [data-hcgo]'), ct.slice(0, 200));
			await p2.screenshot({ path: path.join(SHOT, `hotchk-compat-${w}.png`) });
			await p2.click('.modal [data-hcgo]'); await W(900);
			ok('点「去看看」：弹出卡片' + T, (await p2.locator('.modal[data-hc]').count()) === 1 && (await p2.locator('.modal').count()) === 1);
			await p2.mouse.click(3, 3); await W(800);
			ok('点外面关掉：跟「以后再说」一样' + T, (await p2.locator('.modal[data-hc]').count()) === 0);
			await c2.close();
		}
		// 离开以后一直待在新页面：满 30 秒问；30 秒到的时候不在面板上，回来再问
		if (w === 1280) {
			Object.assign(S, { beta: true, at: Math.floor(Date.now() / 1000) - 600, done: false, later: false, calls: [] });
			const c6 = await browser.newContext({ viewport: { width: w, height: h } });
			const p6 = await c6.newPage(); p6.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
			await p6.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890abc'); });
			await p6.goto('http://localhost:8233/panel/'); await W(4000);
			await nav(p6, 'mon'); await W(500); await nav(p6, 'home'); await W(2000);
			ok('离开要点那一页、一直待在新页面：没满 30 秒不问' + T, (await p6.locator('.modal[data-hc]').count()) === 0);
			await W(29500);
			ok('满 30 秒：问' + T, (await p6.locator('.modal[data-hc]').count()) === 1);
			await c6.close();
		}
		// 未安装代理插件 要点里代理插件的页面（覆写设置、Nikki 订阅）都不列；只剩这些页面时整个不弹
		if (w === 430) {
			const CK0 = CK.slice();
			Object.assign(S, { beta: true, at: Math.floor(Date.now() / 1000) - 3 * 86400, done: false, later: false, calls: [] });
			const c4 = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
			const p4 = await c4.newPage(); p4.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
			await p4.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890abc'); localStorage.setItem('rp_px', JSON.stringify({ active: '', list: [] })); });
			await p4.goto('http://localhost:8233/panel/'); await W(5000);
			const t4 = (await p4.textContent('.modal[data-hc]').catch(() => '')) || '';
			ok('未安装代理插件 只列「实时监控」那条，覆写设置、Nikki 的不列' + T, t4.includes(CK[1].t) && !t4.includes(CK[0].t) && !t4.includes(CK[2].t), t4.slice(0, 160));
			await c4.close();
			CK.splice(0, CK.length, CK0[0], CK0[2]);
			Object.assign(S, { done: false, later: false, calls: [] });
			const c5 = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
			const p5 = await c5.newPage();
			await p5.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890abc'); localStorage.setItem('rp_px', JSON.stringify({ active: '', list: [] })); });
			await p5.goto('http://localhost:8233/panel/'); await W(5000);
			ok('未安装代理插件、要点全是代理插件的页面：不弹' + T, (await p5.locator('.modal[data-hc]').count()) === 0);
			await c5.close();
			CK.splice(0, CK.length, ...CK0);
		}
		// 没通过尝鲜（或补丁没带要点）：不问，「帮助改进、尝鲜」里也没有
		if (w === 390) {
			Object.assign(S, { beta: false, calls: [] });
			const c3 = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
			const p3 = await c3.newPage(); p3.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
			await p3.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890abc'); localStorage.setItem('rp_hcv', '6.0.2-5'); });
			await p3.goto('http://localhost:8233/panel/'); await W(4500);
			await nav(p3, 'mon'); await W(400); await nav(p3, 'home'); await W(1300);
			ok('不是尝鲜通过的：不弹' + T, (await p3.locator('.modal[data-hc]').count()) === 0);
			await nav(p3, 'more'); await W(1200);
			await p3.click('[data-t="compat"]'); await W(900);
			ok('不是尝鲜通过的：「帮助改进、尝鲜」里没有这一行' + T, !/调查问卷/.test((await p3.textContent('.modal')) || ''));
			await c3.close();
		}
	}
	// 第 42 项：7.1.1 起写 v7.1.6 更新内容，不写「补丁 V5」
	{
		Object.assign(S, { base: '7.1.1', beta: true, at: Math.floor(Date.now() / 1000) - 3 * 86400, done: false, later: false, res: null, calls: [] });
		const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }), p = await c.newPage();
		await p.addInitScript(() => localStorage.setItem('rp_token', 'testtoken1234567890abc'));
		await p.goto('http://localhost:8233/panel/'); await p.waitForSelector('.modal[data-hc]', { timeout: 15000 }).catch(() => {}); await W(500);
		const t = (await p.textContent('.modal[data-hc]').catch(() => '')) || '';
		ok('7.1.1 的第 5 个补丁写「v7.1.6 更新内容」', /v7\.1\.6 更新内容/.test(t) && !/补丁|V5/.test(t), t.slice(0, 60));
		await p.screenshot({ path: path.join(SHOT, 'hotchk-711.png') });
		await c.close(); S.base = '';
	}
	await browser.close(); server.close();
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
	if (problems.length) console.log('\n问题：\n' + problems.join('\n'));
	console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	process.exit(problems.length ? 1 : 0);
})();
