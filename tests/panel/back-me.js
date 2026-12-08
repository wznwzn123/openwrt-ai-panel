// 12/08 用户：从「我的主页」退出来，首页左上角还是返回按钮
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const results = [], problems = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };
const server = http.createServer((req, res) => { const u = new URL(req.url, 'http://x'); let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(require('./mock').reply(body.id, body.method.replace(/^panel\//, ''), body.params || {}))); }
	if (u.pathname === '/before') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<title>before</title>上一个网页'); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(403); return res.end('{}'); }
	let p = u.pathname.replace(/^\/panel\//, '') || 'index.html'; const f = path.join(ROOT, p);
	if (!fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
const AND = 'Mozilla/5.0 (Linux; Android 15; 23127PN0CC) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36 EdgA/130';
const APPUA = AND + ' RouterPanelApp/6.2.2';
process.on('unhandledRejection', (e) => { console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n')); console.log('\n异常：' + String(e.message).split('\n')[0]); process.exit(1); });
(async () => {
	await new Promise((r) => server.listen(8090, r));
	const browser = await chromium.launch();
	const mk = async (ua) => {
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ua });
		const page = await ctx.newPage();
		page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		await page.goto('http://localhost:8090/before'); await page.goto('http://localhost:8090/panel/'); await page.waitForTimeout(2500);
		return page;
	};
	const st = (page) => page.evaluate(() => ({ pg: sessionStorage.getItem('rp_page'), sub: document.getElementById('tbl').classList.contains('sub'), hs: JSON.stringify(history.state) }));
	for (const [ua, nm] of [[AND, '浏览器'], [APPUA, 'App']]) {
		const side = async (page, sel) => { await page.click('#menuBtn'); await page.waitForTimeout(500); await page.click(sel); await page.waitForTimeout(1200); };
		const bk = async (page) => { await page.goBack({ waitUntil: 'commit', timeout: 3000 }).catch(() => {}); await page.waitForTimeout(900); };
		let page = await mk(ua);
		await page.click('#pageTitle'); await page.waitForTimeout(200);
		await side(page, '#sideMe');
		let a = await st(page);
		ok(`${nm}：从侧边菜单进我的主页：左上角是菜单`, a.pg === 'me' && !a.sub, JSON.stringify(a));
		await bk(page); a = await st(page);
		ok(`${nm}：从我的主页按返回回到首页：左上角是菜单`, a.pg === 'main' && !a.sub, JSON.stringify(a));
		await page.context().close();
		page = await mk(ua);
		await page.click('#pageTitle'); await page.waitForTimeout(200);
		await side(page, '#sidenav [data-p="auto"]');
		await page.click('#auGo [data-augo="traf"]'); await page.waitForTimeout(1200);
		a = await st(page);
		ok(`${nm}：特色功能点进实时流量：左上角是返回`, a.sub, JSON.stringify(a));
		await page.click('#backBtn'); await page.waitForTimeout(1200); a = await st(page);
		ok(`${nm}：点返回回到特色功能：左上角是菜单`, a.pg === 'auto' && !a.sub, JSON.stringify(a));
		await bk(page); a = await st(page);
		ok(`${nm}：再按返回回到首页：左上角是菜单`, a.pg === 'main' && !a.sub, JSON.stringify(a));
		await side(page, '#sidenav [data-p="auto"]');
		await page.click('#auGo [data-augo="traf"]'); await page.waitForTimeout(1200);
		await page.evaluate(() => postMessage({ cmcpx: 1, home: 1 }, location.origin)); await page.waitForTimeout(1200); a = await st(page);
		ok(`${nm}：从子页面被送回首页（原版后台点「回到路由器面板」）：左上角是菜单`, a.pg === 'main' && !a.sub, JSON.stringify(a));
		await page.context().close();
	}
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '  ← ' + r[2] : '')).join('\n'));
	console.log(problems.length ? '\n问题：\n' + problems.join('\n') : '\n全部通过');
	await browser.close(); server.close(); process.exit(problems.length ? 1 : 0);
})();
