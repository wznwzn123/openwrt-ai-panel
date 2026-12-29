// かぐや：首页、直接说话做事、问清楚、撤回、改上一件、要确认的、查为什么、教她、自定义命令、头像、换模型、附件、家人、交给 AI
// 320 / 390 深色 / 430 / 1280 截图到 tests/panel/shots/kaguya-*.png；ONE=1 只跑 390 深色
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const { respond } = require('./mock');
const ROOT = process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel'), SHOT = path.join(__dirname, 'shots');
const results = [], problems = [], ok = (n, c, note) => { results.push(!!c); if (!c) problems.push(n + (note != null ? '：' + String(typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 420) : '')); if (process.env.V) console.log(c ? '✓' : '✗', n, c ? '' : note); };
const now = () => Math.floor(Date.now() / 1000), M = (n) => 'aa:bb:cc:00:00:' + String(n).padStart(2, '0'), SU = 's'.repeat(32);
let S; const reset = (x) => { S = { calls: [], pause: {}, rl: {}, black: [], led: true, mode: 'rule', wan: true, run: true, mem: 180e6, node: '香港 02', dead: false, slow: 88, sites: {}, guest: null, names: {}, rx: 400000, say: [], cmds: {}, first: true, ai: true, img: null, role: null, perms: [], ev: [], list: [], cur: null, conv: {}, hist: [], cl: 0, noled: false, ...x }; };
const DEV = [[1, 'iPad', 'tablet', 1], [2, '小米平板', 'tablet', 1], [3, '小米 14', 'phone', 1], [4, '客厅电视', 'tv', 1], [5, '书房电脑', 'pc', 1], [6, '儿子的手机', 'phone', 0], [7, '小爱音箱', 'speaker', 1]];
const devs = () => DEV.map(([i, n, k, on]) => ({ ip: '192.168.5.' + (10 + i), mac: M(i), name: S.names[M(i)] || n, orig: n, renamed: !!S.names[M(i)], icon: k, online: !!on, since: now() - 7200 * i, img: null }));
const NODES = () => [['香港 01', 55], ['香港 02', S.dead ? 0 : S.slow], ['日本 01', 62], ['台湾家宽 01', 71], ['美国 01', 160], ['剩余流量：88 GB', 1]];
const pz = () => ({ devs: Object.fromEntries(Object.entries(S.pause).filter(([, e]) => e.until > now()).map(([k, e]) => [k, { ...e, on: true, sched: [] }])), now: now() });
const kg = () => ({ say: S.role === 'sub' ? S.say.filter((x) => !x.acts.some((a) => a.i === 'cmd')) : S.say, first: S.first, ai: S.ai, city: null, av: S.img ? '1' : null, me: M(3), cmds: S.role === 'sub' ? {} : S.cmds, shell: S.role !== 'sub' });
const pub = () => ({ cur: S.cur, list: S.list, cap: 1000000, use: 32000, mode: 'ask', shell: true, hist: S.hist, run: null, hosted: false });
// S.px：没写 = OpenClash，null = 没装插件，passwall = 不是 Clash 内核的
const PXL = () => (S.px === null ? { active: null, list: [] } : S.px === 'passwall' ? { active: 'passwall', list: [{ id: 'passwall', name: 'PassWall', kind: 'other', enabled: true, running: S.run }] } : { active: 'openclash', list: [{ id: 'openclash', name: 'OpenClash', kind: 'clash', enabled: true, running: S.run }] });
function api(m, p) {
	const E = (e) => { throw new Error(e); };
	switch (m) {
	case 'devices': return { devices: devs() }; case 'black_state': return { entries: S.black.map((x) => ({ mac: x })), devices: devs(), ready: true, live: true, custom_on: true };
	case 'groups': return { groups: [{ name: '节点选择', type: 'Selector', now: S.node, nodes: NODES().map(([n, d]) => ({ name: n, type: 'Trojan', delay: d })) }] };
	case 'overview': return { clash: { running: S.run, mode: S.mode, connections: 120 }, wan: { up: S.wan, uptime: 90000 }, speed: { rx: S.rx, tx: 45000 }, system: { model: 'Xiaomi AX3000T', firmware: 'Kwrt 24.10', uptime: 345678, cpu: 12, cpus: 2, mem_total: 256e6, mem_avail: S.mem, temp: 52 }, px: PXL() };
	case 'px_nodes': return { cur: 'n2', list: [{ id: 'n1', name: '香港 01', kind: 'Xray', addr: 'hk.example.com', port: '443', group: '' }, { id: 'n2', name: '日本 02', kind: 'Xray', addr: 'jp.example.com', port: '443', group: '' }] };
	case 'home_stats': return { today: { dl: 8.1e9, ul: 0.7e9, counting: true, top: [] }, devices: { online: 6, wifi: 5, wired: 1, total: 7 } };
	case 'live': return { rx: S.rx, tx: 45000 }; case 'pause_list': return pz();
	case 'pause_set': if (p.resume) delete S.pause[p.mac]; else S.pause[p.mac] = { until: p.until, name: p.name }; return pz();
	case 'rl_get': return { devs: S.rl, caps: { ok: true } }; case 'rl_set': if (p.down || p.up) S.rl[p.mac] = { down: p.down, up: p.up }; else delete S.rl[p.mac]; return { devs: S.rl, caps: { ok: true } };
	case 'black_set': S.black = S.black.filter((x) => x !== p.mac); if (p.on) S.black.push(p.mac); return { ok: true };
	case 'dev_rename': if (p.name) S.names[p.mac] = p.name; else delete S.names[p.mac]; return { ok: true };
	case 'connections': S.cl++; return { total: 3, connections: [[4, 9e6], [3, 2.4e6], [5, 0.3e6]].map(([i, v]) => ({ id: 'c' + i, host: 'x', src: '192.168.5.' + (10 + i), src_name: DEV[i - 1][1], dl: 1e6 + v * S.cl, ul: 0, chain: [] })) };
	case 'traffic': return { today: '2026-12-24', at: now(), days: { '2026-12-24': { [M(4)]: [0, 4e9, 0, 1e9], [M(3)]: [0, 1e9, 0, 2e8], other: [0, 1e8, 0, 0] } }, names: Object.fromEntries(DEV.map((d) => [M(d[0]), d[1]])) };
	case 'speedtest': return { kind: p.kind, down: p.kind === 'direct' ? 486.2 : 92.4, up: p.kind === 'direct' ? null : 31, ping: 12, via: p.kind === 'direct' ? '宽带直连（阿里云、腾讯云镜像）' : '香港 02' };
	case 'site_check': return { sites: (p.sites || [{ key: 'baidu' }, { key: 'google' }]).map((s) => { const bad = S.sites[s.key] != null ? S.sites[s.key] : s.key !== 'baidu' && (S.dead || !S.run || S.mode === 'direct'); return { key: s.key, ok: !bad, code: bad ? 0 : 200, ms: bad ? null : s.key === 'baidu' ? 31 : 182 }; }) };
	case 'node_check': { const n = NODES().find((x) => x[0] === p.node); return { ok: !!(n && n[1]), delay: n ? n[1] : 0 }; }
	case 'set_mode': S.mode = p.mode; return { live: true }; case 'quick': return { ok: true, msg: '好' };
	case 'svcsw_get': return { led: { n: S.noled ? 0 : 3, on: S.led } }; case 'svcsw_set': S.led = p.led.on; return { led: { n: 3, on: S.led } };
	case 'guest_get': return S.guest || { can: true, on: false, net: '192.168.9.1', devs: 0 };
	case 'guest_set': S.guest = p.on ? { can: true, on: true, ssid: 'Home-Guest', key: 'abcd-efgh-jkmn', until: now() + p.hours * 3600, forever: !p.hours, net: '192.168.9.1', devs: 0 } : null; return S.guest || { can: true, on: false, net: '192.168.9.1' };
	case 'wd': return { events: S.ev, now: now(), state: {} }; case 'speed_last': return { direct: { down: 480 } };
	case 'myip': return { domestic: { ip: '36.1.2.3', geo: '中国 台湾 台北' }, overseas: [{ ip: '45.1.2.3', geo: '香港 某云', kind: '机房 IP' }] };
	case 'kg_get': return kg(); case 'kg_img': return { u: S.img };
	case 'kg_set': if (S.role === 'sub') E('仅主账号可以修改'); if (p.first != null) S.first = p.first; if (p.ai != null) S.ai = p.ai; if ('img' in p) S.img = p.img || null; if (p.del) S.say = S.say.filter((x) => x.id !== p.del);
		if (p.cmd) { if (p.sudo !== SU) E('请先验证身份'); if (p.cmd.del) { delete S.cmds[p.cmd.id]; return kg(); } const id = p.cmd.id || 'cmd' + (Object.keys(S.cmds).length + 1); S.cmds[id] = { n: p.cmd.n, c: p.cmd.c, ask: p.cmd.ask }; return { ...kg(), cid: id }; }
		if (p.say) { const x = { ...p.say, id: p.say.id || 'say' + (S.say.length + 1) }; S.say = S.say.filter((y) => y.id !== x.id).concat(x); } return kg();
	case 'kg_run': return { code: 0, out: 'hello <b>x</b>\n' };
	case 'aic_get': if (S.role === 'sub') E('仅主账号可以使用'); return pub(); case 'aic_use': S.cur = p.v; return pub(); case 'aic_eff': S.list.find((x) => x.v === p.v).ef = p.e || null; return { ...pub(), rt: 200 };
	case 'aic_up': return { id: 'up00000001' };
	case 'aic_send': { const cid = p.cid || 'conv000001', c = S.conv[cid] || (S.conv[cid] = []); c.push({ r: 'u', t: p.text }); c.push({ r: 'a', t: '电视走的是「香港 02」，晚上延迟高。', m: 'deepseek-flash', rm: 'deepseek-flash', ef: 'high', rt: 812 }); S.sent = p; S.hist = [{ id: cid, t: '电视', at: now() }]; return { cid, n: 1 }; }
	case 'aic_poll': { const c = S.conv[p.cid]; return { on: false, use: 32000, n: c.length, l: c.slice(p.after || 0), live: null, step: null, ask: null }; }
	case 'sudo_local': return { sudo: SU, exp: Date.now() + 600e3 };
	}
	return undefined;
}
function tools(n, a) { if (n === 'switch_proxy') S.node = a.node; return '好'; }
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const body = JSON.parse(b || '{}'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, ...o })); };
		if (body.method === 'tools/call') { S.calls.push(['tool:' + body.params.name, body.params.arguments]); return J({ result: { content: [{ type: 'text', text: tools(body.params.name, body.params.arguments) }] } }); }
		const m = body.method.replace(/^panel\//, ''), p = body.params || {}; S.calls.push([m, p]);
		try { const r = api(m, p); if (r !== undefined) return J({ result: r }); } catch (e) { return J({ error: { code: -32000, message: e.message } }); }
		if (m === 'whoami') return J({ result: { ...respond('whoami', p), ai: true, ...(S.role ? { role: S.role, perms: S.perms } : {}) } });
		return J({ result: respond(m, p) }); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
const W = (ms) => new Promise((r) => setTimeout(r, ms)), T1 = (n) => S.calls.filter((c) => c[0] === n);
const bad = (page) => page.evaluate(() => { const W = document.documentElement.clientWidth, out = []; if (document.documentElement.scrollWidth > W + 1) out.push('横向溢出 ' + document.documentElement.scrollWidth);
	document.querySelectorAll('.axhead *, #axBody *, .modal .modalbox *').forEach((e) => { const r = e.getBoundingClientRect(); if (!r.width || e.closest('.axatt,pre,x-rip,svg')) return; if (r.right > W + 0.5 || r.left < -0.5) out.push('超出：' + (e.className || e.tagName) + ' ' + (e.textContent || '').trim().slice(0, 16)); });
	document.querySelectorAll('.modal .btn, #axBody .btn, .axq span, .kyt b, .kyseg button, .kyar b, .kyh4').forEach((e) => { if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && e.clientWidth) out.push('截断：' + e.textContent.trim().slice(0, 20)); });
	return [...new Set(out)]; });
