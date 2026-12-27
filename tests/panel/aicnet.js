// 6.7 第 30 项：AI 把网改断了自动恢复，面板这边的样子：「网络恢复中」「正在检查网络」「等待设备连接」、撤回那一条、是否保留的卡片（自动收起、保留、恢复、到时间）
// 320 / 390 深色 / 430 / 1280 截图到 tests/panel/shots/aicnet-*.png
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c]); if (!c) problems.push(n + (note != null ? '：' + JSON.stringify(note).slice(0, 400) : '')); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); };
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const CID = 'conv000001'; let S;
const reset = (x) => { S = { l: [], step: null, live: null, on: false, net: null, pend: null, back: false, calls: [], ...x }; };
function api(m, p) {
	if (m === 'aic_get') return { cur: 'deepseek', list: [{ v: 'deepseek', n: 'DeepSeek', model: 'deepseek-v9', tail: 'WXYZ', ms: ['deepseek-v9'] }], cap: 1000000, use: 100, mode: 'full', shell: true, hist: [], run: null, hosted: false };
	if (m === 'aic_send') { if (p.retry) { while (S.l.length && S.l[S.l.length - 1].r === 'e' && !S.l[S.l.length - 1].nt) S.l.pop(); } else S.l.push({ r: 'u', t: p.text }); S.on = true; return { cid: CID, n: S.l.length }; }
	if (m === 'aic_poll') return { on: S.on, use: 100, n: S.l.length, l: S.l.slice(p.after || 0), live: S.live, step: S.step, ask: null, t: '改宽带', net: S.net };
	if (m === 'net_pending') return { pending: S.net, back: S.back };
	if (m === 'net_confirm' || m === 'net_revert') { S.ans = [m, p.token]; S.net = null; return { ok: true }; }
	if (m === 'ai_asks') return { ai: true, mode: 'full', list: [], net: S.net };
	return undefined;
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), m = body.method.replace(/^panel\//, ''), p = body.params || {}; S.calls.push(m);
		res.writeHead(200, { 'content-type': 'application/json' }); const r = api(m, p) ?? (m === 'whoami' ? { ...respond('whoami', p), ai: true } : respond(m, p)); return res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: r })); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
const bad = (page) => page.evaluate(() => { const W = document.documentElement.clientWidth, out = []; if (document.documentElement.scrollWidth > W + 1) out.push('页面横向溢出');
	document.querySelectorAll('#axBody *, .modal .modalbox, .modal .modalbox *').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || e.closest('pre,x-rip,.axatt')) return; if (r.right > W + 0.5 || r.left < -0.5) out.push('超出屏幕：' + (e.className || e.tagName)); });
	document.querySelectorAll('.modal .btn, .axsr b, .modal h3').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) out.push('截断：' + e.textContent.trim().slice(0, 16)); });
	return [...new Set(out)]; });
