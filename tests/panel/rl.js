// 6.0 第 20 项（面板）：设备限速——「更多 → 上网控制 → 限速」，下载 / 上传（Mbps，选填），「更多」里显示现在的上限；
// 取消限速；开着加速时弹窗里提示限速不准；用不了的固件直接说原因
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const SHOT = path.join(__dirname, 'shots'); fs.mkdirSync(SHOT, { recursive: true });
const results = [], problems = [];
const ok = (n, c, note) => { results.push([n, !!c, note || '']); if (!c) problems.push(n + (note ? '：' + note : '')); };
const TV = '11:22:33:44:55:66';
const S = { scan: { found: 5, fresh: [{ ip: '192.168.5.77', mac: 'aa:00:00:00:00:77' }, { ip: '192.168.5.78', mac: 'aa:00:00:00:00:78' }], range: '192.168.5.0/24', part: false }, calls: [], devs: {}, caps: { ok: true, mode: 'nft', why: null, warn: null } };
function handle(m, p) {
	S.calls.push({ m, p });
	if (m === 'lan_scan') return S.scan;
	if (m === 'rl_get') return { devs: S.devs, caps: S.caps, bad: S.bad || null };
	if (m === 'store_install') { S.calls.push({ m, p }); S.caps = { ok: true, mode: 'ipt', why: null, pkg: null, warn: null }; return { ok: true }; }
	if (m === 'store_state') return { state: { st: 'ok', what: '安装「kmod-ipt-hashlimit」' } };
	if (m === 'rl_set') { if (p.down || p.up) S.devs[p.mac] = { down: p.down, up: p.up, name: p.name || null }; else delete S.devs[p.mac]; return { devs: S.devs, caps: S.caps, ...(p.ocf ? (S.setupWhy ? { setup_why: S.setupWhy } : { setup: { restarting: true } }) : {}) }; }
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
(async () => {
	await new Promise((r) => server.listen(8177, r));
	const browser = await chromium.launch();
	for (const [w, h, dark] of [[320, 640, false], [390, 844, true], [430, 932, false]]) {
		const T = `（${w}${dark ? ' 深色' : ''}）`;
		S.calls = []; S.devs = {}; S.caps = { ok: true, mode: 'nft', why: null, warn: null };
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		await page.goto('http://localhost:8177/panel/?p=dev'); await W(2000);
		const last = () => page.locator('.modal').last();
		const more = async () => { await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => x._close && x._close(null))); await W(400); await page.locator('#dvList [data-i="1"] [data-more]').click(); await W(500); };
		await more();
		ok('「更多」里有「限速」' + T, (await last().locator('[data-t="rl"]').count()) === 1);
		await last().locator('[data-t="rl"]').click(); await W(600);
		let m = last();
		ok('限速弹窗：标题写设备，下载、上传（选填），单位 Mbps，默认不限' + T, /限速TV/.test(await m.locator('.lqtx').last().textContent()) && /下载/.test(await m.textContent()) && /上传/.test(await m.textContent()) && (await m.locator('.lqnf em').first().textContent()) === 'Mbps' && (await m.locator('[data-r="down"]').getAttribute('placeholder')) === '不限');
		ok('不横向滚动、输入框和单位在一行' + T, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && await m.evaluate((e) => { const i = e.querySelector('[data-r="up"]').getBoundingClientRect(), s = e.querySelectorAll('.lqnf em')[1].getBoundingClientRect(); return Math.abs(i.top + i.height / 2 - (s.top + s.height / 2)) < 6 && s.right <= innerWidth; }));
		await page.screenshot({ path: path.join(SHOT, `rl-${w}${dark ? '-dark' : ''}.png`) });
		await m.locator('[data-r="down"]').fill('abc'); await m.locator('[data-ok]').click(); await W(300);
		ok('填的不是数字：光标回到那一格，不保存' + T, (await page.evaluate(() => document.activeElement?.dataset?.r)) === 'down' && !S.calls.some((c) => c.m === 'rl_set'));
		await m.locator('[data-r="down"]').fill('10'); await m.locator('[data-r="up"]').fill('2.5'); await m.locator('[data-ok]').click(); await W(800);
		const set = S.calls.filter((c) => c.m === 'rl_set').pop();
		ok('保存：换算成 kbit/s 传给路由器，提示结果' + T, set && set.p.mac === TV && set.p.down === 10000 && set.p.up === 2500 && /已限速「TV」 下载 10 · 上传 2\.5 Mbps/.test(await page.textContent('#toast')), JSON.stringify(set && set.p));
		await more();
		ok('「更多」里显示现在的上限' + T, /↓10 ↑2\.5 Mbps/.test(await last().locator('[data-t="rl"]').textContent()));
		await last().locator('[data-t="rl"]').click(); await W(600);
		m = last();
		ok('再打开：填着现在的上限，按钮是「取消限速」' + T, (await m.locator('[data-r="down"]').inputValue()) === '10' && (await m.locator('[data-r="up"]').inputValue()) === '2.5' && (await m.locator('[data-clear]').count()) === 1);
		await m.locator('[data-clear]').click(); await W(700);
		ok('取消限速：都传 0，提示' + T, S.calls.filter((c) => c.m === 'rl_set').pop().p.down === 0 && /已取消「TV」的限速/.test(await page.textContent('#toast')));
		await ctx.close();
	}
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误：' + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		S.devs = {}; S.caps = { ok: true, mode: 'nft', why: null, warn: '已开启「Turbo ACC（快速转发）」 直连网站不能限速 走代理的可以限速 关闭 Turbo ACC 后可限速 转发会变慢' };
		await page.goto('http://localhost:8177/panel/?p=dev'); await W(2000);
		await page.locator('#dvList [data-i="1"] [data-more]').click(); await W(500);
		await page.locator('.modal').last().locator('[data-t="rl"]').click(); await W(600);
		ok('开着加速：弹窗里说直连限不住、怎么才能限住', /Turbo ACC/.test(await page.locator('.modal').last().textContent()) && /直连网站不能限速/.test(await page.locator('.modal').last().textContent()));
		await page.screenshot({ path: path.join(SHOT, 'rl-warn-390.png') });
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => x._close(null))); await W(500);
		// 12/04：OpenClash 在跑、未设置「进 OpenClash」：保存前问要不要重启 OpenClash，点了带 ocf 一起设置；取消就不存
		S.calls = []; S.caps = { ...S.caps, oc: { run: true, ready: false, live: false } };
		await page.goto('http://localhost:8177/panel/?p=dev'); await W(2000);
		await page.locator('#dvList [data-i="1"] [data-more]').click(); await W(500);
		await page.locator('.modal').last().locator('[data-t="rl"]').click(); await W(600);
		await page.locator('.modal').last().locator('[data-r="down"]').fill('10'); await page.locator('.modal').last().locator('[data-ok]').click(); await W(500);
		ok('OpenClash 未设置：保存前问重启 OpenClash', /重启 OpenClash/.test(await page.locator('.modal').last().textContent()) && /代理中断 10–30 秒/.test(await page.locator('.modal').last().textContent()));
		await page.screenshot({ path: path.join(SHOT, 'rl-ocf-390.png') });
		await page.locator('.modal').last().locator('[data-v="false"]').click(); await W(400);
		ok('取消：不存', !S.calls.some((c) => c.m === 'rl_set'));
		await page.locator('.modal').last().locator('[data-ok]').click(); await W(500);
		await page.locator('.modal').last().locator('[data-v="true"]').click(); await W(900);
		const so = S.calls.filter((c) => c.m === 'rl_set').pop();
		ok('点「重启」：限速带 ocf 一起设置', so && so.p.ocf === true && so.p.down === 10000 && /已限速「TV」/.test(await page.textContent('#toast')), JSON.stringify(so && so.p));
		// 设置好了：路由器不再给加速提示，不问
		S.calls = []; S.devs = {}; S.caps = { ok: true, mode: 'nft', why: null, warn: null, oc: { run: true, ready: true, live: true } };
		await page.goto('http://localhost:8177/panel/?p=dev'); await W(2000);
		await page.locator('#dvList [data-i="1"] [data-more]').click(); await W(500);
		await page.locator('.modal').last().locator('[data-t="rl"]').click(); await W(600);
		ok('设置好了：限速弹窗里没有加速提示', !/直连网站不能限速/.test(await page.locator('.modal').last().textContent()));
		await page.locator('.modal').last().locator('[data-r="down"]').fill('10'); await page.locator('.modal').last().locator('[data-ok]').click(); await W(800);
		const s2 = S.calls.filter((c) => c.m === 'rl_set').pop();
		ok('设置好了：直接存，不带 ocf', s2 && !s2.p.ocf && !/重启 OpenClash/.test(await page.locator('.modal').last().textContent().catch(() => '')));
		// 12/05 内存保护：设置时内存不足（路由器兜底返回 setup_why）：限速照存，提示原因，不等 OpenClash 重启
		S.calls = []; S.devs = {}; S.setupWhy = '内存只剩 55 MB，至少要 60 MB 才能设置'; S.caps = { ok: true, mode: 'nft', why: null, warn: '已开启「NSS 硬件加速」 直连网站不能限速 走代理的可以限速', oc: { run: true, ready: false, live: false, low: null } };
		await page.goto('http://localhost:8177/panel/?p=dev'); await W(2000);
		await page.locator('#dvList [data-i="1"] [data-more]').click(); await W(500);
		await page.locator('.modal').last().locator('[data-t="rl"]').click(); await W(600);
		await page.locator('.modal').last().locator('[data-r="down"]').fill('10'); await page.locator('.modal').last().locator('[data-ok]').click(); await W(500);
		await page.locator('.modal').last().locator('[data-v="true"]').click(); await W(900);
		ok('设置时内存不足：限速照存，提示「内存只剩 55 MB，至少要 60 MB 才能设置」', S.devs[TV]?.down === 10000 && /内存只剩 55 MB，至少要 60 MB 才能设置/.test(await page.textContent('#toast')), await page.textContent('#toast'));
		delete S.setupWhy;
		S.caps = { ok: false, mode: 'ipt', why: '固件缺 iptables 限速模块（iptables-mod-hashlimit）', warn: null };
		await page.goto('http://localhost:8177/panel/?p=dev'); await W(2000);
		await page.locator('#dvList [data-i="1"] [data-more]').click(); await W(500);
		await page.locator('.modal').last().locator('[data-t="rl"]').click(); await W(600);
		ok('用不了的固件 直接说原因，不弹设置', /缺 iptables 限速模块/.test(await page.textContent('#toast')) && !(await page.locator('.modal [data-r="down"]').count()));
		// 12/03 第 6b 项：缺的是能装的模块（带 pkg）：主账号先问要不要装，装好接着打开限速设置
		S.caps = { ok: false, mode: 'ipt', why: '缺限速模块 iptables-mod-hashlimit', pkg: 'iptables-mod-hashlimit', warn: null };
		await page.goto('http://localhost:8177/panel/?p=dev'); await W(2000);
		await page.locator('#dvList [data-i="1"] [data-more]').click(); await W(500);
		await page.locator('.modal').last().locator('[data-t="rl"]').click(); await W(600);
		ok('缺能装的模块：问要不要装', /安装限速模块/.test(await page.locator('.modal').last().textContent()) && /iptables-mod-hashlimit/.test(await page.locator('.modal').last().textContent()));
		await page.locator('.modal').last().locator('[data-v="true"]').click(); await W(3500);
		ok('装好：接着打开限速设置', S.calls.some((c) => c.m === 'store_install' && c.p.name === 'iptables-mod-hashlimit') && (await page.locator('.modal [data-r="down"]').count()) === 1);
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => x._close(null))).catch(() => {}); await W(400);
		// 12/03 晚：设了限速但规则没加上（路由器留了失败记录）：「更多」里写「没生效」，不再照写上限
		S.devs = { [TV]: { down: 10000, up: 2500, name: null } }; S.bad = '缺限速模块 iptables-mod-hashlimit'; S.caps = { ok: true, mode: 'ipt', why: null, pkg: null, warn: null };
		await page.goto('http://localhost:8177/panel/?p=dev'); await W(2000);
		await page.locator('#dvList [data-i="1"] [data-more]').click(); await W(500);
		const rlt = await page.locator('.modal').last().locator('[data-t="rl"]').textContent();
		ok('规则没加上：「更多」里的限速写「没生效」', /未生效/.test(rlt) && !/10 · 上传/.test(rlt), rlt);
		await page.screenshot({ path: path.join(SHOT, 'rl-bad-390.png') });
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => x._close(null))).catch(() => {}); await W(400);
		S.bad = null; S.devs = {};
		// 6.0 第 26 项：深度扫描
		await page.evaluate(() => document.querySelectorAll('.modal').forEach((x) => x._close(null))).catch(() => {}); await W(400);
		ok('设备页有「扫描」按钮', await page.locator('#dvScan').isVisible());
		const n0 = S.calls.filter((c) => c.m === 'black_state').length;
		await page.click('#dvScan'); await W(900);
		ok('点「扫描」：扫完提示扫到几台新设备，刷新列表', S.calls.some((c) => c.m === 'lan_scan') && /发现 2 台新设备/.test(await page.textContent('#toast')) && S.calls.filter((c) => c.m === 'black_state').length > n0);
		S.scan = { found: 3, fresh: [], range: '10.0.1.0/24', part: true };
		await page.click('#dvScan'); await W(900);
		ok('无新设备、网段太大只扫了一段：都说清楚', /无新设备（仅扫描 10\.0\.1\.0\/24）/.test(await page.textContent('#toast')));
		await ctx.close();
	}
	// 12/05 内存保护：未设置、内存不足（不问重启、直接存）；内存不足自动退回中（写几点再试）。四种屏幕都截图看
	for (const [w, h, tag, dark] of [[390, 844, '手机', false], [320, 640, '小屏 深色', true], [430, 932, '大屏', false], [1280, 800, '电脑', false]]) {
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 800, hasTouch: w < 800, colorScheme: dark ? 'dark' : 'light' });
		const page = await ctx.newPage(); page.on('pageerror', (e) => problems.push(`[${tag}] 页面错误：` + e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); });
		const sfx = `${w}${dark ? '-dark' : ''}`, M = () => page.locator('.modal').last();
		const open = async () => { await page.goto('http://localhost:8177/panel/?p=dev'); await W(2000); await page.locator('#dvList [data-i="1"] [data-more]').click(); await W(500); await M().locator('[data-t="rl"]').click(); await W(600); };
		S.calls = []; S.devs = {}; S.caps = { ok: true, mode: 'ipt', why: null, warn: '内存只剩 55 MB 仅能限走代理的', oc: { run: true, ready: false, live: false, low: 55 } };
		await open();
		ok(`[${tag}] 内存不足设置：弹窗写剩多少内存`, /内存只剩 55 MB 仅能限走代理的/.test(await M().textContent()));
		ok(`[${tag}] 内存不足的提示一行放得下（不掉字）`, await M().locator('.notice').evaluate((n) => n.offsetHeight < 50), String(await M().locator('.notice').evaluate((n) => n.offsetHeight)));
		ok(`[${tag}] 提示不横向滚动、不截断`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && await M().locator('.notice').evaluate((n) => n.scrollWidth <= n.clientWidth + 1));
		await page.screenshot({ path: path.join(SHOT, `rl-lowmem-${sfx}.png`) });
		await M().locator('[data-r="down"]').fill('10'); await M().locator('[data-ok]').click(); await W(800);
		const sl = S.calls.filter((c) => c.m === 'rl_set').pop();
		ok(`[${tag}] 内存不足设置：直接存，不问重启 OpenClash、不带 ocf`, sl && !sl.p.ocf && sl.p.down === 10000 && /已限速「TV」/.test(await page.textContent('#toast')), JSON.stringify(sl && sl.p));
		// 12/05 用户定：未安装代理插件、开着 NSS 硬件加速只写「限不住速」；没有 OpenClash，直接存，不问
		S.calls = []; S.devs = {}; S.caps = { ok: true, mode: 'ipt', why: null, warn: '已开启「NSS 硬件加速」 无法限速', oc: null };
		await open();
		ok(`[${tag}] 未安装代理插件开着 NSS：弹窗写「限不住速」，不提走代理`, /已开启「NSS 硬件加速」 无法限速/.test(await M().locator('.lqpg:not(.lqoff)').textContent()) && !/走代理/.test(await M().locator('.lqpg:not(.lqoff)').textContent()));
		ok(`[${tag}] 未安装代理插件开着 NSS：提示一行放得下、不截断`, await M().locator('.notice').evaluate((n) => n.offsetHeight < 50 && n.scrollWidth <= n.clientWidth + 1), String(await M().locator('.notice').evaluate((n) => n.offsetHeight)));
		await page.screenshot({ path: path.join(SHOT, `rl-noproxy-${sfx}.png`) });
		await M().locator('[data-r="down"]').fill('10'); await M().locator('[data-ok]').click(); await W(800);
		const sn = S.calls.filter((c) => c.m === 'rl_set').pop();
		ok(`[${tag}] 未安装代理插件 直接存，不问重启 OpenClash`, sn && !sn.p.ocf && sn.p.down === 10000 && /已限速「TV」/.test(await page.textContent('#toast')), JSON.stringify(sn && sn.p));
		// 未安装代理插件、开着 Turbo ACC：限不住速加怎么关（最长的一句，看 320 宽换行）
		S.calls = []; S.devs = {}; S.caps = { ok: true, mode: 'ipt', why: null, warn: '已开启「Turbo ACC（快速转发）」 无法限速 关闭 Turbo ACC 后可限速 转发会变慢', oc: null };
		await open();
		ok(`[${tag}] 未安装代理插件开着 Turbo ACC：不横向滚动、不截断`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1) && await M().locator('.notice').evaluate((n) => n.scrollWidth <= n.clientWidth + 1));
		await page.screenshot({ path: path.join(SHOT, `rl-noproxy-turbo-${sfx}.png`) });
		await M().locator('[data-v="close"]').click().catch(() => {}); await W(400);
		S.calls = []; S.devs = {}; S.caps = { ok: true, mode: 'ipt', why: null, warn: '内存不足 仅限走代理的 18:47 再试', oc: { run: true, ready: true, live: true, mem: { until: 1900003630, mb: 40, n: 1 }, low: null } };
		await open();
		ok(`[${tag}] 内存不足退回中：弹窗写几点再试`, /内存不足 仅限走代理的 18:47 再试/.test(await M().textContent()));
		ok(`[${tag}] 退回中的提示一行放得下（不掉字）`, await M().locator('.notice').evaluate((n) => n.offsetHeight < 50), String(await M().locator('.notice').evaluate((n) => n.offsetHeight)));
		await page.screenshot({ path: path.join(SHOT, `rl-memtrip-${sfx}.png`) });
		await M().locator('[data-r="down"]').fill('10'); await M().locator('[data-ok]').click(); await W(800);
		const st2 = S.calls.filter((c) => c.m === 'rl_set').pop();
		ok(`[${tag}] 退回中：设置过了，直接存，不问`, st2 && !st2.p.ocf && !/重启 OpenClash/.test(await M().textContent().catch(() => '')));
		await ctx.close();
	}
	await browser.close(); server.close();
	console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
	console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
	if (problems.length) console.log('\n问题：\n - ' + problems.join('\n - '));
	process.exit(problems.length ? 1 : 0);
})();
