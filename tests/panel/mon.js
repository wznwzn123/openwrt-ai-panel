// 6.0 第 27 项（面板）：实时监控——网速、负载（1/5/15 分钟）、连接数三张曲线，旧版路由器每 2 秒更新（每秒的在 live.js）；
// 负载超过核数标橙、连接数到上限 80% 标红；菜单「状态 → 实时监控」打开这页（不再跳原版后台）；离开这页就不再问
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots'); fs.mkdirSync(SHOT, { recursive: true });
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
const S = { n: 0, hot: false };
function handle(m, p) {
	if (m === 'mon') { S.n++; const k = S.n; return { load: S.hot ? [5.2, 3.1, 1.2] : [0.42 + (k % 3) * 0.1, 0.38, 0.31], cpus: 4, cpu: 20 + (k % 5), conn: S.hot ? 14000 : 1200 + k * 37, conn_max: 16384, rx: 150000 + (k % 4) * 90000, tx: 6000 + (k % 3) * 3000, mem: 60 }; }
	return mock.respond(m, p);
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
	const u = new URL(req.url, 'http://x'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'); try { return J({ jsonrpc: '2.0', id: body.id, result: handle(body.method.replace(/^panel\//, ''), body.params || {}) }); } catch (e) { return J({ jsonrpc: '2.0', id: body.id, error: { code: -32000, message: e.message } }); } }
	if (u.pathname.startsWith('/cloud/')) return J({ error: 'x' });
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
	if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(fs.readFileSync(f));
}); });
const W = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
	await new Promise((r) => server.listen(8192, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of [[320, 640, false], [390, 844, true], [430, 932, false]]) {
		const T = `（${w}${dark ? ' 深色' : ''}）`;
		S.n = 0; S.hot = false;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		await page.goto('http://localhost:8192/panel/?p=mon'); await W(7000);
		ok('每 2 秒问一次路由器' + T, S.n >= 3 && S.n <= 5, S.n);
		ok('网速：下载、上传' + T, /↓/.test(await page.textContent('#mnRx')) && /bps/.test(await page.textContent('#mnRx')) && /↑/.test(await page.textContent('#mnTx')));
		ok('负载：1/5/15 分钟三个数，CPU 使用率和核数' + T, /0\.38/.test(await page.textContent('#mnLoad')) && /0\.31/.test(await page.textContent('#mnLoad')) && /CPU \d+% · 4 核/.test(await page.textContent('#mnCpu')));
		ok('连接数：现在多少 / 上限' + T, /^1,\d{3} \/ 16,384$/.test((await page.textContent('#mnConn')).trim()), await page.textContent('#mnConn'));
		// 画布上看像素：hit(id, 颜色) 数这种颜色有几个点；row 每一行横着有几个（参考线是一整行虚线）
		const px = (id, f, row) => page.evaluate(([id, f, row]) => { const c = document.getElementById(id), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, F = new Function('r', 'g', 'b', 'return ' + f), R = []; for (let y = 0; y < c.height; y++) { let n = 0; for (let x = 0; x < c.width; x++) { const i = (y * c.width + x) * 4; if (d[i + 3] > (row ? 90 : 200) && F(d[i], d[i + 1], d[i + 2])) n++; } R.push(n); } return row ? R.filter((n) => n > c.width * .28).length : R.reduce((a, b) => a + b, 0); }, [id, f, row]);
		const OR = 'r > 200 && g > 110 && g < 190 && b < 60';
		ok('三张曲线都画出来了' + T, (await px('mnNet', 'b > 200 && r < 110 && g < 150')) > 40 && (await px('mnLd', OR)) > 40 && (await px('mnCn', 'g > 170 && r < 90 && b < 130')) > 40, [await px('mnNet', 'b > 200 && r < 110 && g < 150'), await px('mnLd', OR), await px('mnCn', 'g > 170 && r < 90 && b < 130')].join());
		ok('负载曲线上有一条核数的参考线（曲线自己以外还有一条横着的虚线）' + T, await page.evaluate(() => { const c = document.getElementById('mnLd'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; const y0 = Math.round(c.height * .08), y1 = Math.round(c.height * .35); for (let y = y0; y < y1; y++) { let k = 0; for (let x = Math.round(c.width * .4); x < c.width * .95; x++) { const i = (y * c.width + x) * 4; if (d[i + 3] > 90 && d[i] > 180 && d[i + 2] < 90) k++; } if (k > c.width * .15) n++; } return n >= 1 && n <= 4; }));
		ok('不横向滚动，标题行不换行' + T, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1 && [...document.querySelectorAll('.mnhead')].every((x) => x.getBoundingClientRect().height < 30)));
		await page.screenshot({ path: path.join(SHOT, `mon-${w}${dark ? '-dark' : ''}.png`) });
		// 忙的时候
		S.hot = true; await W(2600);
		ok('负载超过核数：1 分钟那个标橙' + T, (await page.locator('#mnLoad b.ndwarn').count()) === 1);
		ok('连接数到上限 80%：标红' + T, await page.locator('#mnConn.ndbad').count() === 1);
		await page.screenshot({ path: path.join(SHOT, `mon-hot-${w}${dark ? '-dark' : ''}.png`) });
		// 离开这页就不再问
		await page.evaluate(() => { location.hash = ''; });
		await page.goto('http://localhost:8192/panel/?p=dev'); await W(500); const n0 = S.n; await W(4500);
		ok('离开这页：不再问' + T, S.n === n0, `${n0} → ${S.n}`);
		await ctx.close();
	}
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }); const page = await ctx.newPage();
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		await page.goto('http://localhost:8192/panel/?p=home'); await W(1500);
		const nav = await page.evaluate(() => [...document.querySelectorAll('[data-p]')].map((b) => [b.dataset.p, b.textContent.trim()]));
		await page.click('#sCpu'); await W(1200);
		ok('概览点 CPU 格：进实时监控', await page.isVisible('#p-mon') && /实时监控/.test(await page.textContent('#topbar')));
		// #114（用户 11/29 弹窗「跟着数字走」）：「连接」格显示代理连接 → 进「连接」列表；显示系统连接数 → 进实时监控、滚到连接数曲线
		const oc0 = mock.OC.running;
		await page.goto('http://localhost:8192/panel/?p=home'); await W(1500);
		ok('Clash 在跑：「连接」格写「代理连接」120', (await page.textContent('#sConnL')) === '代理连接' && (await page.textContent('#sConn')).trim() === '120', await page.textContent('#sConnL'));
		await page.evaluate(() => { document.getElementById('cnFilter').value = '192.168.1.5'; });
		await page.click('#sConn'); await W(1200);
		ok('点「代理连接」：进「连接」列表，筛选清空', await page.isVisible('#p-conn') && (await page.inputValue('#cnFilter')) === '', await page.inputValue('#cnFilter'));
		mock.OC.running = false;
		await page.goto('http://localhost:8192/panel/?p=home'); await W(1500);
		ok('Clash 没在跑：「连接」格写「连接」856', (await page.textContent('#sConnL')) === '连接' && (await page.textContent('#sConn')).trim() === '856', await page.textContent('#sConn'));
		await page.click('#sConn'); await W(1200);
		const cv = await page.evaluate(() => { const r = document.getElementById('mnCn').closest('.card').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight + 1; });
		ok('点系统连接数：进实时监控，连接数曲线在屏幕里', await page.isVisible('#p-mon') && cv);
		await page.screenshot({ path: path.join(SHOT, 'mon-from-conn-390.png') });
		mock.OC.running = oc0;
		await page.goto('http://localhost:8192/panel/?p=home'); await W(1500);
		ok('菜单「实时监控」是这一页；「无线信号」还在（移到「更多状态」）', nav.some((x) => x[0] === 'mon' && /实时监控/.test(x[1])) && !nav.some((x) => /realtime\/(bandwidth|load|connections)/.test(x[0])), JSON.stringify(nav.filter((x) => /realtime|mon/.test(x[0]))));
		await ctx.close();
	}
	await browser.close(); server.close();
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
	console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	if (problems.length) console.log('\n问题：\n - ' + problems.join('\n - '));
	process.exit(problems.length ? 1 : 0);
})();
