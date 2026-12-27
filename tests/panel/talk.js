// 6.7 对话记录：说完 5 秒存、刷新还在、刷新后还能撤销、半天前的在首页接着、换手机、别的手机删了跟着删、更早的、AI 那边重启过接着聊、
// 没网先放手机、自建版只存手机、开面板锁不留在手机、退出和换账号清掉、家人也有
// 320 / 390 深色 / 430 / 1280 截图到 tests/panel/shots/talk-*.png；ONE=1 只跑 390 深色
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const { respond } = require('./mock'), cloud = require('./talkmock');
const ROOT = process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'), SHOT = path.join(__dirname, 'shots'), PORT = 8231, UID = 'abcdefgh2345';
const results = [], problems = [], ok = (n, c, note) => { results.push(!!c); if (!c) problems.push(n + (note != null ? '：' + String(typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 500) : '')); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); };
const now = () => Math.floor(Date.now() / 1000), M = (n) => 'aa:bb:cc:00:00:' + String(n).padStart(2, '0'), W = (ms) => new Promise((r) => setTimeout(r, ms));
let S, C; const reset = (x) => { S = { calls: [], pause: {}, conv: {}, hist: [], cur: 'deepseek', first: true, uid: UID, role: 'owner', hosted: true, led: true, ...x }; C = cloud(); };
const DEV = [[1, 'iPad', 'tablet'], [2, '小米平板', 'tablet'], [3, '小米 14', 'phone'], [4, '客厅电视', 'tv']], pz = () => ({ devs: Object.fromEntries(Object.entries(S.pause).filter(([, e]) => e.until > now()).map(([k, e]) => [k, { ...e, on: true, sched: [] }])), now: now() });
const lite = (x) => (x.r === 't' ? { r: 't', name: x.name, b: x.b, ok: x.ok, ms: x.ms } : x);
function api(m, p) {
	const E = (e) => { throw new Error(e); }, t = C.api(m, p); if (m === 'talk_clear') S.hist = p.all ? [] : S.hist.filter((x) => x.id !== p.c); if (t !== undefined) return t;
	switch (m) {
	case 'devices': return { devices: DEV.map(([i, n, k]) => ({ ip: '192.168.5.' + (10 + i), mac: M(i), name: n, orig: n, icon: k, online: true, since: now() - 7200 })) };
	case 'pause_list': return pz(); case 'pause_set': if (p.resume) delete S.pause[p.mac]; else S.pause[p.mac] = { until: p.until, name: p.name }; return pz();
	case 'svcsw_get': return { led: { n: 3, on: S.led } }; case 'svcsw_set': S.led = p.led.on; return { led: { n: 3, on: S.led } };
	case 'layout_get': return { l: S.lay || null }; case 'layout_set': S.lay = p.reset ? null : { ...p.l, v: (S.lvn = (S.lvn || 0) + 1) }; return { l: S.lay };
	case 'kg_news': return { c: p.c, bad: ['香港电台'], l: Array.from({ length: 8 }, (_, i) => ({ t: '新闻标题第 ' + (i + 1) + ' 条', u: 'https://www.chinanews.com.cn/gn/' + i + '.shtml', d: new Date(Date.now() - i * 36e5).toUTCString(), s: '中国新闻网' })) };
	case 'kg_get': return { say: [], first: S.first, ai: true, city: null, av: null, me: M(3), cmds: {}, shell: S.role !== 'sub' };
	case 'aic_get': if (S.fail) E('无法连接路由器'); if (S.role === 'sub') E('仅主账号可以使用'); return { cur: S.cur, list: S.cur ? [{ v: 'deepseek', n: 'DeepSeek', model: 'deepseek-flash', k4: '3f2a', ef: null, efs: [] }] : [], cap: 1e6, use: 32000, mode: 'ask', shell: true, hist: S.hist, run: null, hosted: S.hosted };
	case 'aic_send': { let c = S.conv[p.cid]; if (!c && p.hist) c = S.conv[p.cid] = p.hist.map((x) => (['u', 'a', 't'].includes(x.r) ? { ...x, o: x.r === 't' ? '' : undefined } : { r: 'e', t: x.t || '' })); if (p.cid && !c && !p.neu) E('这段对话已清除 请新建对话'); const cid = p.cid || 'conv' + String(Object.keys(S.conv).length).padStart(6, '0'); c = c || (S.conv[cid] = []); const i = c.length;
		c.push({ r: 'u', t: p.text }, { r: 't', name: 'device_list', b: '电视', ok: true, ms: 400, o: '电视在线 原文' }, { r: 'a', t: '第 ' + (++S.an || (S.an = 1)) + ' 次回答：电视走的是**香港 02**。', m: 'deepseek-flash', rm: 'deepseek-flash' }); S.sent = p; S.hist = [{ id: cid, t: c[0].t || p.text, at: now() }, ...S.hist.filter((x) => x.id !== cid)];
		if (C.on && !C.err) C.put([{ c: cid, k: 'a', i, at: now(), t: p.t || p.text, x: c.slice(i).map(lite) }]); return { cid, n: c.length }; }
	case 'aic_poll': { const c = S.conv[p.cid]; if (!c) E('这段对话已清除'); return { on: false, use: 32000, n: c.length, l: c.slice(p.after || 0), live: null, step: null, ask: null }; }
	}
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', async () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, ...o })); }, m = body.method.replace(/^panel\//, ''), p = body.params || {}; S.calls.push([m, p]); if (m === 'aic_get' && S.slow) await W(S.slow);
		try { const r = api(m, p); if (r !== undefined) return J({ result: r }); if (m === 'whoami') return J({ result: { ...respond('whoami', p), ai: true, hosted: S.hosted, role: S.role, uid: S.uid, lay: S.lay || null, perms: ['net', 'sys'] } }); return J({ result: respond(m, p) }); } catch (e) { return J({ error: { code: -32000, message: e.message } }); } }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
