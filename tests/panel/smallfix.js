// 12/03 第 3 项三个小问题：毛玻璃主题弹窗透字、320 宽首页今日流量折两行、矮屏打开快捷操作一下子占到 90%
// （另外：快捷操作读完节点、弹出动画快结束时变高，以前一下子往上跳 118 像素，现在从原来的位置滑过去）
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW || path.join(__dirname, '..', '..', 'src', 'www'));
const OUT = path.join(__dirname, 'shots');
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
(async () => {
	const b = await chromium.launch();
	const open = async (vp, init, pg = 'home') => {
		const ctx = await b.newContext({ viewport: vp, deviceScaleFactor: 2, isMobile: vp.width < 600, hasTouch: vp.width < 600 });
		await ctx.route('http://panel.test/**', async (route) => {
			const u = new URL(route.request().url());
			if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(route.request().postData() || '{}'); await new Promise((r) => setTimeout(r, /groups/.test(body.method) ? 400 : 20)); return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: body.id, result: respond(body.method, body.params || {}) }) }); }
			let f = path.join(ROOT, u.pathname); if (f.endsWith('/')) f += 'index.html';
			if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: '' });
			return route.fulfill({ status: 200, contentType: f.endsWith('.html') ? 'text/html' : 'application/octet-stream', body: fs.readFileSync(f) });
		});
		await ctx.addInitScript((i) => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tour6', '1'); for (const k in i) localStorage.setItem(k, i[k]); }, init || {});
		const p = await ctx.newPage(); p.on('pageerror', (e) => problems.push('页面错误：' + e.message));
		await p.goto('http://panel.test/panel/?p=' + pg); await p.waitForTimeout(2500);
		return { ctx, p };
	};
	// 1 毛玻璃主题：遮罩的模糊在垫层上，.modal 自己不模糊（不然弹窗的磨砂磨不到后面的页面）
	for (const dark of ['0', '1']) {
		const { ctx, p } = await open({ width: 390, height: 844 }, { rp_glass: '1', rp_dark: dark });
		await p.evaluate(() => document.querySelector('#dock [data-d="quick"]').click()); await p.waitForTimeout(1200);
		const st = await p.evaluate(() => { const m = document.querySelector('.modal'), bx = m.querySelector('.modalbox'), be = getComputedStyle(m, '::before'); return { mbf: getComputedStyle(m).backdropFilter, mbg: getComputedStyle(m).backgroundColor, bebf: be.backdropFilter, bebg: be.backgroundColor, bxbf: getComputedStyle(bx).backdropFilter }; });
		ok(`毛玻璃${dark === '1' ? '深色' : '浅色'}：遮罩本身不模糊、不上色，模糊和暗色在垫层上，弹窗自己照样磨砂`, st.mbf === 'none' && /rgba\(0, 0, 0, 0\)|transparent/.test(st.mbg) && /blur\(6px\)/.test(st.bebf) && /0\.18/.test(st.bebg) && /blur\(30px\)/.test(st.bxbf), JSON.stringify(st));
		await p.screenshot({ path: path.join(OUT, `smallfix-glass${dark === '1' ? '-dark' : ''}.png`) });
		await p.mouse.click(195, 40); await p.waitForTimeout(700);
		ok(`毛玻璃${dark === '1' ? '深色' : '浅色'}：点遮罩照样能关`, (await p.locator('.modal').count()) === 0);
		await ctx.close();
	}
	{
		const { ctx, p } = await open({ width: 390, height: 844 }, { rp_glass: '1' });
		await p.evaluate(() => document.documentElement.classList.add('lowfx'));
		await p.evaluate(() => document.querySelector('#dock [data-d="quick"]').click()); await p.waitForTimeout(1000);
		const st = await p.evaluate(() => { const m = document.querySelector('.modal'), be = getComputedStyle(m, '::before'); return { bebf: be.backdropFilter, bebg: be.backgroundColor }; });
		ok('省电模式（lowfx）：不模糊、遮罩照旧 32% 的暗', st.bebf === 'none' && /0\.32/.test(st.bebg), JSON.stringify(st));
		await ctx.close();
	}
	// 2 首页今日流量：320 宽两个数字一行；数字特别长才换行，两行靠紧
	for (const w of [320, 360, 390, 430]) {
		const { ctx, p } = await open({ width: w, height: 800 }, {}, 'main');
		const r = await p.evaluate(() => { const t = document.querySelector('#mToday .mtot'), a = t.children[0].getBoundingClientRect(), c = t.children[1].getBoundingClientRect(), T = t.getBoundingClientRect(); return { one: Math.abs(a.top - c.top) < 4, inside: c.right <= T.right + 1, fs: parseFloat(getComputedStyle(t.children[0]).fontSize) }; });
		ok(`${w} 宽：今日流量两个数字一行、不超出（字号 ${r.fs}）`, r.one && r.inside && r.fs >= 22 && r.fs <= 28, JSON.stringify(r));
		if (w === 320) {
			await p.evaluate(() => { document.getElementById('mDl').textContent = '↓ 1023.5 GB'; document.getElementById('mUl').textContent = '↑ 512.3 GB'; });
			await p.waitForTimeout(300);
			const r2 = await p.evaluate(() => { const t = document.querySelector('#mToday .mtot'), a = t.children[0].getBoundingClientRect(), c = t.children[1].getBoundingClientRect(); return { gap: Math.round(c.top - a.bottom), sx: t.scrollWidth <= t.clientWidth + 1 }; });
			ok('320 宽数字特别长：换成两行、两行靠紧（不再空一大块）、不横向溢出', r2.gap >= 0 && r2.gap <= 8 && r2.sx, JSON.stringify(r2));
			await p.evaluate(() => document.getElementById('mToday').scrollIntoView({ block: 'center' })); await p.waitForTimeout(300);
			await p.screenshot({ path: path.join(OUT, 'smallfix-today-320-long.png') });
		}
		await ctx.close();
	}
	// 3 快捷操作：矮屏先停在 64%（内容放不下），放得下的屏幕照旧；读完节点不往上跳
	for (const [w, h, lo, hi] of [[320, 640, 60, 68], [360, 640, 60, 68], [390, 844, 74, 84]]) {
		const { ctx, p } = await open({ width: w, height: h });
		const tops = await p.evaluate(() => new Promise((r) => { document.querySelector('#dock [data-d="quick"]').click(); const out = []; const t0 = performance.now(); const f = () => { const bx = document.querySelector('.modal .modalbox'); out.push(bx ? Math.round(bx.getBoundingClientRect().top) : -1); if (performance.now() - t0 < 2600) requestAnimationFrame(f); else r(out); }; requestAnimationFrame(f); }));
		const vis = Math.round((h - tops.at(-1)) / h * 100);
		ok(`${w}×${h}：打开快捷操作露出 ${vis}%`, vis >= lo && vis <= hi, String(vis));
		// 到了最高点以后不再一下子往上跳（以前读完节点跳 118 像素）。单独一帧的读数可能在动画开始前（rAF 先于 ResizeObserver），连着两帧都高出 30 像素才算跳
		const peak = tops.indexOf(Math.min(...tops.slice(0, 40)));
		let jump = 0; for (let i = Math.max(1, peak); i < tops.length - 1; i++) if (tops[i - 1] - tops[i] > 30 && tops[i - 1] - tops[i + 1] > 30) jump = tops[i - 1] - tops[i];
		ok(`${w}×${h}：读完节点不往上跳`, !jump, tops.join(' '));
		if (w <= 360) {
			ok(`${w}×${h}：停在中间（往上拖或在里面滑再展开）`, await p.evaluate(() => document.querySelector('.modal .modalbox').classList.contains('dthalf')));
			await p.evaluate(() => document.querySelector('.modal .modalbox').dispatchEvent(new WheelEvent('wheel', { deltaY: 40, bubbles: true }))); await p.waitForTimeout(900);
			const v2 = await p.evaluate(() => Math.round((innerHeight - document.querySelector('.modal .modalbox').getBoundingClientRect().top) / innerHeight * 100));
			ok(`${w}×${h}：往下滑展开到最高`, v2 >= 80, String(v2));
		}
		await p.screenshot({ path: path.join(OUT, `smallfix-quick-${w}x${h}.png`) });
		await ctx.close();
	}
	await b.close();
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
	if (problems.length) console.log('\n问题：\n' + problems.join('\n'));
	console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	process.exit(results.every((r) => r[1]) && !problems.length ? 0 : 1);
})();
