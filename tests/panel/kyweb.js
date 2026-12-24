// かぐや 自己查资料（页面）：常见问题直接答、列出来问、看全部；天气问城市、存城市、换城市、家人存自己手机、查不到；百科、打不开时给搜索按钮；接了 AI 时怎么分
// 外面的网站全是假的，不连外网。ONE=1 只跑 390 深色；截图 tests/panel/shots/web-*.png
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { respond } = require('./mock');
const ROOT = path.join(__dirname, '..', '..', 'src', 'www', 'panel'), SHOT = path.join(__dirname, 'shots'), results = [], problems = [];
const ok = (n, c, note) => { results.push(!!c); if (!c) problems.push(n + (note != null ? '：' + String(typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 420) : '')); if (process.env.V) console.log(c ? '✓' : '✗', n); };
const W = (ms) => new Promise((r) => setTimeout(r, ms)); let S; const reset = (x) => { S = { calls: [], role: null, cur: null, list: [], city: null, faq: null, out: [], ...(x || {}) }; };
const kg = () => ({ say: [], first: true, ai: true, city: S.city, av: null, me: null, cmds: {}, shell: true });
function api(m, p) {
	switch (m) {
	case 'kg_get': return kg(); case 'kg_set': if (S.role) throw new Error('只有主账号能改'); if ('city' in p) S.city = p.city; return kg(); case 'kg_faq': return S.faq || { none: true };
	case 'aic_get': if (S.role) throw new Error('只有主账号能用'); return { cur: S.cur, list: S.list, cap: 1e6, use: 0, mode: 'ask', shell: true, hist: [], run: null, hosted: false };
	case 'aic_send': S.sent = p; return { cid: 'conv000001', n: 1 }; case 'aic_poll': return { on: false, use: 1, n: 2, l: [{ r: 'u', t: 'x' }, { r: 'a', t: '好的。', m: 'deepseek-flash', rm: 'deepseek-flash' }].slice(p.after || 0), live: null, step: null, ask: null };
	}
	return undefined;
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const y = JSON.parse(b || '{}'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: y.id, ...o })); }; if (y.method === 'tools/call') return J({ result: { content: [{ type: 'text', text: '好' }] } });
		const m = y.method.replace(/^panel\//, ''), p = y.params || {}; S.calls.push([m, p]); try { const r = api(m, p); if (r !== undefined) return J({ result: r }); } catch (e) { return J({ error: { code: -32000, message: e.message } }); }
		if (m === 'whoami') return J({ result: { ...respond('whoami', p), ai: true, ...(S.role ? { role: S.role, perms: [] } : {}) } }); return J({ result: respond(m, p) }); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
const day = (i) => { const d = new Date(Date.now() + i * 864e5); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const GEO = { 台北: [{ name: '台北市', latitude: 25.05, longitude: 121.53, admin1: '臺北市', country: '台湾', population: 2500000 }], 上海: [{ name: '上海', latitude: 31.22, longitude: 121.46, admin1: '上海市', country: '中国', population: 24000000 }, { name: '上海', latitude: 30, longitude: 110, admin1: '湖北', country: '中国', population: 1000 }], 中山: [{ name: '中山', latitude: 22.52, longitude: 113.39, admin1: '广东', country: '中国', population: 500000 }, { name: '中山区', latitude: 25.06, longitude: 121.54, admin1: '台北市', country: '台湾', population: 230000 }] };
(async () => {
	fs.mkdirSync(SHOT, { recursive: true }); reset(); await new Promise((r) => server.listen(+process.env.PORT || 8217, r)); const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.WD ? [[+process.env.WD, 860, false]] : process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, tag = w + (dark ? '-dark' : ''), touch = w < 900;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' }), page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		await ctx.route(/open-meteo\.com|wikipedia\.org/, async (rt) => { const u = new URL(rt.request().url()); S.out.push(u.host + u.pathname + ' ' + (u.searchParams.get('name') || u.searchParams.get('gsrsearch') || '')); S.hdr = rt.request().headers(); if (S.down) return rt.abort(); const J = (o) => rt.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) });
			if (/geocoding/.test(u.host)) return J({ results: GEO[u.searchParams.get('name')] || undefined });
			if (/open-meteo/.test(u.host)) return J({ current: { temperature_2m: 17.6, apparent_temperature: 16.2, weather_code: 61, relative_humidity_2m: 88 }, daily: { time: [0, 1, 2, 3].map(day), weather_code: [61, 95, 3, 0], temperature_2m_max: [19.2, 21, 22.4, 24], temperature_2m_min: [15.1, 16, 15, 14.4], precipitation_probability_max: [80, 65, 10, 0] } });
			const q = u.searchParams.get('gsrsearch'); if (/没有的东西/.test(q)) return J({ batchcomplete: true }); return J({ query: { pages: [{ pageid: 2, index: 2, title: 'IPv4', extract: '网际协议版本4。' }, { pageid: 1, index: 1, title: 'IPv6<img src=x onerror=alert(1)>', extract: '网际协议版本6，是网际协议的最新版本，用来取代 IPv4。'.repeat(14) }, { pageid: 3, index: 3, title: '网际协议', extract: '' }] } }); });
		await page.addInitScript(() => { for (const [k, v] of Object.entries({ rp_token: 'testtoken1234567890', rp_ai: '1', rp_aic1: '1', rp_axv: '1', rp_tour: '1' })) localStorage.setItem(k, v); window.__open = []; window.open = (u, t, f) => { window.__open.push([u, f]); return null; }; });
		const open = async () => { await page.goto(`http://localhost:${process.env.PORT || 8217}/panel/?p=main`); await W(1500); await page.evaluate(() => document.querySelector('#sidenav button[data-p="aic"]').click()); await W(1300); };
		const say = async (t, ms) => { await page.fill('#axText', t); await page.click('#axSend'); await W(ms || 900); }, last = () => page.evaluate(() => { const l = document.querySelectorAll('#axList .kyr'); return l.length ? l[l.length - 1].innerText : ''; }), btn = (t) => page.locator(`#axList .kyr >> button:has-text("${t}")`).last();
		const lay = async (n) => { const o = await page.evaluate(() => { const V = document.documentElement.clientWidth, o = []; if (document.documentElement.scrollWidth > V + 1) o.push('横向溢出'); document.querySelectorAll('#axBody *').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && !e.closest('svg,x-rip') && (r.right > V + .5 || r.left < -.5)) o.push('超出 ' + e.className); }); document.querySelectorAll('#axBody .kyt b').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1) o.push('截断 ' + e.textContent); }); return o; }); ok('不溢出不截断：' + n + T, !o.length, o); };
		const shot = (n) => page.screenshot({ path: path.join(SHOT, `web-${tag}-${n}.png`) });
		/* 常见问题 */
		reset(); await open(); ok('打开这一页没有问官网要常见问题（用到才要）' + T, !S.calls.some((c) => c[0] === 'kg_faq'));
		await say('怎么卸载面板', 1500); let t = await last(); ok('常见问题：直接答' + T, /怎么卸载？/.test(t), t); await lay('常见问题'); await shot('1-常见问题');
		await say('AI 版和本地版有什么区别', 1300); t = await last(); if (touch) ok('长的先收着，有「看全部」' + T, /看全部/.test(t) && await page.evaluate(() => !!document.querySelector('.kbx.cut')), t); else ok('电脑上放得下就不收' + T, !/看全部/.test(t), t); if (touch) await btn('看全部').click(); await W(700); ok('点开看全' + T, !(await page.evaluate(() => document.querySelector('.kyr:last-child .kbx.cut'))) && !/\*\*|\]\(/.test(await last()), await last()); await shot('2-看全部');
		await say('路由器 换 设置 登录 的问题', 1300); t = await last(); ok('拿不准：列出来问' + T, /你是想问|没听懂/.test(t), t); await shot('3-列出来');
		await say('怎么重启路由器', 900); t = await last(); ok('面板里能做的照旧：说在哪、能直接做' + T, /重启/.test(t) && /系统操作|直接跟我说/.test(t), t);
		await say('咕噜咕噜叽里呱啦', 1200); ok('都不像：照旧说没听懂' + T, /没听懂/.test(await last()), await last()); ok('只问过一次官网' + T, S.calls.filter((c) => c[0] === 'kg_faq').length === 1, S.calls.filter((c) => c[0] === 'kg_faq').length);
		/* 天气 */
		await say('今天天气怎么样'); t = await last(); ok('第一次：问哪个城市，没有自己定位' + T, /看哪个城市/.test(t) && !S.out.length, [t, S.out]); await say('台北', 1500); t = await last(); ok('打字回答的：结果排在回答下面' + T, await page.evaluate(() => { const l = [...document.querySelectorAll('#axList > *')].map((e) => e.innerText); return l.findIndex((x) => /^台北$/.test(x.trim())) === l.length - 2 && /台北市/.test(l[l.length - 1]); })); ok('回答城市：显示天气，存到路由器' + T, /台北市 18°/.test(t) && /小雨/.test(t) && /下雨 80%/.test(t) && /明天/.test(t) && S.city === '台北市|25.05|121.53', [t, S.city]); ok('写了数据是谁家的' + T, /Open-Meteo/.test(t)); ok('没带来源网址出去' + T, !S.hdr.referer && !S.hdr.cookie, S.hdr); await lay('天气'); await shot('4-天气');
		await say('明天会下雨吗', 1300); t = await last(); ok('第二次不再问城市，直接说明天' + T, /台北市明天雷雨/.test(t) && /带伞/.test(t), t); await say('上海天气', 1500); t = await last(); ok('问别的城市：看上海，不改存的' + T, /上海 18°/.test(t) && S.city.startsWith('台北市'), [t, S.city]); await shot('5-明天和上海');
		await say('中山天气', 1200); t = await last(); ok('同名的：问哪一个' + T, /哪一个/.test(t) && /广东/.test(t), t); await btn('广东').click(); await W(1300); ok('选了就看' + T, /中山 18°/.test(await last()), await last());
		await btn('换城市').click(); await W(700); ok('换城市：再问一次' + T, /看哪个城市/.test(await last())); await say('上海', 1500); ok('换好存下来' + T, S.city === '上海|31.22|121.46', S.city); await say('火星天气', 1300); ok('找不到的城市：说清楚' + T, /没找到「火星」/.test(await last()), await last());
		S.down = true; await say('今天天气', 1300); ok('网不通：说查不到，给重试' + T, /查不到/.test(await last()) && /重试/.test(await last()), await last()); await shot('6-天气查不到');
		/* 百科 */
		S.out = []; await say('什么是 IPv6', 1300); t = await last(); ok('上网知识：断网也能答，没有去问百科' + T, /IPv6 是什么/.test(t) && /防火墙默认挡着/.test(t) && !S.out.length, [t, S.out]); await lay('上网知识'); await shot('8-上网知识');
		await say('什么是 ICMP', 1500); t = await last(); ok('百科打不开：说原因，给搜索按钮' + T, /维基百科现在打不开/.test(t) && /搜「/.test(t), t); await btn('搜「').click(); await W(300); let op = await page.evaluate(() => window.__open.pop()); ok('搜索按钮：打开搜索，不带来源' + T, op && /bing\.com\/search\?q=ICMP/.test(op[0]) && /noreferrer/.test(op[1]), op);
		S.down = false; await say('什么是 ICMP', 1500); t = await last(); ok('百科：标题、开头一段、来自哪里，网页代码只当字' + T, /IPv6<img src=x onerror=alert\(1\)>/.test(t) && /网际协议版本6/.test(t) && /来自维基百科/.test(t) && /IPv4/.test(t) && !(await page.$('#axList img[src="x"]')), t); await lay('百科'); await shot('7-百科');
		await btn('看全文').click(); await W(300); op = await page.evaluate(() => window.__open.pop()); ok('看全文：打开维基百科' + T, op && op[0].startsWith('https://zh.wikipedia.org/zh-cn/IPv6'), op);
		await say('百科一下没有的东西', 1500); ok('没查到：说没查到，给搜索' + T, /没查到/.test(await last()) && /搜「/.test(await last()), await last());
		await say('搜一下路由器怎么卸载面板', 1500); ok('「搜一下」：先看自己的资料库' + T, /怎么卸载？/.test(await last()), await last());
		/* 官网改过的常见问题 */
		const base = JSON.parse(fs.readFileSync(path.join(ROOT, 'kb.json'), 'utf8')).items; reset({ faq: { v: 'abcdef123456', items: base.filter((x) => !x.n).map(({ id, q, a, kw }) => ({ id, q, a: id === 'install-un' ? '官网改过的新答案' : a, kw })) } }); await page.evaluate(() => localStorage.removeItem('rp_faq')); await open(); await say('怎么卸载面板', 1500); ok('官网后台改过的：用新的' + T, /官网改过的新答案/.test(await last()), await last()); await say('DHCP 是干嘛的', 1300); ok('官网那份没有上网知识：面板自带的还在' + T, /DHCP 是什么/.test(await last()), await last()); await open(); await say('怎么卸载面板', 1300); ok('一天内不再要' + T, S.calls.filter((c) => c[0] === 'kg_faq').length === 1 && /官网改过的新答案/.test(await last()));
		/* 接了 AI：天气她来，别的交给 AI */
		reset({ cur: 'deepseek', list: [{ v: 'deepseek', n: 'DeepSeek', model: 'deepseek-flash' }], city: '台北市|25.05|121.53' }); await open(); await say('今天天气怎么样', 1500); ok('接了 AI：天气还是她直接查' + T, /台北市 18°/.test(await last()) && !S.sent, await last()); await say('AI 版和本地版有什么区别', 1500); const kx = (S.sent || {}).kx || ''; ok('接了 AI：问面板怎么用交给 AI，把常见问题那条一起带过去' + T, S.sent && /【面板的常见问题】/.test(kx) && /只能连着家里/.test(kx), kx.slice(-300));
		/* 家人 */
		reset({ role: 'sub', city: '台北市|25.05|121.53' }); await page.evaluate(() => localStorage.setItem('rp_role', JSON.stringify({ role: 'sub', perms: [] }))); await open(); await say('今天天气', 1400); ok('家人：用主账号存的城市' + T, /台北市 18°/.test(await last()), await last()); await btn('换城市').click(); await W(600); await say('上海', 1500); ok('家人换城市：只存自己手机' + T, S.city.startsWith('台北市') && /^上海\|/.test(await page.evaluate(() => localStorage.getItem('rp_kycity'))) && !S.calls.some((c) => c[0] === 'kg_set'), S.city); await say('明天天气', 1300); ok('下次用自己的' + T, /上海明天/.test(await last()), await last());
		await ctx.close();
	}
	await browser.close(); server.close(); console.log(`${results.filter(Boolean).length}/${results.length} 通过`); if (problems.length) { console.log('问题：\n - ' + problems.join('\n - ')); process.exit(1); }
})().catch((e) => { console.error(e); console.log(problems.join('\n')); process.exit(1); });
