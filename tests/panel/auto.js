// 断线记录页 + 断线原因提示 专项测试
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { respond, WD, cloudStatus, AUTO } = require('./mock');

const ROOT = (process.env.PANEL_WWW || path.join(__dirname, '..', '..', 'src', 'www'));
const OUT = path.join(__dirname, 'shots');
const results = [], problems = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };

async function open(browser, opt = {}) {
	const ctx = await browser.newContext({ viewport: opt.vp || { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: opt.mobile ?? !opt.vp, hasTouch: opt.mobile ?? !opt.vp, colorScheme: opt.dark ? 'dark' : 'light' });
	if (opt.storage) await ctx.addInitScript((st) => { for (const [k, v] of Object.entries(st)) localStorage.setItem(k, v); if (st.rp_page) sessionStorage.setItem('rp_page', st.rp_page); /* 面板默认打开首页；测试里模拟「同一个标签页里刷新，停在原来那页」 */ }, opt.storage);
	const page = await ctx.newPage();
	const calls = [];
	page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
	page.on('console', (m) => { if (m.type() === 'error' && !/serviceWorker|sw\.js|Failed to load resource/.test(m.text())) problems.push('控制台：' + m.text()); });
	const ctl = { mode: opt.mode || 'ok', cloud: opt.cloud, tablet: opt.tablet };
	await page.route('http://panel.test/**', async (route) => {
		const u = new URL(route.request().url());
		if (u.pathname === '/cloud/s') {
			calls.push('cloud');
			const body = JSON.parse(route.request().postData() || '{}');
			if (ctl.cloud === 'down') return route.abort('connectionrefused');
			if (body.token !== 'testtoken1234567890') return route.fulfill({ status: 403, body: '{"error":"bad token"}' });
			if (body.clear) ctl.cloudCleared = true;
			const st = cloudStatus(ctl.cloud || 'ok', ctl.tablet !== false);
			if (ctl.cloudCleared) st.events = [];
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(st) });
		}
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const body = JSON.parse(route.request().postData() || '{}');
			calls.push(body.method);
			if (ctl.mode === '530') return route.fulfill({ status: 530, contentType: 'text/html', body: 'error code: 1033' });
			if (ctl.mode === '502') return route.fulfill({ status: 502, contentType: 'text/html', body: 'Bad gateway' });
			if (ctl.mode === 'down') return route.abort('connectionrefused');
			await new Promise((r) => setTimeout(r, 30));
			let res; try { res = { result: respond(body.method, body.params || {}) }; } catch (e) { res = { error: { code: e.code || -32000, message: e.message, data: e.data } }; }
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: body.id, ...res }) });
		}
		let f = path.join(ROOT, u.pathname);
		if (f.endsWith('/')) f += 'index.html';
		if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
		return route.fulfill({ status: 200, contentType: f.endsWith('.html') ? 'text/html' : 'text/javascript', body: fs.readFileSync(f) });
	});
	await page.addInitScript((all) => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_aic1', '1'); if (all) sessionStorage.setItem('rp_auopen', JSON.stringify(['tunrestart', 'panelrestart', 'cacheclean', 'memguard', 'autosw', 'tunbypass', 'tunroute', 'rlpx', 'route', 'daily', 'weekly', 'newdev', 'cloudbackup', 'loginalert', 'autoban', 'ipchange', 'health', 'diskfull'])); }, opt.openAll !== false);
	return { page, ctx, calls, ctl };
}
const txt = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent || '', sel);
const goWd = async (page) => { await page.click('#menuBtn'); await page.waitForTimeout(400); await page.click('#sidenav [data-p="auto"]'); await page.waitForTimeout(900); };
const loadAgain = async (page) => { await page.reload(); await page.waitForTimeout(1200); await goWd(page); };
const goWdReal = async (page) => { await page.click('#menuBtn'); await page.waitForTimeout(400); await page.click('#sidenav [data-p="wd"]'); await page.waitForTimeout(900); };
const st = (page) => page.evaluate(() => ({ pill: (document.querySelector('#auSt .austhd b')?.textContent || '').replace('自动处理已开启 ', '').replace(/^(\d+) \/ \1 项$/, '全部开启').replace(/^0 \/ \d+ 项$/, '全部关闭').replace(/^(\d+ \/ \d+ 项)$/, '已开启 $1'), rows: [...document.querySelectorAll('#auCard [data-au]')].map((l) => l.dataset.au + ':' + l.querySelector('.aurh input').checked), txt: document.querySelector('#auCard')?.textContent || '' }));
(async () => {
	const ALL = ['tunrestart', 'panelrestart', 'cacheclean', 'memguard', 'autosw', 'tunbypass', 'route', 'daily', 'weekly', 'subfail', 'newdev', 'cloudbackup', 'loginalert', 'autoban', 'ipchange', 'health', 'diskfull'];
	// 先滚到屏幕中间再点：贴着屏幕底部时开关的一半在底部快捷栏下面（真机手指点得到，这里的自动点击会偶尔落空）
	const flip = async (page, k) => { const l = page.locator(`#auCard [data-au="${k}"] .aurh > .sw`); await l.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(150); await l.click(); await page.waitForTimeout(600); };
	const browser = await chromium.launch();
	let { page, ctx } = await open(browser);
	await page.goto('http://panel.test/panel/'); await page.waitForTimeout(1200);
	await goWd(page);
	let s = await st(page);
	ok('装了代理插件 每周报告的说明写节点', /推送上周的断线次数、节点、流量最多的设备和新设备/.test(s.txt), s.txt.slice(0, 300));
	ok('自动任务页：所有自动任务都有开关（17 项），默认只有「公网 IP 变化提醒」关着', s.rows.map((r) => r.split(':')[0]).join() === ALL.join() && s.rows.every((r) => r.endsWith(r.startsWith('ipchange') ? ':false' : ':true')) && s.pill === '已开启 16 / 17 项', JSON.stringify(s));
	ok('分成五组，每组一张卡片：异常自动修复、网络、提醒和备份、安全、状态提醒', await page.evaluate(() => [...document.querySelectorAll('#auCard .augh')].map((x) => x.textContent).join()) === '异常自动修复,网络,提醒和备份,安全,状态提醒' && await page.evaluate(() => document.querySelectorAll('#auCard section.card').length) === 5);
	ok('侧边栏「特色功能」（以前叫自动任务）用的是画好的图标（跟其他项一样）', await page.evaluate(() => !!document.querySelector('#sidenav [data-p="auto"] .nic svg')));
	ok('每一项都写清楚关掉以后会怎样', /关闭后仅记录/.test(s.txt) && /关闭后保持当前线路/.test(s.txt) && /自动检查/.test(s.txt) && /备份到云端 保留最近 10 份/.test(s.txt) && /可在「设备」页查看/.test(s.txt));
	await page.locator('#auCard').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, 'auto.png') });
	ok('自动任务是侧边栏里单独的一页，标题「特色功能」', /特色功能/.test(await txt(page, '#pageTitle')) && await page.isVisible('#p-auto #auCard'));
	// 6.0 第 70 项：改名「特色功能」，特色功能的入口也在这一页；搜旧名也找得到；老用户第一次进来说一声
	ok('[第 70 项] 特色功能页：列出 Wi-Fi、访客 Wi-Fi、上网计划、不走代理、流量统计、云端备份这些入口', /Wi-Fi/.test(await txt(page, '#auGo')) && /访客 Wi-Fi/.test(await txt(page, '#auGo')) && /上网计划/.test(await txt(page, '#auGo')) && /流量统计/.test(await txt(page, '#auGo')), await txt(page, '#auGo'));
	ok('改名提示去掉了（用户 12/07）', !/改名叫/.test(await txt(page, '#p-auto')));
	await page.fill('#sideQ', '自动任务').catch(() => {}); await page.waitForTimeout(300);
	ok('[第 70 项] 搜旧名「自动任务」也找得到', (await page.locator('#sidenav [data-p="auto"]').count()) >= 1 && /特色功能/.test(await page.locator('#sidenav').textContent()));
	await page.fill('#sideQ', '').catch(() => {});
	await page.locator('#auGo [data-augo="traf"]').click(); await page.waitForTimeout(800);
	ok('[第 70 项] 点入口去那一页', /流量统计/.test(await txt(page, '#pageTitle')));
	await page.goBack().catch(() => {}); await page.waitForTimeout(800);
	await flip(page, 'memguard'); s = await st(page);
	ok('关掉「内存不足时自动重启 OpenClash」：路由器那边关了，显示「已开启 15 / 17 项」', AUTO.memguard === false && s.pill === '已开启 15 / 17 项', JSON.stringify(s));
	ok('关掉后有提示', await page.evaluate(() => /已关闭 内存不足时自动重启 OpenClash/.test(document.body.textContent)));
	for (const k of ['tunrestart', 'panelrestart', 'cacheclean', 'route', 'daily', 'weekly', 'subfail', 'newdev', 'cloudbackup', 'loginalert', 'autoban', 'health', 'diskfull']) { await flip(page, k); }
	await flip(page, 'autosw'); await flip(page, 'tunbypass'); s = await st(page);
	ok('每一项都能关：隧道重启、面板重启、清缓存、线路自动选择、每日体检、每周报告、新设备提醒、云端备份、节点自动切换、隧道直连、登录提醒、自动拉黑、温度负载、存储', Object.values(AUTO.on).every((v) => v === false) && AUTO.autosw === false && AUTO.tb.on === false && s.pill === '全部关闭', JSON.stringify([AUTO.on, s.pill]));
	for (const k of ALL) if (k !== 'ipchange') await flip(page, k);
	await flip(page, 'ipchange');
	s = await st(page);
	ok('全部打开（包括默认关的「公网 IP 变化提醒」）', Object.values(AUTO.on).every(Boolean) && AUTO.autosw && AUTO.memguard && AUTO.tb.on && s.pill === '全部开启', JSON.stringify(s));
	AUTO.failSet = true;
	await flip(page, 'tunbypass'); await page.waitForTimeout(300); s = await st(page);
	ok('设置失败 开关退回原样，提示失败原因', s.rows.includes('tunbypass:true') && await page.evaluate(() => /设置失败/.test(document.body.textContent)), JSON.stringify(s));
	AUTO.failSet = false;
	// 自动拉黑：已封禁的地址列在下面，能解封（先确认）
	AUTO.ban.ips = { '198.51.100.7': { until: Math.floor(Date.now() / 1000) + 3000, at: Math.floor(Date.now() / 1000) - 600, n: 5 }, '203.0.113.9': { until: Math.floor(Date.now() / 1000) + 600, at: Math.floor(Date.now() / 1000) - 100, n: 5, noblock: true } };
	await loadAgain(page);
	ok('[拉黑] 已封禁的地址列在「自动拉黑」下面，写着封到什么时候', /198\.51\.100\.7/.test(await txt(page, '#auCard .banlist')) && /封禁至/.test(await txt(page, '#auCard .banlist')) && /个未封禁/.test(await txt(page, '#auCard .banlist')));
	await page.setViewportSize({ width: 320, height: 700 }); await page.waitForTimeout(300);
	await page.locator('#auCard .banlist').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, 'auto-ban-320.png') });
	ok('[拉黑] 320 宽的手机：列表不横向滚动、解封按钮在屏幕里', await page.evaluate(() => document.documentElement.scrollWidth <= 320 && [...document.querySelectorAll('[data-unban]')].every((b) => b.getBoundingClientRect().right <= 320)));
	await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
	await page.click('[data-unban="198.51.100.7"]'); await page.waitForTimeout(400);
	ok('[拉黑] 解封前确认，说明后果', /这个地址可立即重新连接路由器的后台和 SSH/.test(await txt(page, '.modal')));
	await page.locator('.modal').last().locator('button:has-text("解封")').click(); await page.waitForTimeout(1200);
	ok('[拉黑] 确认后解封，列表里没了', AUTO.unbans.includes('198.51.100.7') && !/198\.51\.100\.7/.test(await txt(page, '#auCard')));
	AUTO.ban = { tool: null, ips: {} };
	await loadAgain(page);
	ok('[拉黑] 防火墙没法封的路由器：开关下面写明只推送提醒', /路由器的防火墙不支持自动封禁（没有/.test(await txt(page, '#auCard [data-au="autoban"]')));
	AUTO.ban = { tool: 'nft', ips: {} };
	await goWdReal(page);
	ok('断线记录页：有一行「特色功能」入口，点了跳过去', await page.isVisible('#wdBody [data-goauto]'));
	await page.click('#wdBody [data-goauto]'); await page.waitForTimeout(900);
	ok('点入口：打开特色功能页', /特色功能/.test(await txt(page, '#pageTitle')) && await page.isVisible('#auCard [data-au="daily"]'));
	await ctx.close();
	// 打开了，但有的插件未生效：开关是开着的，下面提示
	AUTO.tb = { on: false, want: true, auto: false, at: 0, status: '未生效' };
	({ page, ctx } = await open(browser));
	await page.goto('http://panel.test/panel/'); await page.waitForTimeout(1200); await goWd(page);
	s = await st(page);
	ok('打开了直连、有的插件未生效：开关显示开着，下面写着未生效的原因', s.rows.includes('tunbypass:true') && /部分代理插件几分钟后自动生效/.test(s.txt), JSON.stringify(s));
	await ctx.close();
	// 6.0 第 44 项：用的是 Nikki，打开了未生效：给「现在重启 Nikki」，先确认
	AUTO.px = 'Nikki';
	({ page, ctx } = await open(browser));
	await page.goto('http://panel.test/panel/'); await page.waitForTimeout(1200); await goWd(page);
	s = await st(page);
	ok('Nikki 未生效：写「Nikki 重启后生效」，给「现在重启 Nikki」', /Nikki 重启后生效/.test(s.txt) && (await page.locator('#auCard [data-nkrs]').count()) === 1, JSON.stringify(s).slice(0, 200));
	page.__calls = [];
	await page.route('**/cgi-bin/mcp/**', async (route) => { const b = JSON.parse(route.request().postData() || '{}'); if (/px_ctl/.test(b.method)) { page.__calls.push(b.params); return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: b.id, result: { ok: true } }) }); } return route.fallback(); });
	await page.click('#auCard [data-nkrs]'); await page.waitForTimeout(400);
	ok('点了先确认：断网多久', /重启 Nikki/.test(await txt(page, '.modal')) && /断网 10–30 秒/.test(await txt(page, '.modal')));
	await page.locator('.modal').last().locator('[data-v="true"]').click(); await page.waitForTimeout(800);
	ok('确认后才重启 Nikki', page.__calls.some((p) => p.id === 'nikki' && p.op === 'restart') && /正在重启 Nikki/.test(await txt(page, '#toast')), JSON.stringify(page.__calls));
	await ctx.close();
	delete AUTO.px;
	// 直连被自动关掉
	AUTO.tb = { on: false, auto: true, at: Math.floor(Date.now() / 1000) - 3600, status: '已关闭 自动：直连连不上' };
	({ page, ctx } = await open(browser));
	await page.goto('http://panel.test/panel/'); await page.waitForTimeout(1200); await goWd(page);
	s = await st(page);
	ok('直连连不上被自动关掉：写明已改回走代理、一天后再试', /已自动改走代理/.test(s.txt) && /一天后/.test(s.txt) && s.rows.includes('tunbypass:false'), JSON.stringify(s));
	await ctx.close();
	// 6.0 第 42、43 项：用的是 PassWall（没有切换节点的接口）
	AUTO.autosw_save = AUTO.autosw; AUTO.autosw = null; AUTO.autosw_why = 'PassWall 没有切换节点的接口 请在原版页面中开启自带的自动切换'; AUTO.route_save = AUTO.route; AUTO.route = false; AUTO.route_why = 'PassWall 不支持 切换线路需要 OpenClash 的规则集（不重启 不断网）';
	({ page, ctx } = await open(browser));
	await page.goto('http://panel.test/panel/'); await page.waitForTimeout(1200); await goWd(page);
	s = await st(page);
	ok('别的代理插件 「节点自动切换」「面板线路自动选择」写明为什么用不了，不能开关，不算进开了几项', /PassWall 没有切换节点的接口/.test(s.txt) && /PassWall 不支持/.test(s.txt) && (await page.locator('#auCard .auna').count()) === 2 && (await page.locator('#auCard .auna input').count()) === 0 && !/\/ 1[6-9] 项/.test(s.pill), JSON.stringify(s).slice(0, 300));
	await ctx.close();
	AUTO.autosw = AUTO.autosw_save; AUTO.route = AUTO.route_save; delete AUTO.autosw_why; delete AUTO.route_why;
	// 未安装代理插件、没开云端
	AUTO.oc = false; AUTO.cloud = false; AUTO.tb = { on: true, auto: false, at: 0, status: '已开启' };
	({ page, ctx } = await open(browser, { dark: true }));
	await page.goto('http://panel.test/panel/'); await page.waitForTimeout(1200); await goWd(page);
	s = await st(page);
	await page.locator('#auCard').scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, 'auto_dark.png') });
	ok('未安装代理插件 每周报告的说明不提节点（用户 11/29）', /推送上周的断线次数、流量最多的设备和新设备/.test(s.txt) && !/推送上周的断线次数、节点、流量最多的设备和新设备/.test(s.txt), s.txt.slice(0, 300));
	ok('未安装代理插件、没开云端：只显示用得上的（隧道重启、面板重启、清缓存、每日体检、每周报告、新设备提醒、安全和状态提醒）', s.rows.map((r) => r.split(':')[0]).join() === 'tunrestart,panelrestart,cacheclean,daily,weekly,newdev,loginalert,autoban,ipchange,health,diskfull' && /未安装代理插件/.test(s.txt), JSON.stringify(s));
	await ctx.close();
	// 12/05 隧道自动选择线路：装了 OpenClash、有隧道才有这一项；说明末尾写现在走哪条、连在哪；关掉发 tunroute:false。四种屏幕截图看
	Object.assign(AUTO, { oc: true, px: 'OpenClash', tr: { on: true, via: 'proxy', edges: ['香港'], d: 177, p: 55, grp: 'Final', manual: false, cool: null } });
	AUTO.on.tunroute = true;
	for (const [w, h, dark, tag] of [[320, 640, true, '320 深色'], [390, 844, false, '390'], [430, 932, false, '430'], [1280, 800, false, '电脑']]) {
		let c2;
		({ page, ctx, calls: c2 } = await open(browser, { vp: { width: w, height: h }, mobile: w < 800, dark }));
		await page.goto('http://panel.test/panel/?p=auto'); await page.waitForTimeout(1500);
		const it = page.locator('#auCard [data-au="tunroute"]');
		const t = (await it.count()) ? await it.textContent() : '';
		ok(`［${tag}］隧道自动选择线路：在「网络」里，默认开，标题后面写「走代理 · 香港」`, /隧道自动选择线路/.test(t) && (await it.locator('.aust2').textContent()).replace(/\s/g, ' ') === '走代理 · 香港' && await it.locator('.aurh input').isChecked(), t);
		ok(`［${tag}］隧道自动选择线路：不横向滚动、开关不被挤出去`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && await it.evaluate((e) => { const s = e.querySelector('.aurh > .sw').getBoundingClientRect(), r = e.getBoundingClientRect(); return s.right <= r.right + 1 && s.width > 20; }));
		await it.evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300);
		await page.screenshot({ path: path.join(OUT, `tunroute-auto-${w}${dark ? '-dark' : ''}.png`) });
		if (w === 390) {
			await it.locator('.aurh > .sw').click(); await page.waitForTimeout(900);
			ok('关掉隧道自动选择线路：发 tunroute:false，提示已关闭', AUTO.on.tunroute === false && /已关闭 隧道自动选择线路/.test(await txt(page, '#toast')), await txt(page, '#toast'));
			AUTO.on.tunroute = true;
		}
		await ctx.close();
	}
	// 12/06 stray：标题后面写「正在重连」
	AUTO.tr = { on: true, via: 'proxy', edges: ['洛杉矶'], manual: false, stray: true };
	({ page, ctx } = await open(browser, { vp: { width: 390, height: 844 }, mobile: true }));
	await page.goto('http://panel.test/panel/?p=auto'); await page.waitForTimeout(1500);
	{ const st = page.locator('#auCard [data-au="tunroute"] .aust2'); ok('隧道自动选择线路：隧道不在 OpenClash 里时标题后面写「正在重连」', (await st.count()) && (await st.textContent()) === '正在重连', await st.count() ? await st.textContent() : '');
	  await page.locator('#auCard [data-au="tunroute"]').evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.waitForTimeout(300); await page.screenshot({ path: path.join(OUT, 'tunroute-auto-stray-390.png') }); }
	await ctx.close();
	AUTO.tr = null;
	({ page, ctx } = await open(browser));
	await page.goto('http://panel.test/panel/?p=auto'); await page.waitForTimeout(1500);
	ok('没有隧道或没装 OpenClash（tr 是 null）：不显示这一项', (await page.locator('#auCard [data-au="tunroute"]').count()) === 0);
	await ctx.close();
	// ---------- 12/07 用户选 A「一页看完」：默认收起、点一行展开、状态卡片（要处理的、最近 3 件事、全部记录）、入口只写名字 ----------
	{
		const n = Math.floor(Date.now() / 1000);
		WD.base = n;
		WD.extra = [{ t: n - 1200, lvl: 'warn', kind: 'node', msg: '节点自动切换：香港 01 → 香港 03', detail: '', from: 0, to: 0 },
			{ t: n - 1300, lvl: 'warn', kind: 'mem', msg: '内存只剩 20MB（清理缓存后还是不够） 已自动重启 OpenClash 释放内存（测试模式，没有真的重启）', detail: '', from: 0, to: 0 },
			{ t: n - 86400 - 3600, lvl: 'warn', kind: 'ban', msg: '已自动封禁 45.83.*.*', detail: '这个外网地址 10 分钟内后台或 SSH 密码错了 5 次，封 1 小时（到期自动解开）', from: 0, to: 0 },
			{ t: n - 2 * 86400, lvl: 'warn', kind: 'mem', msg: '内存只剩 38MB（清理缓存后还是不够） 已自动重启 OpenClash 释放内存，会断网十几秒', detail: '', from: 0, to: 0 }];
		({ page, ctx } = await open(browser, { openAll: false }));
		await page.goto('http://panel.test/panel/'); await page.waitForTimeout(1200); await goWd(page);
		ok('[A] 默认都收起来：只有名字和开关，说明不显示', (await page.locator('#auCard .aux').count()) === 0 && !/关闭后仅记录/.test(await txt(page, '#auCard')));
		const ev = await page.evaluate(() => [...document.querySelectorAll('#auSt .auev')].map((e) => e.querySelector('b').textContent + '|' + e.querySelector('.auevt>span').textContent));
		ok('[A] 状态卡片：最近 3 件事，每条「做了什么」+「为什么」，测试模式的不算', ev.length === 3 && ev[0] === '已重启隧道|无法连接 Cloudflare' && ev[1] === '切换到「香港 03」|「香港 01」无法连接' && ev.some((x) => x === '已重启隧道|无法连接 Cloudflare') && ev.some((x) => x === '已封禁 45.83.*.*|密码错误 5 次 · 封禁 1 小时') && !ev.some((x) => /20 MB/.test(x)), JSON.stringify(ev));
		ok('[A] 状态卡片：最近 7 天处理次数', /最近 7 天处理了 4 次/.test(await txt(page, '#auSt')), await txt(page, '#auSt'));
		ok('[A] 入口只写名字（不多读接口）', await page.evaluate(() => [...document.querySelectorAll('#auGo .aut')].every((b) => b.textContent.trim() === b.querySelector('b').textContent) && document.querySelectorAll('#auGo .aut').length >= 8));
		await page.click('#auSt [data-augo="wd"]'); await page.waitForTimeout(900);
		ok('[A] 「全部记录」进断线记录', /断线记录/.test(await txt(page, '#pageTitle')));
		await page.goBack(); await page.waitForTimeout(900);
		await page.locator('[data-auex="daily"]').evaluate((e) => e.scrollIntoView({ block: 'center' })); await page.click('[data-auex="daily"]'); await page.waitForTimeout(700);
		ok('[A] 点一行：就地展开说明', (await page.locator('#auCard [data-k="x-daily"]').count()) === 1 && /自动检查/.test(await txt(page, '#auCard [data-k="x-daily"]')) && (await page.getAttribute('[data-auex="daily"]', 'aria-expanded')) === 'true');
		await page.click('[data-auex="daily"]'); await page.waitForTimeout(700);
		ok('[A] 再点一下收起来', (await page.locator('#auCard [data-k="x-daily"]').count()) === 0);
		// 要处理的放状态卡片最上面：面板线路未生效（点了展开那一行，有跳转按钮）
		AUTO.route_ready = false;
		await loadAgain(page);
		const wr = page.locator('#auSt [data-aufix="route"]');
		ok('[A] 要处理的放状态卡片最上面：面板线路自动选择 · 未生效', (await wr.count()) === 1 && /面板线路自动选择/.test(await wr.textContent()) && /未生效/.test(await wr.textContent()) && await page.evaluate(() => { const w = document.querySelector('#auSt .auwr'), e = document.querySelector('#auSt .auev'); return !e || (w.compareDocumentPosition(e) & 4) > 0; }));
		ok('[A] 有要处理的：状态图标不是绿色的勾', !(await page.locator('#auSt .austic.ok').count()));
		await wr.click(); await page.waitForTimeout(1200);
		ok('[A] 点要处理的：展开那一行，未生效时有跳转按钮', (await page.locator('#auCard [data-k="x-route"] [data-augo="black"]').count()) === 1 && /未生效 「不走代理」页未启用/.test(await txt(page, '#auCard [data-k="x-route"]')));
		{ const g = await page.evaluate(() => { const n = document.querySelector('#auCard [data-k="x-route"] .notice'), b = n.nextElementSibling; return b.getBoundingClientRect().top - n.getBoundingClientRect().bottom; }); ok('[A] 黄条和下面的按钮之间留了间距（12/07 用户截图）', g >= 8, String(g)); }
		await page.click('#auCard [data-k="x-route"] [data-augo="black"]'); await page.waitForTimeout(900);
		ok('[A] 跳转按钮去「不走代理」页，左上角是返回', /不走代理/.test(await txt(page, '#pageTitle')) && await page.evaluate(() => document.getElementById('tbl').classList.contains('sub')));
		delete AUTO.route_ready;
		// 节点页「节点自动切换」那一行点进来：展开那一行
		await page.click('#backBtn'); await page.waitForTimeout(900);
		await page.evaluate(() => sessionStorage.removeItem('rp_auopen'));
		await page.click('#menuBtn'); await page.waitForTimeout(400); await page.click('#sidenav [data-p="proxy"]'); await page.waitForTimeout(1200);
		await page.click('#aswSum'); await page.waitForTimeout(1500);
		ok('[A] 节点页点「节点自动切换」：进特色功能，展开那一行', /特色功能/.test(await txt(page, '#pageTitle')) && (await page.locator('#auCard [data-k="x-autosw"]').count()) === 1);
		await ctx.close();
		WD.extra = [];
	}
	/* 6.7 订阅更新提醒：推送里点「重新更新」先确认再更新；那一行截图 */
	Object.assign(AUTO, { oc: true, px: 'OpenClash' });
	for (const [w, h, dark, tag] of [[320, 640, true, '320 深色'], [390, 844, false, '390'], [1280, 800, false, '电脑']]) {
		({ page, ctx } = await open(browser, { vp: { width: w, height: h }, mobile: w < 800, dark })); await page.goto('http://panel.test/panel/?p=subs&ask=subup'); await page.waitForTimeout(3200);
		const t = await page.evaluate(() => { const m = [...document.querySelectorAll('.modal')].pop(); return m ? m.textContent : ''; }); ok('推送里点「重新更新」：先确认，写会断网多久［' + tag + '］', /更新全部订阅/.test(t) && /断网 10–30 秒/.test(t), t.slice(0, 200)); await page.screenshot({ path: path.join(OUT, `subup_${w}.png`) });
		await page.evaluate(() => { sessionStorage.setItem('rp_auopen', JSON.stringify(['subfail'])); }); await page.goto('http://panel.test/panel/?p=auto'); await page.waitForTimeout(2200); const r = page.locator('#auCard [data-au="subfail"]'); await r.scrollIntoViewIfNeeded(); await page.waitForTimeout(300); const g = await r.evaluate((e) => [e.textContent, e.scrollWidth <= e.clientWidth + 1]); ok('「订阅更新提醒」那一行放得下［' + tag + '］', /订阅更新提醒/.test(g[0]) && g[1], g); await page.screenshot({ path: path.join(OUT, `subfail_${w}.png`) }); await ctx.close();
	}
	await browser.close();
	for (const [n, c, note] of results) console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '（' + note + '）'));
	if (problems.length) console.log('问题：\n' + [...new Set(problems)].join('\n'));
	console.log(`通过 ${results.filter((r) => r[1]).length}/${results.length}`);
})();
