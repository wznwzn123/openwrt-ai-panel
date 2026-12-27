// 6.4 AI 对话：第一次用（选厂家、填 Key、ChatGPT 登录说明、用 Claude 打开）、发一句、字边出边看、每一步、要确认的卡片、停、出错重试、
// 图片 / 视频 / Word / Excel / 文本 / 不认识的文件、换厂家换模型、上限、权限、以前的对话、AI 写的网页代码不执行
// 320 / 390 深色 / 430 / 1280 截图到 tests/panel/shots/aichat-*.png
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots');
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + (typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 400) : '')); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); };
const now = () => Math.floor(Date.now() / 1000), SU = 's'.repeat(32);
let S;
const reset = (x) => { S = { list: [], cur: null, cap: 1000000, use: 32000, mode: 'ask', hosted: false, conv: {}, hist: [], run: null, up: {}, upn: 0, calls: [], need: 0, ...x }; };
const pub = () => ({ cur: S.cur, list: S.list, cap: S.cap, use: S.use, mode: S.mode, shell: true, hist: S.hist, run: S.run ? S.run.cid : null, hosted: S.hosted });
// 假的后台那一轮：按时间走的剧本
const T0 = { r: 't', name: 'device_list', b: '电视 192.168.1.20', ok: true, ms: 400, o: '电视 192.168.1.20 在线' };
function script(q) {
	if (/确认/.test(q)) return [[0, { live: { t: '', th: true } }], [500, { step: { name: 'uci_set', b: 'set wireless.guest.key=******' }, ask: { id: 'ask0000001', title: '修改路由器设置', detail: 'set wireless.guest.key=******\n然后重新加载 network', exp: now() + 280, pt: '修改任何设置' } }]];
	if (/档位/.test(q)) return [[400, { end: [{ r: 'e', t: '「高」不支持这个档位 请重新选择思考强度', d: '400 unsupported' }] }]];
	if (/出错/.test(q)) return [[600, { end: [{ r: 'e', t: 'DeepSeek 账户余额不足 请充值', d: '402 Insufficient Balance' }] }]];
	if (/想明白/.test(q)) return [[0, { live: { t: '', th: true, hs: 1200, h: '先看电视走选择节点' } }], [2300, { live: { t: '', th: true, hs: 3600, h: '先看电视走选择节点\n再比延迟' } }], [4200, { end: [{ r: 'a', t: '想好了。', m: 'deepseek-flash', rm: 'deepseek-flash-1214', ef: 'high', rt: 99, hm: 4200, h: '先看电视走选择节点\n再比延迟 <b>x</b>' }] }]];
	if (/很长/.test(q)) return [[300, { live: { t: '先说一段话', th: false } }]];
	if (/代码/.test(q)) return [[300, { end: [{ r: 'a', t: '<img src=x onerror="window.__xss=1"> `<b>x</b>` [点我](javascript:alert(1)) [好的](https://example.com/a?b=1&c=2)\n\n```\n<script>window.__xss=1</script>\nuci show\n```\n| 节点 | 延迟 |\n|---|---|\n| 香港 01 | 55 |\n| 台湾 01 | 62 |', m: 'deepseek-flash', rm: 'deepseek-flash-1214', ef: 'high', rt: 50 }] }]];
	return [[0, { live: { t: '', th: true } }], [700, { step: { name: 'device_list', b: '电视' } }], [1500, { add: [T0], step: { name: 'test_delay', b: '节点选择' } }], [2600, { add: [{ r: 't', name: 'test_delay', b: '节点选择', ok: true, ms: 3100, o: '香港 01 55ms' }], step: null, live: { t: '电视的视频走的是「香港 02」，这个节点现在延迟 460 毫秒，比别的慢很多。\n\n- 香港 01：55 毫秒\n', th: false } }],
		[3600, { end: [{ r: 'a', t: '电视的视频走的是「香港 02」，这个节点现在延迟 460 毫秒，比别的慢很多。\n\n- 香港 01：55 毫秒\n- 台湾 01：62 毫秒\n\n要我换到 **香港 01** 吗？只会影响走代理的，国内网站不变。', m: 'deepseek-flash', rm: 'deepseek-flash-1214', ef: 'high', rt: 1234 }] }]];
}
function tick() { const r = S.run; if (!r) return; const c = S.conv[r.cid]; while (r.s.length && Date.now() - r.at >= r.s[0][0]) { const x = r.s.shift()[1]; if (x.add) c.push(...x.add); if ('step' in x) r.step = x.step; if ('live' in x) r.live = x.live; if (x.ask) r.ask = x.ask; if (x.end) { c.push(...x.end); S.run = null; S.use += 12345; return; } } }
function api(m, p) {
	const E = (e) => { throw new Error(e); };
	if (m === 'aic_get') return pub();
	if (m === 'aic_save') { if (p.sudo !== SU) E('请先验证身份 位置在「我的主页 → 敏感信息」'); if (/bad/.test(p.key)) E('DeepSeek 不认这个 Key 检查是不是复制全了（401 Incorrect API key）'); if (p.v === 'doubao' && !p.model) return { need: 'model' }; S.list = S.list.filter((x) => x.v !== p.v).concat({ v: p.v, n: { deepseek: 'DeepSeek', doubao: '豆包', claude: 'Claude', other: '其他' }[p.v] || p.v, model: p.model || 'deepseek-flash', k4: '3f2a', ef: null, efs: p.v === 'deepseek' ? ['off', 'low', 'high', 'max'] : [], at: now() }); S.cur = p.v; return { ok: true, ...pub() }; }
	if (m === 'aic_models') return { l: ['deepseek-flash', 'deepseek-v4-pro', 'deepseek-v4.1-flash', 'alias-x'] };
	if (m === 'aic_eff') { const x = S.list.find((y) => y.v === p.v); if (p.e === 'low') E('「低」不支持这个档位（400 unsupported）'); x.ef = p.e || null; S.effs = (S.effs || []).concat(p.e); return { ...pub(), rt: p.e ? 312 : null }; }
	if (m === 'aic_use' && p.model === 'alias-x' && !p.force) return { diff: true, want: 'alias-x', rm: 'real-y' };
	if (m === 'aic_use') { if (p.v) { S.cur = p.v; if (p.model) S.list.find((x) => x.v === p.v).model = p.model; } if (p.cap != null) S.cap = p.cap; return { ...pub(), rm: p.model ? p.model + '-1214' : null }; }
	if (m === 'aic_del') { S.list = S.list.filter((x) => x.v !== p.v); S.cur = (S.list[0] || {}).v || null; return pub(); }
	if (m === 'aic_up') { S.up['up' + String(++S.upn).padStart(8, '0')] = p; return { id: 'up' + String(S.upn).padStart(8, '0') }; }
	if (m === 'aic_updel') { delete S.up[p.id]; return { ok: true }; }
	if (m === 'aic_att') return { mime: 'image/jpeg', data: S.jpg };
	if (m === 'aic_send') { const cid = p.cid || 'conv' + String(Object.keys(S.conv).length).padStart(6, '0'), c = S.conv[cid] || (S.conv[cid] = []); if (p.retry) { while (c.length && c[c.length - 1].r === 'e') c.pop(); } else c.push({ r: 'u', t: p.text, a: (p.att || []).map((id) => ({ id, k: S.up[id].k, n: S.up[id].name })) }); S.hist = [{ id: cid, t: (c[0].t || '图片').slice(0, 30), at: now() }, ...S.hist.filter((x) => x.id !== cid)]; S.run = { cid, at: Date.now(), s: script(p.retry ? '看看' : p.text) }; return { cid, n: c.length }; }
	if (m === 'aic_stop') { if (S.run) { const c = S.conv[S.run.cid]; if (S.run.live && S.run.live.t) c.push({ r: 'a', t: S.run.live.t }); c.push({ r: 'e', t: '已停止' }); S.run = null; } return { ok: true }; }
	if (m === 'aic_poll') { tick(); const c = S.conv[p.cid]; if (!c) E('这段对话已清除'); const r = S.run && S.run.cid === p.cid ? S.run : null; return { on: !!r, use: S.use, n: c.length, l: c.slice(p.after || 0), live: r ? r.live : null, step: r ? r.step : null, ask: r ? r.ask : null }; }
	if (m === 'talk_clear') { S.hist = S.hist.filter((x) => x.id !== p.c); delete S.conv[p.c]; return { ok: true, cs: 0 }; } // 存云端的那些在 talk.js 里测
	if (m === 'ai_answer') { const r = S.run; r.ask = null; S.conv[r.cid].push({ r: 't', name: 'uci_set', b: 'set wireless.guest.key=******', ok: p.ok, ms: 900, o: p.ok ? '改好了' : '用户在手机上点了「拒绝」' }); S.ans = p; r.step = null; r.at = Date.now(); r.s = [[500, { end: [{ r: 'a', t: p.ok ? '访客 Wi-Fi 的密码改好了。' : '好，没有改。', m: 'deepseek-flash', rm: 'other-mini' }] }]]; return { ok: true, st: 'ok' }; }
	if (m === 'ai_mode') { if (p.sudo !== SU) E('请先验证身份'); S.mode = p.mode; return { ok: true, mode: p.mode }; }
	if (m === 'ai_clients') return { ai: true, mode: S.mode, list: [{ n: 'claude-ai', t: now() - 300 }] };
	if (m === 'ai_asks') return { ai: true, mode: 'ask', list: S.run && S.run.ask ? [{ ...S.run.ask, st: 'wait', src: 'chat', at: now() }] : [] };
	if (m === 'sudo_local') { if (p.pw !== 'rootpw') E('密码错误 剩余 4 次'); return { sudo: SU, exp: Date.now() + 600e3 }; }
	if (m === 'aic_gpt_start') { S.gs = (S.gs || 0) + 1; if (p.sudo !== SU) E('请先验证身份'); return { url: 'https://auth.openai.com/api/accounts/authorize?client_id=dynamic_agent_client&state=abc' }; }
	if (m === 'aic_gpt_done') { S.gd = (S.gd || 0) + 1; if (/code=BAD/.test(p.url)) return { again: 'https://auth.openai.com/api/accounts/authorize?client_id=oaiapp_1&state=abc' }; if (!/state=abc/.test(p.url)) E('这个网址是上一次登录的 用刚刚这次的'); S.list.push({ v: 'gpt', n: 'ChatGPT 账号', model: 'gpt-8.1', k4: '', ef: null, efs: ['off', 'low', 'medium', 'high', 'xhigh', 'max'], em: 'zh***@gmail.com' }); S.cur = 'gpt'; return { ok: true, ...pub() }; }
	return undefined;
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), m = body.method.replace(/^panel\//, ''), p = body.params || {}; S.calls.push([m, p]);
		const J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, ...o })); };
		try { const r = api(m, p); if (r !== undefined) return J({ result: r }); } catch (e) { return J({ error: { code: -32000, message: e.message } }); }
		if (m === 'whoami') return J({ result: { ...respond('whoami', p), ai: true, ...(S.role ? { role: S.role, perms: ['net', 'sys'] } : {}) } });
		return J({ result: respond(m, p) }); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const bad = (page) => page.evaluate(() => { const W = document.documentElement.clientWidth, out = []; if (document.documentElement.scrollWidth > W + 1) out.push('页面横向溢出 ' + document.documentElement.scrollWidth);
	document.querySelectorAll('.axhead, .axhead *, #axBody *, .modal .modalbox, .modal .modalbox *').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.axatt,.axtb,pre,x-rip')) return; if (r.right > W + 0.5 || r.left < -0.5) out.push('超出屏幕：' + (e.className || e.tagName) + ' ' + (e.textContent || '').trim().slice(0, 16)); });
	document.querySelectorAll('.modal .btn, #axBody .btn, .axpv button, .axq span, .axsr b, .axok h4').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline') out.push('截断：' + e.textContent.trim().slice(0, 16)); });
	return [...new Set(out)]; });
