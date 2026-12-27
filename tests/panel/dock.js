// 7.1.1 底部快捷栏的玻璃（用户 12/27 看过演示同意）：鼠标经过出现、按下变大、滑到哪个松手打开哪个、每次只打开一次、滑到外面不打开、
// 真的触摸（CDP）、从快捷栏上下划页面能滚、从最左边往右滑不开菜单、键盘、换字跟着、藏起来一起收、减少动态、低配、iPhone、没装代理插件。ONE=1 只跑 390 深色；截图 shots/dock-*.png
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), mock = require('./mock');
const ROOT = process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'), SHOT = path.join(__dirname, 'shots'), PORT = 8413; fs.mkdirSync(SHOT, { recursive: true });
const results = [], problems = []; const ok = (n, c, x) => { results.push([n, !!c, x]); if (!c) problems.push(n + (x != null ? '：' + JSON.stringify(x).slice(0, 300) : '')); };
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x'), O = (c, o) => { res.writeHead(c, { 'content-type': 'application/json' }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const Y = JSON.parse(b || '{}'), one = (y) => { try { return { jsonrpc: '2.0', id: y.id, result: mock.respond(y.method.replace(/^panel\//, ''), y.params || {}) }; } catch (e) { return { jsonrpc: '2.0', id: y.id, error: { code: -32000, message: e.message } }; } }; return O(200, Array.isArray(Y) ? Y.map(one) : one(Y)); }
	if (u.pathname.startsWith('/cloud/')) return O(200, '{"ok":true,"subs":[]}');
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(p === 'index.html' ? fs.readFileSync(f, 'utf8').replace('const LQ = {', 'const LQ = window.__LQ = {') : fs.readFileSync(f)); }); });
(async () => {
	await new Promise((r) => server.listen(PORT, r)); const browser = await chromium.launch(); let page, ctx;
	// 只数点击，不真的打开：在冒泡到 dock 之前记下来（吞掉的那次在捕获阶段就停了，到不了按钮）
	const open = async (w, h, dark, o = {}) => {
		if (ctx) await ctx.close(); ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: !!o.touch, hasTouch: !!o.touch, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block', reducedMotion: o.rm ? 'reduce' : 'no-preference', ...(o.ua ? { userAgent: o.ua } : {}) });
		page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
		await page.addInitScript((ls) => { for (const [k, v] of Object.entries({ rp_token: 'testtoken1234567890', rp_tour: '1', rp_tour6: '1', rp_tour64: '1', rp_tour711: '1', rp_kiask: '1', rp_axv: '1', rp_aic1: '1', ...ls })) localStorage.setItem(k, v); }, o.ls || {});
		await page.goto(`http://localhost:${PORT}/panel/?p=main`); await W(1800); await page.evaluate((low) => { document.querySelectorAll('.tour,.modal').forEach((e) => e.remove()); if (low) document.documentElement.classList.add('lowfx'); window.__hit = []; window.__pass = false; for (const b of document.querySelectorAll('#dock [data-d]')) b.addEventListener('click', (e) => { __hit.push(b.dataset.d); if (!__pass) e.stopPropagation(); }); }, !!o.low);
	};
	const st = () => page.evaluate(() => __dk()), hit = async () => { const r = await page.evaluate(() => __hit.splice(0)); return r.join(); }, geo = async () => { const r = await page.locator('#dock').boundingBox(); return { r, y: r.y + r.height / 2, X: (i) => r.x + 6 + (r.width - 12) / 5 * (i + .5) }; };
	const till = async (f) => { let s; for (let i = 0; i < 60; i++) { s = await st(); if (f(s)) break; await W(50); } return s; }; // 等到为止：电脑忙的时候动画会慢
	const names = () => page.$$eval('#dock > [data-d]', (b) => b.filter((x) => !x.classList.contains('hidden')).map((x) => x.dataset.d)), gone = async (n) => { let s; for (let i = 0; i < 40; i++) { s = await st(); if (!s.on) break; await W(50); } ok(n, !s.on && s.o === 0 && !(await page.evaluate(() => document.querySelector('.dkr').innerHTML)), s); };
	for (const [w, h, dark] of process.env.ONE ? [[390, 844, true]] : [[390, 844, true], [320, 640, false], [430, 932, false], [1280, 800, false]]) {
		const T = `（${w}${dark ? ' 深色' : ''}）`, shot = async (n) => { const { r } = await geo(); await page.screenshot({ path: path.join(SHOT, `dock-${n}-${w}${dark ? '-dark' : ''}.png`), clip: { x: Math.max(0, r.x - 12), y: r.y - 24, width: Math.min(w, r.width + 24), height: r.height + 32 } }); };
		await open(w, h, dark); const N = await names(); let g = await geo(), s = await st();
		ok('平时没有玻璃，五个按钮' + T, !s.on && N.length === 5, { s, N }); ok('按钮够高，手指点得到' + T, await page.$$eval('#dock > [data-d]:not(.hidden)', (b) => b.every((x) => x.offsetHeight >= 48 && x.scrollWidth <= x.offsetWidth + 1)));
		await page.mouse.move(g.X(1), g.y); s = await till((s) => s.o > .9 && Math.abs(s.x + g.r.x - g.X(1)) < 6 && s.h > g.r.height - 13); ok('鼠标经过：出现在那个按钮上，不放大' + T, s.on && s.o > .9 && Math.abs(s.x + g.r.x - g.X(1)) < 6 && s.p < .1, s); ok('经过不算点' + T, (await hit()) === ''); await shot('hover');
		ok('玻璃里是同一排按钮，读屏看不到' + T, await page.evaluate(() => { const L = [...document.querySelectorAll('#dock > [data-d]:not(.hidden)')], Z = [...document.querySelectorAll('.dkr .b')]; return Z.length === L.length && Z.every((z, i) => z.textContent.trim() === L[i].textContent.trim() && !z.querySelector('[id]')) && document.querySelector('.dkz').getAttribute('aria-hidden') === 'true'; }));
		await page.mouse.down(); s = await till((s) => s.p > .95 && s.w > (g.r.width - 12) / 5 * 1.25 && s.f < .02 && s.h > g.r.height + 8); ok('按下：变大' + T, s.p > .85 && s.w > (g.r.width - 12) / 5 * 1.2 && s.h > g.r.height, s); await shot('press'); s = await till((s) => s.f < .01); ok('能折射的那一档：按住有折射，图还在' + T, s.full && /url/.test(s.fx) && await page.evaluate(() => document.querySelector('#dkfx feImage').getAttribute('href').length > 2000), s);
		await page.mouse.up(); await W(200); ok('鼠标点一次：只打开一次' + T, (await hit()) === N[1]);
		await page.mouse.down(); await page.mouse.move(g.X(2), g.y, { steps: 4 }); await page.mouse.move(g.X(3), g.y, { steps: 4 }); const f = await st(); await page.mouse.up(); await W(200); ok('按住滑过去松手：打开松手那个，只一次' + T, (await hit()) === N[3], f);
		await page.mouse.move(g.X(0), g.y); await page.mouse.down(); await W(100); await page.mouse.move(g.X(0), g.r.y - 120, { steps: 5 }); await W(200); await page.mouse.up(); await W(200); ok('滑到外面松手：不打开' + T, (await hit()) === ''); await gone('滑到外面松手：玻璃收回' + T);
		await page.mouse.move(g.X(2), g.y); await W(300); await page.mouse.move(g.X(2), g.r.y - 200); await gone('鼠标移开：收回' + T); ok('收回以后快捷栏回到原样' + T, (await page.evaluate(() => document.getElementById('dock').style.transform)) === '');
		await page.mouse.click(g.X(4), g.y); await page.mouse.click(g.X(4), g.y); await W(100); ok('连点两下：两次，不多不少' + T, (await hit()) === [N[4], N[4]].join()); await page.mouse.move(5, 5);
		await page.mouse.move(g.X(4), g.y); await page.mouse.click(g.X(4), g.y, { button: 'right' }); await W(100); ok('右键不打开' + T, (await hit()) === ''); await page.mouse.move(5, 5); await gone('右键以后移开：收回' + T);
		// 键盘和读屏
		await page.evaluate(() => { document.querySelector('#dock > [data-d]:not(.hidden)').focus({ focusVisible: true }); }); await page.keyboard.press('Tab'); s = await till((s) => s.on && Math.abs(s.x + g.r.x - g.X(1)) < 6); ok('键盘 Tab：玻璃跟到第二个' + T, s.on && Math.abs(s.x + g.r.x - g.X(1)) < 6, s); await page.keyboard.press('Enter'); await W(100); ok('回车：只打开一次' + T, (await hit()) === N[1]);
		await page.evaluate(() => document.activeElement.blur()); await gone('离开焦点：收回' + T); await page.evaluate(() => document.querySelector('#dock [data-d="ip"]').click()); ok('脚本和读屏点：照常' + T, (await hit()) === 'ip');
		// 字和转圈跟着变
		await page.mouse.move(g.X(2), g.y); await W(300); await page.evaluate(() => { document.getElementById('dockMode').textContent = '全局'; document.querySelector('#dock [data-d="restart"]').classList.add('run'); }); await W(150);
		ok('玻璃出着的时候换字、转圈：跟着变' + T, await page.evaluate(() => /全局/.test(document.querySelector('.dkr').textContent) && !!document.querySelector('.dkr .b.run'))); await page.evaluate(() => document.querySelector('#dock [data-d="restart"]').classList.remove('run'));
		// 藏起来
		await page.evaluate(() => document.documentElement.classList.add('kbon')); await W(60); ok('键盘弹出：玻璃马上收掉' + T, !(await st()).on); await page.evaluate(() => document.documentElement.classList.remove('kbon'));
		await page.mouse.move(g.X(1), g.y); await W(200); await page.evaluate(() => document.body.classList.add('chatp')); await W(60); ok('进对话页：玻璃马上收掉' + T, !(await st()).on); await page.evaluate(() => document.body.classList.remove('chatp')); await page.mouse.move(5, 5);
		ok('页面不横向滚动' + T, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		// 真的打开：点「IP 检查」只弹一个
		await page.evaluate(() => { __pass = true; }); await page.mouse.click(g.X(N.indexOf('ip')), g.y); await W(700); ok('点「IP 检查」：弹出一个' + T, (await page.locator('.modal').count()) === 1 && /IP 检查/.test(await page.innerText('.modal'))); await hit();
		// 滑过去打开的：弹窗从松手的那个按钮长出来，按下的那个不能跟着藏起来
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((e) => e.remove())); await W(300); await page.mouse.move(g.X(0), g.y); await page.mouse.down(); await page.mouse.move(g.X(2), g.y, { steps: 4 }); await page.mouse.move(g.X(4), g.y, { steps: 4 }); await page.mouse.up(); await W(900);
		const src = await page.evaluate(() => { const m = document.querySelector('.modal'), b = [...document.querySelectorAll('#dock > [data-d]:not(.hidden)')]; return { from: m && m._lq && m._lq.el && m._lq.el.dataset.d, op: b.map((x) => getComputedStyle(x).opacity).join() }; }); ok('滑过去打开的弹窗从松手的那个按钮长出来' + T, src.from === N[4] && src.op === '1,1,1,1,0', src); await hit();
		// 关弹窗时连点两下，第二下落在快捷栏上：不打开
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((e) => e.remove())); await W(300); await page.mouse.move(g.X(3), g.y); await page.evaluate(([x, y]) => { __pass = false; __LQ.shut = performance.now(); __LQ.cx = x; __LQ.cy = y; }, [g.X(3), g.y]); await page.mouse.down(); await page.mouse.up(); await W(150); ok('关弹窗时连点的第二下：不打开' + T, (await hit()) === '');
		await W(400); await page.mouse.down(); await page.mouse.up(); await W(150); ok('过一会儿再点：照常打开' + T, (await hit()) === N[3]);
		if (w >= 900) continue;
		// 真的手指
		await open(w, h, dark, { touch: true }); g = await geo(); const cdp = await ctx.newCDPSession(page), t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: y == null ? g.y : y }] });
		await t('touchStart', g.X(3)); await W(60); await t('touchEnd'); await W(250); ok('手指点一下：只打开一次' + T, (await hit()) === N[3]); await gone('手指松开：收回' + T);
		await t('touchStart', g.X(0)); s = await till((s) => s.p > .8); ok('手指按住：放大' + T, s.on && s.p > .8, s); for (let k = 1; k <= 24; k++) { await t('touchMove', g.X(k / 8)); await W(12); } s = await st(); await shot('touch'); await t('touchEnd'); await W(250); ok('手指滑过去松手：打开松手那个，只一次' + T, (await hit()) === N[3], s);
		await gone('滑完：收回' + T); await t('touchStart', 17); for (let k = 1; k <= 20; k++) { await t('touchMove', 17 + k * 8); await W(16); } await t('touchEnd'); await W(500); ok('从屏幕最左边往右滑：不开侧边菜单，打开松手那个' + T, !(await page.evaluate(() => document.querySelector('.sidenav').getBoundingClientRect().right > 10)) && (await hit()) === N[Math.min(4, Math.floor((177 - g.r.x - 6) / ((g.r.width - 12) / 5)))]);
		await gone('再滑完：收回' + T); await t('touchStart', g.X(1)); for (let k = 1; k <= 6; k++) { await t('touchMove', g.X(1 + k / 8)); await W(16); } for (let k = 1; k <= 12; k++) { await t('touchMove', g.X(1.75), g.y - k * 14); await W(16); } await t('touchEnd'); await W(250); ok('手指滑到外面松手：不打开' + T, (await hit()) === ''); await gone('手指滑到外面：收回' + T);
		await page.evaluate(() => scrollTo(0, 0)); await W(100); await t('touchStart', g.X(2)); for (let k = 1; k <= 20; k++) { await t('touchMove', g.X(2), g.y - k * 12); await W(16); } await t('touchEnd'); await W(400); const y = await page.evaluate(() => scrollY); ok('从快捷栏往上划：页面照样滚，不打开' + T, y > 60 && (await hit()) === '', y); await gone('划页面：收回' + T);
		await t('touchStart', g.X(4)); await W(900); await t('touchEnd'); await W(250); ok('按久了松手：打开，只一次' + T, (await hit()) === N[4]);
	}
	// 三档、三种主题、减少动态、没装代理插件
	for (const [n, o, full] of [['低配', { low: true }, false], ['iPhone', { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' }, false], ['毛玻璃', { ls: { rp_glass: '1' } }, true]]) {
		await open(390, 844, false, o); const g = await geo(); await page.mouse.move(g.X(0), g.y); await page.mouse.down(); await W(250); await page.mouse.move(g.X(4), g.y); const F = []; for (let i = 0; i < 6; i++) { await W(12); F.push((await st()).fx || ''); } const s = await till((s) => s.p > .8); await page.mouse.up(); await W(100);
		ok(n + (full ? '：有折射那一档' : '：不折射，照样放大和滑动'), s.full === full && (full || F.every((x) => !/url/.test(x))) && s.on && s.p > .8, { s, F }); ok(n + '：打开松手那个', (await hit()) === (await names())[4]);
	}
	await open(390, 844, true, { rm: true }); { const g = await geo(); await page.mouse.move(g.X(1), g.y); await page.mouse.down(); await W(200); ok('减少动态效果：没有玻璃', !(await st()).on); ok('减少动态效果：按下变底色', await page.evaluate(() => getComputedStyle(document.querySelectorAll('#dock > [data-d]:not(.hidden)')[1]).backgroundColor !== 'rgba(0, 0, 0, 0)')); await page.mouse.move(g.X(2), g.y); await page.mouse.up(); await W(100); ok('减少动态效果：滑过去照样打开松手那个', (await hit()) === (await names())[2]); }
	console.log(results.map(([n, c]) => (c ? '✓ ' : '✗ ') + n).join('\n')); console.log(`通过 ${results.filter((r) => r[1]).length}/${results.length}`); if (problems.length) console.log('问题：\n' + problems.join('\n')); await browser.close(); server.close(); process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.log('✗ Error', e); process.exit(1); });
