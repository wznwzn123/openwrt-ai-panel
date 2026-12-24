// 网络检测（出口 IP / 网站访问 / 流媒体·AI 解锁）
// 6.2 第 2 项（用户 12/03）：几台手机共用路由器上的一份结果。面板发一个 netcheck，马上拿到上次的结果和测了多久；
// 路由器在后台测（这里的模拟服务器照路由器的规矩：到点或「重新检测」才起一份、测的时候再来的只等它），面板每 2.5 秒问一次，好了换上新的
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const { respond, PXM } = require('./mock');

const ROOT = (process.env.PANEL_WWW || path.join(__dirname, '..', '..', 'src', 'www'));
const OUT = path.join(__dirname, 'shots');
const calls = [], problems = [], results = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };
const TTL = { ip: 60e3, site: 60e3, unl: 300e3 };
// 模拟路由器：每样一份缓存 { res, at, tried, err } 和正在测的 { done }；runs 记后台真正测了几次
const R = { c: {}, run: {}, runs: { ip: 0, site: 0, unl: 0 }, dur: 1200, none: false, timeoutNext: null, siteMs: 45 };
const resOf = (k, p) => { const r = respond(k === 'ip' ? 'myip' : k === 'site' ? 'site_check' : 'unlock', k === 'unl' ? { services: p.services } : {}); if (k === 'site') r.sites[0].ms = R.siteMs; return r; };
function netcheck(p) {
	const now = Date.now(), out = {};
	for (const k of p.jobs || []) {
		if (k === 'unl' && R.none) { out.unl = { none: true }; continue; }
		const run = R.run[k];
		if (run && now >= run.done) { // 后台测完
			delete R.run[k];
			if (R.timeoutNext === k) { R.c[k] = { ...(R.c[k] || {}), err: 'timeout', tried: now }; R.timeoutNext = null; }
			else R.c[k] = { res: resOf(k, p), at: now, tried: now, err: null };
		}
		const c = R.c[k], fresh = c && now - c.tried < TTL[k];
		if (!R.run[k] && (p.force || !fresh)) { R.run[k] = { done: now + R.dur }; R.runs[k]++; }
		out[k] = { res: c?.res ?? null, age: c?.at ? Math.round((now - c.at) / 1000) : null, run: !!R.run[k], err: c?.err ?? null };
	}
	return out;
}