// 自己拼一个 zip（docx / xlsx 用）
function zip(files) {
	const L = [], C = []; let off = 0;
	for (const [n, t] of files) { const d = Buffer.from(t), c = zlib.deflateRawSync(d), nb = Buffer.from(n), crc = zlib.crc32 ? zlib.crc32(d) : 0, h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(c.length, 18); h.writeUInt32LE(d.length, 22); h.writeUInt16LE(nb.length, 26); L.push(h, nb, c);
		const g = Buffer.alloc(46); g.writeUInt32LE(0x02014b50, 0); g.writeUInt16LE(20, 6); g.writeUInt16LE(8, 10); g.writeUInt32LE(crc, 16); g.writeUInt32LE(c.length, 20); g.writeUInt32LE(d.length, 24); g.writeUInt16LE(nb.length, 28); g.writeUInt32LE(off, 42); C.push(g, nb); off += 30 + nb.length + c.length; }
	const cd = Buffer.concat(C), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); return Buffer.concat([...L, cd, e]);
}
(async () => {
	reset(); await new Promise((r) => server.listen(8197, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [430, 932, false], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, tag = `${w}${dark ? '-dark' : ''}`; let sn = 0;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' });
		await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8197' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		const shot = async (n, full) => page.screenshot({ path: path.join(SHOT, `aichat-${tag}-${String(++sn).padStart(2, '0')}-${n}.png`), fullPage: !!full });
		const goP = (k) => page.evaluate((p) => document.querySelector(`#sidenav button[data-p="${p}"]`).click(), k);
		const lay = async (n) => { const b = await bad(page); ok('不溢出、不截断：' + n + T, !b.length, b.join('；')); };
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_ai', '1'); localStorage.setItem('rp_aic1', '1'); localStorage.setItem('rp_tour', '1'); });
		reset(); S.jpg = fs.readFileSync(path.join(__dirname, 'devphoto.png')).toString('base64');
		await page.goto('http://localhost:8197/panel/?p=main'); await W(3000);
		if (w < 900) { await page.click('#menuBtn').catch(() => {}); await W(600); }
		const nav = page.locator('#sidenav button[data-p="aic"]'); ok('菜单里「AI 助手」就在「首页」下面，只有一项' + T, (await nav.count()) === 1 && /AI 助手/.test(await nav.textContent()) && !/AI 对话|接入 AI/.test(await page.textContent('#sidenav')) && (await page.$$eval('#sidenav button[data-p]', (b) => b.slice(0, 2).map((x) => x.dataset.p).join())) === 'main,aic'); if (w === 390) await page.screenshot({ path: path.join(SHOT, `aichat-${tag}-00-nav.png`) });
		await nav.click(); await W(1500);
		/* 第一次用 */
		let t = await page.textContent('#axBody');
		ok('第一次：就能跟かぐや说，写着还没接 AI' + T, /かぐや/.test(t) && /未接入 AI/.test(t) && !!(await page.$('#axText')), t.slice(0, 200));
		ok('两格：AI 对话(beta)、接入 AI，字不截断' + T, (await page.$$eval('#aiTab .chip', (b) => b.map((x) => x.textContent).join('|'))) === 'AI 对话(beta)|接入 AI' && await page.$$eval('#aiTab .chip', (b) => b.every((x) => x.scrollWidth <= x.clientWidth + 1)));
		ok('「对话」那格有白块' + T, await page.evaluate(() => { const t = document.querySelector('#aiTab .segthumb'); return !!t && getComputedStyle(t).opacity === '1' && t.offsetWidth > 60; })); await lay('第一次用'); await shot('none');
		await page.click('#aiTab [data-axt="link"]'); await W(1800); t = await page.textContent('#axLink');
		ok('「接入 AI」一格：上面面板里用的，下面外面 App 用的' + T, /在面板中对话/.test(t) && /在 AI App 中使用/.test(t) && /选择你使用的 AI/.test(t) && /AI 的权限/.test(t) && t.indexOf('在面板中对话') < t.indexOf('在 AI App 中使用') && !(await page.isVisible('#axBody')), t.slice(0, 300)); await lay('接入 AI'); await shot('link', true);
		await page.click('#aiTab [data-axt="chat"]'); await W(600); ok('切回对话' + T, await page.isVisible('#axBody') && !(await page.isVisible('#axLink')));
		await page.click('#axBody [data-ax="menu"]'); await W(900); ok('点「还没接 AI」：到「接入 AI」那格' + T, await page.isVisible('#axLk [data-ax="gpt"]') && await page.isVisible('#axLk [data-ax="key"]')); await page.click('#axLk [data-ax="key"]'); await W(700); t = await page.textContent('.modal');
		ok('填 Key：9 家，说明写清楚 Key 怎么来、怎么保护、内容发送对象' + T, (await page.$$('.modal .axpv button')).length === 9 && /获取 Key/.test(t) && /备份和 AI 都无法读取/.test(t) && /对话、图片、文件和路由器查询到的内容（设备名、IP、日志）直接发送给 DeepSeek/.test(t), t.slice(0, 200)); await lay('填 Key'); await shot('key');
		await page.click('.axpv [data-pv="doubao"]'); await W(400); ok('豆包：要填模型 ID' + T, await page.isVisible('[data-f="model"]') && /开通的模型 ID/.test(await page.textContent('.modal')));
		await page.click('.axpv [data-pv="other"]'); await W(400); ok('其他：填接口地址' + T, await page.isVisible('[data-f="u"]') && /Ollama/.test(await page.textContent('.modal'))); await lay('其他'); await shot('other');
		await page.click('.axpv [data-pv="deepseek"]'); await W(300);
		await page.fill('[data-f="key"]', 'sk-ant-api03-abcdefgh'); await W(400); ok('粘贴了 Claude 的 Key：自动改选 Claude，填的还在，没发出去' + T, (await page.textContent('.axpv .on')) === 'Claude' && (await page.inputValue('[data-f="key"]')) === 'sk-ant-api03-abcdefgh' && /识别为 Claude 的 Key/.test(await page.textContent('body')) && !S.calls.some((x) => x[0] === 'aic_save'));
		await page.fill('[data-f="key"]', 'sk-or-v1-abcdefgh'); await W(400); ok('OpenRouter 的 Key：改选「其他」并填好地址' + T, (await page.textContent('.axpv .on')) === '其他' && (await page.inputValue('[data-f="u"]')) === 'https://openrouter.ai/api/v1');
		await page.click('.axpv [data-pv="deepseek"]'); await W(300);
		await page.fill('[data-f="key"]', 'sk-bad-1234567'); await page.click('.axgo'); await W(500);
		ok('存 Key 前要先确认本人（自建版输路由器后台密码）' + T, await page.isVisible('.modal [data-pw]')); await lay('确认本人'); await shot('pw');
		await page.fill('.modal [data-pw]', 'rootpw'); await page.click('.modal [data-ok]'); await W(900);
		ok('Key 错了：说清楚，填的还在' + T, /不认这个 Key/.test(await page.textContent('body')) && (await page.inputValue('[data-f="key"]')) === 'sk-bad-1234567'); await page.click('.modal:not(.closing) [data-v="close"]'); await W(500);
		/* ChatGPT 登录说明 */
		// 12/23 22:45：手快连点两下只弹一层；登录页也只开一个
		S.gs = 0; await page.evaluate(() => { const b = document.querySelector('#axLk [data-ax="gpt"]'); b.click(); b.click(); }); await W(900); await page.evaluate(() => document.querySelector('#axLk [data-ax="gpt"]').click()); await W(300);
		ok('连点几下「用 ChatGPT 账号登录」：只弹一层、只问一次' + T, (await page.$$('.modal:not(.closing) [data-gpt]')).length === 1 && S.gs === 1, (await page.$$('.modal')).length + ' ' + S.gs);
		ok('连点两下「打开登录页」：第二下不开' + T, await page.evaluate(() => { const a = document.querySelector('.modal a[data-go]'), o = []; const h = (e) => { if (e.target === a) { o.push(e.defaultPrevented); e.preventDefault(); } }; document.addEventListener('click', h); a.click(); a.click(); document.removeEventListener('click', h); return o.join() === 'false,true'; }));
		t = await page.textContent('.modal');
		ok('ChatGPT 登录：三步都写清楚，打不开的页面说是正常的' + T, /登录 OpenAI 并同意授权/.test(t) && /最后会跳转到一个无法打开的页面/.test(t) && /网址开头是/.test(t) && /粘贴到这里/.test(t) && /Plus 或 Pro/.test(t) && (await page.getAttribute('.modal a[data-go]', 'href')).startsWith('https://auth.openai.com/'), t);
		await lay('ChatGPT 登录'); await shot('gpt');
		ok('写清楚在哪断开、在哪限额' + T, /退出登录/.test(t) && /安全和登录/.test(t) && /限额/.test(t), t);
		// 12/23 22:15 OpenAI 没认这一次：换上新的登录网址，写「重新登录」；粘贴自动提交，马上再点「连上」不重复交
		S.gd = 0; await page.evaluate(() => { const t = document.querySelector('.modal [data-u]'), b = document.querySelector('.modal [data-ok]'); t.value = 'http://127.0.0.1:1455/auth/callback?code=BAD&state=abc'; t.onpaste(); setTimeout(() => { b.click(); t.onpaste(); }, 32); }); await W(900);
		ok('没通过：按钮变「重新登录」、换成新网址、输入框清空' + T, (await page.textContent('.modal a[data-go]')) === '重新登录' && /oaiapp_1/.test(await page.getAttribute('.modal a[data-go]', 'href')) && (await page.inputValue('.modal [data-u]')) === '' && /OpenAI 未通过这次登录/.test(await page.textContent('body')));
		ok('一个网址只交一次' + T, S.gd === 1, String(S.gd)); await lay('重新登录'); await shot('gpt-again');
		await page.fill('.modal [data-u]', 'http://127.0.0.1:1455/auth/callback?code=C&state=abc&client_id=app'); await page.click('.modal [data-ok]'); await W(1200);
		ok('粘贴网址就连上，进到对话' + T, await page.isVisible('#axText') && /^ChatGPT$/.test((await page.textContent('.axmd')).trim()), await page.textContent('#axBody'));
		/* 加一家 DeepSeek */
		await page.click('[data-ax="menu"]'); await W(500); t = await page.textContent('.modal'); ok('点模型名：几家、权限、上限、用 Claude 打开' + T, /ChatGPT 账号/.test(t) && /gpt-8.1/.test(t) && /添加服务/.test(t) && /危险操作要确认/.test(t) && /100 万 token/.test(t) && /用 Claude 打开/.test(t), t); await lay('菜单'); await shot('menu');
		await page.click('.modal [data-k="add"]'); await W(1500); ok('加一家：到「接入 AI」那格，正在用的标出来' + T, /ChatGPT 账号/.test(await page.textContent('#axLk')) && /正在使用/.test(await page.textContent('#axLk'))); await shot('link2'); await page.click('#axLk [data-ax="key"]'); await W(600); await page.fill('[data-f="key"]', 'sk-good-1234567'); await page.click('.axgo'); await W(900);
		ok('加好 DeepSeek，进到对话、有几个能直接点的' + T, /DeepSeek/.test(await page.textContent('.axmd')) && (await page.$$('.axq')).length >= 4 && /今天 3.2 万 \/ 100 万 token/.test(await page.textContent('#axFt'))); await lay('空对话'); await shot('empty');
		/* 发一句 */
		await page.fill('#axText', '电视看视频老卡 帮我看看'); await page.click('#axSend'); await W(450);
		ok('发出去：气泡马上出来、按钮变成停下' + T, /电视看视频老卡/.test(await page.textContent('.chrow.me')) && (await page.getAttribute('#axSend', 'aria-label')) === '停下' && (await page.inputValue('#axText')) === '');
		await page.waitForSelector('.axsr i.run', { timeout: 2500 }).catch(() => {}); await W(200); if (w === 390) await shot('step'); // 问路由器一秒一次，等它出来再看
		ok('在做的那一步转圈' + T, (await page.$$('.axsr i.run')).length === 1, await page.textContent('#axList'));
		await W(1500); ok('做完的打勾、写用时' + T, (await page.$$('.axsr i.ok')).length >= 1 && /看设备/.test(await page.textContent('.axst')) && /0.4 秒/.test(await page.textContent('.axst')), await page.textContent('#axList')); await shot('stream');
		await W(4200); t = await page.textContent('#axList');
		ok('说完：两步、列表、粗体、没有光标' + T, (await page.$$('.axst .axsr')).length === 2 && (await page.$$('.axai li')).length === 2 && (await page.$$('.axai b')).length === 1 && !(await page.$('.axcur')) && (await page.$$('.axai')).length === 1 && /国内网站不变/.test(t), t);
		ok('回答下面写厂家报的模型名、强度、想了多少（只多了日期的算同一个）' + T, (await page.textContent('.axai .axm')) === 'deepseek-flash-1214 · 强度 高 · 思考 1234 token' && !(await page.$('.axm.df')));
		ok('用量更新、按钮变回发送' + T, /今天 4.4 万/.test(await page.textContent('#axFt')) && (await page.getAttribute('#axSend', 'aria-label')) === '发送', await page.textContent('#axFt'));
		await page.click('.axsr summary'); await W(300); ok('点一步看原始输出' + T, /192.168.1.20 在线/.test(await page.textContent('.axsr[open] pre'))); await lay('说完'); await shot('done');
		/* 要确认 */
		await page.fill('#axText', '改密码 要确认的'); await page.click('#axSend'); await W(2300);
		ok('要确认的卡片在对话里，不另外弹窗' + T, await page.isVisible('.axok') && !(await page.$('.modal')) && /等待确认/.test(await page.textContent('.axst:last-of-type, .axst')) || /等待确认/.test(await page.textContent('#axList')), await page.textContent('#axList')); await lay('要确认'); await shot('ask');
		await page.evaluate(() => window.dispatchEvent(new Event('focus'))); await W(1500); ok('不会再弹一个 AI 确认框' + T, !(await page.$('.modal')));
		await page.click('.axok [data-axa="ok"]'); await W(2600);
		ok('点允许：执行、接着说' + T, S.ans && S.ans.ok === true && !(await page.$('.axok')) && /密码改好了/.test(await page.textContent('#axList')), await page.textContent('#axList'));
		ok('跟选的对不上：写「选的是 A 实际用了 B」' + T, (await page.textContent('.axm.df')) === '选择 deepseek-flash 实际用了 other-mini');
		/* 停、出错、重试 */
		await page.fill('#axText', '说一段很长的'); await page.click('#axSend'); await W(1800); await page.click('#axSend'); await W(1500);
		ok('停下：说过的留着' + T, /先说一段话/.test(await page.textContent('#axList')) && /已停止/.test(await page.textContent('#axList')) && (await page.getAttribute('#axSend', 'aria-label')) === '发送');
		await page.fill('#axText', '出错'); await page.click('#axSend'); await W(2200); ok('出错：说清楚、有重试' + T, /账户余额不足/.test(await page.textContent('.axer')) && await page.isVisible('.axer [data-ax="retry"]')); await lay('出错'); await shot('err');
		await page.click('.axer [data-ax="retry"]'); await W(6500); ok('重试：错误那条没了，重新做完' + T, !(await page.$('.axer')) && (await page.$$('.axai')).length >= 4, await page.textContent('#axList'));
		await page.fill('#axText', '档位'); await page.click('#axSend'); await W(2000); ok('聊到一半这一档用不了：按钮是「重新选」' + T, (await page.textContent('.axer .btn')) === '重新选择'); await page.click('.axer .btn'); await W(600); ok('点「重新选」直接打开强度' + T, /思考强度/.test(await page.textContent('.modal:not(.closing)'))); await page.click('.modal:not(.closing) [data-v="close"]'); await W(400);
		/* AI 写的网页代码不执行 */
		await page.fill('#axText', '给我看点代码'); await page.click('#axSend'); await W(4500);
		{ const g = await page.evaluate(() => { const m = [...document.querySelectorAll('.axai .axm')].pop().getBoundingClientRect(), b = document.querySelector('.axbox').getBoundingClientRect(); return [Math.round(m.bottom), Math.round(b.top)]; }); ok('答完自己滑到底，模型名那行没被输入框压住' + T, g[0] <= g[1], g.join(' / ')); }
		ok('AI 写的网页代码当文字显示，不执行；只认 https 链接；表格能看' + T, !(await page.evaluate(() => window.__xss)) && !(await page.$('.axai img')) && (await page.$$('.axai a')).length === 1 && (await page.getAttribute('.axai a', 'href')) === 'https://example.com/a?b=1&c=2' && (await page.$$('.axtb td')).length === 4 && /window.__xss=1/.test(await page.textContent('.axai pre')), await page.evaluate(() => [...document.querySelectorAll('.axai')].pop().innerHTML)); await lay('表格'); await shot('md');
		/* 附件 */
		const docx = zip([['word/document.xml', '<w:document><w:p><w:r><w:t>第一段 &amp; 说明</w:t></w:r></w:p><w:p><w:r><w:t>第二段</w:t></w:r></w:p></w:document>']]);
		const xlsx = zip([['xl/workbook.xml', '<sheets><sheet name="设备" sheetId="1"/></sheets>'], ['xl/sharedStrings.xml', '<sst><si><t>名字</t></si><si><t>电视</t></si></sst>'], ['xl/worksheets/sheet1.xml', '<sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1"><v>3.5</v></c></row><row r="2"><c r="A2" t="s"><v>1</v></c></row></sheetData>']]);
		const n0 = S.upn;
		const add = (fs2) => page.evaluate((l) => { const d = new DataTransfer(); for (const [n, ty, b] of l) d.items.add(new File([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], n, { type: ty })); for (const k of ['dragenter', 'dragover', 'drop']) document.body.dispatchEvent(new DragEvent(k, { dataTransfer: d, bubbles: true, cancelable: true })); }, fs2);
		await add([['截图.png', 'image/png', S.jpg], ['说明.docx', '', docx.toString('base64')], ['设备.xlsx', '', xlsx.toString('base64')], ['日志.txt', 'text/plain', Buffer.from([0xb2, 0xe2, 0xca, 0xd4]).toString('base64')], ['程序.bin', '', Buffer.from([1, 0, 2, 0]).toString('base64')]]); await W(3000);
		const ups = Object.values(S.up).slice(-4); t = await page.textContent('#axAtt');
		ok('图片缩成 JPEG、Word 和 Excel 取文字、GBK 文本认得出、读不了的说清楚' + T, S.upn - n0 === 4 && ups[0].k === 'img' && /^\/9j\//.test(ups[0].data) && ups[1].data === '第一段 & 说明\n第二段' && ups[2].data === '工作表 设备\n名字\t\t3.5\n电视' && ups[3].data === '测试' && /不支持这种文件/.test(t), [S.upn - n0, ups.map((x) => (x.data || '').slice(0, 40)), t]);
		await page.click('[data-axrm="4"]'); await W(200); await lay('附件'); await shot('att');
		await page.click('#axSend'); await W(700); ok('只有附件也能发，图片在气泡里' + T, (await page.$$('.chrow.me .axim img')).length === 1 && (await page.$$('.chrow.me .axfc')).length === 3 && S.calls.filter((x) => x[0] === 'aic_send').pop()[1].att.length === 4); await W(6000); await shot('attsent');
		// 视频：录一段 webm，抽画面
		if (w === 390 || w === 1280) {
			const vb = await page.evaluate(async () => { const c = document.createElement('canvas'); c.width = 320; c.height = 180; const g = c.getContext('2d'), st = c.captureStream(20), r = new MediaRecorder(st, { mimeType: 'video/webm' }), b = []; r.ondataavailable = (e) => b.push(e.data); r.start(); for (let i = 0; i < 30; i++) { g.fillStyle = `hsl(${i * 12},80%,50%)`; g.fillRect(0, 0, 320, 180); await new Promise((z) => setTimeout(z, 50)); } r.stop(); await new Promise((z) => (r.onstop = z)); window.__v = new Blob(b, { type: 'video/webm' }); return window.__v.size; });
			const n1 = S.upn; await page.evaluate(() => { const d = new DataTransfer(); d.items.add(new File([window.__v], '录屏.webm', { type: 'video/webm' })); const e = new Event('paste', { bubbles: true, cancelable: true }); Object.defineProperty(e, 'clipboardData', { value: d }); document.getElementById('axText').dispatchEvent(e); }); await W(4000); t = await page.textContent('#axAtt');
			ok('视频抽成画面，写明声音不发' + T, vb > 0 && S.upn > n1 && Object.values(S.up).pop().k === 'img' && /不含声音/.test(t), [vb, S.upn - n1, t]); await page.click('[data-axrm="0"]'); await W(200);
		}
		await page.click('[data-ax="plus"]'); await W(500); t = await page.textContent('.modal'); ok('加号：手机有拍照，电脑没有' + T, /照片和视频/.test(t) && /文件/.test(t) && /拍照/.test(t) === (w < 900), t); await lay('加号'); if (w === 390) await shot('plus'); await page.click('.modal [data-v="close"]'); await W(400);
		/* 想了什么（12/24）：平时一行，点开看，想完留着 */
		await page.fill('#axText', '想明白 再告诉我'); await page.click('#axSend'); await W(1700); t = await page.innerText('.axhk'); ok('在想：一行写想了几秒，内容收着' + T, /正在思考 \d 秒/.test(t) && !/先看电视/.test(t) && !(await page.$('.axth')), t); await shot('thinking'); await page.click('.axhk > summary'); await W(400); ok('点开看想到哪' + T, /先看电视走选择节点/.test(await page.innerText('.axhk'))); await lay('在想'); await W(3800);
		t = await page.innerText('#axList'); ok('想完：写想了多久，点开的还开着，内容当文字' + T, /思考 4 秒/.test(t) && /再比延迟 <b>x<\/b>/.test(t) && /想好了/.test(t) && (await page.$$('.axhk')).length === 1, t.slice(-200)); await shot('thought');
		/* 换模型、上限、权限：左下角点开「未听懂时交给」（12/24 かぐや，效果图-换模型）；换完还在这一层，马上写成新的 */
		const top = '.modal:not(.closing)', menu = async () => { while (await page.$(top)) { await page.locator(top + ' [data-v="close"], ' + top + ' [data-v="false"]').last().click(); await W(450); } await page.click('[data-ax="menu"]'); await W(500); }, mt = async () => (await page.locator(top).last().innerText());
		await menu(); await page.click(top + ' [data-k="model"]'); await W(800); ok('模型名单能搜' + T, (await page.$$(top + ' [data-m]')).length === 4); await page.fill(top + ' [data-q]', 'pro'); await W(100); await lay('换模型'); await shot('model'); await page.click(top + ' [data-m]'); await W(900); ok('换好模型，写厂家回的名字' + T, /deepseek-v4-pro/.test(await mt()) && /已更换 厂家返回的是 deepseek-v4-pro-1214/.test(await page.textContent('body')), await mt());
		await page.click(top + ' [data-k="model"]'); await W(700); await page.click(top + ' [data-m="alias-x"]'); await W(800); ok('厂家给的是别的模型：先问，不自己换' + T, /厂家返回 real-y/.test(await mt()) && S.list.find((x) => x.v === 'deepseek').model === 'deepseek-v4-pro'); await lay('厂家给的是别的'); if (w === 390) await shot('diff'); await page.click(top + ' [data-v="false"]'); await W(600); ok('点取消：还是原来的' + T, S.list.find((x) => x.v === 'deepseek').model === 'deepseek-v4-pro' && /deepseek-v4-pro/.test(await mt()));
		/* 思考强度 */
		await menu(); t = (await page.$$eval(top + ' [data-ef]', (b) => b.map((x) => x.textContent).join('|'))); ok('思考强度 只列真有的几档，没有「中」' + T, /^自动\|关\|低\|/.test(t) && /最高$/.test(t) && !/中/.test(t), t); await lay('思考强度'); await shot('eff');
		await page.click(top + ' [data-ef="max"]'); await W(800); ok('换好强度，写刚试的那次想了多少' + T, S.effs.pop() === 'max' && /已更换 思考 312 token/.test(await page.textContent('body')));
		ok('写着现在是哪档' + T, (await page.textContent(top + ' [data-ef].on')) === '最高' && /DeepSeek 最高/.test(await page.textContent('.axmd'))); await page.click(top + ' [data-ef="low"]'); await W(800); ok('厂家不认：说用不了，还是原来那档' + T, /「低」不支持这个档位/.test(await page.textContent('body')) && S.list.find((x) => x.v === 'deepseek').ef === 'max' && (await page.textContent(top + ' [data-ef].on')) === '最高', await page.textContent(top + ' [data-ef].on'));
		await page.click(top + ' [data-k="cap"]'); await W(600); await page.click(top + ' .mact:has-text("20 万")'); await W(700); ok('改上限' + T, S.cap === 200000 && /\/ 20 万 token/.test(await page.textContent('#axFt')));
		await menu(); await page.click(top + ' [data-k="mode"]'); await W(900); t = await mt(); ok('权限跟 AI 连接器是同一个设置' + T, /AI 连接器也用这个设置/.test(t) && /只读/.test(t), t); await lay('权限'); if (w === 390) await shot('mode'); await page.click(top + ' [data-aim="ro"]'); await W(600); ok('改成只读' + T, S.mode === 'ro');
		/* 用 Claude 打开 */
		await menu(); await page.click(top + ' [data-v="close"]'); await W(450); await page.fill('#axText', '看看谁在用网'); await menu(); await page.click(top + ' [data-k="claude"]'); await W(900); await lay('用 Claude 打开'); await shot('claude');
		await page.evaluate(() => { window.open = (u) => { window.__open = u; }; }); await page.click(top + ' [data-go]'); await W(500);
		ok('带着写好的问题跳过去，也复制了一份' + T, (await page.evaluate(() => window.__open)) === 'https://claude.ai/new?q=' + encodeURIComponent('用我的路由器连接器：看看谁在用网') && /看看谁在用网/.test(await page.evaluate(() => navigator.clipboard.readText())));
		/* 以前的对话 */
		await page.click('[data-ax="new"]'); await W(400); ok('新对话' + T, await page.isVisible('.axhi')); await page.fill('#axText', '帮我分析一下家里的网适合怎么布置'); await page.click('#axSend'); await W(6500); await page.click('[data-ax="hist"]'); await W(800);
		ok('以前的对话：两段' + T, (await page.$$('.modal .axh')).length === 2 && /仅保存在这台手机/.test(await page.textContent('.modal'))); await lay('以前的对话'); await shot('hist');
		await page.click('.modal .axh:nth-child(2) [data-o]'); await W(1500); ok('点开以前那段：都在，图片重新读' + T, /电视看视频老卡/.test(await page.textContent('#axList')) && (await page.$$('.axim img')).length === 1);
		await page.click('[data-ax="hist"]'); await W(800); await page.click('.modal .axh:nth-child(2) [data-d]'); await W(600); ok('删一段先问' + T, /无法恢复/.test(await page.locator('.modal').last().textContent())); await lay('删一段'); await page.locator('.modal').last().locator('[data-v="yes"],[data-v="ok"],.btn.danger').last().click(); await W(900); ok('删掉正在看的那段：回到新对话' + T, (await page.$$('.modal .axh')).length === 1 && await page.evaluate(() => !!document.querySelector('.axhi'))); await page.click('.modal [data-v="close"]'); await W(400);
		/* 离开再回来：还在跑的接着看；别的页底栏回来 */
		await page.fill('#axText', '电视 再看'); await page.click('#axSend'); await W(300); await goP('dev'); await W(800); ok('离开以后底栏回来' + T, !(await page.evaluate(() => document.body.classList.contains('chatp'))));
		await W(1500); await goP('aic'); await W(5000); ok('回来接着看到结果' + T, /国内网站不变/.test(await page.textContent('#axList')), await page.textContent('#axList'));
		ok('Key 不存在这台手机上' + T, /* 对话 7.1.1 起自建版存在自己手机上，在 talk.js 里测 */ !(await page.evaluate(() => JSON.stringify({ ...localStorage, ...sessionStorage }))).match(/sk-good/));
		/* 托管版也有 ChatGPT 登录（用户 12/23 21:50）；子账号不能用 */
		if (w === 390) { reset({ hosted: true }); await page.reload(); await W(2500); await goP('aic'); await W(1500); await page.click('#axBody [data-ax="menu"]'); await W(900); ok('托管版也能用 ChatGPT 账号登录' + T, /ChatGPT 账号登录/.test(await page.textContent('#axLk')));
			S.role = 'sub'; await page.reload(); await W(3000); ok('子账号：菜单里有，只能跟かぐや说，不能接 AI' + T, (await page.locator('#sidenav button[data-p="aic"]').count()) === 1); await goP('aic'); await W(1500); ok('子账号看不到「接入 AI」' + T, !(await page.isVisible('#aiTab')) && !(await page.isVisible('.axmd')) && await page.isVisible('#axText')); }
		await ctx.close();
	}
	await browser.close(); server.close();
	const f = results.filter((r) => !r[1]);
	problems.forEach((p) => console.log('✗ ' + p)); console.log(`AI 对话（面板）：${results.length - f.length}/${results.length} 通过` + (problems.length > f.length ? `，另有 ${problems.length - f.length} 个页面错误` : ''));
	process.exit(problems.length ? 1 : 0);
})();
