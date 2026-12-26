// 6.1 上网统计（用户 11/30 18:16–19:0x）：菜单「状态 → 上网统计」；没打开（能记 / 记不了网站的原因 / 识别软件正在进行）、
// 打开前确认、设备列表（在线多久、流量、最常用的 App：对照网址表）、硬件加速提示、扩展插件按钮（装不了写原因）、
// 点一台看每小时流量、App（装了应用过滤用它的时间）、网站、对不上的地址；关掉前确认；家人：没权限看不到这一页，有权限看不到开关
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots'); fs.mkdirSync(SHOT, { recursive: true });
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
const PH = 'aa:00:00:00:00:01', PAD = 'aa:00:00:00:00:02', TV = 'aa:00:00:00:00:03';
const rec = (h, mins, b, n) => [h, mins, b, n || 1, 600, 700];
const TOP_PH = [rec('www.douyin.com', 42, 300 * 1048576, 9), rec('api.amemv.com', 30, 50 * 1048576, 4), rec('weibo.com', 25, 8 * 1048576, 3), rec('m.weibo.cn', 12, 2 * 1048576, 2), rec('www.bilibili.com', 8, 90 * 1048576, 2), rec('unknown-site.example.org', 3, 4096, 1)];
const DEVS = () => [
	{ mac: PAD, name: '小明的 iPad', act: 185, b: 2.3 * 1073741824, top: [rec('www.bilibili.com', 120, 2 * 1073741824, 12), rec('api.bilibili.com', 90, 10 * 1048576, 30)] },
	{ mac: PH, name: '妈妈的手机', act: 64, b: 460 * 1048576, top: TOP_PH },
	{ mac: TV, name: '', act: 2, b: 0, top: [] },
];
const DET = (mac, apps) => ({ mac, doms: TOP_PH, x: [['149.154.167.51', 20, 6 * 1048576, 600, 700], ['2001:67c:4e8:f004::a', 5, 1048576, 600, 700], ['8.8.4.4', 3, 5000, 600, 700], ['17.253.144.10', 2, 2048, 600, 700], ['2408:8000::1', 1, 0, 700, 700]], h: Array.from({ length: 24 }, (_, i) => (i >= 18 && i <= 21 ? (i - 17) * 50 * 1048576 : i === 8 ? 5 * 1048576 : 0)), apps: apps || null });
const TBL = { v: 'v1', cats: { video: '视频', social: '社交' }, apps: [[101, '抖音', 'douyin', 'video', 'dy', ['douyin.com', 'amemv.com']], [102, '微博', 'weibo', 'social', 'wb', ['weibo.com', 'weibo.cn']], [103, '哔哩哔哩', 'bilibili', 'video', 'bl', ['bilibili.com']], ['tg', 'Telegram', 'telegram', 'social', 'tg', ['telegram.org']]] };
// 「服务器地址 → 公司」表（6.1 按服务器地址认 App）：Telegram 对应网址表里的 tg
const IPS = { v: 'i1', orgs: [['google', '谷歌和 YouTube', 'Google', '', '8.8.4.0/24', ''], ['telegram', 'Telegram', 'Telegram', 'tg', '149.154.160.0/20 91.108.4.0/22', '2001:67c:4e8::/48'], ['apple', '苹果', 'Apple', '', '17.0.0.0/8', '']] };
const S = { calls: [], role: 'owner', perms: [], d: null, oafAvail: true, apps: null };
function handle(m, p) {
	S.calls.push({ m, p });
	if (m === 'whoami') return { ...mock.respond(m, p), role: S.role, perms: S.perms };
	if (m === 'split_apps') return p.v === TBL.v ? { same: true } : { v: TBL.v, cats: TBL.cats, apps: TBL.apps };
	if (m === 'usage_ips') return p.v === IPS.v ? { v: IPS.v, same: true } : IPS;
	if (m === 'usage_get') {
		const d = { ...S.d, owner: S.role !== 'sub', devs: S.d.on ? DEVS() : [] };
		if (p.mac) { if (!d.devs.some((x) => x.mac === p.mac)) { const e = new Error('设备不存在的记录'); throw e; } d.det = DET(p.mac, S.apps); }
		return d;
	}
	if (m === 'usage_set') { if (S.role === 'sub') throw new Error('仅主账号可以开关上网统计'); S.d.on = !!p.on; S.d.at = Math.floor(Date.now() / 1000); return handle('usage_get', {}); }
	if (m === 'oaf_get') return S.oafAvail ? { kind: null, avail: true } : { kind: null, avail: false };
	if (m === 'store_list') return { list: [], total: 0, age: 100, free: 1e7, feeds: [], istore: false };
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
const overlap = (page, sel) => page.evaluate((sel) => { const bad = []; for (const e of document.querySelectorAll(sel)) { const r = e.getBoundingClientRect(); if (r.width && (r.right > innerWidth + 1 || r.left < -1)) bad.push((e.className || e.tagName) + ' 超出'); } return bad.slice(0, 5).join('；'); }, sel);
(async () => {
	await new Promise((r) => server.listen(8209, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of [[320, 640, false], [390, 844, true], [430, 932, false], [1280, 860, false]]) {
		const T = `（${w}${dark ? ' 深色' : ''}）`, mob = w < 1000;
		S.calls = []; S.role = 'owner'; S.perms = []; S.d = { on: false, dns: true, why: null, oaf: null, hw: false, busy: false, at: 0, day: '2026-11-30' }; S.oafAvail = true; S.apps = null;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: mob, hasTouch: mob, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: 2 });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); sessionStorage.setItem('rp_page', 'usage'); });
		await page.goto('http://localhost:8209/panel/'); await W(1500);
		const txt = async (s) => ((await page.textContent(s).catch(() => '')) || '').replace(/\s+/g, ' ');
		// 去上网统计这一页：手机上先点左上角开菜单；已经在这一页就点顶上的「在线」刷新
		const goU = async () => { if ((await page.evaluate(() => document.querySelector('#p-usage')?.classList.contains('on') || false))) { await page.click('#statusPill'); await W(1300); return; } if (!(await page.evaluate(() => { const r = document.querySelector('#sidenav [data-p="usage"]').getBoundingClientRect(); return r.width > 0 && r.left >= 0 && r.right <= innerWidth; }))) { await page.evaluate(() => document.getElementById('menuBtn').click()); await W(600); } await page.click('#sidenav [data-p="usage"]'); await W(1300); };
		const sw = () => page.evaluate(() => document.documentElement.scrollWidth);
		ok('菜单「状态」里有「上网统计」，标题对' + T, (await page.locator('#sidenav [data-p="usage"]').count()) === 1 && (await txt('#pageTitle')) === '上网统计');
		// 1. 没打开
		let b = await txt('#usBody');
		ok('没打开：写「没打开」，有「打开」按钮，不加解释的小字' + T, /上网统计/.test(b) && /未开启/.test(b) && (await page.locator('[data-uson]').isEnabled()) && !/记下每台设备/.test(b), b);
		await page.screenshot({ path: path.join(SHOT, `usage-off-${w}${dark ? '-dark' : ''}.png`) });
		await page.click('[data-uson]'); await W(500);
		const cf = await txt('.modal:last-of-type');
		ok('打开前确认：写清会记全家访问的网址、只存今天、在内存里、不上传、DNS 停不到 1 秒' + T, /开启上网统计/.test(cf) && /全家每台设备访问的网址/.test(cf) && /仅保存今天的记录/.test(cf) && /不上传/.test(cf) && /中断不到 1 秒/.test(cf), cf);
		if (w === 390) await page.screenshot({ path: path.join(SHOT, `usage-confirm-${w}.png`) });
		await page.locator('.modal').last().locator('button:has-text("取消")').click(); await W(400);
		ok('点取消：不打开' + T, !S.calls.some((c) => c.m === 'usage_set'));
		await page.click('[data-uson]'); await W(400); await page.locator('.modal').last().locator('button:has-text("开启")').click(); await W(1500);
		ok('确认后打开：叫 usage_set on，马上显示设备列表' + T, S.calls.some((c) => c.m === 'usage_set' && c.p.on === true) && (await page.locator('[data-usdev]').count()) === 3);
		// 2. 列表
		b = await txt('#usBody');
		const rows = await page.$$eval('[data-usdev]', (l) => l.map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
		ok('列表：名字、在线多久、流量、最常用的 App（对照网址表）' + T, /小明的 iPad/.test(rows[0]) && /在线 3 小时 5 分钟/.test(rows[0]) && /2\.3 GB/.test(rows[0]) && /哔哩哔哩/.test(rows[0]) && /妈妈的手机/.test(rows[1]) && /抖音、微博、哔哩哔哩/.test(rows[1]), rows.join(' | '));
		ok('没名字的设备写 MAC；没流量不写 0' + T, rows[2].includes(TV) && /在线 2 分钟/.test(rows[2]) && !/0 B/.test(rows[2]), rows[2]);
		ok('「今天」「记录中」、几点更新' + T, /今天/.test(b) && /记录中/.test(b) && /\d\d:\d\d 更新/.test(b));
		ok('未安装应用过滤：扩展插件「识别更准确」+「安装应用过滤」' + T, /扩展插件/.test(b) && /识别更准确/.test(b) && (await page.locator('[data-usoaf]').textContent()) === '安装应用过滤');
		ok('主账号有「关闭上网统计」' + T, (await page.locator('[data-usoff]').count()) === 1);
		const o1 = await overlap(page, '#usBody *'), s1 = await sw();
		ok('列表不超出、不横向滚动' + T, !o1 && s1 <= w + 1, o1 + ' 宽' + s1);
		ok('列表一行的名字和说明不换行（截断）' + T, await page.$$eval('[data-usdev] .ell', (l) => l.every((e) => e.scrollHeight <= e.clientHeight + 2)));
		await page.screenshot({ path: path.join(SHOT, `usage-list-${w}${dark ? '-dark' : ''}.png`), fullPage: true });
		// 3. 扩展插件 软件源中没有 → 写原因；有 → 打开软件中心
		S.oafAvail = false; await page.click('[data-usoaf]'); await W(700);
		ok('装不了应用过滤：说清原因（软件源中没有）' + T, /软件源中没有应用过滤/.test(await txt('#toast')));
		S.oafAvail = true; await page.click('[data-usoaf]'); await W(900);
		ok('能装：打开软件中心、搜 luci-app-oaf' + T, (await page.inputValue('#stFilter').catch(() => '')) === 'luci-app-oaf' && /软件中心/.test(await txt('#pageTitle')));
		await goU();
		// 4. 点一台
		await page.click(`[data-usdev="${PH}"]`); await W(900);
		let md = await txt('.modal:last-of-type');
		ok('一台：在线、流量、每小时流量（24 根）' + T, /1 小时 4 分钟/.test(md) && /460 MB/.test(md) && (await page.locator('.modal .ushour i').count()) === 24, md.slice(0, 200));
		ok('App：抖音（两个网址合成一个，时间取最长的、流量相加）、微博、哔哩哔哩' + T, /抖音\s*42 分钟 · 350 MB/.test(md) && /微博\s*25 分钟 · 10\.0 MB/.test(md) && /哔哩哔哩\s*8 分钟 · 90\.0 MB/.test(md), md);
		ok('App 按时间排；Telegram 是按服务器地址认出来的（两个地址：时间取最长、流量相加）' + T, await page.$$eval('.modal [data-usp="app"] .ofu b', (l) => l.map((x) => x.textContent).join() === '抖音,微博,Telegram,哔哩哔哩') && /Telegram\s*20 分钟 · 7\.0 MB/.test(md), md);
		if (w === 390) await page.screenshot({ path: path.join(SHOT, `usage-dev-${w}-dark.png`) });
		// 搜索（用户 12/01 16:40「每个设备里面的上网统计都要加个搜索」）：打字即出，App 和网站一起筛，网站也按对上的 App 名找
		await page.fill('.modal [data-usq]', '微'); await W(700); // 12/02 筛掉的行淡出、标签数字滚完
		ok('搜索：App 只剩对上的（微博），标签数字跟着变' + T, await page.$$eval('.modal [data-usp="app"] .ofu b', (l) => l.map((x) => x.textContent).join() === '微博') && /App 1/.test(await txt('.modal [data-ust="app"]')) && /网站 2/.test(await txt('.modal [data-ust="site"]')));
		await page.fill('.modal [data-usq]', 'telegram'); await W(200);
		ok('搜索：按服务器地址认出来的 App 也能搜到' + T, /Telegram/.test(await txt('.modal [data-usp="app"]')));
		await page.fill('.modal [data-usq]', 'zzz没有的'); await W(200);
		ok('搜索：没有对上的写「没找到」' + T, /未找到「zzz没有的」/.test(await txt('.modal [data-usp="app"]')));
		if (w === 320) await page.screenshot({ path: path.join(SHOT, `usage-search-${w}${dark ? '-dark' : ''}.png`) });
		await page.fill('.modal [data-usq]', ''); await W(200);
		ok('搜索：清空回到全部' + T, (await page.locator('.modal [data-usp="app"] .ofu').count()) === 4);
		await page.click('.modal [data-ust="site"]'); await W(300);
		md = await txt('.modal [data-usp="site"]');
		ok('网站：按主域名合并（weibo.com、weibo.cn 分开）、表里没有的也列出' + T, /douyin\.com\s*42 分钟/.test(md) && /weibo\.com\s*25 分钟/.test(md) && /weibo\.cn\s*12 分钟/.test(md) && /example\.org\s*3 分钟 · 4\.0 KB/.test(md), md);
		ok('没对上网址的地址：收起来，写几个' + T, /未匹配网址的地址 5 个/.test(md) && !(await page.locator('.modal .usx').evaluate((e) => e.open)));
		await page.locator('.modal .usx summary').click(); await W(300);
		md = await txt('.modal .usx');
		ok('按服务器地址认公司（IPv4、IPv6 都认）：Telegram 2 个地址、谷歌、苹果；认不出的原样列在后面' + T, /Telegram 2 个地址\s*20 分钟 · 7\.0 MB/.test(md) && /谷歌和 YouTube 1 个地址/.test(md) && /苹果 1 个地址/.test(md) && /2408:8000::1/.test(md) && !/149\.154/.test(md) && md.indexOf('2408:8000::1') > md.indexOf('苹果'), md);
		const o3 = await overlap(page, '.modal .usx *');
		ok('地址那一块不超出' + T, !o3, o3);
		if (w === 320) await page.locator('.modal .usx').screenshot({ path: path.join(SHOT, `usage-ips-${w}.png`) });
		const o2 = await overlap(page, '.modal *');
		ok('一台的弹窗不超出' + T, !o2, o2);
		await page.screenshot({ path: path.join(SHOT, `usage-site-${w}${dark ? '-dark' : ''}.png`) });
		await page.locator('.modal [data-v="close"]').first().click(); await W(400);
		// 5. 装了应用过滤（OAF 7）：App 时间用它的
		S.d.oaf = 'fwx'; S.apps = [{ id: 1, name: '抖音', t: 3000 }, { id: 2, name: '微信', t: 1200 }, { id: 3, name: 'tele gram', t: 600 }];
		await goU();
		ok('装了新版应用过滤：不再显示扩展插件' + T, (await page.locator('[data-usoaf]').count()) === 0);
		await page.click(`[data-usdev="${PH}"]`); await W(900);
		md = await txt('.modal [data-usp="app"]');
		ok('装了应用过滤：它认得的 App 时间用它记的（抖音 50 分钟，流量照网址对上的；微信没对上网址的不写流量）' + T, /抖音\s*50 分钟 · 350 MB/.test(md) && /微信\s*20 分钟/.test(md) && !/微信\s*20 分钟 ·/.test(md), md);
		// 12/01 用户「App 怎么只有外网的」：应用过滤不认得的，网址表、服务器地址认出来的照样列出来
		ok('应用过滤不认得的：网址认出来的微博、哔哩哔哩照样列出来' + T, /微博\s*25 分钟 · 10\.0 MB/.test(md) && /哔哩哔哩\s*8 分钟 · 90\.0 MB/.test(md), md);
		ok('应用过滤认得的（名字空格大小写不同也算）：用它的时间，按服务器地址认的不再加' + T, /tele gram\s*10 分钟/.test(md) && !/Telegram/.test(md) && (await page.locator('.modal [data-usp="app"] .ofu').count()) === 5, md);
		await page.locator('.modal [data-v="close"]').first().click(); await W(400);
		// 应用过滤记的时间比设备在线时间长（它从 0 点算）：不超过在线时间
		S.apps = [{ id: 1, name: '抖音', t: 7200 }];
		await goU(); await page.click(`[data-usdev="${PH}"]`); await W(900);
		md = await txt('.modal [data-usp="app"]');
		ok('App 时间不比设备在线时间长（抖音应用过滤记 2 小时，在线 1 小时 4 分钟）' + T, /抖音\s*1 小时 4 分钟 · 350 MB/.test(md) && !/2 小时/.test(md), md);
		ok('应用过滤不认得时，按服务器地址认的照样加进来（Telegram）' + T, /Telegram\s*20 分钟 · 7\.0 MB/.test(md), md);
		await page.locator('.modal [data-v="close"]').first().click(); await W(400);
		// 6. 硬件加速、记不了网站
		S.d.hw = true; S.d.dns = false; S.d.why = 'Nikki 接管了 DNS，dnsmasq 看不到查询';
		await goU();
		b = await txt('#usBody');
		ok('开着硬件加速：提示流量数不全' + T, /已开启硬件加速 流量和时长可能偏少/.test(b));
		ok('记不了网站：写原因（装了应用过滤不说 App 认不全）' + T, /Nikki 接管了 DNS，dnsmasq 看不到查询 无法记录网站/.test(b) && !/App 不完整/.test(b), b);
		await page.screenshot({ path: path.join(SHOT, `usage-notes-${w}${dark ? '-dark' : ''}.png`) });
		// 6b. 第 38 项：从 AdGuard Home 读的写清楚多久更新；原因自己写全了的不再接「无法记录网站」
		Object.assign(S.d, { hw: false, dns: true, why: null, note: '网站记录来自 AdGuard Home\n每 1000 次查询更新一次' }); await goU(); b = await txt('#usBody');
		ok('从 AdGuard Home 读：两行说明，不说记不了' + T, /网站记录来自 AdGuard Home\s*每 1000 次查询更新一次/.test(b) && !/无法/.test(b) && (await page.locator('#usBody .notice br').count()) === 1, b);
		ok('说明不超出卡片' + T, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
		await page.screenshot({ path: path.join(SHOT, `usage-agh-${w}${dark ? '-dark' : ''}.png`) });
		for (const y of ['AdGuard Home 已开启匿名客户端 IP 无法识别设备', '无法读取 OpenClash 的连接日志 稍后自动重试']) { Object.assign(S.d, { dns: false, why: y, note: null }); await goU(); b = await txt('#usBody'); ok('原因照原样写：' + y + T, b.includes(y) && !/无法记录网站/.test(b), b); }
		await page.screenshot({ path: path.join(SHOT, `usage-clash-${w}${dark ? '-dark' : ''}.png`) });
		Object.assign(S.d, { hw: true, dns: false, why: 'Nikki 接管了 DNS，dnsmasq 看不到查询' }); await goU();
		// 7. 关掉
		await page.click('[data-usoff]'); await W(400);
		ok('关掉前确认：今天的记录会删掉' + T, /关闭上网统计/.test(await txt('.modal:last-of-type')) && /今天的记录会删除/.test(await txt('.modal:last-of-type')));
		await page.locator('.modal').last().locator('button:has-text("关闭")').click(); await W(1500);
		ok('关掉后回到「没打开」' + T, S.calls.some((c) => c.m === 'usage_set' && c.p.on === false) && /未开启/.test(await txt('#usBody')));
		// 8. 没打开、记不了网站、识别软件正在进行
		S.d.oaf = null; S.d.busy = true;
		await goU();
		b = await txt('#usBody');
		ok('没打开时就告诉他记不了网站和原因，App 也认不全' + T, /Nikki 接管了 DNS，dnsmasq 看不到查询 无法记录网站 识别的 App 不完整 流量正常统计/.test(b), b);
		ok('识别软件正在进行：写出来，打开按钮不能点' + T, /识别软件正在进行/.test(b) && !(await page.locator('[data-uson]').isEnabled()));
		await page.screenshot({ path: path.join(SHOT, `usage-offwarn-${w}${dark ? '-dark' : ''}.png`) });
		await ctx.close();
	}
	// 9. 家人
	for (const [perms, see] of [[['msg'], false], [['msg', 'usage'], true]]) {
		S.calls = []; S.role = 'sub'; S.perms = perms; S.d = { on: true, dns: true, why: null, oaf: null, hw: false, at: 1, day: '2026-11-30' };
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误（家人）：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		await page.goto('http://localhost:8209/panel/'); await W(1600);
		await page.click('#menuBtn'); await W(500);
		const has = await page.locator('#sidenav [data-p="usage"]').isVisible().catch(() => false);
		if (!see) ok('家人没有「上网统计」权限：菜单里没有这一页', !has);
		else {
			ok('家人有「上网统计」权限：菜单里有', has);
			await page.click('#sidenav [data-p="usage"]'); await W(1300);
			const b = (await page.textContent('#usBody')).replace(/\s+/g, ' ');
			ok('家人：看得到设备，没有打开 / 关掉 / 扩展插件', (await page.locator('[data-usdev]').count()) === 3 && (await page.locator('[data-usoff], [data-uson], [data-usoaf]').count()) === 0, b.slice(0, 200));
			S.d.on = false;
			await page.click("#statusPill"); await W(1300);
			ok('家人：主账号还没打开时只写一句', /主账号未开启上网统计/.test(await page.textContent('#usBody')) && (await page.locator('[data-uson]').count()) === 0);
		}
		await ctx.close();
	}
	await browser.close(); server.close();
	const pass = results.filter((x) => x[1]).length;
	for (const [n, c, note] of results) console.log((c ? '✅ ' : '❌ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 300)));
	if (problems.length) { console.log('\n问题：'); [...new Set(problems)].forEach((p) => console.log(' - ' + p)); }
	console.log(`\n通过 ${pass}/${results.length}`);
	process.exit(pass === results.length && !problems.some((p) => p.startsWith('页面错误')) ? 0 : 1);
})();
