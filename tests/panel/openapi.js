// 6.7 第 13 项（面板）：开放 API——新建密钥（先验证身份、只显示一次）、改权限和范围、重命名、删除、教程里地址和密钥填好、Home Assistant 配置、
// 等手机允许的确认卡、纯面板版也会弹；320 / 390 深色 / 430 / 1280 截图到 tests/panel/shots/openapi-*.png
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c]); if (!c) problems.push(n + (note != null ? '：' + JSON.stringify(note).slice(0, 500) : '')); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); };
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const CM = 'status:查看路由器状态 speed:查看网速 devices:查看设备列表 device:查看一台设备 traffic:查看今日流量 outages:查看断网记录 proxy:查看代理状态 nodes:查看节点 subs:查看订阅剩余流量 guest:查看访客_Wi-Fi speedtest:查看测速结果 | pause:暂停上网 resume:恢复上网 limit:限速 bypass:设置不走代理 node:切换节点 fastest:切换到最快的节点 mode:切换代理模式 sub_update:更新订阅 guest_set:开关访客_Wi-Fi led:开关指示灯 speedtest_run:开始测速 | proxy_start:启动代理 proxy_stop:停止代理 proxy_restart:重启代理 reboot:重启路由器';
const CMDS = CM.split(' | ').flatMap((g, i) => g.split(' ').map((x) => ({ n: x.split(':')[0], t: x.split(':')[1].replace('_', ' '), k: ['read', 'ctl', 'ask'][i] })));
const KEY = 'rp_ab12cd34_0123456789abcdefghijklmnopqrstuv', TOK = 'tok'.repeat(8), now = () => Math.floor(Date.now() / 1000);
let S; const fresh = (o = {}) => { S = { calls: [], keys: [], log: [], asks: [], ai: true, hosted: true, ...o }; };
const out = () => ({ keys: S.keys, max: 10, log: S.log, lan: 'http://192.168.1.1:906/cgi-bin/mcp/api', cmds: CMDS });
function handle(m, p) {
	S.calls.push({ m, p });
	if (m === 'fam' && p.op === 'sudo_code') return { nomail: true };
	if (m === 'fam' && p.op === 'sudo') return { sudo: TOK, exp: Date.now() + 600e3 };
	const need = () => { if (p.sudo !== TOK) throw new Error('请先验证身份 位置在「我的主页 → 敏感信息」'); };
	if (m === 'api_get') return out();
	if (m === 'api_new') { need(); if (S.keys.some((k) => k.name === p.name)) throw new Error('已有同名的密钥'); S.keys.push({ id: 'k' + (S.keys.length + 1), name: p.name, at: now(), ctl: !!p.ctl, lan: !!p.lan, seen: null }); return { ...out(), id: 'k1', name: p.name, key: KEY }; }
	if (m === 'api_set') { const k = S.keys.find((x) => x.id === p.id); if ((p.ctl === true && !k.ctl) || (p.lan === false && k.lan)) need(); if (p.name) k.name = p.name; if (typeof p.ctl === 'boolean') k.ctl = p.ctl; if (typeof p.lan === 'boolean') k.lan = p.lan; return out(); }
	if (m === 'api_del') { S.keys = S.keys.filter((x) => x.id !== p.id); return out(); }
	if (m === 'ai_asks') return { ai: S.ai, mode: 'full', net: null, list: S.asks, api: S.keys.some((k) => k.ctl) };
	if (m === 'ai_answer') { const x = S.asks.find((y) => y.id === p.id); x.st = p.ok ? 'done' : 'no'; return { ok: true, st: x.st, msg: p.ok ? '路由器正在重启' : undefined }; }
	if (m === 'devices') return { devices: [{ ip: '192.168.1.8', mac: 'aa:bb:cc:dd:ee:ff', name: 'iPhone', online: true }, { ip: '192.168.1.9', mac: 'aa:bb:cc:dd:ee:01', name: '妈妈的手机', online: true }, { ip: '192.168.1.10', mac: 'aa:bb:cc:dd:ee:02', name: '孩子平板', online: false }] };
	const r = mock.respond(m, p);
	return m === 'whoami' ? { ...r, ...(S.sub ? { role: 'sub', perms: ['net'] } : {}), hosted: S.hosted, ai: S.ai, api: S.keys.some((k) => k.ctl) } : r;
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (x) => (b += x)); req.on('end', () => {
	const u = new URL(req.url, 'http://x'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), one = (q) => { try { return { jsonrpc: '2.0', id: q.id, result: handle(q.method.replace(/^panel\//, ''), q.params || {}) }; } catch (e) { return { jsonrpc: '2.0', id: q.id, error: { code: -32000, message: e.message } }; } }; return setTimeout(() => J(Array.isArray(body) ? body.map(one) : one(body)), 40); }
	if (u.pathname.startsWith('/cloud/')) return J({ error: 'x' });
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
	if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f));
}); });
const bad = (page) => page.evaluate(() => {
	const V = document.documentElement.clientWidth, o = [], ms = [...document.querySelectorAll('.modal:not(.closing)')], top = ms[ms.length - 1], root = top || document.querySelector('#oaBody');
	if (document.documentElement.scrollWidth > V + 1) o.push('横向滚动');
	root.querySelectorAll('*').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || e.closest('x-rip,svg')) return; if (r.right > V + 0.5 || r.left < -0.5) o.push('出界：' + e.className + ' ' + e.textContent.slice(0, 16)); });
	root.querySelectorAll('.btn,.chip,h3').forEach((e) => { if (e.offsetParent && e.scrollWidth > e.clientWidth + 1) o.push('截断：' + e.textContent.slice(0, 16)); });
	root.querySelectorAll('.oakv,.oaerr>div,.oacmd>div').forEach((k) => { const c = [...k.children]; for (let i = 1; i < c.length; i++) if (c[i - 1].getBoundingClientRect().right > c[i].getBoundingClientRect().left + 1 && Math.abs(c[i - 1].getBoundingClientRect().top - c[i].getBoundingClientRect().top) < 8) o.push('重叠：' + k.textContent.slice(0, 20)); });
	return [...new Set(o)].slice(0, 6);
});
(async () => {
	await new Promise((r) => server.listen(8214, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [430, 932, false], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`; fresh();
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' });
		await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:8214' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		let sn = 0; const shot = async (n) => { await W(450); await page.screenshot({ path: path.join(__dirname, 'shots', `openapi-${w}${dark ? '-dark' : ''}-${++sn}-${n}.png`) }); const b = await bad(page); ok('不出界、不截断、不重叠：' + n + T, !b.length, b); };
		const clip = () => page.evaluate(() => navigator.clipboard.readText()), body = () => page.textContent('#oaBody'), top = () => page.evaluate(() => { const m = [...document.querySelectorAll('.modal:not(.closing)')].pop(); return m ? m.textContent : ''; });
		const inTop = (sel, o) => page.locator('.modal:not(.closing)').last().locator(sel, o);
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_ai', '1'); localStorage.setItem('rp_tour', '1'); localStorage.setItem('rp_aic1', '1'); localStorage.setItem('rp_hub', 'https://h.example'); });
		await page.goto('http://localhost:8214/panel/?p=main'); await W(2200);
		await page.evaluate(() => document.querySelector('#sidenav button[data-p="openapi"]').click()); await W(1300);
		ok('空的：暂无密钥、有教程、没有地址' + T, /暂无密钥/.test(await body()) && /Home Assistant/.test(await body()) && !/906/.test(await body()), await body()); await shot('空的');
		/* 新建 */
		await page.click('#oaAdd'); await W(400); await shot('新建');
		await inTop('[data-ok]').click(); ok('没填名称不往下走' + T, /新建密钥/.test(await top()));
		await inTop('[data-a="name"]').fill('我的 iPhone'); await inTop('[data-oas="ctl"] .chip').nth(1).click(); await inTop('[data-ok]').click(); await W(900);
		ok('先验证身份' + T, /请先验证身份/.test(await top()) && !S.calls.some((c) => c.m === 'api_new'), await top());
		await shot('验证身份'); await page.click('.modal [data-send]'); await W(1200);
const mt = await page.textContent('.modal');
		ok('带着验证结果和选的权限新建' + T, S.calls.some((c) => c.m === 'api_new' && c.p.sudo === TOK && c.p.ctl === true && c.p.lan === false), S.calls.slice(-4));
		ok('密钥只在这里显示一次' + T, (await top()).includes('Bearer ' + KEY) && /仅显示一次/.test(await top()), await top()); await shot('密钥');
		await inTop('.btn.primary[data-oac]').click(); await W(200); ok('复制的是整段 Bearer 加密钥' + T, (await clip()) === 'Bearer ' + KEY, await clip());
		await inTop('[data-oag="ios"]').click(); await W(500);
		ok('iPhone 教程：地址、密钥已填好' + T, (await top()).includes('/cgi-bin/mcp/api/pause') && (await top()).includes(KEY) && /添加到主屏幕/.test(await top()), await top()); await shot('iPhone 教程');
		await inTop('.oacode .btn').first().click(); await W(200); ok('教程里的地址能单独复制' + T, /^https?:\/\/.*\/cgi-bin\/mcp\/api\/pause$/.test(await clip()), await clip());
		await inTop('[data-v="close"]').click(); await W(500); await inTop('[data-oag="and"]').click(); await W(500); await shot('安卓教程');
		ok('安卓教程：请求内容是能用的 JSON' + T, (() => 1)() && (await inTop('.oacode pre').allTextContents()).some((x) => { try { return JSON.parse(x).minutes === 60; } catch (e) { return false; } }));
		await inTop('[data-v="close"]').click(); await W(500); await inTop('[data-oag="ha"]').click(); await W(500); await shot('HA 教程');
		await inTop('[data-oaha]').click(); await W(500); await shot('选手机'); await inTop('.wgpick .sw').first().click(); if ((await inTop('.wgpick .sw').count()) > 1) await inTop('.wgpick .sw').nth(1).click(); await inTop('[data-ok]').click(); await W(500);
		const y = await clip(); fs.writeFileSync(path.join(__dirname, 'shots', 'openapi-ha.yaml'), y);
		ok('Home Assistant 配置：家里地址、密钥、选的手机、操作命令都在' + T, y.includes('http://192.168.1.1:906/cgi-bin/mcp/api/status') && y.includes('Bearer ' + KEY) && /在家"/.test(y) && /name: "家里有人"/.test(y) && /'mac', 'in', \['/.test(y) && /rest_command:/.test(y) && !/undefined|null/.test(y), y);
		for (let i = 0; i < 3 && (await page.locator('.modal:not(.closing)').count()); i++) { await inTop('[data-v="close"]').first().click(); await W(500); }
		ok('关掉以后页面上没有密钥' + T, !(await page.content()).includes(KEY));
		/* 列表、记录 */
		S.keys.push({ id: 'k2', name: 'Home Assistant 客厅那台小主机', at: now() - 86400 * 9, ctl: false, lan: true, seen: now() - 180 });
		S.log = [{ t: now() - 60, k: 'k1', n: '我的 iPhone', m: '已暂停「孩子平板」上网 60 分钟' }, { t: now() - 900, k: 'k1', n: '我的 iPhone', m: '切换到最快的节点 失败 所有节点均无法连接', bad: 1 }, ...[1, 2, 3, 4, 5].map((i) => ({ t: now() - 3600 * i, k: 'k1', n: '我的 iPhone', m: '已恢复「孩子平板」上网' }))];
		await page.evaluate(() => document.querySelector('#sidenav button[data-p="main"]').click()); await W(700); await page.evaluate(() => document.querySelector('#sidenav button[data-p="openapi"]').click()); await W(1200);
		ok('列表：权限、范围、最近使用；地址；最近操作先给 5 条' + T, /仅查看 · 仅在家 · 3 分钟前使用/.test(await body()) && /可以操作 · 未使用/.test(await body()) && /192\.168\.1\.1:906/.test(await body()) && (await page.$$('#oaBody .oalog')).length === 5, await body()); await shot('列表');
		await page.click('#oaMore'); await W(300); ok('查看全部' + T, (await page.$$('#oaBody .oalog')).length === 7);
		/* 改 */
		await page.click('[data-oak="k1"]'); await W(500); await shot('详情');
		await inTop('[data-oas="ctl"] .chip').nth(0).click(); await W(500); ok('收紧权限直接生效' + T, S.keys[0].ctl === false && /已保存/.test(await page.textContent('body')));
		await inTop('[data-oas="ctl"] .chip').nth(1).click(); await W(600); ok('放宽前写清后果' + T, /允许「我的 iPhone」操作路由器/.test(await top()) && /每次都会在手机上询问/.test(await top()), await top()); await shot('允许操作');
		await inTop('button', { hasText: /^允许$/ }).click(); await W(900); ok('验证过的直接改' + T, S.keys[0].ctl === true, S.calls.slice(-2));
		await inTop('[data-oar]').click(); await W(600); await inTop('[data-a="n"]').fill('客厅按钮'); await inTop('[data-ok]').click(); await W(700); ok('重命名' + T, S.keys[0].name === '客厅按钮' && /客厅按钮/.test(await body()));
		/* 确认卡 */
		S.asks = [{ id: 'ask1', title: '重启路由器', detail: '全家断网 1–3 分钟', at: now(), exp: now() + 290, st: 'wait', src: 'api', k: 'api', from: '客厅按钮' }]; S.ai = false;
		await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await W(2200);
		ok('确认卡：写明哪个程序、要做什么、没有始终允许' + T, /「客厅按钮」请求重启路由器/.test(await top()) && /来自开放 API/.test(await top()) && /全家断网/.test(await top()) && !(await inTop('[data-aimore]').count()), await top()); await shot('确认卡');
		await inTop('[data-ans="ok"]').click(); await W(900); ok('点允许：提示结果' + T, S.asks[0].st === 'done' && /路由器正在重启/.test(await page.textContent('body')));
		/* 删 */
		await W(800); await page.click('[data-oak="k1"]'); await W(500); await inTop('[data-oax]').click(); await W(600); ok('删除前写后果' + T, /使用这把密钥的程序将无法连接路由器/.test(await top()));
		await inTop('button', { hasText: /^删除$/ }).click(); await W(1000); ok('删掉了' + T, S.keys.length === 1 && !/客厅按钮 ?可以操作/.test(await body()));
		await page.click('[data-oag="cmd"]'); await W(500); ok('全部命令：三类都列' + T, /需要在手机上允许/.test(await top()) && /reboot/.test(await top()) && /fastest/.test(await top())); await shot('命令');
		await ctx.close();
	}
	/* 家人看不到这一页 */
	{ fresh({ sub: true }); const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await ctx.newPage();
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_tour', '1'); localStorage.setItem('rp_aic1', '1'); });
		await page.goto('http://localhost:8214/panel/?p=main'); await W(2500);
		const menu = await page.evaluate(() => [...document.querySelectorAll('#sidenav button[data-p]')].map((b) => b.dataset.p));
		ok('家人的菜单里没有开放 API', menu.length > 5 && !menu.includes('openapi'), menu);
		await page.goto('http://localhost:8214/panel/?p=openapi'); await W(2500);
		ok('家人直接打开这一页的地址也进不去', !S.calls.some((c) => c.m === 'api_get') && !(await page.evaluate(() => document.getElementById('p-openapi').classList.contains('on'))), S.calls.map((c) => c.m).slice(-6)); await ctx.close(); }
	await browser.close(); server.close();
	const f = results.filter((x) => !x[1]).length; problems.forEach((p) => console.log('✗ ' + p));
	console.log(`开放 API（面板）：${results.length - f}/${results.length} 通过`); process.exit(problems.length ? 1 : 0);
})().catch((e) => { console.log('测试自己出错', e); process.exit(1); });
