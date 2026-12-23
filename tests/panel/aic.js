// 12/06 接入 AI：菜单（AI 版主账号才有、第一次带「新」）、状态卡、分类选 AI、抽屉步骤（点一下复制）、
// 去复制地址 → AI 连接器地址（复制命令 / 配置）→ 回来等它连上 → 连上打勾、试试这样问、读失败重试、第一次打开的小卡片
// 320 / 390 深色 / 430 / 1280 截图到 tests/panel/shots/aic-*.png
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots');
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
const TOK = 'testtoken1234567890abc';
const URL0 = 'https://h7k2abcd.example.com/cgi-bin/mcp/' + 'c'.repeat(40);
const now = () => Math.floor(Date.now() / 1000);
const S = { list: [], fail: false, ai: true, calls: [], role: null };
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), m = body.method.replace(/^panel\//, ''), p = body.params || {};
		S.calls.push(m);
		const J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, ...o })); };
		if (m === 'aic_get') return J({ result: { cur: null, list: [], cap: 1000000, use: 0, mode: 'ask', shell: true, hist: [], run: null, hosted: false } });
		if (m === 'ai_clients') return S.fail ? J({ error: { code: -32000, message: '读不到：路由器忙' } }) : J({ result: { ai: true, mode: 'ask', list: S.list } });
		if (m === 'whoami') return J({ result: { ...respond('whoami', p), ai: S.ai, ...(S.role ? { role: S.role, perms: ['sys', 'net'] } : {}) } });
		if (m === 'ckey_info') return p.sudo ? J({ result: { ai: true, url: URL0, hosted: true, mode: 'ask', allows: [], asks: [] } }) : J({ error: { code: -32000, message: '要先确认是你本人' } });
		return J({ result: respond(m, p) }); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = (page) => page.evaluate(() => { const W = document.documentElement.clientWidth, out = []; if (document.documentElement.scrollWidth > W + 1) out.push('页面横向溢出');
	document.querySelectorAll('#aicBody *, .modal .modalbox, .modal .btn').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width) return; if (r.right > W + 0.5) out.push('超出屏幕：' + (e.className || e.tagName) + ' ' + e.textContent.trim().slice(0, 12)); });
	document.querySelectorAll('.modal .btn, #aicBody .chip, .aisteps b, .aihd b').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow !== 'visible') out.push('截断：' + e.textContent.trim().slice(0, 16)); });
	return [...new Set(out)]; });