(async () => {
	const browser = await chromium.launch();
	const dark = process.argv.includes('--dark');
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
	const page = await ctx.newPage();
	const watch = (pg) => { pg.on('pageerror', (e) => problems.push('页面错误：' + e.message)); pg.on('console', (m) => { if (m.type() === 'error' && !/serviceWorker|sw\.js|Failed to load resource/.test(m.text())) problems.push('控制台：' + m.text()); }); };
	watch(page);
	await ctx.route('http://panel.test/**', async (route) => {
		const u = new URL(route.request().url());
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const body = JSON.parse(route.request().postData() || '{}');
			calls.push({ m: body.method, p: body.params, t: Date.now() });
			const m = body.method.replace(/^panel\//, '');
			const result = m === 'netcheck' ? netcheck(body.params || {}) : respond(body.method, body.params || {});
			await new Promise((r) => setTimeout(r, m === 'myip' ? 300 : 30));
			return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ jsonrpc: '2.0', id: body.id, result }) });
		}
		let f = path.join(ROOT, u.pathname);
		if (f.endsWith('/')) f += 'index.html';
		if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
		const ct = f.endsWith('.html') ? 'text/html' : f.endsWith('.js') ? 'text/javascript' : f.endsWith('.json') ? 'application/json' : 'application/octet-stream';
		return route.fulfill({ status: 200, contentType: ct, body: fs.readFileSync(f) });
	});
	await ctx.addInitScript(() => { if (!sessionStorage.getItem('init')) { localStorage.clear(); localStorage.setItem('rp_token', 'testtoken1234567890'); sessionStorage.setItem('init', '1'); } });
	const n = (m) => calls.filter((c) => c.m === 'panel/' + m).length;
	const nc = () => calls.filter((c) => c.m === 'panel/netcheck');
	const sfx = dark ? '-dark' : '';
	const shot = async (name, pg = page) => { await pg.evaluate(() => document.getElementById('ncIp').scrollIntoView({ block: 'start' })); await pg.waitForTimeout(300); await pg.screenshot({ path: path.join(OUT, name + sfx + '.png') }); };
	const busy = (id) => page.evaluate((i) => document.getElementById(i).classList.contains('busyc'), id);

	// 1 第一次打开：一个请求问三样，路由器后台测，面板显示「检测中」，测好了换上
	await page.goto('http://panel.test/panel/?p=home');
	await page.waitForTimeout(900);
	ok('第一次打开就自动检测：只发一个请求问三样（不再一样一个）', nc().length === 1 && JSON.stringify(nc()[0].p.jobs) === '["ip","site","unl"]' && n('myip') + n('site_check') + n('unlock') === 0, JSON.stringify(nc().map((c) => c.p)));
	ok('流媒体带上 6 个常用服务', JSON.stringify(nc()[0].p.services) === JSON.stringify(['netflix', 'disney', 'ytb', 'openai', 'claude', 'gemini']));
	ok('还没有结果时写「检测中」，标题旁也写「检测中」', /检测中/.test(await page.textContent('#siteTiles')) && (await page.textContent('#ncAgo')) === '检测中');
	await shot('net-01-checking');
	await page.waitForTimeout(3200);
	ok('路由器测好以后自己换上（每 2.5 秒问一次）', (await page.textContent('#siteTiles')).includes('45 ms') && (await page.textContent('#ipList')).includes('36.1.2.3') && !(await busy('ncSite')));
	ok('三样各只测了一次', R.runs.ip === 1 && R.runs.site === 1 && R.runs.unl === 1, JSON.stringify(R.runs));
	ok('出口 IP：国内 + 海外，重复的海外 IP 只显示一次，另有一行 IPv6', (await page.locator('#ipList .tg:not(.v6)').count()) === 2 && (await page.locator('#ipList .tg.v6').count()) === 1 && /没有 IPv6/.test(await page.textContent('#ipList')));
	const sst = await page.$$eval('#siteTiles .st', (x) => x.map((e) => e.className.replace('st', '').trim() + ':' + e.textContent));
	ok('网站速度分颜色：快绿、慢橙、很慢/打不开红', sst.join('|') === 't-ok:45 ms|t-ok:117 ms|t-ok:260 ms|t-wa:640 ms|t-bad:1500 ms|t-bad:无法打开', sst.join('|'));
	const ust = await page.$$eval('#unlTiles .tile', (x) => x.map((e) => e.querySelector('.nm').textContent + '=' + e.querySelector('.st').textContent));
	ok('解锁结果', ust.join('|') === 'Netflix=解锁 · HK|Disney+=解锁 · HK|YouTube=检测失败|ChatGPT=解锁 · HK|Claude=未解锁|Gemini=解锁 · HK', ust.join('|'));
	ok('显示用的是选择节点', (await page.textContent('#unlNode')).includes('香港02'));
	ok('实时指示灯亮着、写「刚刚」', !(await page.evaluate(() => document.getElementById('ncLive').classList.contains('off'))) && (await page.textContent('#ncAgo')) === '刚刚');
	const ov = await page.evaluate(() => [...document.querySelectorAll('#ncIp, #ncSite, #ncUnl, .tile')].filter((e) => e.scrollWidth > e.clientWidth + 1).length);
	ok('没有内容溢出', ov === 0, String(ov));
	await shot('net-02-done');

	// 2 概览每几秒刷新一次，检测不跟着重复问
	let k0 = nc().length;
	await page.waitForTimeout(8500);
	ok('一分钟内不再问路由器', nc().length === k0 && R.runs.ip === 1, nc().length + ' vs ' + k0);

	// 3 第二台手机（另一个标签页）同时开着：路由器上还是那一份
	const p2 = await ctx.newPage(); watch(p2);
	await p2.goto('http://panel.test/panel/?p=home'); await p2.waitForTimeout(1500);
	ok('另一台手机打开：马上显示路由器上那份结果，路由器不重测', (await p2.textContent('#siteTiles')).includes('45 ms') && R.runs.ip === 1 && R.runs.site === 1 && R.runs.unl === 1, JSON.stringify(R.runs));
	await p2.close();

	// 4 点 ↻：重新检测，旧结果留着变淡；测的时候再点不另起
	R.siteMs = 52;
	await page.click('#ncBtn'); await page.waitForTimeout(200);
	const f1 = nc().at(-1);
	ok('点 ↻：带 force 问三样，路由器起后台测', f1.p.force === true && f1.p.jobs.length === 3 && R.runs.ip === 2 && R.runs.unl === 2);
	ok('重测时保留旧结果（变淡），不闪成空白', (await busy('ncSite')) && (await page.textContent('#siteTiles')).includes('45 ms'));
	await page.click('#ncBtn'); await page.waitForTimeout(200);
	ok('测的时候再点：路由器那边不另起一份', R.runs.ip === 2 && R.runs.site === 2);
	await page.waitForTimeout(3500);
	ok('测好以后换成新数字（45 → 52 ms）', (await page.textContent('#siteTiles')).includes('52 ms') && !(await busy('ncSite')));

	// 5 改代理模式 马上重测
	await page.click('#modeChips [data-mode="global"]'); await page.waitForTimeout(500);
	if (await page.locator('.modal [data-v="true"]').count()) { await page.click('.modal [data-v="true"]'); }
	await page.waitForTimeout(3200);
	ok('切换模式后自动重新检测', R.runs.ip === 3 && R.runs.unl === 3, JSON.stringify(R.runs));
	await page.click('#modeChips [data-mode="rule"]'); await page.waitForTimeout(500);
	if (await page.locator('.modal [data-v="true"]').count()) { await page.click('.modal [data-v="true"]'); }
	await page.waitForTimeout(4500);

	// 6 去别的页面：不问
	await page.click('#menuBtn'); await page.waitForTimeout(450);
	await page.click('#sidenav button[data-p="proxy"]'); await page.waitForTimeout(800);
	k0 = nc().length;
	await page.waitForTimeout(3000);
	ok('在别的页面不问检测', nc().length === k0);

	// 7 重开面板：先显示上次的，再问路由器（没过期不测），时间按路由器测的那一刻算
	R.c.ip.at -= 125e3; R.c.site.at -= 125e3; // 结果是 2 分钟前测的，但刚问过（tried 是新的）
	const r0 = { ...R.runs };
	await page.reload(); await page.waitForTimeout(250);
	await page.evaluate(() => document.querySelector('#sidenav button[data-p="home"]').click()); await page.waitForTimeout(150);
	ok('重开面板马上显示上次结果', (await page.textContent('#siteTiles')).includes('52 ms') && (await page.textContent('#ipList')).includes('36.1.2.3'));
	await page.waitForTimeout(1500);
	ok('重开时问一次路由器，没到点不测', R.runs.ip === r0.ip && R.runs.unl === r0.unl && nc().at(-1).p.force === false);
	ok('「几分钟前」按路由器测的时间算（2 分钟前）', (await page.textContent('#ncAgo')) === '2 分钟前', await page.textContent('#ncAgo'));

	// 8 超时：卡片写「检测超时」加「重试」；点了只重测这一样
	R.timeoutNext = 'site';
	await page.click('#ncBtn');
	await page.waitForTimeout(3800);
	const note = await page.textContent('[data-nn="site"]');
	ok('网站测超时：卡片底下写「检测超时」和「重试」按钮，上次的结果留着', /检测超时/.test(note) && (await page.locator('[data-nn="site"] .btn').textContent()) === '重试' && (await page.textContent('#siteTiles')).includes('52 ms'), note);
	ok('别的卡片没有这一行（它们测好了）', (await page.textContent('[data-nn="ip"]')) === '' && (await page.textContent('[data-nn="unl"]')) === '');
	await shot('net-04-timeout');
	const rs = R.runs.site, ri = R.runs.ip;
	await page.click('[data-nn="site"] .btn'); await page.waitForTimeout(200);
	ok('点「重试」：只重测网站', nc().at(-1).p.force === true && JSON.stringify(nc().at(-1).p.jobs) === '["site"]' && R.runs.site === rs + 1 && R.runs.ip === ri);
	await page.waitForTimeout(3500);
	ok('测好以后那一行收起', (await page.textContent('[data-nn="site"]')) === '' && !(await busy('ncSite')));

	// 9 面板这边等了 130 秒还在测：不再问，写超时
	R.dur = 999e3;
	await page.click('#ncBtn'); await page.waitForTimeout(300);
	await page.evaluate(() => { const d0 = Date.now.bind(Date); Date.now = () => d0() + 131e3; }); // 面板的脚本包在闭包里：把时钟往后拨 131 秒
	await page.waitForTimeout(3000);
	k0 = nc().length;
	ok('等了 130 秒还没好：三张卡都写「检测超时」，不再问', /检测超时/.test(await page.textContent('[data-nn="ip"]')) && /检测超时/.test(await page.textContent('[data-nn="unl"]')) && !(await busy('ncIp')));
	await page.waitForTimeout(3000);
	ok('之后不再一直问', nc().length === k0, nc().length + ' vs ' + k0);
	R.dur = 1200; R.run = {};
	await page.reload(); await page.waitForTimeout(250); // 时钟拨回来
	await page.evaluate(() => document.querySelector('#sidenav button[data-p="home"]').click()); await page.waitForTimeout(3500);

	// 10 没有 OpenClash 的检测脚本：不显示流媒体卡片
	R.none = true;
	await page.click('#ncBtn'); await page.waitForTimeout(3500);
	ok('路由器说没有 OpenClash 的检测脚本：流媒体卡片不显示', await page.evaluate(() => document.getElementById('ncUnl').classList.contains('hidden')));
	await page.reload(); await page.waitForTimeout(250);
	await page.evaluate(() => document.querySelector('#sidenav button[data-p="home"]').click()); await page.waitForTimeout(400);
	ok('重开面板：一开始就不显示（记住了）', await page.evaluate(() => document.getElementById('ncUnl').classList.contains('hidden')));
	R.none = false;
	// 正在用的不是 OpenClash：不显示也不问
	PXM.px = { active: 'nikki', list: [{ id: 'nikki', name: 'Nikki', kind: 'clash', enabled: true, running: true }] };
	await page.evaluate(() => { localStorage.removeItem('rp_net'); });
	await page.reload(); await page.waitForTimeout(250);
	await page.evaluate(() => document.querySelector('#sidenav button[data-p="home"]').click()); await page.waitForTimeout(3000);
	const last = nc().at(-1);
	ok('正在用 Nikki：流媒体卡片不显示，也不问流媒体', await page.evaluate(() => document.getElementById('ncUnl').classList.contains('hidden')) && !last.p.jobs.includes('unl'), JSON.stringify(last.p));
	PXM.px = { active: 'openclash', list: [{ id: 'openclash', name: 'OpenClash', kind: 'clash', enabled: true, running: true }] }; // 真的路由器一定回插件列表
	await page.reload(); await page.waitForTimeout(250);
	await page.evaluate(() => document.querySelector('#sidenav button[data-p="home"]').click()); await page.waitForTimeout(3500);
	ok('换回 OpenClash：卡片回来', !(await page.evaluate(() => document.getElementById('ncUnl').classList.contains('hidden'))) && (await page.locator('#unlTiles .tile').count()) === 6);

	PXM.px = null;
	// 11 底部快捷栏的 IP 检查（照旧直接测）
	await page.click('#dock [data-d="ip"]'); await page.waitForTimeout(900);
	ok('底部「IP 检查」弹窗正常（直接测）', (await page.textContent('.modal')).includes('36.1.2.3') && n('myip') === 1);
	await page.click('.modal [data-v="close"]'); await page.waitForTimeout(400);

	// 12 各种宽度：超时那一行不错位
	R.timeoutNext = 'site';
	await page.click('#ncBtn'); await page.waitForTimeout(3800);
	for (const [nm, w, h] of [['320', 320, 640], ['430', 430, 932], ['pc', 1280, 800]]) {
		await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(400);
		const bad = await page.evaluate(() => {
			const out = [];
			for (const e of document.querySelectorAll('.tile, .ncnote, #ncIp, #ncSite, #ncUnl')) if (e.offsetParent && e.scrollWidth > e.clientWidth + 1) out.push(e.className || e.id);
			const nn = document.querySelector('[data-nn="site"]'), b = nn.querySelector('.btn'), s = nn.querySelector('span');
			if (b && s) { const rb = b.getBoundingClientRect(), rs = s.getBoundingClientRect(), rc = nn.parentElement.getBoundingClientRect(); if (rb.right > rc.right + 1 || rs.right > rb.left) out.push('超时那一行挤了'); }
			return out.join(',');
		});
		ok(`${nm} 宽：不溢出、超时那一行不挤`, bad === '', bad);
		await shot('net-05-timeout-' + nm);
	}

	await browser.close();
	const pass = results.filter((r) => r[1]).length;
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
	console.log(`\n通过 ${pass}/${results.length}`);
	if (problems.length) console.log('\n问题：\n - ' + problems.join('\n - '));
	process.exit(problems.length ? 1 : 0);
})();