(async () => {
	reset(); await new Promise((r) => server.listen(8213, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [430, 932, false], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		let sn = 0; const shot = async (n) => { await page.screenshot({ path: path.join(__dirname, 'shots', `aicnet-${w}${dark ? '-dark' : ''}-${++sn}-${n}.png`) }); const b = await bad(page); ok('不溢出、不截断：' + n + T, !b.length, b); };
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_ai', '1'); localStorage.setItem('rp_aic1', '1'); localStorage.setItem('rp_tour', '1'); });
		reset(); await page.goto('http://localhost:8213/panel/?p=main'); await W(2500);
		await page.evaluate(() => document.querySelector('#sidenav button[data-p="aic"]').click()); await W(1500);
		await page.fill('#axText', '电视看视频老卡 帮我看看'); await page.click('#axSend'); await W(900);
		const wake = () => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // 切回来：对话接着问、看有没有要确认的
		const list = () => page.textContent('#axList'), modal = () => page.evaluate(() => { const m = document.querySelector('.modal:not(.closing)'); return m ? m.textContent : ''; });
		S.l.push({ r: 'a', t: '', c: 1 }, { r: 't', name: 'uci_set', b: 'set network.wan.proto=pppoe', ok: true, ms: 900, o: '已提交 network' }); S.step = { name: '网络恢复中', b: '' }; await W(1800);
		ok('写「网络恢复中」' + T, /网络恢复中/.test(await list()), await list()); await shot('恢复中');
		S.l.push({ r: 'e', t: '修改导致断网 已恢复原来的设置', nt: { ok: true, why: 'net', f: ['network', 'wireless'], n: 1 } }); S.step = null; await W(1600);
		ok('撤回那条写明恢复了什么，不带「重试」' + T, /修改导致断网 已恢复原来的设置已恢复 网络 Wi-Fi/.test(await list()) && !(await page.$('#axList .axer .btn')), await list());
		S.l.push({ r: 'a', t: '刚才的改动让宽带断了，路由器已经放回原来的设置。拨号账号可能不对，先在光猫上核对一下。', m: 'deepseek-v9' }); S.on = false; await W(2500); await shot('接着做');
		ok('AI 接着说' + T, /先在光猫上核对/.test(await list()));
		/* 出错重试：撤回那条还在 */
		S.l.push({ r: 'u', t: '再试' }, { r: 'e', t: '修改导致断网 已恢复原来的设置', nt: { ok: true, why: 'fwd', f: [], n: 1 } }, { r: 'e', t: 'DeepSeek 无法连接' }); await wake(); await W(1500);
		ok('没改设置的写重启了网络服务，真出错的才有「重试」' + T, /已重启网络服务/.test(await list()) && (await page.$$('#axList .axer .btn')).length === 1); await page.click('#axList .axer .btn'); await W(1200);
		ok('点重试：只去掉出错那条' + T, /已重启网络服务/.test(await list()) && !/无法连接/.test(await list()), await list());
		/* 说完了在检查 */
		S.l.push({ r: 'a', t: 'Wi-Fi 密码改好了。', m: 'deepseek-v9' }); S.step = { name: '正在检查网络', b: '' }; await W(1700); ok('说完了还在检查：写在下面' + T, /密码改好了。.*正在检查网络/s.test(await list())); await shot('检查');
		/* 等设备连上来：卡片 */
		S.step = { name: '等待设备连接', b: '' }; S.net = { token: 'ai1234', what: 'AI', left: 150 }; await W(2200);
		ok('没有设备连上来：弹「是否保留」' + T, /是否保留 AI 修改的设置/.test(await modal()) && /有设备连接后自动保留/.test(await modal()) && /1[34]\d秒后恢复原来的设置/.test(await modal()), await modal()); await shot('卡片');
		S.net = null; S.step = null; S.on = false; await W(5200); ok('有设备连上来：卡片自己收起' + T, !(await modal()) && /设备已连接 已保留/.test(await page.textContent('body')));
		/* 别的页面也弹；点保留、点恢复 */
		await W(2500); await page.evaluate(() => document.querySelector('#sidenav button[data-p="main"]').click()); await W(1200); S.net = { token: 'ai2345', what: 'AI', left: 90 }; await wake(); await W(1700);
		ok('在别的页面也弹' + T, /是否保留 AI 修改的设置/.test(await modal())); await page.click('.modal [data-keep]'); await W(900); ok('点「保留」' + T, S.ans && S.ans[0] === 'net_confirm' && S.ans[1] === 'ai2345' && !(await modal()), S.ans);
		await W(600); S.net = { token: 'ai3456', what: 'AI', left: 90 }; await wake(); await W(1700); await page.click('.modal [data-back]'); await W(900); ok('点「恢复」' + T, S.ans[0] === 'net_revert' && !(await modal()), S.ans);
		await W(600); S.net = { token: 'ai4567', what: 'AI', left: 4 }; setTimeout(() => (S.net = null), 4000); /* 真路由器到点就不再报待确认（33-ng.uc an_card） */ await wake(); await W(1500); S.back = true; await W(4000); ok('时间到：写正在恢复' + T, !(await modal()) && /没有设备连接 正在恢复原来的设置|已恢复原来的设置/.test(await page.textContent('body')));
		await ctx.close();
	}
	await browser.close(); server.close();
	problems.forEach((p) => console.log('✗ ' + p)); console.log(`AI 改断网（面板）：${results.filter((r) => r[1]).length}/${results.length} 通过`);
	process.exit(problems.length ? 1 : 0);
})();
