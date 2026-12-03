// 设备页：连着访客 Wi-Fi 的设备名字旁边标「访客」，顶上写「n 台在线 · n 台访客」（12/03 晚）
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const M = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots'); fs.mkdirSync(SHOT, { recursive: true });
const results = [], problems = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };
const server = http.createServer((req, res) => {
	const u = new URL(req.url, 'http://x'); let b = '';
	req.on('data', (d) => (b += d));
	req.on('end', () => {
		const J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const body = JSON.parse(b || '{}');
			try { return J(M.reply(body.id, body.method.replace(/^panel\//, ''), body.params || {})); }
			catch (e) { return J({ jsonrpc: '2.0', id: body.id, error: { code: e.code || -32000, message: e.message } }); }
		}
		if (u.pathname.startsWith('/cloud/')) { res.writeHead(403); return res.end('{}'); }
		const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
		if (!fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
		res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(fs.readFileSync(f));
	});
});
const W = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
	await new Promise((r) => server.listen(8097, r));
	const browser = await chromium.launch();
	for (const [w, dark] of [[320, true], [390, false], [430, false], [1280, true]]) {
		const T = ` [${w}${dark ? ' 深色' : ''}]`;
		const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, deviceScaleFactor: 2, isMobile: w < 1000, hasTouch: w < 1000, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		for (const k of Object.keys(M.DEVGUEST)) delete M.DEVGUEST[k];
		await page.goto('http://localhost:8097/panel/?p=dev'); await W(2200);
		ok('没有访客：不标、顶上照旧' + T, (await page.locator('#dvList .dvgu').count()) === 0 && /^\d+ 台在线$/.test(await page.textContent('#dvOnline')), await page.textContent('#dvOnline'));
		M.DEVGUEST['aa:bb:cc:dd:ee:ff'] = 1; M.DEVGUEST['5c:cf:7f:12:34:56'] = 1; // 一台在线、一台离线
		await page.goto('http://localhost:8097/panel/?p=dev'); await W(2200);
		const card = page.locator('#dvList [data-i]').filter({ hasText: 'iPhone' }).first();
		ok('连着访客 Wi-Fi 的设备：名字旁边标「访客」' + T, (await card.locator('.dvnr .dvgu').textContent()) === '访客');
		ok('顶上写「几台在线 · 几台访客」（只算在线的访客）' + T, /^\d+ 台在线 · 1 台访客$/.test(await page.textContent('#dvOnline')), await page.textContent('#dvOnline'));
		ok('离线的访客设备也标' + T, (await page.locator('#dvList [data-i]').filter({ hasText: 'ESP_1A2B3C' }).locator('.dvgu').count()) === 1);
		ok('家里的设备不标' + T, (await page.locator('#dvList [data-i]').filter({ hasText: 'TV' }).locator('.dvgu').count()) === 0);
		const g = await card.evaluate((c) => { const t = c.querySelector('.dvgu').getBoundingClientRect(), n = c.querySelector('.dvname').getBoundingClientRect(), m = c.querySelector('.dvmain').getBoundingClientRect(), pill = c.querySelector('.dvtop > .pill').getBoundingClientRect(); return { tagR: t.right, mainR: m.right, pillL: pill.left, tagTop: t.top, nameTop: n.top, nameBot: n.bottom, tagBot: t.bottom, sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }; });
		ok('标签跟名字在一行、不顶出卡片、不压到右边的「在线」、页面不横向滚动' + T, g.tagR <= g.mainR + 1 && g.tagR <= g.pillL && g.tagTop >= g.nameTop - 2 && g.tagBot <= g.nameBot + 2 && g.sw <= g.cw, JSON.stringify(g));
		// 名字很长：名字省略，标签还在
		M.DN['aa:bb:cc:dd:ee:ff'] = '一个非常非常非常长的设备名字用来测试省略号';
		await page.goto('http://localhost:8097/panel/?p=dev'); await W(2200);
		const c2 = page.locator('#dvList [data-i]').first();
		const g2 = await page.evaluate(() => { const c = [...document.querySelectorAll('#dvList [data-i]')].find((x) => x.querySelector('.dvgu') && x.textContent.includes('非常')); if (!c) return null; const t = c.querySelector('.dvgu').getBoundingClientRect(), m = c.querySelector('.dvmain').getBoundingClientRect(), e = c.querySelector('.dvname .ell, b.dvname'); return { tagR: t.right, mainR: m.right, tagW: t.width, ell: e && e.scrollWidth > e.clientWidth }; });
		ok('名字很长：名字省略、标签完整在卡片里' + T, g2 && g2.tagR <= g2.mainR + 1 && g2.tagW > 20 && g2.ell, JSON.stringify(g2));
		await page.screenshot({ path: path.join(SHOT, `devguest-${w}${dark ? '-dark' : ''}.png`), clip: { x: 0, y: 0, width: w, height: 700 } });
		delete M.DN['aa:bb:cc:dd:ee:ff'];
		await ctx.close();
	}
	await browser.close(); server.close();
	let pass = 0; for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '  ' + note.slice(0, 300))); if (c) pass++; }
	for (const p of problems.filter((x) => /页面错误/.test(x))) console.log('✗ ' + p);
	console.log(`\n通过 ${pass}/${results.length}`);
	process.exit(pass === results.length ? 0 : 1);
})();
