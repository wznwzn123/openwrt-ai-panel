// 12/06 修复面板：系统操作「修复面板」行（改过几个）、修复页（改过 / 被删了、存过的改动）、确认框列出文件、
// 进度（下载原版安装包 → 换回原版 → 重新启动 → 完成）、通知页「待处理」卡片（子账号没有系统操作权限不显示）、没改过时的样子
// 320 / 390 深色 / 430 / 1280 都截图到 tests/panel/shots/repair-*.png
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots');
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
const TOK = 'testtoken1234567890abc';
const now = () => Math.floor(Date.now() / 1000);
const S = { files: null, seq: [], started: [], role: 'owner', perms: [] };
const FILES2 = () => ({ at: now() - 1800, n: 2, files: [{ f: 'usr/sbin/cmcp-watchdog', w: 'changed' }, { f: 'www-claude-mcp/panel/index.html', w: 'missing' }], kept: ['usr/sbin/cmcp-hot'], kat: '2026-12-06 18:30' });
const NONE = () => ({ at: now() - 600, n: 0, files: [], kept: [], kat: '' });
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), m = body.method.replace(/^panel\//, ''), p = body.params || {};
		let result;
		if (m === 'files_state') result = S.files;
		else if (m === 'notices') result = { ...respond('notices', p), files: S.files };
		else if (m === 'whoami') result = { ...respond('whoami', p), role: S.role, perms: S.perms };
		else if (m === 'update_check') result = { cur: '6.2.0', code: 'hosted-ai', latest: '6.2.0', notes: '', newer: false, force: false };
		else if (m === 'update_start') { S.started.push(p); result = { started: true }; }
		else if (m === 'update_status') { const st = S.seq.shift() || { state: 'idle' }; result = { ...st, cur: '6.2.0' }; }
		else result = respond(m, p);
		res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result })); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const noOverflow = (page) => page.evaluate(() => { const W = document.documentElement.clientWidth; const bad = []; if (document.documentElement.scrollWidth > W + 1) bad.push('页面横向溢出'); document.querySelectorAll('.modal .modalbox, .modal .btn, .ntact').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && (r.right > W + 0.5 || r.left < -0.5)) bad.push('超出屏幕：' + e.className); if (e.classList.contains('btn') && e.scrollWidth > e.clientWidth + 1) bad.push('按钮字被截断：' + e.textContent.trim()); }); return bad; });
