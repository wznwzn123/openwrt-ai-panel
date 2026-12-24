// 6.7 接的 AI 上网搜：对话里的卡片（这次搜 / 以后都搜 / 不搜）、在别的页面时弹出来、步骤里写搜了什么、网址能点、设置里那一行、不能搜的那几家
// 320 / 390 深色 / 430 / 1280 截图到 tests/panel/shots/aiweb-*.png；ONE=1 只跑 390 深色
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), K = require('./kyserve'), cloud = require('./talkmock'), { W, now } = K, SHOT = path.join(__dirname, 'shots'), PORT = 8234;
const results = [], problems = [], ok = (n, c, note) => { results.push(!!c); if (!c) problems.push(n + (note != null ? '：' + String(typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 500) : '')); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); };
let S, C; const reset = (x) => { C = cloud(); S = { calls: [], ans: [], cur: 'deepseek', web: 'ask', conv: {}, run: null, hist: [], mode: 'ask', hosted: true, role: 'owner', uid: 'abcdefgh2345', ...x }; };
const pub = () => ({ cur: S.cur, list: [{ v: 'deepseek', n: 'DeepSeek', model: 'deepseek-flash', ef: null, efs: ['off', 'low', 'high', 'max'], web: '约 ¥0.005/次', k4: '77ab' }, { v: 'claude', n: 'Claude', model: 'claude-sonnet-5-6', ef: null, efs: ['low', 'high'], web: '约 $0.01/次 另计 token', k4: 'x9Zq' }, { v: 'qwen', n: '通义千问', model: 'qwen-plus', ef: null, efs: ['off', 'on'], web: null, k4: '1111' }], cap: 1e6, use: 32000, mode: S.mode, hist: S.hist, run: S.run ? S.run.cid : null, hosted: S.hosted, tone: '', web: S.web });
const Q = 'OpenWrt 25.12 OpenClash 开机连不上网 IPv6 怎么解决', SRC = '1. OpenClash 说明（官方文档 2026-12-20） https://example.org/a\n   先关掉 IPv6 DNS 劫持';
const ANS = '最近有人碰到同样的事，是新版的 IPv6 设置没跟上，更新 OpenClash 就好 [官方文档](https://example.org/a)。\n\n另一篇在 https://www.example.com/very/long/path/that/would/overflow/on/a/small/phone/screen/really-long-name-2026-12-25.html，说法一样。\n\n要我帮你更新吗？';
const api = (m, p) => {
	const E = (e) => { throw new Error(e); }, t = C.api(m, p); if (t !== undefined) return t; const r = S.run;
	switch (m) {
	case 'kimp_get': return { on: false }; case 'kg_get': return { uid: 'u1', own: S.role !== 'sub', first: true, ai: true, img: null, say: [], cmds: {} }; case 'kg_img': return { u: null };
	case 'aic_get': return pub(); case 'aic_use': if (p.v) S.cur = p.v; if (p.web) S.web = p.web; return pub();
	case 'aic_send': { const cid = p.cid || 'conv000001', c = S.conv[cid] || (S.conv[cid] = []); c.push({ r: 'u', t: p.text }); S.run = { cid, step: { name: 'web_search', b: Q }, ask: S.web === 'ask' ? { id: 'ask' + c.length, title: '联网搜索', detail: Q, exp: now() + 290, pt: null, k: 'web', fee: '约 ¥0.005/次' } : null }; if (!S.run.ask) setTimeout(() => fin(cid, true), 2500); return { cid, n: c.length }; }
	case 'aic_poll': { const c = S.conv[p.cid]; if (!c) E('这段对话已经清掉了'); return { on: !!r, use: 45000, n: c.length, l: c.slice(p.after || 0), live: null, step: r ? r.step : null, ask: r ? r.ask : null }; }
	case 'ai_asks': return { ai: true, mode: S.mode, list: r && r.ask ? [{ ...r.ask, st: 'wait', src: 'chat', at: now() }] : [] };
	case 'ai_answer': S.ans.push(p); if (p.always) S.web = 'on'; r.ask = null; setTimeout(() => fin(r.cid, p.ok), 1500); return { ok: true, st: p.ok ? 'ok' : 'no', always: !!p.always };
	}
};
const fin = (cid, y) => { S.run = null; S.conv[cid].push({ r: 't', name: 'panel_help', b: 'OpenClash 开机 断网', ok: true, ms: 40, o: '面板的常见问题里没有。' }, { r: 't', name: 'web_search', b: Q, ok: y, ms: 1200, o: y ? SRC : '用户说不搜。照手上有的接着答' }, { r: 'a', t: y ? ANS : '这次没有上网搜，照我知道的说：先把 IPv6 关掉试试。', m: 'deepseek-flash', rm: 'deepseek-flash', tk: { n: 900, c: 0 } }); };
(async () => {
	fs.mkdirSync(SHOT, { recursive: true }); reset(); const sv = await K.serve(PORT, api, () => ({ hosted: S.hosted, role: S.role, uid: S.uid, ai: true, perms: ['net', 'sys'] }), () => S.calls), br = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [430, 932, false], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, tag = `${w}${dark ? '-dark' : ''}`; let sn = 0, ctx, page;
		const phone = async () => { ({ ctx, page } = await K.phone(br, w, h, dark, {}, (e) => problems.push('页面错误' + T + '：' + e))); await page.goto(`http://localhost:${PORT}/panel/?p=aic`); await W(2600); };
		const shot = (n) => page.screenshot({ path: path.join(SHOT, `aiweb-${tag}-${String(++sn).padStart(2, '0')}-${n}.png`) }), lay = async (n) => { const b = await K.bad(page); ok('不溢出、不截断：' + n + T, !b.length, b.join('；')); }, top = () => page.locator('.modal:not(.closing)').last(), tx = () => page.innerText('#axList');
		const say = async (q, ms) => { await page.fill('#axText', q); await page.click('#axSend'); await W(ms || 2400); };
		/* 对话里的卡片 */
		reset(); await phone(); await say('OpenClash 新版本的问题 帮我分析一下'); let t = await tx();
		ok('要搜之前先问：写着搜什么、哪家大约多少钱' + T, t.includes(Q) && /DeepSeek 约 ¥0\.005\/次/.test(t) && /后过期/.test(t), t); ok('三个按钮一排放得下' + T, await page.evaluate(() => { const b = [...document.querySelectorAll('.axok.web .btn')], r = b.map((x) => x.getBoundingClientRect()); return b.map((x) => x.textContent).join('|') === '不允许|始终允许|允许一次' && r.every((x) => Math.abs(x.top - r[0].top) < 1 && x.height < 60) && b.every((x) => x.scrollWidth <= x.clientWidth + 1); }));
		ok('没有另外弹窗' + T, !(await page.locator('.modal').count())); await lay('搜索卡片'); await shot('card');
		await page.click('.axok.web [data-axa="ok"]'); await W(3600); t = await tx(); ok('这次搜：发出去的是「这一次」，接着说' + T, S.ans[0].ok === true && !S.ans[0].always && !(await page.locator('.axok').count()) && /更新 OpenClash 就好/.test(t), [S.ans, t]);
		ok('步骤里写着搜了什么、查过常见问题' + T, /联网搜索\s*OpenWrt 25\.12/.test(t) && /查看常见问题/.test(t), t);
		const L = await page.$$eval('#axList .axai a', (a) => a.map((x) => [x.textContent, x.href, x.target, x.rel])); ok('网址能点，光写网址的只显示网站名' + T, L.length === 2 && L[0][0] === '官方文档' && L[1][0] === 'example.com' && /2026-12-25\.html$/.test(L[1][1]) && L.every((x) => x[2] === '_blank' && /noopener/.test(x[3])), L); await lay('搜完'); await shot('done');
		await page.locator('.axsr:has-text("联网搜索") summary').last().click(); await W(300); ok('点开看得到搜到的原文' + T, /官方文档 2026-12-20/.test(await page.locator('.axsr[open] pre').last().innerText())); await shot('open');
		await say('换个角度 帮我分析一下'); await page.click('.axok.web [data-axa="no"]'); await W(3400); ok('不搜：接着答，说清楚没搜' + T, S.ans[1].ok === false && /这次没有上网搜/.test(await tx()));
		/* 在别的页面：弹出来 */
		await say('第三次 帮我分析一下', 1700); await page.evaluate(() => { location.hash = ''; const b = document.querySelector('nav [data-p="home"],[data-p="home"]'); b && b.click(); }); await W(900); await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await W(2600);
		t = await top().innerText().catch(() => ''); ok('在别的页面时弹一张小卡片，内容一样' + T, t.includes(Q) && /不允许[\s\S]*始终允许[\s\S]*允许一次/.test(t) && /约 ¥0\.005\/次/.test(t) && !/拒绝/.test(t), t); await lay('弹出来的'); await shot('box'); ok('不占满屏幕' + T, await page.evaluate(() => { const s = document.querySelector('.modal .sheet, .modal > div'); return s.getBoundingClientRect().height < innerHeight * .7; }));
		await top().locator('[data-axa="always"]').click(); await W(1800); ok('以后都搜：记住了' + T, S.ans[2].always === true && S.web === 'on' && !(await page.locator('.modal:not(.closing)').count()), S.ans);
		/* 以后不再问 */
		await page.goto(`http://localhost:${PORT}/panel/?p=aic`); await W(2600); await say('第四次 帮我分析一下', 1700); ok('以后都搜：不再问，步骤里写正在搜什么' + T, !(await page.locator('.axok').count()) && /联网搜索/.test(await tx())); await shot('running'); await W(2600);
		/* 设置里那一行 */
		const row = () => page.locator('.modal:not(.closing)').last().locator('[data-s="web"]'); await page.click('#p-aic [data-ax="set"]'); await W(900); ok('设置里写着现在的' + T, /联网搜索\s*始终允许/.test(await row().innerText())); await lay('设置'); await row().scrollIntoViewIfNeeded(); await shot('set'); await row().click(); await W(900);
		t = await top().innerText(); ok('三个选项、写着大约多少钱' + T, /每次询问[\s\S]*始终允许[\s\S]*关闭[\s\S]*DeepSeek 约 ¥0\.005\/次/.test(t) && (await top().locator('.aimode.on').innerText()) === '始终允许', t); await lay('上网搜'); await shot('pick');
		await top().locator('[data-w="off"]').click(); await W(900); ok('改成不搜' + T, S.web === 'off' && (await top().locator('.aimode.on').innerText()) === '关闭'); await top().locator('.sheethead [data-v="close"]').click(); await W(700); ok('回到设置：那一行跟着变' + T, /联网搜索\s*关闭/.test(await row().innerText()));
		/* 不能搜的那家 */
		reset({ cur: 'qwen' }); await phone(); await page.click('#p-aic [data-ax="set"]'); await W(900); ok('千问：写暂时不能' + T, /联网搜索\s*通义千问 暂不支持/.test(await row().innerText()), await row().innerText()); await lay('不能搜的'); await row().scrollIntoViewIfNeeded(); await shot('cannot');
	}
	await br.close(); sv.close(); console.log(`AI 上网搜（面板）：${results.filter(Boolean).length}/${results.length} 通过`); if (problems.length) { console.log('没过：\n' + problems.join('\n')); process.exit(1); } process.exit(0);
})();