const bad = (page) => page.evaluate(() => { const W = document.documentElement.clientWidth, out = []; if (document.documentElement.scrollWidth > W + 1) out.push('横向溢出 ' + document.documentElement.scrollWidth);
	document.querySelectorAll('.axhead *, #axBody *, .modal .modalbox *').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.axatt,pre,x-rip,svg')) return; if (r.right > W + 0.5 || r.left < -0.5) out.push('超出：' + (e.className || e.tagName) + ' ' + (e.textContent || '').trim().slice(0, 16)); });
	document.querySelectorAll('.modal .btn, #axBody .kybs .btn, .kyt b').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1 && e.clientWidth) out.push('截断：' + e.textContent.trim().slice(0, 20)); }); return [...new Set(out)]; });
(async () => {
	fs.mkdirSync(SHOT, { recursive: true }); reset(); await new Promise((r) => server.listen(PORT, r)); const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [430, 932, false], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, tag = `${w}${dark ? '-dark' : ''}`; let sn = 0, page, ctx;
		const phone = async (x) => { ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' }); page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
			await page.addInitScript((y) => { for (const [k, v] of Object.entries({ rp_token: 'testtoken1234567890', rp_ai: '1', rp_aic1: '1', rp_axv: '1', rp_tour: '1', rp_tour6: '1', rp_tour64: '1', rp_tour711: '1', ...y })) if (!localStorage.getItem('__i') && localStorage.getItem(k) == null) localStorage.setItem(k, v); localStorage.setItem('__i', '1'); }, x || {}); return page; };
		const shot = (n) => page.screenshot({ path: path.join(SHOT, `talk-${tag}-${String(++sn).padStart(2, '0')}-${n}.png`) }), lay = async (n) => { const b = await bad(page); ok('不溢出、不截断：' + n + T, !b.length, b.join('；')); };
		const open = async (ms) => { await page.goto(`http://localhost:${PORT}/panel/?p=aic`); await W(ms || 2600); }, body = () => page.innerText('#axBody');
		const say = async (t, ms) => { await page.fill('#axText', t); await page.click('#axSend'); await W(ms || 1100); }, st = () => page.evaluate(() => JSON.parse(localStorage.getItem('rp_talk') || 'null')), sync = async (ms) => { await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await W(1700 + (ms || 500)); }, away = (f) => page.evaluate((g) => { Object.defineProperty(document, 'hidden', { get: () => true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; if (g) { const d = JSON.parse(localStorage.getItem('rp_talk')); new Function('d', g)(d); localStorage.setItem('rp_talk', JSON.stringify(d)); } }, f || ''), tap = async (t, ms) => { await page.locator(`#axList >> button:has-text("${t}")`).last().click(); await W(ms || 900); };
		const seq = () => page.evaluate(() => [...document.querySelectorAll('#axList > *')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()));

		/* 说完就存，刷新还在 */
		reset(); await phone(); await open(); let t = await body(); ok('第一次打开：首页，没有「接着上次聊」，没有钟' + T, /网络正常|かぐや/.test(t) && !/继续上次对话/.test(t) && !(await page.isVisible('[data-ax="hist"]')), t.slice(0, 200));
		await say('暂停小米平板半小时', 1300); await say('帮我看看有哪些设备', 1400); const s0 = await seq(); ok('还没到 5 秒：没存' + T, !C.l.length); await W(5600);
		let P = C.pcs(); ok('说完 5 秒：两份都存上了，一份一问一答' + T, P.length === 2 && P.every((x) => x.k === 'k' && x.c === P[0].c) && P[0].x[0].u === '暂停小米平板半小时' && P[0].x.some((x) => x.r && /小米平板/.test(x.r[0][1])), P); ok('撤销的步骤没有上传' + T, !/pause_set|"un"/.test(JSON.stringify(C.l)));
		ok('手机里也有，编号对上' + T, (await st()).p.map((x) => x.s).join() === '1,1' && (await st()).p[0].un.length === 1, await st()); ok('有钟了' + T, await page.isVisible('[data-ax="hist"]'));
		await open(); const s1 = await seq(); ok('刷新：说过的都在，顺序和字一样' + T, s1.length === s0.length && s1.every((x, i) => x.replace(/撤销|看设备/g, '') === s0[i].replace(/撤销|看设备/g, '') || s0[i].startsWith(x)), [s0, s1]); await lay('刷新后'); await shot('reload');
		ok('没有再存一遍' + T, C.l.length === 1, C.l.length);
		await tap('撤销', 900); ok('刷新后还能点撤销，真的放开了' + T, !S.pause[M(2)] && S.calls.some((c) => c[0] === 'pause_set' && c[1].resume) && /已撤销/.test(await body()), S.pause); await shot('undone');
		await open(); ok('撤销过的刷新后写已撤销，没有撤销按钮' + T, /已撤销/.test(await body()) && !(await page.locator('#axList button:has-text("撤销")').count()));
		await say('撤回', 900); ok('已经撤销过的说「撤回」：没有能撤回的' + T, /没有能撤回|还没做过/.test(await body()));
		await say('暂停 iPad 半小时', 1300); await away(); await open(); await say('撤回', 1200); ok('刷新后说「撤回」也行' + T, !S.pause[M(1)] && /已撤回/.test(await body()), S.pause);
		await say('暂停 iPad 半小时', 1300); await sync(); await away('d.p.forEach((p) => (p.un || []).forEach((z) => { z.t -= 700; }))'); await open(); ok('过了 10 分钟：不能再撤' + T, !(await page.locator('#axList button:has-text("撤销")').count()) && /iPad/.test(await body()));

		/* 密码不存 */
		await say('Wi-Fi 密码改成 qwer12345', 1200); /* 7.1.1 起会弹「修改 Wi-Fi」 */ if (await page.$('.modal [data-no]')) { await page.click('.modal [data-no]'); await W(700); } await sync(); ok('说出来的密码不存' + T, !/qwer12345/.test(JSON.stringify(C.l)) && !/qwer12345/.test(JSON.stringify(await st())) && /密码已隐藏/.test(JSON.stringify(C.l)));

		/* 新的对话、半天前的 */
		await page.click('[data-ax="new"]'); await W(700); t = await body(); ok('点新的对话：首页，有一行「接着上次聊」' + T, /继续上次对话/.test(t), t.slice(0, 200)); await lay('接着上次聊'); await shot('home');
		await open(); ok('点过新的对话，刷新也停在首页' + T, /继续上次对话/.test(await body()) && !(await seq()).some((x) => x === '暂停小米平板半小时'));
		await page.click('.kytk'); await W(900); ok('点一下接着看' + T, (await seq()).includes('暂停小米平板半小时')); await say('关灯', 1200); await sync(); P = C.pcs(); ok('接着说的算同一段' + T, P.every((x) => x.c === P[0].c) && P[P.length - 1].x[0].u === '关灯');
		await away('d.p.forEach((p) => { p.at -= 50000; })'); await open(); ok('半天以前的：不自动接，在首页写一行' + T, /继续上次对话/.test(await body()) && /小时前/.test(await body()), await body());

		/* 换手机、两台手机 */
		const p1 = page; await phone(); await open(3200); ok('换手机：最近那段直接看到' + T, (await seq()).includes('关灯') && (await seq()).includes('暂停小米平板半小时'), await seq()); ok('别的手机上做的事，这台没有撤销按钮' + T, !(await page.locator('#axList button:has-text("撤销")').count())); await lay('换手机'); await shot('newphone');
		await say('开灯', 1200); await sync(); const p2 = page; page = p1; await page.click('.kytk'); await W(600); await sync(900); ok('另一台说的，这台接上了' + T, (await seq()).includes('开灯'), await seq());
		page = p2; await page.click('[data-ax="new"]'); await W(500); await say('暂停客厅电视半小时', 1300); await sync(); await page.click('[data-ax="hist"]'); await W(900); ok('以前的对话：两段，写着存在哪' + T, (await page.$$('.modal .axh')).length === 2 && /云端加密保存/.test(await page.textContent('.modal'))); await lay('以前的对话'); await shot('hist');
		await page.click('.modal .axh:nth-child(2) [data-o]'); await W(900); ok('点一段就看那段' + T, (await seq()).includes('关灯') && !(await seq()).includes('暂停客厅电视半小时'));
		await page.click('[data-ax="hist"]'); await W(900); await page.click('.modal .axh:nth-child(2) [data-d]'); await W(600); ok('删一段先问' + T, /无法恢复/.test(await page.locator('.modal').last().innerText())); await shot('del'); await page.locator('.modal').last().locator('.btn:has-text("删除")').last().click(); await W(900); ok('删了：云端也没了，正看着的回到首页' + T, (await page.$$('.modal .axh')).length === 1 && !/关灯/.test(JSON.stringify(C.pcs().filter((x) => x.k === 'k'))) && !!(await page.$('.axhi')), C.pcs());
		await page.click('.modal [data-v="close"]'); await W(400); page = p1; await sync(900); ok('另一台正看着这段：也跟着没了' + T, !(await seq()).includes('关灯') && !(await st()).p.some((x) => x.x.some((y) => y.u === '关灯')), await seq());
		C.api('talk_clear', { all: true }); await sync(900); ok('另一台清空了：这台也清掉' + T, !(await st()).p.length && !C.l.length && !/继续上次对话/.test(await body()), await st()); await p2.context().close();

		/* 没网先放手机 */
		C.err = '无法连接官网'; await say('关灯', 1200); await sync(); ok('存不上：先放手机，编号是 0' + T, (await st()).p[0].s === 0 && !C.l.length); C.err = ''; await sync(); ok('通了补上' + T, C.l.length === 1 && (await st()).p[0].s > 0); C.drop = true; await say('开灯', 1200); await sync(); await open(); ok('路由器都无法连接 刷新后还在手机里' + T, (await seq()).includes('开灯')); C.drop = false; await sync(); ok('没有存重' + T, C.pcs().filter((x) => x.x[0].u === '开灯').length === 1, C.pcs()); await ctx.close(); await p1.context().close();

		/* 跟 AI 的 */
		reset(); await phone(); await open(); await say('暂停小米平板半小时', 1300); await say('电视晚上看视频老卡 为什么', 2600); ok('かぐや说到一半交给 AI：同一段' + T, S.hist.length === 1 && /第 1 次回答/.test(await body()), [S.sent, S.hist]); await W(4600); await sync(); P = C.pcs(); ok('两边的排得回去' + T, new Set(P.map((x) => x.c)).size === 1 && P.some((x) => x.k === 'a') && P.some((x) => x.k === 'k'), P);
		const a0 = await seq(); await open(3000); const a1 = await seq(); ok('刷新：かぐや和 AI 的都在，顺序一样' + T, a1.join('|').replace(/撤销/g, '') === a0.join('|').replace(/撤销|延长 30 分钟/g, ''), [a0, a1]); await shot('ai');
		S.slow = 3000; await open(1700); ok('路由器还没回：先把手机里的放出来' + T, /第 1 次回答/.test(await body()) && !/未接入 AI/.test(await body()), (await body()).slice(-200)); await W(3000); ok('回了以后补上用的哪家' + T, /DeepSeek/.test(await body())); S.slow = 0; S.fail = true; await open(2600); ok('无法连接路由器：说过的照样看得到，写着正在重试' + T, /第 1 次回答/.test(await body()) && /无法连接路由器/.test(await body()), (await body()).slice(-200)); S.fail = false; await W(6500); ok('通了自己好' + T, /DeepSeek/.test(await body()) && !/无法连接路由器/.test(await body()), (await body()).slice(-200));
		S.conv = {}; S.hist = []; await open(3000); ok('路由器重启过：手机里的还在，那几步没有原文' + T, (await seq()).join('|').replace(/撤销/g, '').includes('第 1 次回答') && /查询的原文未保存/.test(await page.evaluate(() => document.querySelector('#axList').textContent)), await seq());
		await say('那怎么办 帮我想想 电视为什么卡', 3000); ok('接着问：整段带过去，编号不变' + T, S.sent.hist && S.sent.hist.length === 3 && S.sent.cid === P.find((x) => x.k === 'a').c && /第 2 次回答/.test(await body()) && /第 1 次回答/.test(await body()), S.sent); await sync(); ok('带过去的不重复存' + T, C.pcs().filter((x) => x.k === 'a').map((x) => x.i).join() === '0,3', C.pcs().map((x) => [x.k, x.i])); await open(3000); ok('再刷新：两次都在' + T, /第 1 次回答[\s\S]*第 2 次回答/.test(await body())); await shot('ai2');
		/* 很长的一段，新手机只拿回最近 20 份：前面的接着取 */
		for (let i = 0; i < 30; i++) C.put([{ c: 'longlong22', k: 'a', i: i * 2, at: now() + i - 40, t: '长的那段', x: [{ r: 'u', t: '问 ' + i }, { r: 'a', t: '答 ' + i }] }]); await ctx.close(); await phone(); await open(3800); t = await body(); ok('新手机打开很长的一段：前面的也取回来了' + T, /问 0/.test(t) && /答 29/.test(t), t.slice(0, 200)); ok('停在最下面，没有跳到上面' + T, await page.evaluate(() => innerHeight + scrollY >= document.documentElement.scrollHeight - 200), await page.evaluate(() => [innerHeight, scrollY, document.documentElement.scrollHeight]));
		for (let i = 0; i < 25; i++) C.put([{ c: 'many' + String(i).padStart(6, '2'), k: 'k', n: 0, at: now() + i, x: [{ u: '第 ' + i + ' 段' }, { s: '好' }] }]); await ctx.close(); await phone(); await open(3200); await page.click('[data-ax="hist"]'); await W(900); const n0 = (await page.$$('.modal .axh')).length; ok('以前的对话最下面有「更早的」' + T, n0 >= 20 && n0 < 25 && await page.locator('.modal [data-more]').count() === 1, n0); await page.locator('.modal [data-more]').scrollIntoViewIfNeeded(); await shot('more'); await page.click('.modal [data-more]'); await W(900); ok('点了拿更早的' + T, (await page.$$('.modal .axh')).length > n0); await page.click('.modal [data-v="close"]'); await W(300);
		/* 云端回来的只当字 */
		C.put([{ c: 'evil222222', k: 'k', n: 0, at: now() + 100, x: [{ u: '<img src=x onerror="window.__x=1">' }, { s: '<b onclick=1>a</b>' }, { r: [['ok" onx="1', '<i>t</i>', '', '<u>v</u>', 'x', 0]], g: [['去', 'nopage'], ['去看', 'dev'], ['说', '', '关灯']] }, { k: '<s>q</s>', s: '**粗** [x](javascript:alert(1)) <img src=x onerror="window.__x=1">' }, { zz: 1 }, null] }, { c: 'evil222222', k: 'a', i: 0, at: now() + 101, x: [{ r: 'u', t: '<img src=x onerror="window.__x=1">' }, { r: 'a', t: '<script>window.__x=1</script>' }] }]); await sync(900); await page.click('[data-ax="hist"]'); await W(800); await page.click('.modal [data-o="evil222222"]'); await W(900); ok('里面有网页代码也只当字' + T, await page.evaluate(() => !window.__x && !document.querySelector('#axList [onclick],#axList [onx],#axList img,#axList script') && /onerror/.test(document.querySelector('#axList').textContent)) && !(await page.locator('#axList button:text-is("去")').count())); await tap('去看', 900); ok('去哪页的按钮还能用' + T, await page.isVisible('#p-dev')); await ctx.close();

		/* 各种卡片：问哪台点选的、要确认的、资料库、改布局 */
		reset({ cur: null }); await phone(); await open(); await say('平板停半小时', 1000); await tap('iPad', 1300); await say('重启路由器', 900); await tap('取消', 700); await say('访客 Wi-Fi 怎么开', 1500); await say('在线设备放最上面', 1600); await sync(); const c0 = await page.evaluate(() => [...document.querySelectorAll('#axList .kyb > *')].map((e) => e.className + '|' + e.textContent.replace(/\s+/g, '').slice(0, 30))); await open(3000); const c1 = await page.evaluate(() => [...document.querySelectorAll('#axList .kyb > *')].map((e) => e.className + '|' + e.textContent.replace(/\s+/g, '').slice(0, 30)));
		ok('各种卡片刷新后还是原来的样子' + T, c0.length > 6 && c1.length === c0.length && c1.every((x, i) => x.split('|')[0] === c0[i].split('|')[0] && x === c0[i].replace("延长30分钟", "")), [c0, c1]); ok('点选过的那个还标着，点不动' + T, await page.evaluate(() => { const b = [...document.querySelectorAll('#axList .kych .btn')].filter((x) => x.disabled); return b.length > 1 && b.filter((x) => x.classList.contains('primary')).length === 1; })); await lay('各种卡片'); await page.evaluate(() => scrollTo(0, 0)); await W(200); await shot('cards'); await page.evaluate(() => scrollTo(0, 99999)); await W(200); await shot('cards2');
		await tap('撤销', 1300); ok('改布局：刷新后也能撤销' + T, !S.lay || S.lay.main[0] !== 'dev', S.lay); await ctx.close();

		/* 新闻：标题、网址存得下来，刷新后照样能点 */
		reset(); await phone(); await open(); await say('今天有什么新闻', 1500); await sync(); await W(800); { const n = JSON.stringify(C.pcs()); ok('新闻存成标题和网址' + T, /"nw":\[\["新闻标题第 1 条","https:\/\/www\.chinanews\.com\.cn\/gn\/0\.shtml","中国新闻网"/.test(n), n.slice(0, 300)); }
		await away(); await open(); ok('刷新后新闻还在，能点，能显示更多' + T, (await page.locator('.kynw a.nwr').count()) === 6 && (await page.locator('.kynw a.nwr').first().getAttribute('href')) === 'https://www.chinanews.com.cn/gn/0.shtml' && /香港电台 暂时无法访问/.test(await body()), await body()); await page.locator('.kynw .btn:has-text("显示更多")').click(); await W(700); ok('刷新后「显示更多」能用' + T, (await page.locator('.kynw a.nwr').count()) === 8);

		/* 自建版、关了云端：只存手机 */
		reset({ hosted: false, uid: null }); C.on = false; await phone(); await open(); await say('关灯', 1200); await say('电视晚上看视频老卡 为什么', 2600); await W(4600); await sync(); ok('自建版：只存手机' + T, !C.l.length && (await st()).p.map((x) => x.k + x.s).sort().join() === 'a-1,k-1', await st()); S.conv = {}; S.hist = []; await open(3000); ok('自建版：路由器重启了，跟 AI 说的也还在' + T, /第 1 次回答/.test(await body()) && /关灯/.test(await body())); await page.click('[data-ax="hist"]'); await W(800); ok('写的是仅保存在这台手机' + T, /仅保存在这台手机/.test(await page.textContent('.modal'))); await ctx.close();

		/* 面板锁、换账号、退出、家人 */
		reset(); await phone(); await open(); await say('关灯', 1200); await sync(); await page.evaluate(() => { localStorage.setItem('rp_lock', JSON.stringify({ on: 1, salt: 'x', len: 4 })); sessionStorage.setItem('rp_lkact', String(Date.now())); }); await open(3200); ok('开了面板锁：手机里一句都不留，从云端拿回来看' + T, !(await st()) && (await seq()).includes('关灯'), [await st(), await seq()]); await say('开灯', 1200); await sync(); ok('开着面板锁说的：云端有，手机里没有' + T, C.l.length === 2 && !(await st())); await ctx.close();
		await phone(); await open(); await say('关灯', 1200); await sync(); ok('换账号前有' + T, (await st()).p.length > 0); S.uid = 'zzzzzzzz2345'; C = cloud(); await open(3000); ok('换了账号：上一个人的看不到，也不在手机里' + T, !(await seq()).includes('关灯') && !((await st()) || { p: [] }).p.length, [await seq(), await st()]);
		await say('开灯', 1200); await page.evaluate(() => document.querySelector('#sideOut').click()); await W(500); await page.locator('.modal .btn:has-text("退出登录")').last().click(); await W(1500); ok('退出登录：刚说的先存上，手机里的清掉' + T, C.pcs().some((x) => x.x[0].u === '开灯') && !(await st()) && !(await page.$('#axList .kyr')), [C.pcs(), await st()]); await ctx.close();
		reset({ role: 'sub', cur: null }); await phone(); await open(); await say('关灯', 1300); await sync(); await open(); ok('家人：也存、也有钟' + T, C.l.length === 1 && (await seq()).includes('关灯') && await page.isVisible('[data-ax="hist"]')); await lay('家人'); await page.click('[data-ax="hist"]'); await W(700); ok('家人能看以前的' + T, (await page.$$('.modal .axh')).length === 1); await ctx.close();
	}
	await browser.close(); server.close(); console.log(`对话记录（面板）：${results.filter(Boolean).length}/${results.length} 通过`); if (problems.length) { console.log('没过：\n' + problems.join('\n')); process.exit(1); } process.exit(0);
})();