(async () => {
	await new Promise((r) => server.listen(8191, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 568, false], [390, 844, true], [430, 932, false], [1280, 800, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, tag = `${w}${dark ? '-dark' : ''}`;
		S.files = FILES2(); S.seq = []; S.started = []; S.role = 'owner'; S.perms = [];
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		await page.addInitScript((t) => { localStorage.setItem('rp_aic1', '1'); localStorage.setItem('rp_token', t); localStorage.setItem('rp_ai', '1'); }, TOK);
		await page.goto('http://localhost:8191/panel/?p=more'); await W(5500);
		ok('系统操作：「检查更新」下面有「修复面板」，右边写改过几个' + T, /修复面板/.test(await page.textContent('[data-t="repair"]')) && (await page.textContent('#repairState')) === '2 个文件被修改', await page.textContent('#repairState'));
		await page.locator('[data-t="repair"]').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(SHOT, `repair-${tag}-01-row.png`) });
		await page.click('[data-t="repair"]'); await W(900);
		let t = await page.textContent('.modal');
		ok('修复页：改过几个、多久前查的、每个文件的路径和怎么了' + T, /面板程序被修改 2 个/.test(t) && /前检查/.test(t) && /usr\/sbin\/cmcp-watchdog/.test(t) && /已修改/.test(t) && /已删除/.test(t), t.slice(0, 200));
		ok('修复页：存过的改动和位置' + T, /已保存的修改 1 个/.test(t) && /\/etc\/claude-mcp\/modified\//.test(t), t);
		ok('「被删了」不折行' + T, await page.evaluate(() => [...document.querySelectorAll('.modal .kv b')].every((b) => { const r = b.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(b); const lines = new Set([...g.getClientRects()].map((q) => Math.round(q.top))).size; return lines === 1 && r.right <= innerWidth - 8; })));
		ok('修复页不溢出、按钮不截断' + T, (await noOverflow(page)).length === 0, (await noOverflow(page)).join('；'));
		await page.screenshot({ path: path.join(SHOT, `repair-${tag}-02-sheet.png`) });
		await page.click('.modal [data-go]'); await W(700);
		t = await page.textContent('.modal');
		ok('确认框：标题「修复面板」、换回哪个版本、列出被改过的文件、改过的先存起来、不会断网' + T, /修复面板/.test(t) && /恢复到 v6\.2\.0 原版 并重新安装补丁/.test(t) && /cmcp-watchdog、index\.html/.test(t) && /modified/.test(t) && /不断网/.test(t), t);
		ok('确认框按钮写「开始修复」' + T, /开始修复/.test(t));
		await page.screenshot({ path: path.join(SHOT, `repair-${tag}-03-confirm.png`) });
		S.seq = [{ state: 'downloading', msg: '正在下载 v6.2.0 原版' }, { state: 'installing', msg: '正在恢复 v6.2.0 原版' }, { state: 'done', msg: '面板已修复 恢复到 v6.2.0 原版', to: '6.2.0' }];
		await page.click('.modal [data-v="true"]'); await W(1200);
		ok('开始修复：发 update_start channel=repair，带确认' + T, S.started.length === 1 && S.started[0].channel === 'repair' && S.started[0].confirm === 'UPDATE', JSON.stringify(S.started));
		t = await page.textContent('.modal');
		ok('进度：标题「正在修复面板」、步骤「下载原版安装包」「换回原版」' + T, /正在修复面板/.test(t) && /下载原版安装包/.test(t) && /恢复原版/.test(t), t.slice(0, 200));
		await page.screenshot({ path: path.join(SHOT, `repair-${tag}-04-progress.png`) });
		for (let i = 0; i < 20 && !(await page.isVisible('.modal [data-end]:not(.hidden)')); i++) await W(500);
		t = await page.textContent('.modal');
		ok('修好了：写清楚换回了哪个版本，点「完成」刷新' + T, /面板已修复 恢复到 v6\.2\.0 原版/.test(t) && /点按「完成」刷新面板/.test(t) && !/点按「完成」刷新面板后使用新版/.test(t), t.slice(0, 300));
		await page.screenshot({ path: path.join(SHOT, `repair-${tag}-05-done.png`) });
		// 通知页「待处理」
		await page.goto('http://localhost:8191/panel/?p=notice'); await W(5000);
		const pin = await page.textContent('#ntPin');
		ok('通知页「待处理」：面板文件被改过 + 文件名 +「修复面板」「是哪些」' + T, /面板文件被修改 cmcp-watchdog、index\.html/.test(pin) && /修复面板/.test(pin) && /查看文件/.test(pin), pin.slice(0, 300));
		ok('改过文件不算出问题：顶上照样写运行正常' + T, !/面板文件被修改/.test(await page.textContent('#ntHead')), await page.textContent('#ntHead'));
		ok('待处理卡片不溢出' + T, (await noOverflow(page)).length === 0, (await noOverflow(page)).join('；'));
		await page.screenshot({ path: path.join(SHOT, `repair-${tag}-06-pending.png`) });
		await page.locator('#ntPin .ntact', { hasText: '面板文件被修改' }).locator('button', { hasText: '查看文件' }).click(); await W(900);
		ok('待处理点「是哪些」：打开修复页' + T, /面板程序被修改 2 个/.test(await page.textContent('.modal')));
		await page.keyboard.press('Escape').catch(() => {}); await page.click('.modal [data-v="close"]').catch(() => {}); await W(400);
		// 没改过
		S.files = NONE();
		await page.goto('http://localhost:8191/panel/?p=more'); await W(5500);
		ok('没改过：「修复面板」右边不写字' + T, (await page.textContent('#repairState')) === '');
		await page.click('[data-t="repair"]'); await W(900);
		ok('没改过：修复页写「面板程序均为原版」，照样能点修复' + T, /面板程序均为原版/.test(await page.textContent('.modal')) && await page.isVisible('.modal [data-go]'));
		await page.screenshot({ path: path.join(SHOT, `repair-${tag}-07-clean.png`) });
		await page.click('.modal [data-go]'); await W(600);
		ok('没改过的确认框不列文件' + T, !/被改过的/.test(await page.textContent('.modal')));
		await page.click('.modal [data-v="false"]'); await W(300);
		await ctx.close();
		// 子账号没有「系统操作」权限：待处理里不显示
		if (w === 390) {
			S.files = FILES2(); S.role = 'sub'; S.perms = ['dev'];
			const c2 = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true });
			const p2 = await c2.newPage(); p2.on('pageerror', (e) => problems.push('页面错误（子账号）：' + e.message));
			await p2.addInitScript((t) => { localStorage.setItem('rp_aic1', '1'); localStorage.setItem('rp_token', t); localStorage.setItem('rp_ai', '1'); localStorage.setItem('rp_role', JSON.stringify({ role: 'sub', perms: ['dev'] })); }, TOK);
			await p2.goto('http://localhost:8191/panel/?p=notice'); await W(5000);
			ok('子账号没有系统操作权限：待处理里没有「面板文件被改过」', !/面板文件被修改/.test(await p2.textContent('#ntPin')));
			await c2.close();
		}
	}
	await browser.close(); server.close();
	for (const [n, c, note] of results) console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + note));
	console.log(problems.length ? '\n有问题：\n' + problems.join('\n') : '\n全部通过');
	console.log(`${results.filter((x) => x[1]).length}/${results.length}`);
	process.exit(problems.length ? 1 : 0);
})();
