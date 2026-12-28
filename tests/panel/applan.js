// 12/06 App 在家直连（用户 00:2x 弹窗：只读的走家里、先核对路由器、不显示、不加开关）
// 面板开在专属网址（https）；App 里有 RPLan 通道时，先经隧道领家里通行证、让 App 问家里地址核对是不是这台路由器，
// 对上了只读名单里的请求走家里；连不上、通行证不认，马上改走隧道；换网络（rpNet）重新核对
// 这里用 page.route 当隧道，用 exposeFunction 当 App 原生通道 + 家里路由器
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { respond } = require('./mock');
const ROOT = (process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'));
const results = [];
const ok = (name, cond, note) => results.push([name, !!cond, note || '']);
const W = (ms) => new Promise((r) => setTimeout(r, ms));
const SUB = 'abcd2345', HUB = 'hub.test', ORIGIN = 'https://' + SUB + '.' + HUB;
const APP_UA = 'Mozilla/5.0 (Linux; Android 14; 23127PN0CC) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 RouterPanelApp/6.2.2';
const PASS = 'p'.repeat(32), KEY = 'k'.repeat(32);
const LAN_RD = ['whoami', 'remote_flags', 'jobs', 'svc_info', 'edition_state', 'home_stats', 'live', 'overview', 'black_state', 'pause_list', 'dev_own', 'rl_get', 'hot_checks', 'wd', 'groups', 'connections', 'node_check', 'devices', 'netcheck', 'core_ps'].map((m) => 'panel/' + m);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const ans = (b, fn) => (Array.isArray(b) ? b.map(fn) : fn(b));

async function scene(browser, o) {
	// sim：wifi 手机连着 Wi-Fi；down 家里地址连不上；fake 冒充的（核对值算不对）；old 路由器没装这一版；reboot 路由器重启过（家里通行证不认）
	const sim = { wifi: true, down: false, fake: false, old: false, reboot: false, lp: '', n: 0, ...(o.sim || {}) };
	const tun = [], lan = [], errs = [];
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: o.app === false ? undefined : o.ua || APP_UA });
	await ctx.addInitScript(([hub, bridge]) => {
		localStorage.setItem('rp_dev', 'abcd1234.' + 'k'.repeat(32)); localStorage.setItem('rp_hub', hub); localStorage.setItem('rp_host', '1');
		if (bridge) window.RPLan = { onmessage: null, postMessage(s) { window.__lanSim(s).then((r) => { if (r && this.onmessage) this.onmessage({ data: r }); }); } };
	}, ['https://' + HUB, o.bridge !== false && o.app !== false]);
	const page = await ctx.newPage();
	page.on('pageerror', (e) => errs.push(e.message));
	await page.exposeFunction('__lanSim', async (s) => {
		const m = JSON.parse(s);
		if (m.op === 'wifi') return JSON.stringify({ id: m.id, wifi: sim.wifi });
		const b = JSON.parse(m.body || 'null');
		for (const x of [].concat(b)) lan.push({ path: m.path, ip: m.ip, port: m.port, m: x.method, pass: x.pass || '', t: Date.now() });
		if (sim.down || !sim.wifi) return JSON.stringify({ id: m.id, st: 0, body: '' });
		await W(5);
		let out;
		if (m.path === 'lan') out = { jsonrpc: '2.0', id: b.id, result: { chk: sha((sim.fake ? 'x'.repeat(32) : KEY) + ':' + b.params.n) } };
		else out = ans(b, (x) => (x.pass !== sim.lp || sim.reboot || !LAN_RD.includes(x.method) ? { jsonrpc: '2.0', id: x.id, error: { code: -32013, message: '通行证已过期' } } : { jsonrpc: '2.0', id: x.id, result: respond(x.method.replace(/^panel\//, ''), x.params || {}) }));
		return JSON.stringify({ id: m.id, st: 200, body: JSON.stringify(out) });
	});
	await page.route('**/*', async (route) => {
		const req = route.request(), u = new URL(req.url());
		if (u.hostname === SUB + '.' + HUB && u.pathname.startsWith('/panel/')) {
			const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p);
			if (!fs.existsSync(f)) return route.fulfill({ status: 404, body: 'nf' });
			return route.fulfill({ status: 200, headers: { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream' }, body: fs.readFileSync(f) });
		}
		if (u.hostname === SUB + '.' + HUB && u.pathname.startsWith('/cgi-bin/mcp/')) {
			const b = JSON.parse(req.postData() || '{}');
			for (const x of [].concat(b)) tun.push({ m: x.method, pass: x.pass || '', t: Date.now() });
			const out = ans(b, (x) => {
				if (x.method === 'panel/lan_pass') {
					if (sim.old) return { jsonrpc: '2.0', id: x.id, error: { code: -32601, message: '面板接口不存在 panel/lan_pass' } };
					sim.lp = crypto.randomBytes(16).toString('hex'); sim.n++; sim.reboot = false;
					return { jsonrpc: '2.0', id: x.id, result: { ip: '192.168.6.1', port: 906, lp: sim.lp, exp: Date.now() + 3600e3, chk: sha(KEY + ':' + x.params.n) } };
				}
				try { return { jsonrpc: '2.0', id: x.id, result: respond(x.method.replace(/^panel\//, ''), x.params || {}) }; } catch (e) { return { jsonrpc: '2.0', id: x.id, error: { code: e.code || -32000, message: e.message } }; }
			});
			return route.fulfill({ status: 200, headers: { 'content-type': 'application/json' }, body: JSON.stringify(out) });
		}
		if (u.hostname === SUB + '.' + HUB) return route.fulfill({ status: 403, headers: { 'content-type': 'application/json' }, body: '{"error":"x"}' });
		return route.abort('connectionfailed');
	});
	await page.goto(ORIGIN + '/panel/?p=home');
	return { page, ctx, sim, tun, lan, errs };
}
const lanPass = (L) => L.filter((x) => x.path === 'pass');
const HOME = ['panel/overview', 'panel/live', 'panel/home_stats'];

(async () => {
	fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
	const browser = await chromium.launch();

	// 0. 电脑版（7.1.1）连着家里网络：跟 App 一样走家里
	{
		const S = await scene(browser, { ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0 RouterPanelPC/7.1.1' }); await W(9000); const lp = lanPass(S.lan);
		ok('[电脑版在家] 先核对再走家里，只用家里通行证，都在只读名单里', S.lan.length && S.lan[0].m === 'panel/lan_hi' && lp.length && lp.every((x) => x.pass === S.sim.lp && LAN_RD.includes(x.m)), JSON.stringify(S.lan.slice(0, 4))); ok('[电脑版在家] 没有页面错误', !S.errs.length, S.errs.join(' | ')); await S.ctx.close();
	}
	// 1. App + 新路由器 + 连着家里 Wi-Fi
	{
		const S = await scene(browser, {});
		await W(11000);
		if (process.env.DBG) { console.log('DOM', await S.page.evaluate(() => JSON.stringify({ modal: !!document.querySelector('.modal'), mcls: (document.querySelector('.modal') || {}).className, hidden: document.hidden, tour: !!document.querySelector('.tour') }))); const t0 = Math.min(...S.tun.map((x) => x.t)); console.log('TUN', S.tun.map((x) => ((x.t - t0) / 1000).toFixed(1) + ' ' + x.m).join(' | ')); console.log('LAN', S.lan.map((x) => ((x.t - t0) / 1000).toFixed(1) + ' ' + x.m).join(' | ')); }
		const lp = lanPass(S.lan);
		ok('[在家] 经隧道领一次家里通行证', S.tun.filter((x) => x.m === 'panel/lan_pass').length === 1, JSON.stringify(S.tun.map((x) => x.m)));
		ok('[在家] 先问家里地址核对，再发家里通行证', S.lan.length && S.lan[0].path === 'lan' && S.lan[0].m === 'panel/lan_hi' && !S.lan[0].pass, JSON.stringify(S.lan.slice(0, 2)));
		ok('[在家] 发到路由器给的家里地址', S.lan.every((x) => x.ip === '192.168.6.1' && x.port === 906));
		ok('[在家] 首页刷新走家里', lp.some((x) => HOME.includes(x.m)), JSON.stringify(lp.map((x) => x.m)));
		ok('[在家] 走家里的只用家里通行证，普通通行证不出现在家里 Wi-Fi 上', lp.length && lp.every((x) => x.pass === S.sim.lp) && !S.lan.some((x) => x.pass === PASS));
		ok('[在家] 走家里的都在只读名单里', lp.every((x) => LAN_RD.includes(x.m)), JSON.stringify(lp.map((x) => x.m)));
		const t0 = lp.length ? lp[0].t : Infinity;
		const later = S.tun.filter((x) => x.t > t0);
		ok('[在家] 名单外的照旧走隧道、带普通通行证', later.length > 0 && later.every((x) => !LAN_RD.includes(x.m) && x.pass === PASS), JSON.stringify(later.map((x) => x.m)));
		ok('[在家] 名单里的走家里以后不再经隧道', !later.some((x) => LAN_RD.includes(x.m)), JSON.stringify(later.map((x) => x.m)));
		ok('[在家] 通行证只换一次（没被家里直连打乱）', S.tun.filter((x) => x.m === 'panel/pass_new').length === 1);
		ok('[在家] 页面上不显示走家里（用户定不显示）', !/家里直连|走家里/.test(await S.page.innerText('#app').catch(() => '')));
		ok('[在家] 没有页面错误', !S.errs.length, S.errs.join(' | '));
		await S.page.screenshot({ path: path.join(__dirname, 'shots', 'applan-home.png') });

		// 2. 出门：家里地址连不上 → 这一个马上改走隧道，之后不再试家里
		S.sim.down = true;
		const n0 = lanPass(S.lan).length, tl0 = S.tun.filter((x) => HOME.includes(x.m)).length;
		await W(17000);
		const n1 = lanPass(S.lan).length, tl1 = S.tun.filter((x) => HOME.includes(x.m)).length;
		ok('[出门] 家里地址无法连接 只失败一次，之后不再试', n1 - n0 === 1, (n1 - n0) + ' 次');
		ok('[出门] 失败的那个马上经隧道重发，首页照常刷新', tl1 - tl0 >= 2 && S.tun.filter((x) => HOME.includes(x.m)).length - tl0 >= 2, (tl1 - tl0) + ' 次');
		ok('[出门] 状态还是在线', /在线/.test(await S.page.textContent('#statusText').catch(() => '')), await S.page.textContent('#statusText').catch(() => ''));
		ok('[出门] 没有页面错误', !S.errs.length, S.errs.join(' | '));

		// 3. 回家：App 发现换了网络（rpNet）→ 重新核对 → 又走家里
		S.sim.down = false;
		const lp0 = S.sim.n;
		await S.page.evaluate(() => window.rpNet());
		await W(11000);
		ok('[回家] 换网络后重新领家里通行证、重新核对', S.sim.n === lp0 + 1 && S.lan.filter((x) => x.m === 'panel/lan_hi').length === 2);
		ok('[回家] 又走家里', lanPass(S.lan).slice(-1)[0]?.pass === S.sim.lp && Date.now() - lanPass(S.lan).slice(-1)[0].t < 10000);

		// 4. 路由器重启（家里通行证不认）：这一个改走隧道，普通通行证不受影响，过一会儿重新核对
		await W(5000); // 刚核对过 15 秒内的不马上重来（防来回折腾），路由器重启一般不会这么巧
		S.sim.reboot = true;
		const pn0 = S.tun.filter((x) => x.m === 'panel/pass_new').length, lpn0 = S.sim.n;
		await W(18000);
		ok('[路由器重启] 家里通行证不认：普通通行证没被当成过期', S.tun.filter((x) => x.m === 'panel/pass_new').length === pn0);
		ok('[路由器重启] 首页照常刷新（走隧道）', S.tun.filter((x) => HOME.includes(x.m) && x.t > Date.now() - 10000).length >= 1);
		ok('[路由器重启] 没有页面错误', !S.errs.length, S.errs.join(' | '));
		ok('[路由器重启] 不用等换网络，自己马上重新核对、又领到家里通行证', S.sim.n === lpn0 + 1 && !S.sim.reboot, '领了 ' + (S.sim.n - lpn0) + ' 次');
		await W(9000);
		ok('[路由器重启] 重新核对后又走家里', lanPass(S.lan).slice(-1)[0]?.pass === S.sim.lp);
		await S.ctx.close();
	}

	// 5. 冒充的（别人家同网段、故意冒充）：核对值不对，家里通行证一次都不发出去
	{
		const S = await scene(browser, { sim: { fake: true } });
		await W(10000);
		ok('[冒充] 核对过不了：不发家里通行证、不走家里', S.lan.filter((x) => x.m === 'panel/lan_hi').length === 1 && lanPass(S.lan).length === 0, JSON.stringify(S.lan.map((x) => x.m)));
		ok('[冒充] 首页照常走隧道', S.tun.filter((x) => HOME.includes(x.m)).length >= 2);
		ok('[冒充] 没有页面错误', !S.errs.length, S.errs.join(' | '));
		await S.ctx.close();
	}
	// 6. 在外面用流量（没连 Wi-Fi）：不问路由器要家里通行证
	{
		const S = await scene(browser, { sim: { wifi: false } });
		await W(6000);
		ok('[用流量] 没连 Wi-Fi：不领家里通行证、不发家里地址', !S.tun.some((x) => x.m === 'panel/lan_pass') && S.lan.length === 0, JSON.stringify(S.tun.map((x) => x.m)));
		await S.ctx.close();
	}
	// 7. 路由器还没装这一版：只试一次，换网络也不再试，一切照旧
	{
		const S = await scene(browser, { sim: { old: true } });
		await W(5000);
		await S.page.evaluate(() => window.rpNet()); await W(3000);
		ok('[旧路由器] 只问一次，之后不再问', S.tun.filter((x) => x.m === 'panel/lan_pass').length === 1 && S.lan.length === 0);
		ok('[旧路由器] 首页照常', S.tun.filter((x) => HOME.includes(x.m)).length >= 1);
		ok('[旧路由器] 没有页面错误', !S.errs.length, S.errs.join(' | '));
		await S.ctx.close();
	}
	// 8. 旧 App（没有 RPLan 通道）、浏览器：一切照旧
	for (const [tag, opt] of [['旧 App', { bridge: false }], ['浏览器', { app: false }]]) {
		const S = await scene(browser, opt);
		await W(5000);
		ok(`[${tag}] 不领家里通行证`, !S.tun.some((x) => x.m === 'panel/lan_pass') && S.lan.length === 0);
		ok(`[${tag}] 首页照常`, S.tun.filter((x) => HOME.includes(x.m)).length >= 1);
		ok(`[${tag}] 没有页面错误`, !S.errs.length, S.errs.join(' | '));
		await S.ctx.close();
	}

	await browser.close();
	let fail = 0;
	for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 300))); if (!c) fail++; }
	console.log(`\n${results.length - fail}/${results.length} 通过`);
	process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
