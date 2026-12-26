// 6.0 第 16 项：孩子上网计划——设备「更多 → 上网计划」：按星期加时段、删时段、延长、删计划；保存后马上断网要先确认；
// 推送点进来延长（?ask=ext）、换了 MAC 把计划也用到新地址（?ask=plancopy）；子账号没有「家长控制」看不到
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { PZ } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots'); fs.mkdirSync(SHOT, { recursive: true });
const results = [], problems = [];
const ok = (name, cond, note) => { results.push([name, !!cond, note || '']); if (!cond) problems.push(name + (note ? '：' + note : '')); };
const server = http.createServer((req, res) => {
	const u = new URL(req.url, 'http://x'); let b = '';
	req.on('data', (d) => (b += d));
	req.on('end', () => {
		const J = (o, st = 200) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
		if (u.pathname.startsWith('/cgi-bin/mcp/')) {
			const body = JSON.parse(b || '{}'), m = body.method.replace(/^panel\//, ''), M = require('./mock');
			// 模拟子账号（只有「反馈和联系开发者」）
			if (m === 'whoami' && SUB.on) return J({ jsonrpc: '2.0', id: body.id, result: { ...M.respond('whoami', {}), role: 'sub', perms: ['msg'] } });
			return J(M.reply(body.id, m, body.params || {}));
		}
		if (u.pathname.startsWith('/cloud/')) return J({ error: 'x' }, 403);
		let p = u.pathname.replace(/^\/panel\//, '') || 'index.html';
		const f = path.join(ROOT, p);
		if (!fs.existsSync(f)) { res.writeHead(404); return res.end('nf'); }
		res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' });
		res.end(fs.readFileSync(f));
	});
});
const SUB = { on: false };
const TV = '11:22:33:44:55:66', IP = 'aa:bb:cc:dd:ee:ff', NEW = '5c:cf:7f:12:34:56';
// 路由器那边的时间也固定在周三 17:00（跟手机上的 page.clock 一样），不然换一天跑结果就不一样
PZ.now = Math.floor(new Date('2026-11-25T17:00:00+08:00').getTime() / 1000);
const reset = () => { for (const k of Object.keys(PZ.devs)) delete PZ.devs[k]; PZ.calls.length = 0; PZ.planOk = true; PZ.schedOn = false; };
(async () => {
	await new Promise((r) => server.listen(8100, r));
	const browser = await chromium.launch();
	for (const [w, h, tag, dark] of [[390, 844, '手机', false], [320, 640, '小屏', true], [430, 932, '大屏', false]]) {
		reset();
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light', timezoneId: 'Asia/Shanghai' });
		const page = await ctx.newPage();
		// 手机上的时间固定在周三 17:00（北京时间），「现在能不能上网」的判断才是确定的
		await page.clock.setFixedTime(new Date('2026-11-25T17:00:00+08:00'));
		page.on('pageerror', (e) => problems.push(`[${tag}] 页面错误：` + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		await page.goto('http://localhost:8100/panel/?p=dev'); await page.waitForTimeout(2200);
		const last = () => page.locator('.modal').last(), toastT = async () => (await page.textContent('#toast')) || '';
		const more = async (i) => { await page.locator(`#dvList [data-i="${i}"] [data-more]`).click(); await page.waitForTimeout(500); };
		const shut = async () => { await page.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m._close(null))); await page.waitForTimeout(500); };
		await more(1);
		ok(`[${tag}] 「更多」里有「上网计划」`, (await last().locator('[data-t="pl"]').count()) === 1);
		const sh = () => page.locator('.modal').last(), open = async (i = 1) => { await shut(); await more(i); await last().locator('[data-t="pl"]').click(); await page.waitForTimeout(600); }, P1 = '.modal .lqpg:not(.lqoff)', v = (s) => page.locator(P1 + ' ' + s), save = async () => { await v('[data-ok]').click(); await page.waitForTimeout(800); }, lastC = () => PZ.calls[PZ.calls.length - 1];
		await open(); await v('[data-md="0"]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 可上网时段：默认周一到周五、16:00 到 21:00，没有延长和删除按钮`, /上网计划TV/.test(await v('.lqtx').textContent()) && (await v('.lqwk .on').count()) === 5 && (await v('[data-from]').inputValue()) === '16:00' && (await v('[data-ext]').count()) === 0 && (await v('[data-del]').count()) === 0);
		ok(`[${tag}] 不是随机 MAC：不提示关「私有地址」`, !/私有地址/.test(await sh().textContent()));
		ok(`[${tag}] 星期按钮一行放得下、不截断`, await v('.lqwk button').evaluateAll((bs) => bs.every((b) => b.scrollWidth <= b.clientWidth + 1) && new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size === 1));
		await save();
		ok(`[${tag}] 添加时段：发给路由器`, JSON.stringify(PZ.calls[0]) === JSON.stringify({ mac: TV, name: 'TV', plan: [{ d: [1, 2, 3, 4, 5], from: '16:00', to: '21:00' }] }), JSON.stringify(PZ.calls[0]));
		ok(`[${tag}] 提示加了什么，退回「更多」那一格写几点断网`, /已添加 周一到周五 16:00–21:00/.test(await toastT()) && /\d\d:\d\d 断网/.test(await last().locator('[data-t="pl"]').textContent()), await toastT());
		await open(); let t = await sh().textContent();
		ok(`[${tag}] 再打开：现在能不能上网、几点停，出现延长和删除`, /可上网 (明天 )?\d\d:\d\d 断网/.test(t) && (await v('[data-ext="30"]').count()) === 1 && (await v('[data-del]').count()) === 1, t);
		await page.screenshot({ path: path.join(SHOT, `plan-${w}${dark ? '-dark' : ''}.png`) });
		// 加周末
		await v('[data-sl="1"]').click(); for (const x of ['1', '2', '3', '4', '5']) await v(`[data-wk="${x}"]`).click();
		ok(`[${tag}] 星期至少留一天`, (await v('.lqwk .on').count()) === 1); await v('[data-wk="6"]').click(); await v('[data-wk="7"]').click(); await v('[data-wk="5"]').click();
		await v('[data-from]').fill('09:00'); await v('[data-to]').fill('22:00'); await save();
		ok(`[${tag}] 加周末 9:00–22:00`, JSON.stringify(lastC().plan[1]) === '{"d":[6,7],"from":"09:00","to":"22:00"}', JSON.stringify(lastC()));
		await open(); await v('[data-sl="2"]').click(); await v('[data-from]').fill('16:00'); await v('[data-to]').fill('21:00'); const n0 = PZ.calls.length; await v('[data-ok]').click(); await page.waitForTimeout(300);
		ok(`[${tag}] 一样的时段不重复加`, /时段已存在/.test(await toastT()) && PZ.calls.length === n0);
		for (const x of ['1', '2', '3', '4']) await v(`[data-wk="${x}"]`).click(); await v('[data-from]').fill('20:00'); await v('[data-to]').fill('01:00'); await save();
		ok(`[${tag}] 跨到第二天的时段写清楚`, /已添加 周五 20:00–01:00（至第二天）/.test(await toastT()), await toastT());
		await open(); await page.screenshot({ path: path.join(SHOT, `plan-slots-${w}${dark ? '-dark' : ''}.png`) });
		// 改一个时段
		await v('[data-sl="1"]').click(); await v('[data-to]').fill('23:00'); await save(); ok(`[${tag}] 改时段：只改那一个，顺序不变`, lastC().plan.length === 3 && lastC().plan[1].to === '23:00' && lastC().plan[0].to === '21:00'); await open();
		// 延长
		await v('[data-ext="30"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 延长 30 分钟`, lastC().ext === 30 && /已延长到 (明天 )?\d\d:\d\d/.test(await toastT()) && /（已延长）/.test(await sh().textContent()), await toastT());
		// 删一个时段
		await v('[data-sl="2"]').click(); await v('[data-del]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 删掉一个时段`, lastC().plan.length === 2 && (await v('[data-sl]').count()) === 3); await shut();
		// 设备页上方的「暂停 / 定时断网」列表
		const row = page.locator(`#pzBox [data-pzm="${TV}"]`);
		ok(`[${tag}] 设备页上方列出有计划的设备`, /上网计划 可上网/.test(await row.textContent()), await row.textContent());
		ok(`[${tag}] 不横向滚动`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
		await row.locator('[data-pzset]').click(); await page.waitForTimeout(600);
		ok(`[${tag}] 点「设置」：只有计划的打开计划`, /上网计划/.test(await v('h3').textContent()));
		// 删计划
		await v('[data-delall]').click(); await page.waitForTimeout(400);
		ok(`[${tag}] 删计划前确认（红色按钮）`, /」任何时间都可上网/.test(await last().textContent()) && (await last().locator('[data-v="true"].danger').count()) === 1);
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(900);
		ok(`[${tag}] 删掉了`, lastC().plan === null && !PZ.devs[TV] && /已删除上网计划/.test(await toastT()));
		// 保存后马上断网：先确认。可上网时段：现在不在里面；断网时段：现在在里面
		for (const [md, f, to] of [['0', '19:00', '20:00'], ['1', '16:00', '18:00']]) {
			await open(); await v(`[data-md="${md}"]`).click(); await v('[data-from]').fill(f); await v('[data-to]').fill(to); const nc = PZ.calls.length; await v('[data-ok]').click(); await page.waitForTimeout(500);
			ok(`[${tag}] 保存后马上断网的先说清楚（${md === '1' ? '断网时段' : '可上网时段'}）`, /保存后「TV」立即断网/.test(await last().textContent()) && (await last().locator('[data-v="true"].danger').count()) === 1 && PZ.calls.length === nc);
			if (md === '1') await page.screenshot({ path: path.join(SHOT, `plan-warn-${w}${dark ? '-dark' : ''}.png`) }); await last().locator('[data-v="false"]').click(); await page.waitForTimeout(400); ok(`[${tag}] 取消就不存`, PZ.calls.length === nc);
		}
		// 随机 MAC 提示
		await open(0);
		ok(`[${tag}] 随机 MAC：提示关「私有地址」`, /随机 MAC/.test(await sh().textContent()) && /私有地址/.test(await sh().textContent())); await shut();
		// 推送点进来：延长
		reset();
		PZ.devs[TV] = { name: 'TV', plan: { slots: [{ d: [1, 2, 3, 4, 5], from: '16:00', to: '21:00' }], by: 'u1' }, pn: { ok: true, at: PZ.now + 540, ext: null }, on: false };
		await page.goto(`http://localhost:8100/panel/?p=dev&ask=ext&min=60&mac=${TV}`); await page.waitForTimeout(2800);
		const ex = page.locator('.modal[data-ext]');
		ok(`[${tag}] 推送点「延长 1 小时」进来：问延长多久，1 小时是蓝色的`, (await ex.count()) === 1 && /「TV」可上网 (明天 )?\d\d:\d\d 断网/.test(await ex.textContent()) && /primary/.test(await ex.locator('[data-e="60"]').getAttribute('class')) && !/primary/.test(await ex.locator('[data-e="30"]').getAttribute('class')), (await ex.count()) && await ex.textContent());
		const bx = await ex.locator('.modalbox').boundingBox();
		ok(`[${tag}] 是居中的小卡片`, bx && bx.height < h * 0.7 && bx.y > 0);
		await page.screenshot({ path: path.join(SHOT, `plan-ext-${w}${dark ? '-dark' : ''}.png`) });
		await ex.locator('[data-e="60"]').click(); await page.waitForTimeout(900);
		ok(`[${tag}] 点了才延长`, JSON.stringify(PZ.calls[0]) === JSON.stringify({ mac: TV, ext: 60 }) && /「TV」已延长到 (明天 )?\d\d:\d\d/.test(await toastT()) && !(await page.locator('.modal[data-ext]').count()), await toastT());
		// 推送点进来：换了 MAC
		await page.goto(`http://localhost:8100/panel/?p=dev&ask=plancopy&mac=${NEW}&src=${TV}`); await page.waitForTimeout(2800);
		ok(`[${tag}] 换了 MAC：说清楚把哪个计划用到哪台`, /把「TV」的上网计划（周一到周五 16:00–21:00）同时用于「ESP_1A2B3C」（5c:cf:7f:12:34:56）/.test(await last().textContent()), await last().textContent());
		await last().locator('[data-v="true"]').click(); await page.waitForTimeout(800);
		ok(`[${tag}] 新地址也用上计划`, JSON.stringify(PZ.calls[1]) === JSON.stringify({ mac: NEW, name: 'ESP_1A2B3C', plan: [{ d: [1, 2, 3, 4, 5], from: '16:00', to: '21:00' }] }), JSON.stringify(PZ.calls[1]));
		await ctx.close();
	}
	// 子账号没有「家长控制」
	{
		reset(); SUB.on = true;
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
		const page = await ctx.newPage();
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_role', JSON.stringify({ role: 'sub', perms: ['msg'] })); });
		PZ.devs[TV] = { name: 'TV', plan: { slots: [{ d: [1], from: '16:00', to: '21:00' }] }, pn: { ok: true, at: PZ.now + 540 } };
		await page.goto(`http://localhost:8100/panel/?p=dev&ask=ext&mac=${TV}`); await page.waitForTimeout(2800);
		ok('子账号没有「家长控制」：推送点进来也不能延长', /不能延长上网时间/.test(await page.textContent('#toast')) && !(await page.locator('.modal[data-ext]').count()) && !PZ.calls.length);
		await page.locator('#dvList [data-i="1"] [data-more]').click(); await page.waitForTimeout(500);
		ok('子账号没有「家长控制」：「更多」里没有上网计划', (await page.locator('.modal').last().locator('[data-t="pl"]').count()) === 0);
		await ctx.close();
	}
	await browser.close(); server.close();
	let bad = 0;
	for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n    ' + note)); if (!c) bad++; }
	if (problems.length) console.log('\n问题：\n' + problems.join('\n'));
	console.log(`\n${results.length - bad}/${results.length} 通过`);
	process.exit(bad || problems.length ? 1 : 0);
})();
