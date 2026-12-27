// 7.1.1 顶栏和大标题（src/panel/39-topbar.js）：大标题写什么、往上滑收起来、点哪刷新、顶栏不会误触后面的内容、每页跟页面名重复的不再写一次、换页、几种宽度和外观
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'); const mock = require('./mock');
const ROOT = process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'), R = []; const ok = (n, c, x) => R.push((c ? '✓ ' : '✗ ') + n + (c ? '' : '（' + String(x ?? '').slice(0, 300) + '）'));
const S = { n: 0, name: null }, W = (ms) => new Promise((r) => setTimeout(r, ms));
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), m = body.method.replace(/^panel\//, ''); S.n++; let r; try { r = mock.respond(m, body.params || {}); if (m === 'overview' && S.name) r = { ...r, system: { ...r.system, model: S.name } }; } catch (e) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, error: { code: e.code || -32000, message: e.message } })); }
		res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: r })); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
(async () => {
	await new Promise((r) => server.listen(8233, r)); const b = await chromium.launch();
	const st = (p) => p.evaluate(() => { const q = (s) => document.querySelector(s), v = (e) => { const c = getComputedStyle(e), r = e.getBoundingClientRect(); return r.width > 0 && c.visibility !== 'hidden' && +c.opacity > .9; }; return { big: v(q('#ltT')), t: q('#ltT').textContent, sub: q('#statusPill').innerText.replace(/\s+/g, ' ').trim(), mini: v(q('#topMini')), mt: q('#topMini b').textContent, col: q('#topbar').classList.contains('col'), fx: q('#topfx').classList.contains('on'), lx: [...document.querySelectorAll('.ltx.on')].filter((e) => e.offsetWidth).map((e) => e.dataset.lx + ':' + e.textContent.trim()).join(), sw: document.documentElement.scrollWidth - innerWidth, y: scrollY }; });
	const go = async (p, n) => { await p.evaluate((n) => { const x = document.querySelector(`#sidenav button[data-p="${n}"]`); x.click(); }, n); await W(1200); };
	for (const [w, h, dark, glass] of [[320, 568, 0, 0], [390, 780, 1, 0], [430, 900, 0, 1], [1280, 800, 0, 0]]) {
		const T = `（${w}${dark ? ' 深色' : ''}${glass ? ' 毛玻璃' : ''}）`, m = w < 700, c = await b.newContext({ viewport: { width: w, height: h }, isMobile: m, hasTouch: m, colorScheme: dark ? 'dark' : 'light' }), p = await c.newPage(); p.on('pageerror', (e) => ok('页面没有报错' + T, false, e.message));
		await p.addInitScript((g) => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_ckat', String(Date.now())); if (g) localStorage.setItem('rp_glass', '1'); window.__r = 0; addEventListener('DOMContentLoaded', () => { let on = false; if (!document.getElementById('ptr')) return; new MutationObserver(() => { const n = document.getElementById('ptr').classList.contains('run'); if (n && !on) window.__r++; on = n; }).observe(document.getElementById('ptr'), { attributes: true }); }); }, glass);
		const runs = () => p.evaluate(() => window.__r); // 刷新了几次（顶上出过几次「正在刷新」）
		const tap = (x, y) => (m ? p.touchscreen.tap(x, y) : p.mouse.click(x, y)); S.name = null;
		await p.goto('http://localhost:8233/panel/'); await W(2500); let s = await st(p); const model = mock.respond('overview', {}).system.model;
		ok('首页：大标题是路由器名，下面写在线和插件状态' + T, s.t === model && /^在线 · .+(运行中|未运行|已关闭)$/.test(s.sub) && s.big && !s.mini && !s.fx, JSON.stringify(s));
		// 往上滑
		await p.evaluate(() => scrollTo(0, 30)); await W(500); s = await st(p); ok('滑一点：顶上开始糊，小标题还没出来' + T, s.fx && !s.col, JSON.stringify(s));
		await p.evaluate(() => scrollTo(0, 220)); await W(700); s = await st(p); ok('滑下去：大标题收掉，小标题在中间' + T, s.col && s.mini && !s.big && s.mt === model, JSON.stringify(s));
		const g = await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), a = r('#topMini b'), l = r('#tbl'), z = r('#bellBtn'), t = r('#topbar'); return { mid: Math.abs((a.left + a.right) / 2 - (t.left + t.right) / 2), gap: Math.min(a.left - l.right, z.left - a.right), inT: a.top >= t.top && a.bottom <= t.bottom }; }); ok('小标题居中，不碰两边按钮' + T, g.mid < 14 && g.gap > 4 && g.inT, JSON.stringify(g));
		// 误触：顶栏每一处点下去都不是后面的内容（用户 12/28 00:39）
		const hit = await p.evaluate(() => { const t = document.getElementById('topbar').getBoundingClientRect(), bad = []; for (let y = 2; y < t.bottom - 1; y += 7) for (let x = t.left + 3; x < t.right - 2; x += 11) { const e = document.elementFromPoint(x, y); if (!e || !e.closest('#topbar')) bad.push([x, y, e && (e.id || e.className)]); } return bad; }); ok('滑下去以后，顶栏每一处都自己接住点按' + T, !hit.length, JSON.stringify(hit.slice(0, 3)));
		{ const pg = await p.evaluate(() => { window.__c = 0; document.querySelector('main.wrap').addEventListener('click', () => window.__c++, true); return document.getElementById('topbar').getBoundingClientRect(); }), n = await runs(); await tap(pg.x + pg.width * .7, pg.y + pg.height / 2); await W(1400); const run = await runs() === n + 1; s = await st(p); ok('点顶栏空的地方：刷新，没点到后面，页面不跳' + T, run && (await p.evaluate(() => window.__c)) === 0 && s.y >= 200, JSON.stringify([run, s])); }
		{ const n = await runs(); const bx = await p.locator('#topMini b').boundingBox(); await tap(bx.x + bx.width / 2, bx.y + bx.height / 2); await W(1300); ok('点小标题：刷新' + T, await runs() === n + 1); }
		await p.evaluate(() => scrollTo(0, 0)); await W(600);
		{ const n = await runs(); const bx = await p.locator('#ltT').boundingBox(); await tap(bx.x + 40, bx.y + bx.height / 2); await W(1300); ok('点大标题：刷新' + T, await runs() === n + 1); await p.click('#statusPill'); await W(1300); ok('点「在线」那行：刷新' + T, await runs() === n + 2); }
		{ const n = await runs(); await tap(w / 2 + (m ? 0 : 200), 20); await W(700); ok('停在最上面时，顶栏中间空的地方不算' + T, await runs() === n); }
		// 跟页面名重复的
		for (const [n, t, lx] of [['dev', '设备', /dev:\d+ 台在线/], ['proxy', '节点', /全部测速/], ['subs', '配置订阅', /添加/], ['traf', '流量统计', /traf:/], ['wd', '断线记录', /看门狗/], ['cfg', '配置文件', /新建/], ['speed', '网速测试', /speed:/], ['wifi', 'Wi-Fi', /wifi:/]]) {
			if (!(await p.$(`#sidenav button[data-p="${n}"]`))) continue; await go(p, n); s = await st(p); const dup = await p.evaluate((t) => [...document.querySelectorAll('section.page.on h1')].filter((e) => e.offsetParent && e.textContent.trim() === t).length, t);
			ok(`${t}：大标题写页面名，右边是这一页的，卡片里不再写一次` + T, s.t === t && s.big && lx.test(s.lx) && s.lx.split(/,(?=\w+:)/).length === 1 && !dup && new RegExp('^在线 · ' + model.replace(/[^\w ]/g, '.')).test(s.sub) && s.sw <= 1, JSON.stringify([s, dup]));
			if (n === 'dev') { const o = await p.evaluate(() => { const a = document.getElementById('ltT').getBoundingClientRect(), b = document.querySelector('.ltx.on').getBoundingClientRect(); return [b.left - a.right, innerWidth - b.right]; }); ok('大标题和右边的不重叠、不出屏幕' + T, o[0] >= 0 && o[1] >= 10, JSON.stringify(o)); }
		}
		// 收着换页、返回
		await go(p, 'main'); await p.evaluate(() => scrollTo(0, 260)); await W(500); await p.evaluate(() => { document.querySelector('#sidenav button[data-p="dev"]').click(); }); await W(60); const mid = await p.evaluate(() => document.querySelector('#topMini b').textContent); await W(1300); s = await st(p); ok('收着换页：小标题先带着旧名字淡出，再换字' + T, mid === model && s.mt === '设备' && s.big && !s.mini, JSON.stringify([mid, s]));
		await p.evaluate(() => document.querySelector('#sidenav button[data-p="files"]').click()); await W(900); ok('没有要放右边的页：不留上一页的' + T, !(await st(p)).lx);
		// 占满屏幕的页
		for (const [n, t] of [['aic', 'AI 助手'], ['chat', '实时联系开发者']]) { if (!(await p.$(`#sidenav button[data-p="${n}"]`))) continue; await go(p, n); s = await st(p); ok(`${t}：没有大标题，小标题一直在` + T, !s.big && s.mini && s.mt === t && s.sw <= 1, JSON.stringify(s)); const n0 = await runs(); await tap(w - 75, 24); await W(500); ok(`${t}：点顶栏空白处不刷新` + T, await runs() === n0); }
		// 很长的名字
		S.name = 'Xiaomi Mi Router AX3000T (OpenWrt U-Boot layout)'; await p.goto('http://localhost:8233/panel/?p=main'); await W(2300); s = await st(p); const lg = await p.evaluate(() => { const e = document.getElementById('ltT'), r = e.getBoundingClientRect(), c = document.querySelector('#p-main .card:not(.hidden)').getBoundingClientRect(), z = document.getElementById('statusPill').getBoundingClientRect(); return { h: r.height, r: innerWidth - r.right, over: e.scrollWidth - e.clientWidth, gap: c.top - z.bottom }; });
		ok('很长的路由器名：字小一号，最多两行，不出屏幕' + T, s.t === S.name && lg.h < 70 && lg.r >= 10 && lg.over <= 1 && lg.gap > 4 && s.sw <= 1, JSON.stringify([s, lg]));
		await p.evaluate(() => scrollTo(0, 240)); await W(700); const mg = await p.evaluate(() => { const a = document.querySelector('#topMini b').getBoundingClientRect(), z = document.getElementById('bellBtn').getBoundingClientRect(), l = document.getElementById('tbl').getBoundingClientRect(); return [a.left - l.right, z.left - a.right]; }); ok('很长的小标题：省略号，不碰两边' + T, mg[0] > 4 && mg[1] > 4, JSON.stringify(mg));
		await c.close();
	}
	// 连不上：大标题、在线那行照实写
	{ const c = await b.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true }), p = await c.newPage(); await p.addInitScript(() => localStorage.setItem('rp_token', 'testtoken1234567890')); await p.route('**/cgi-bin/mcp/**', (r) => r.fulfill({ status: 530, body: 'error code: 1033' })); await p.goto('http://localhost:8233/panel/'); await W(2500); const s = await st(p); ok('连不上：大标题写无法连接路由器，下面写原因，点是红的', /无法连接路由器/.test(s.t) && s.sub && !/在线/.test(s.sub) && await p.evaluate(() => document.getElementById('statusDot').classList.contains('off')), JSON.stringify(s)); await c.close(); }
	// 减少动态效果
	{ const c = await b.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' }), p = await c.newPage(); await p.addInitScript(() => localStorage.setItem('rp_token', 'testtoken1234567890')); await p.goto('http://localhost:8233/panel/'); await W(2300); await p.evaluate(() => { scrollTo(0, 220); }); await W(60); const s = await st(p); ok('减少动态效果：马上换，没有过渡', s.mini && s.col, JSON.stringify(s)); await c.close(); }
	await b.close(); console.log(R.join('\n')); const bad = R.filter((x) => x[0] === '✗').length; console.log(`通过 ${R.length - bad}/${R.length}`); process.exit(bad ? 1 : 0);
})();