(async () => {
	await new Promise((r) => server.listen(8193, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [430, 932, false], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, tag = `${w}${dark ? '-dark' : ''}`;
		S.list = []; S.fail = false; S.ai = true;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' });
		await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8193' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		await page.addInitScript((t) => { localStorage.setItem('rp_token', t); localStorage.setItem('rp_ai', '1'); localStorage.setItem('rp_aic1', '1'); if (!sessionStorage.getItem('rp_sudo')) sessionStorage.setItem('rp_sudo', JSON.stringify({ tok: 's'.repeat(24), exp: Date.now() + 600e3 })); }, TOK);
		await page.goto('http://localhost:8193/panel/?p=main'); await W(4500);
		// 菜单
		if (w < 900) { await page.click('#menuBtn').catch(() => {}); await W(600); }
		const nav = page.locator('#sidenav button[data-p="aic"]');
		ok('菜单里有「AI 助手」，第一次带「新」' + T, (await nav.count()) === 1 && /AI 助手/.test(await nav.textContent()) && /新/.test(await nav.textContent()));
		if (w === 390) await page.screenshot({ path: path.join(SHOT, `aic-${tag}-00-menu.png`) });
		await nav.click(); await W(1200); await page.click('#aiTab [data-axt="link"]'); await W(2000); // 6.4：跟「AI 对话」合成一页，外面 App 用的在「接入 AI」那格
		let t = await page.textContent('#p-aic');
		ok('打开：状态卡「还没有 AI 连上」、AI 的权限「危险操作要确认」' + T, /还没有 AI 连上/.test(t) && /AI 的权限/.test(t) && /危险操作要确认/.test(t), t.slice(0, 200));
		ok('分类：手机 2 / 电脑 3 / 编程 5（超级小爱先不放）' + T, (await page.$$eval('#aicSeg .chip', (b) => b.map((x) => x.textContent.trim()))).join('|') === '手机 2|电脑 3|编程 5');
		ok('手机：Claude、ChatGPT' + T, (await page.$$eval('#aicTiles .aitile b', (b) => b.map((x) => x.textContent))).join('|') === 'Claude|ChatGPT');
		ok('试试这样问：看看、代理、改设置三组' + T, /看看/.test(t) && /把代理切到全局模式/.test(t) && /把 Wi-Fi 名字改成 MyHome/.test(t));
		ok('看过以后菜单里的「新」去掉' + T, !/新/.test(await page.locator('#sidenav button[data-p="aic"]').textContent()));
		ok('不溢出、不截断' + T, (await bad(page)).length === 0, (await bad(page)).join('；'));
		await page.screenshot({ path: path.join(SHOT, `aic-${tag}-01-page.png`), fullPage: w < 900 });
		// 换分类：分段白块滑过去，方块换成电脑的
		await page.click('#aicSeg [data-g="pc"]'); await W(200);
		if (w === 390) await page.screenshot({ path: path.join(SHOT, `aic-${tag}-02-tab-mid.png`) });
		await W(700);
		ok('电脑：豆包、千问、Cherry Studio' + T, (await page.$$eval('#aicTiles .aitile b', (b) => b.map((x) => x.textContent))).join('|') === '豆包|千问|Cherry Studio');
		ok('分段白块对齐选中的「电脑」' + T, await page.evaluate(() => { const t = document.querySelector('#aicSeg .segthumb'), o = document.querySelector('#aicSeg .chip.on'); if (!t || !o) return false; const a = t.getBoundingClientRect(), b = o.getBoundingClientRect(); return Math.abs(a.left - b.left) < 3 && Math.abs(a.width - b.width) < 3; }));
		// 豆包的步骤
		await page.click('#aicTiles [data-ai="doubao"]'); await W(900);
		t = await page.textContent('.modal');
		ok('豆包：三步，要填的一行一项（服务器名称 路由器、传输类型 HTTP、Headers 不填）' + T, /技能 · 连接器 · 伙伴/.test(t) && /服务器名称/.test(t) && /传输类型/.test(t) && /Headers/.test(t) && /不填/.test(t) && (await page.locator('.modal .aisteps li').count()) === 3, t.slice(0, 200));
		ok('抽屉不溢出、不截断' + T, (await bad(page)).length === 0, (await bad(page)).join('；'));
		await page.screenshot({ path: path.join(SHOT, `aic-${tag}-03-sheet.png`) });
		await page.click('.modal [data-aiv="HTTP"]'); await W(300);
		ok('点「HTTP」复制' + T, (await page.evaluate(() => navigator.clipboard.readText())) === 'HTTP');
		// 去复制地址（验证过的直接打开 AI 连接器地址）
		await page.click('.modal [data-go]'); await W(1200);
		t = await page.textContent('.modal');
		ok('去复制地址：打开「AI 连接器地址」，有复制命令和配置' + T, /AI 连接器地址/.test(t) && /复制 Claude Code 命令/.test(t) && /复制 JSON 配置/.test(t), t.slice(0, 200));
		ok('从豆包来的：「复制」是主按钮' + T, await page.evaluate(() => document.querySelector('.modal [data-copy]').classList.contains('primary')));
		await page.screenshot({ path: path.join(SHOT, `aic-${tag}-04-key.png`) });
		await page.click('.modal [data-copy]'); await W(1700);
		ok('复制的是地址' + T, (await page.evaluate(() => navigator.clipboard.readText())) === URL0);
		t = await page.textContent('#p-aic');
		ok('复制完回到接入 AI：状态卡「等豆包连上」' + T, await page.isVisible('#p-aic') && /等豆包连上/.test(t) && /加好以后自动更新/.test(t), t.slice(0, 120));
		await page.screenshot({ path: path.join(SHOT, `aic-${tag}-05-wait.png`) });
		// 豆包连上了（路由器在 AI 握手时记下名字）
		S.list = [{ n: 'Doubao Desktop', v: '1.2', t: now() }];
		await W(3800);
		t = await page.textContent('#p-aic');
		ok('连上了：「已接入 1 个 AI」、豆包刚刚用过、有一行豆包' + T, /已接入\s*1\s*个 AI/.test(t) && /豆包刚刚用过/.test(t) && (await page.locator('#aicSt .aicrow').count()) === 1, t.slice(0, 160));
		ok('连上了：图标变绿勾' + T, await page.isVisible('#aicSt .aiic.ok'));
		await page.screenshot({ path: path.join(SHOT, `aic-${tag}-06-connected.png`) });
		// 编程：Claude Code 复制命令
		await page.click('#aicSeg [data-g="dev"]'); await W(800);
		await page.click('#aicTiles [data-ai="cc"]'); await W(800);
		ok('Claude Code：终端里运行的命令（地址那段标出来）' + T, /claude mcp add --transport http router 地址/.test(await page.textContent('.modal')));
		await page.click('.modal [data-go]'); await W(1200);
		ok('去复制命令：「复制 Claude Code 命令」是主按钮' + T, await page.evaluate(() => document.querySelector('.modal [data-ccmd]').classList.contains('primary')));
		await page.click('.modal [data-ccmd]'); await W(1600);
		ok('复制的是整条命令' + T, (await page.evaluate(() => navigator.clipboard.readText())) === 'claude mcp add --transport http router ' + URL0);
		// 第二个 AI 连上：数字从 1 滚到 2、新行展开
		S.list = [{ n: 'claude-code', v: '2.0', t: now() }, { n: 'Doubao Desktop', v: '1.2', t: now() - 60 }];
		await W(3800);
		ok('第二个连上：已接入 2 个 AI、Claude Code 排第一' + T, /已接入\s*2\s*个 AI/.test(await page.textContent('#aicSt')) && /Claude Code/.test(await page.locator('#aicSt .aicrow').first().textContent()));
		// 12/08 用户截图：Claude 握手会报三个名字，合成一行
		S.list = [{ n: 'Anthropic/ClaudeAI', v: '1.0.0', t: now() }, { n: 'Anthropic/Toolbox', v: '1.0.0', t: now() - 3 }, { n: 'Anthropic', v: '1.0.0', t: now() - 6 }, ...S.list];
		await page.evaluate(() => scrollTo(0, 0)); await page.click('#statusPill'); await W(1800);
		{ const rows = await page.locator('#aicSt .aicrow').allTextContents(); ok('同一个 AI 报了好几个名字：合成一行（Claude、Claude Code、豆包 3 个）' + T, /已接入\s*3\s*个 AI/.test(await page.textContent('#aicSt')) && rows.length === 3 && rows.filter((r) => /Claude/.test(r) && !/Claude Code/.test(r)).length === 1, JSON.stringify(rows)); }
		S.list = S.list.slice(3);
		await page.click('#statusPill'); await W(1800);
		// JSON 配置
		await page.click('#aicTiles [data-ai="cursor"]'); await W(800); await page.click('.modal [data-go]'); await W(1200);
		ok('Cursor：「复制 JSON 配置」是主按钮' + T, await page.evaluate(() => document.querySelector('.modal [data-cjson]').classList.contains('primary')));
		await page.click('.modal [data-cjson]'); await W(1600);
		ok('复制的是 JSON 配置' + T, JSON.parse(await page.evaluate(() => navigator.clipboard.readText())).mcpServers.router.url === URL0);
		// 试试这样问
		await page.click('#p-aic [data-aic="copy"][data-v="把代理切到全局模式"]'); await W(300);
		ok('试试这样问：点一下复制' + T, (await page.evaluate(() => navigator.clipboard.readText())) === '把代理切到全局模式');
		// 读失败
		S.fail = true; await page.goto('http://localhost:8193/panel/?p=aic'); await W(3000); await page.click('#aiTab [data-axt="link"]'); await W(1500);
		ok('读失败：写原因 +「重试」' + T, /读不到连接记录/.test(await page.textContent('#aicSt')) && await page.isVisible('#aicSt [data-aic="retry"]'), await page.textContent('#aicSt'));
		await page.screenshot({ path: path.join(SHOT, `aic-${tag}-07-fail.png`) });
		S.fail = false; await page.click('#aicSt [data-aic="retry"]'); await W(2500);
		ok('点重试：读到了' + T, /已接入/.test(await page.textContent('#aicSt')));
		await ctx.close();
		// 第一次打开的小卡片（只弹一次）
		const c2 = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' });
		const p2 = await c2.newPage(); p2.on('pageerror', (e) => problems.push('页面错误（小卡片）' + T + '：' + e.message));
		await p2.addInitScript((t) => { localStorage.setItem('rp_token', t); localStorage.setItem('rp_ai', '1'); }, TOK);
		await p2.goto('http://localhost:8193/panel/?p=main'); await W(7500);
		t = await p2.textContent('.modal', { timeout: 1500 }).catch(() => '');
		ok('第一次打开：弹「AI 助手」小卡片（以后再说 / 去看看）' + T, /AI 助手/.test(t) && /会改东西的先问你/.test(t) && /以后再说/.test(t) && /去看看/.test(t), t.slice(0, 120));
		ok('小卡片居中、不超过屏幕 70% 高' + T, await p2.evaluate(() => { const b = document.querySelector('.modal .modalbox'); if (!b) return false; const r = b.getBoundingClientRect(); return r.height <= innerHeight * 0.72 && r.left >= 0 && r.right <= innerWidth; }));
		await p2.screenshot({ path: path.join(SHOT, `aic-${tag}-08-intro.png`) });
		await p2.click('.modal [data-go]'); await W(1500);
		ok('点「去看看」到 AI 助手' + T, await p2.isVisible('#p-aic'));
		await p2.goto('http://localhost:8193/panel/?p=main'); await W(7000);
		ok('再打开不再弹' + T, !/在面板里直接跟 AI 说话/.test(await p2.textContent('.modal', { timeout: 1500 }).catch(() => '')));
		await c2.close();
	}
	// 纯面板版、子账号：有这一项，不弹介绍
	for (const [who, init] of [['纯面板版', { rp_ai: '0' }], ['子账号', { rp_ai: '1', rp_role: JSON.stringify({ role: 'sub', perms: ['sys', 'net'] }) }]]) {
		S.ai = who !== '纯面板版'; S.role = who === '子账号' ? 'sub' : null;
		const c3 = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const p3 = await c3.newPage();
		await p3.addInitScript(([t, o]) => { localStorage.setItem('rp_token', t); for (const k in o) localStorage.setItem(k, o[k]); }, [TOK, init]);
		await p3.goto('http://localhost:8193/panel/?p=main'); await W(7000);
		ok(who + '：菜单有「AI 助手」（12/24 起家人也能跟かぐや说）', (await p3.locator('#sidenav button[data-p="aic"]').count()) === 1);
		if (who === '子账号') { await p3.evaluate(() => document.querySelector('#sidenav button[data-p="aic"]').click()); await W(1500); ok('子账号：没有「接入 AI」那格', !(await p3.isVisible('#aiTab')) && !(await p3.isVisible('#axLink'))); }
		ok(who + '：不弹小卡片', !/在面板里直接跟 AI 说话/.test(await p3.textContent('.modal', { timeout: 1500 }).catch(() => '')));
		await c3.close();
	}
	await browser.close(); server.close();
	for (const [n, c, note] of results) console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + note));
	console.log(problems.length ? '\n有问题：\n' + problems.join('\n') : '\n全部通过');
	console.log(`${results.filter((x) => x[1]).length}/${results.length}`);
	process.exit(problems.length ? 1 : 0);
})();