(async () => {
	fs.mkdirSync(SHOT, { recursive: true }); reset(); await new Promise((r) => server.listen(8213, r)); const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [430, 932, false], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, tag = `${w}${dark ? '-dark' : ''}`; let sn = 0;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light' }), page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		const shot = (n) => page.screenshot({ path: path.join(SHOT, `kaguya-${tag}-${String(++sn).padStart(2, '0')}-${n}.png`) }), lay = async (n) => { const b = await bad(page); ok('不溢出、不截断：' + n + T, !b.length, b.join('；')); };
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890'); localStorage.setItem('rp_ai', '1'); localStorage.setItem('rp_aic1', '1'); localStorage.setItem('rp_axv', '1'); localStorage.setItem('rp_tour', '1'); localStorage.setItem('rp_mem', JSON.stringify({ u: 'owner|', on: false, d: { l: [], off: ['mem', 'chk', 'tip'] } })); /* 记忆在 kymem.js 测 */ });
		const open = async () => { await page.goto('http://localhost:8213/panel/?p=main'); await W(1800); await page.evaluate(() => document.querySelector('#sidenav button[data-p="aic"]').click()); await W(1600); };
		const say = async (t, ms) => { await page.fill('#axText', t); await page.click('#axSend'); await W(ms || 900); }, last = () => page.evaluate(() => { const l = document.querySelectorAll('#axList .kyr'); return l.length ? l[l.length - 1].innerText : ''; });
		const tap = async (t, ms) => { await page.locator(`#axList .kyr >> button:has-text("${t}")`).last().click(); await W(ms || 900); };
		reset({ ev: [{ t: now() - 3600, lvl: 'info', kind: 'newdev', msg: '新设备连上了', detail: 'Redmi-Note 192.168.5.30' }] }); await open();
		let t = await page.innerText('#axBody'); ok('首页：名字、状态、要处理的事、六个能直接点的' + T, /かぐや/.test(t) && /网络正常 在线 6 台 今日用量/.test(t) && /新设备已连接/.test(t) && /暂停 iPad/.test(t) && (await page.$$('.kyqs .axq')).length === 6, t.slice(0, 300));
		ok('没接 AI 也有输入框和「＋」' + T, await page.isVisible('#axText') && await page.isVisible('[data-ax="plus"]') && /未接入 AI/.test(t) && /可以说什么/.test(t), t.slice(-80)); await lay('首页'); await shot('home');
		await say('平板停半小时'); t = await last(); ok('两台平板：问哪台' + T, /有 2 台，哪台/.test(t) && /iPad/.test(t) && /两台都要/.test(t) && !T1('pause_set').length, t); await shot('ask');
		await tap('小米平板', 1200); t = await last(); const u = (S.pause[M(2)] || {}).until; ok('点了那台：停半小时' + T, Math.abs(u - now() - 1800) < 30 && /小米平板 已暂停/.test(t) && /到 (?:明天 )?\d\d:\d\d/.test(t) && !S.pause[M(1)], t); await lay('暂停'); await shot('paused');
		await say('再加半小时', 1200); ok('接上一句：再加半小时' + T, Math.abs(S.pause[M(2)].until - u - 1800) < 40, [S.pause[M(2)].until - u]);
		await say('不对 是 iPad', 1300); ok('「不对，是」：换成那台，原来的放开' + T, !!S.pause[M(1)] && !S.pause[M(2)], S.pause);
		await say('撤回', 1000); ok('撤回：放开了，卡片写已撤销' + T, !S.pause[M(1)] && /已撤回/.test(await last()) && /已撤销/.test(await page.innerText('#axList')), await last()); await shot('undo');
		await say('现在谁在用流量', 3600); t = await last(); ok('谁在用流量：按设备排' + T, /客厅电视/.test(t) && /MB\/s/.test(t) && t.indexOf('客厅电视') < t.indexOf('小米 14'), t); await lay('谁在用'); await shot('who');
		await say('重启路由器', 800); t = await last(); ok('重启：先写后果再问' + T, /重启路由器/.test(t) && /全家断网约 2 分钟/.test(t) && !T1('tool:reboot_router').length, t); await lay('确认'); await shot('confirm');
		await say('算了', 800); ok('说「算了」就不做' + T, !T1('tool:reboot_router').length && /已取消/.test(await page.innerText('#axList'))); await say('重启路由器', 700); await say('好', 900); ok('说「好」才做' + T, T1('tool:reboot_router').length === 1);
		await say('换最快的节点', 1400); ok('换最快的：不会挑到「剩余流量」那种' + T, S.node === '香港 01' && /香港 01/.test(await last()), S.node + ' ' + await last()); await tap('撤销', 900); ok('换节点能撤销' + T, S.node === '香港 02', S.node); await shot('best');
		await say('暂停小米14', 800); t = await last(); ok('停的是正在用的这台 先问' + T, /正在使用的这台手机/.test(t) && !S.pause[M(3)], t); await tap('取消', 700); ok('取消了没停' + T, !S.pause[M(3)]);
		await say('关灯然后把客厅电视限速 10M', 1700); ok('一句话两件事：按顺序做' + T, S.led === false && (S.rl[M(4)] || {}).down === 10000, [S.led, S.rl]); await shot('two');
		await say('客人来了', 900); await tap('1 天', 700); await tap('开启', 1100); t = await last(); ok('来客人：问开多久、写会断几秒，开好给密码和二维码' + T, S.guest && /Home-Guest/.test(t) && /abcd-efgh-jkmn/.test(t) && /二维码/.test(t), t); await lay('访客'); await shot('guest');
		await say('面板是什么版本', 900); t = await last(); ok('型号和版本：面板版本写得出来' + T, /Xiaomi AX3000T/.test(t) && /面板\s*(?:v\d|dev\b)/.test(t) && !/-h\d/.test(t), t);
		// 查为什么：查完一步看结果再定下一步
		await say('网怎么这么慢', 5200); t = await last(); ok('都正常：说正常，列依据，有每一步' + T, /路由器这边都正常/.test(t) && /检查宽带和插件/.test(t) && /测试当前节点/.test(t) && /百度/.test(t), t); await lay('查原因'); await shot('why-ok');
		S.dead = true; await say('谷歌打不开', 3500); t = await last(); ok('节点死了：再去测别的，说换哪个' + T, /「香港 02」连不上/.test(t) && /「香港 01」是通的/.test(t) && /测试其他节点/.test(t) && !/检查占用网速的设备/.test(t), t); await shot('why-node'); await tap('切换', 1200); ok('点「换过去」就换' + T, S.node === '香港 01', S.node); S.dead = false;
		S.wan = false; await say('上不了网了', 2500); t = await last(); ok('宽带断了：不再往下查' + T, /宽带未连接/.test(t) && /光猫/.test(t) && !/打开百度/.test(t), t); S.wan = true;
		S.pause[M(4)] = { until: now() + 600 }; await say('客厅电视上不了网', 2000); t = await last(); ok('那台被暂停了：直接说，给恢复' + T, /客厅电视 被暂停了/.test(t) && /恢复上网/.test(t) && !/看宽带/.test(t), t); await shot('why-dev'); delete S.pause[M(4)];
		S.mode = 'direct'; await say('油管打不开', 2500); t = await last(); ok('直连模式 说清楚，能换回规则' + T, /直连模式/.test(t) && /切换到规则模式/.test(t), t); S.mode = 'rule';
		// 12/25：没装插件的打不开谷歌是正常的，不能拿它当网慢的原因；PassWall 这类节点不通要说节点
		const px = async (v) => { S.px = v; await open(); };
		await px(null); S.sites = { google: true }; await say('网怎么这么慢', 5200); t = await last(); ok('没装插件 问网慢：不说没装插件，查到底' + T, /路由器这边都正常/.test(t) && !/没装代理插件/.test(t), t); await lay('没装插件'); await shot('why-nopx');
		S.rx = 58e6; await say('网怎么这么慢', 5200); t = await last(); ok('没装插件 有人占满下载：说有设备在下载' + T, /有设备在大量下载/.test(t), t); S.rx = 400000;
		await say('谷歌打不开', 2500); t = await last(); ok('没装插件 问谷歌：说没装代理插件' + T, /没装代理插件/.test(t), t);
		S.sites = { google: true, taobao: true }; await say('淘宝打不开', 2500); t = await last(); ok('没装插件 只有淘宝打不开：说淘宝自己的问题' + T, /只有淘宝打不开/.test(t) && !/没装代理插件|地区/.test(t), t); await lay('只有淘宝打不开'); await shot('why-cnsite');
		await px('passwall'); S.sites = { google: true }; await say('谷歌打不开', 2600); t = await last(); ok('PassWall 节点不通：说现在的节点，给切换节点' + T, /PassWall 在运行，但海外网站打不开/.test(t) && /「日本 02」/.test(t) && /切换节点/.test(t) && !/都正常/.test(t), t); await lay('PassWall 节点不通'); await shot('why-passwall');
		await tap('切换节点', 1200); ok('点「切换节点」打开 PassWall 的节点列表' + T, /PassWall 的节点/.test(await page.innerText('.modal')), ''); await shot('why-passwall-nodes'); await page.locator('.modal [data-v="close"]').first().click(); await W(700);
		S.sites = { chatgpt: true }; await say('ChatGPT 打不开', 2600); t = await last(); ok('PassWall 只有 ChatGPT 打不开：说地区' + T, /谷歌打得开，只有ChatGPT打不开|谷歌打得开，只有 ?ChatGPT ?打不开/.test(t) && /切换节点/.test(t), t);
		S.sites = {}; await say('网怎么这么慢', 5200); t = await last(); ok('PassWall 没毛病：说正常' + T, /路由器这边都正常/.test(t), t); await px(undefined);
		// 没听懂、教她
		await say('让小孩歇会儿', 900); t = await last(); ok('「小孩」「歇会儿」：停儿子的手机半小时' + T, !!S.pause[M(6)] && /儿子的手机 已暂停/.test(t), t); await say('撤回', 900);
		// 说的那台家里没有：问，不拿别的顶上；问「哪台」时说了别的，不当成回答
		{ const n0 = T1('pause_set').length, np = () => T1('pause_set').length - n0;
			await say('暂停海信电视', 900); t = await last(); ok('家里没有海信电视：先问是不是这台' + T, /没有叫「海信」的，是这台吗/.test(t) && /客厅电视/.test(t) && !np(), t); await shot('notfound');
			await say('别停电视', 900); ok('问的时候说「别停电视」：不动' + T, !np(), S.pause); await say('暂停海信电视', 900); await say('是', 1200); ok('说「是」才停' + T, np() === 1 && !!S.pause[M(4)], S.pause); await say('撤回', 900);
			const n1 = np(); await say('平板停半小时', 900); await say('看看小米平板用了多少流量', 1500); ok('问哪台时改问别的：不停' + T, np() === n1 && !S.pause[M(2)], S.pause); await say('平板停半小时', 900); await say('小米那台', 1200); ok('回答「小米那台」：停它' + T, !!S.pause[M(2)], S.pause); await say('撤回', 900); }
		await say('咕噜咕噜叽里呱啦', 900); t = await last(); ok('完全不懂：教她、接一个 AI' + T, /教她这句/.test(t) && /接入 AI/.test(t), t); await tap('教她这句', 900); await lay('选动作'); await shot('teach-pick');
		await page.click('.modal [data-add="pause"]'); await W(700); await page.locator('.modal .mact').first().click(); await page.locator('.modal [data-ok]').last().click(); await W(900); t = await page.innerText('.modal'); ok('选了设备回到这一句，默认一直停' + T, /暂停上网/.test(t) && /iPad/.test(t) && /一直停/.test(t) && /咕噜咕噜/.test(t), t); await lay('教她'); await shot('teach-edit');
		await page.click('.modal [data-more]'); await W(600); await page.click('.modal [data-add="ledon"]'); await W(600); await page.fill('.modal [data-s]', '孩子休息啦'); await page.click('.modal [data-save]'); await W(900);
		ok('存好：两种说法、两件事' + T, S.say.length === 1 && S.say[0].say.length === 2 && S.say[0].acts.map((a) => a.i).join() === 'pause,ledon' && S.say[0].acts[0].dev[0] === M(1), S.say); await say('孩子休息啦', 1600); ok('下次说就直接做' + T, !!S.pause[M(1)] && S.led === true, [S.pause, S.led]); await say('全部撤回', 1300);
		await say('以后我说睡觉了就关灯和暂停客厅电视', 900); t = await last(); ok('聊天里直接教：列出来，点保存才算' + T, /听到「睡觉了」/.test(t) && /关闭指示灯/.test(t) && /客厅电视/.test(t) && S.say.length === 1, t); await shot('teach-say'); await tap('保存', 900); ok('保存了' + T, S.say.length === 2, S.say);
		await say('忘掉睡觉了这句', 800); await tap('删除', 900); ok('忘掉一句' + T, S.say.length === 1, S.say);
		// 设置、命令、头像
		await page.locator('#axList .kyw').last().click(); await W(700); t = await page.innerText('.modal'); ok('点头像：教过的话、交给谁' + T, /自定义的话/.test(t) && /添加新句子/.test(t) && /未接入/.test(t), t); await lay('设置'); await shot('set');
		await page.click('.modal [data-s="new"]'); await W(700); await page.click('.modal:last-of-type [data-newcmd]'); await W(700); await page.fill('.modal [data-n]', '打招呼'); await page.fill('.modal [data-c]', 'echo hello'); await lay('写命令'); await shot('cmd');
		await page.locator('.modal [data-ok]').last().click(); await W(700); ok('存命令前要确认本人' + T, await page.isVisible('.modal [data-pw]')); await page.fill('.modal [data-pw]', 'rootpw'); await page.locator('.modal [data-ok]').last().click(); await W(1100); await page.fill('.modal [data-s].input', '打个招呼'); await page.locator('.modal [data-save]').click(); await W(1000);
		ok('命令只存编号，不把原文写进那句话' + T, S.say.length === 2 && S.say[1].acts[0].id === 'cmd1' && !JSON.stringify(S.say).includes('echo'), S.say); await page.locator('.modal [data-v="close"]').first().click(); await W(600);
		await say('打个招呼', 900); t = await last(); ok('跑命令前先问，写原文' + T, /echo hello/.test(t) && !T1('kg_run').length, t); await tap('运行', 1100); t = await last(); ok('跑完显示结果，不当网页代码' + T, /hello <b>x<\/b>/.test(t) && T1('kg_run').length === 1 && !T1('kg_run')[0][1].command, t); await lay('命令结果'); await shot('cmd-out');
		// 附件
		{ await page.click('[data-ax="plus"]'); await W(600); const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.modal .mact:has-text("文件")').last().click()]); await fc.setFiles({ name: 'a.log', mimeType: 'text/plain', buffer: Buffer.from('hello log') }); await W(1000); } await say('关灯', 900); t = await last(); ok('没接 AI 带附件：不当成关灯，附件留着' + T, /查看图片和文件需要接入 AI/.test(t) && S.led === true && !!(await page.$('.axa')), t); await shot('att'); await page.click('[data-axrm]'); await W(400);
		await page.evaluate(() => { document.querySelector('#axList').scrollIntoView(); }); await page.click('#p-aic [data-ax="new"]'); await W(900); ok('开新的：回到首页' + T, !!(await page.$('.kyhome')) && !(await page.$('.kyr')));
		// 接了 AI
		S.list = [{ v: 'deepseek', n: 'DeepSeek', model: 'deepseek-flash', k4: '1234', ef: 'high', efs: ['off', 'low', 'high', 'max'] }, { v: 'kimi', n: 'Kimi', model: 'kimi-k3', k4: '5678', ef: null, efs: [] }]; S.cur = 'deepseek'; await open(); t = await page.innerText('.axft'); ok('左下角写交给谁、想多深' + T, /DeepSeek 高/.test(t) && /今天 3.2 万/.test(t), t); await lay('接了 AI');
		await say('关灯', 1000); ok('接了 AI：常用的她照样直接做' + T, S.led === false && !S.sent, S.sent); await say('电视晚上看视频老卡 为什么', 1900); t = await page.innerText('#axList'); ok('要分析的交给 AI，前面做过的一起带' + T, S.sent && S.sent.text === '电视晚上看视频老卡 为什么' && /前面聊的和做过的】[^]*关灯/.test(S.sent.kx || '') && /标准做法】/.test(S.sent.kx) && /网慢的标准查法/.test(S.sent.kx) && /晚上延迟高/.test(t) && /强度 高/.test(t), S.sent); await lay('AI 回答'); await shot('ai');
		await page.click('#aiTab [data-axt="link"]'); await W(900); await page.click('#aiTab [data-axt="chat"]'); await W(900); const o = await page.evaluate(() => [...document.querySelectorAll('#axList > *')].map((e) => e.className.split(' ')[0]).join()); ok('整页重画：先后不变' + T, /^chrow,kyr,chrow,axai$/.test(o), o);
		await page.click('[data-ax="menu"]'); await W(700); t = await page.innerText('.modal'); ok('换 AI：不交给、每家、模型、强度、常用的直接做' + T, /不交给 AI/.test(t) && /DeepSeek/.test(t) && /Kimi/.test(t) && /思考强度/.test(t) && /常用句子由かぐや执行/.test(t) && /AI 的权限/.test(t) && /每日上限/.test(t) && /用 Claude 打开/.test(t), t); await lay('换 AI'); await shot('ai-sheet');
		await page.click('.modal [data-ef="max"]'); await W(700); ok('换强度 当场向厂家核对' + T, T1('aic_eff').length === 1 && S.list[0].ef === 'max'); await page.click('.modal [data-u=""]'); await W(700); ok('不交给 AI' + T, S.ai === false && /未提交给 AI/.test(await page.innerText('.axft'))); await page.click('.modal [data-u="kimi"]'); await W(700); ok('换成 Kimi' + T, S.cur === 'kimi' && S.ai === true && /Kimi/.test(await page.innerText('.axft')));
		await page.click('.modal .sw input', { force: true }); await W(600); ok('关掉「直接做」：每句都交给 AI' + T, S.first === false); await page.click('.modal [data-v="close"]'); await W(500); S.sent = null; await say('开灯', 1500); ok('照做' + T, S.sent && S.sent.text === '开灯' && S.led === false, S.sent);
		// 家人：只看、没有家长控制
		reset({ role: 'sub', perms: ['node'] }); await page.evaluate(() => localStorage.setItem('rp_role', JSON.stringify({ role: 'sub', perms: ['node'] }))); await open(); t = await page.innerText('#p-aic'); ok('家人：有かぐや，没有「接入 AI」「交给谁」，「＋」只能识别二维码' + T, /かぐや/.test(t) && !(await page.isVisible('#aiTab')) && (await page.getAttribute('[data-ax="plus"]', 'aria-label')) === '识别二维码' && !(await page.isVisible('.axmd')) && !/暂停 iPad/.test(t), t.slice(0, 200)); await lay('家人'); await shot('sub');
		await say('暂停 iPad', 900); t = await last(); ok('家人没权限的：写清楚，不去做' + T, /主账号未开放「家长控制」/.test(t) && !T1('pause_set').length, t); await say('教你一句', 700); ok('家人不能教' + T, /只有主账号能教/.test(await last())); await say('换最快的节点', 1300); ok('家人有权限的照做' + T, S.node === '香港 01', S.node); await page.evaluate(() => localStorage.removeItem('rp_role'));
		await ctx.close();
	}
	await browser.close(); server.close(); const p = results.filter(Boolean).length; console.log(`${p}/${results.length} 通过` + (problems.length ? '\n没过：\n' + problems.join('\n') : '')); process.exit(problems.length ? 1 : 0);
})();
