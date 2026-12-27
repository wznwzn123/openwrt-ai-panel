// 7.1.1 第 36 项 八张专门的弹窗：设备「更多」（实时网速、四格）、限速转盘、暂停圆环、24 小时圈、名称和图标、切换节点、添加订阅、新版本
// node tests/panel/lqsheet.js [出图目录]；ONLY=390 只跑一种屏幕
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const mock = require('./mock');
const ROOT = process.env.PANEL_WWW ? path.join(process.env.PANEL_WWW, 'panel') : path.join(__dirname, '..', '..', 'src', 'www', 'panel');
const OUT = process.argv[2]; if (OUT) fs.mkdirSync(OUT, { recursive: true });
const SRC = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'), CUT = SRC.lastIndexOf('})();\n</script>'), OPENED = SRC.slice(0, CUT) + ';Object.assign(window,{pauseSheet,planSheet,rlSheet,devIconSheet,nodeSheet,subAddSheet,updSheet,lqPg:1,ndLoad,PZget:()=>PZ,setUPD:(u)=>{UPD=u},$});' + SRC.slice(CUT);
let n = 0, bad = 0; const ok = (t, c, note) => { n++; if (!c) { bad++; console.log('✗ ' + t + (note !== undefined ? '：' + (typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 400) : '')); } };
const A = 'aa:bb:cc:dd:ee:01', T2 = '11:22:33:44:55:66', OFF = '5c:cf:7f:12:34:56', WIRE = '00:11:32:aa:bb:cc', S = {};
// 用真的更新说明（跟官网 notesOf 切法一样），改了更新说明这里跟着变
const NOTES = /## 这个版本的更新\n([\s\S]*?)(?=\nv\d+\.\d+\.\d+ 的更新|\n## |$)/.exec(fs.readFileSync(path.join(__dirname, '../../tools/release-notes.md'), 'utf8'))[1].trim().replace(/\*\*/g, '').replace(/^- /gm, '• ');
const reset = () => Object.assign(S, { calls: [], pz: {}, rl: { devs: {}, caps: { ok: true, mode: 'nft' } }, by: 1e6, bl: [], names: {}, fail: null, now: '香港 02', subs: 0, live: 1 });
const nodes = () => [['香港 01', 42], ['香港 02', 38], ['🇹🇼 台湾 01 | IEPL 专线 倍率 1.5x', 51], ['日本 01', 66], ['日本 02', 72], ['新加坡 01', 88], ['韩国 01', 93], ['美国 01', 168], ['英国 01', 214], ['US_LA_03', 0], ['自建', null]].map(([name, delay]) => ({ name, type: 'Trojan', delay, group: false }));
function handle(m, p) {
	S.calls.push([m, p]); if (S.fail && S.fail === m) throw new Error('无法连接路由器');
	if (m === 'black_state') return { entries: S.bl, ready: true, live: true, custom_on: true, devices: [{ ip: '192.168.5.8', mac: A, name: '儿子的平板', online: true, stats: { conns: 9, dl: 1e8, ul: 1e7, proxied: 3 } }, { ip: '192.168.5.20', mac: T2, name: '客厅电视', online: true }, { ip: '192.168.5.32', mac: WIRE, name: 'DiskStation 群晖 NAS 存储服务器', online: true }, { ip: '192.168.5.30', mac: OFF, name: '客房音箱', online: false }].map((d) => ({ ...d, ...(S.names[d.mac] || {}) })) };
	if (m === 'dev_rename') { const x = S.names[p.mac] = S.names[p.mac] || {}; if ('name' in p) { x.name = p.name || 'orig'; x.renamed = !!p.name; } if ('icon' in p) x.icon = p.icon; return { ok: true, img: null }; }
	if (m === 'dev_live') { if (p.last) return { src: null, last: new Date(Date.now() - 2 * 864e5).toLocaleDateString('sv'), today: 0 }; if (p.mac === WIRE || !S.live) return { src: null, today: 5e8, t: 1 }; S.by += 3.2e6 * 2; return { src: 'nft', up: 1, down: S.by, t: performance.now() / 1000, today: 1.6 * 1024 ** 3 }; }
	if (m === 'pause_list') return { devs: S.pz, now: Date.now() / 1000 };
	if (m === 'pause_set') { const e = S.pz[p.mac] = S.pz[p.mac] || { name: p.name }; if (p.resume) { delete e.until; e.on = false; } if (p.until) { e.until = p.until; e.on = true; } if (p.sched) e.sched = p.sched; if ('plan' in p) { if (p.plan) e.plan = Array.isArray(p.plan) ? { slots: p.plan } : { off: p.plan.off, slots: [{ d: [1, 2, 3, 4, 5, 6, 7], from: '07:00', to: '22:00' }] }; else delete e.plan; e.pn = p.plan ? { ok: true, at: Math.floor(new Date().setHours(22, 0, 0, 0) / 1000), ext: null } : null; } if (p.ext) e.pn.ext = e.pn.at += p.ext * 60; if (!e.until && !(e.sched || []).length && !e.plan) delete S.pz[p.mac]; return { devs: S.pz, now: Date.now() / 1000 }; }
	if (m === 'rl_get') return S.rl; if (m === 'rl_set') { if (p.down || p.up) S.rl.devs[p.mac] = { down: p.down, up: p.up }; else delete S.rl.devs[p.mac]; return S.rl; }
	if (m === 'black_set') { S.bl = p.on ? [{ mac: p.mac, ip: p.ip }] : []; return { ok: true, pinned: false }; }
	if (m === 'groups') return { groups: [{ name: '节点选择', type: 'Selector', now: S.now, nodes: nodes() }, { name: 'AI 服务', type: 'Selector', now: '美国 01', nodes: nodes().slice(5) }] };
	if (m === 'sub_update') { S.subs++; return { ok: true }; } if (m === 'oc_sec') return { ok: true, sid: 'cfgx' };
	return mock.respond(m, p);
}
const tool = (name, a) => { S.calls.push(['tool:' + name, a]); if (S.fail === 'tool:' + name) throw new Error('切换失败'); if (name === 'switch_proxy') S.now = a.node; return { content: [{ type: 'text', text: 'ok' }] }; };
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => {
	const u = new URL(req.url, 'http://x'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const one = (q) => { try { return { jsonrpc: '2.0', id: q.id, result: q.method === 'tools/call' ? tool(q.params.name, q.params.arguments) : handle(q.method.replace(/^panel\//, ''), q.params || {}) }; } catch (e) { return { jsonrpc: '2.0', id: q.id, error: { code: -32000, message: e.message } }; } }; const q = JSON.parse(b || '{}'); return J(Array.isArray(q) ? q.map(one) : one(q)); }
	if (u.pathname.startsWith('/cloud/')) return J({ ok: true, subs: [] });
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(p === 'index.html' ? OPENED : fs.readFileSync(f));
}); });
const W = (ms) => new Promise((r) => setTimeout(r, ms)), last = (m) => S.calls.filter((c) => c[0] === m).pop();
(async () => {
	await new Promise((r) => server.listen(8392, r)); const browser = await chromium.launch();
	for (const [w, h, dark] of [[320, 568, 0], [390, 844, 1], [430, 932, 0], [1280, 800, 0], [844, 390, 0]]) {
		if (process.env.ONLY && +process.env.ONLY !== w) continue; reset();
		const T = `［${w}${dark ? ' 深色' : ''}］`, ph = w < 900, ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: ph, hasTouch: ph, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: 1.5, locale: 'zh-CN', timezoneId: 'Asia/Shanghai', permissions: ['clipboard-read', 'clipboard-write'] }), page = await ctx.newPage();
		page.on('pageerror', (e) => ok(T + '页面报错', 0, e.message));
		await page.addInitScript(() => { localStorage.setItem('rp_token', 'testtoken1234567890abc'); localStorage.setItem('rp_tour', '9'); if (matchMedia('(prefers-color-scheme: dark)').matches) localStorage.setItem('rp_dark', '1'); });
		await page.goto('http://localhost:8392/panel/?p=dev'); await W(2200); await page.evaluate(() => document.querySelectorAll('.modal,.tour').forEach((x) => x.remove()));
		const shot = async (x) => { if (OUT) await page.screenshot({ path: path.join(OUT, `${w}-${x}.png`) }); }, box = '.modal:not(.closing) .lqpg:not(.lqoff):not(.lqabs)', q = (s) => page.locator(box + ' ' + s), txt = (s) => q(s).first().innerText();
		// 每张都查：在屏幕里、不横着滚、最下面的按钮看得到
		const fits = async (t) => { const r = await page.evaluate((b) => { const e = [...document.querySelectorAll(b)].pop(), c = e.closest('.modalbox').getBoundingClientRect(), l = e.querySelector('.lqb'), f = e.querySelector('.lqft'), k = f && f.getBoundingClientRect(), cut = [...e.querySelectorAll('button,b,span,em,small,h3')].filter((x) => x.offsetParent && x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflow !== 'visible' && !x.classList.contains('ell') && x.clientWidth).map((x) => x.className + ':' + x.textContent.slice(0, 20)); return { in: c.left >= -1 && c.right <= innerWidth + 1 && c.top >= -1 && c.bottom <= innerHeight + 1, x: l.scrollWidth <= l.clientWidth + 1, f: !k || (k.bottom <= c.bottom && k.height > 40), doc: document.documentElement.scrollWidth <= innerWidth + 1, cut }; }, box); ok(T + t + '：在屏幕里、不横着滚、按钮看得到、字没被切', r.in && r.x && r.f && r.doc && !r.cut.length, r); };
		const more = async (i) => { await page.locator(`#dvList [data-i="${i}"] [data-more]`).click(); await W(900); }, esc = async () => { await page.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m._close && m._close(null))); await W(500); };
		// 圆环上某个角度（0 在正上方，顺时针）
		const ringAt = async (a) => { const r = await q('.lqdl').boundingBox(), t = (a - 90) * Math.PI / 180, R = r.width / 220 * 98; return [r.x + r.width / 2 + R * Math.cos(t), r.y + r.height / 2 + R * Math.sin(t)]; }, drag = async (a, b) => { await q('.lqdl').scrollIntoViewIfNeeded(); await page.mouse.move(...await ringAt(a)); await page.mouse.down(); for (let i = 1; i <= 12; i++) await page.mouse.move(...await ringAt(a + (b - a) * i / 12)); await page.mouse.up(); await W(500); };

		/* 设备「更多」 */
		await more(0); await W(1600); await fits('更多'); await shot('more');
		ok(T + '更多：四格和现在的状态', JSON.stringify(await q('.lqtl').allInnerTexts()) === JSON.stringify(['暂停上网\n未暂停', '限速\n不限', '上网计划\n未设置', '走代理\n已开启']), await q('.lqtl').allInnerTexts());
		ok(T + '更多：实时网速和今日流量', /MB\/s/.test(await txt('.lqhe .nu')) && parseFloat(await txt('.lqhe .nu')) > 0 && /1\.6 GB/.test(await txt('.lqhe .td')), await txt('.lqhe'));
		ok(T + '更多：查看连接带数量、名称和图标', /查看连接\s*9/.test(await txt('.lqls')) && /名称和图标/.test(await txt('.lqls')) && !/删除/.test(await txt('.lqls')));
		/* 限速：推进来的一页 */
		await q('[data-t=rl]').click(); await W(700); await fits('限速'); await shot('rl');
		ok(T + '限速：打开时不限在头上', /不限/.test(await txt('.lqdl .dc')) && await q('.lqch button.on').innerText() === '不限');
		const hs = await page.evaluate((b) => { const e = document.querySelector(b + ' .k1'); return +e.getAttribute('cx'); }, box); await drag(125, 125 - 250 * 5 / 12);
		const c1 = await page.evaluate((b) => +document.querySelector(b + ' .k1').getAttribute('cx'), box); const R0 = [c1, hs, await q('[data-r=down]').inputValue(), await txt('.lqdl .dc b'), await txt('.lqdl .du')]; ok(T + '限速：转盘按住转，数字和格子跟着变', Math.abs(c1 - hs) > 20 && R0[2] === '20' && R0[3] === '20' && /^约\s2\.5\sMB\/s$/.test(R0[4]), R0);
		await q('[data-r=up]').fill('2.5'); await W(300); ok(T + '限速：填上传，转盘改管上传', /2\.5/.test(await txt('.lqdl .dc b')) && /上传/.test(await txt('.lqdl .dc span')));
		await q('[data-r=up]').fill('abc'); await q('[data-ok]').click(); await W(300); ok(T + '限速：填错标红、不让存', await q('.lqnf label.er').count() === 1 && !last('rl_set')); await shot('rl-bad');
		await q('[data-r=up]').fill('2.5'); await q('[data-ok]').click(); await W(900);
		ok(T + '限速：存下去的单位对，退回上一页那一格写着新的', last('rl_set')[1].down === 20000 && last('rl_set')[1].up === 2500 && /↓20 ↑2\.5 Mbps/.test(await txt('[data-t=rl]')) && await q('.lqhe').count() === 1, [last('rl_set'), await txt('[data-t=rl]')]);
		await q('[data-t=rl]').click(); await W(700); await q('.lqch button').nth(1).click(); await W(400); ok(T + '限速：快捷 10', await q('[data-r=down]').inputValue() === '10' && /取消限速/.test(await txt('.lqft'))); await shot('rl-set'); await q('.lqbk').click(); await W(700); ok(T + '返回：回到「更多」，不保存', S.rl.devs[A].down === 20000 && await q('.lqgr').count() === 1);
		/* 暂停上网 */
		await q('[data-t=pz]').click(); await W(700); await fits('暂停'); await shot('pz');
		ok(T + '暂停：一打开 1 小时，两格对得上', await q('[data-min]').inputValue() === '60' && /1 小时/.test(await txt('.lqdl .dc b')) && await q('.lqch button.on').innerText() === '1 小时');
		await drag(90, 180); ok(T + '暂停：圆环拖到 2 小时，恢复时间跟着', await q('[data-min]').inputValue() === '120' && await page.evaluate((b) => { const t = document.querySelector(b + ' [data-till]').value, x = new Date(Date.now() + 72e5); return Math.abs((+t.slice(0, 2) * 60 + +t.slice(3)) - (x.getHours() * 60 + x.getMinutes())) < 2; }, box), await q('[data-min]').inputValue());
		await q('[data-min]').fill('0'); await q('[data-ok]').click(); await W(300); ok(T + '暂停：0 分钟标红、不让存', await q('.lqnf label.er').count() === 1 && !last('pause_set'));
		await q('[data-min]').fill('25'); await W(200); await q('[data-from]').fill('23:30'); await q('[data-pz=add]').click(); await W(600); ok(T + '暂停：每天定时断网能加', JSON.stringify(last('pause_set')[1].sched) === '[{"from":"23:30","to":"07:00"}]' && /23:30–07:00/.test(await txt('[data-list]'))); await shot('pz-sched');
		await q('[data-ok]').click(); await W(900); ok(T + '暂停：存下去，退回来那一格写剩余时间', Math.abs(last('pause_set')[1].until - Date.now() / 1000 - 1500) < 5 && /剩余 25 分钟/.test(await txt('[data-t=pz]')) && await q('.lqtl.wn').count() === 1, await txt('[data-t=pz]')); await shot('more-paused');
		await q('[data-t=pz]').click(); await W(900); ok(T + '暂停中：点那一格马上恢复', last('pause_set')[1].resume === true && /23:30 断网|定时断网中/.test(await txt('[data-t=pz]')), await txt('[data-t=pz]')); S.pz = {};
		/* 上网计划 */
		await q('[data-t=pl]').click(); await W(700); await fits('计划'); await shot('pl');
		ok(T + '计划：默认断网时段 22:00–07:00 每天', /9 小时/.test(await txt('.lqdl .dc')) && await q('[data-from]').inputValue() === '22:00' && await q('.lqwk .on').count() === 7 && await q('.lqseg .on').innerText() === '断网时段');
		await drag(330, 315); ok(T + '计划：拖断网那一头', await q('[data-from]').inputValue() === '21:00' && await q('[data-to]').inputValue() === '07:00', await q('[data-from]').inputValue());
		await drag(30, 60); ok(T + '计划：拖中间整段移动', await q('[data-from]').inputValue() === '23:00' && await q('[data-to]').inputValue() === '09:00', [await q('[data-from]').inputValue(), await q('[data-to]').inputValue()]);
		await q('[data-to]').fill('07:15'); await W(200); await q('[data-wk="6"]').click(); await q('[data-wk="7"]').click(); await q('[data-ok]').click(); await W(900);
		const pp = last('pause_set')[1]; if (await page.locator('.modal.cfb').count()) { await page.locator('.modal.cfb [data-v=true]').click(); await W(900); }
		ok(T + '计划：断网时段原样存', JSON.stringify(last('pause_set')[1].plan) === '{"off":[{"d":[1,2,3,4,5],"from":"23:00","to":"07:15"}]}' && /断网|恢复/.test(await txt('[data-t=pl]')), [pp, await txt('[data-t=pl]')]);
		await q('[data-t=pl]').click(); await W(700); await q('[data-sl="1"]').click(); await W(400); ok(T + '计划：添加第二个时段', await q('[data-from]').inputValue() === '22:00' && /取消/.test(await txt('.lqft'))); await q('[data-from]').fill('12:00'); await q('[data-to]').fill('14:00'); await q('[data-ok]').click(); await W(600); if (await page.locator('.modal.cfb').count()) { await page.locator('.modal.cfb [data-v=true]').click(); await W(900); } await W(400);
		ok(T + '计划：两个时段都在', last('pause_set')[1].plan.off.length === 2); await q('[data-t=pl]').click(); await W(700); await fits('计划 两个时段'); await shot('pl-two'); await q('[data-ext="30"]').click(); await W(500); ok(T + '计划：延长 30 分钟', last('pause_set')[1].ext === 30);
		await q('[data-del]').click(); await W(500); if (await page.locator('.modal.cfb').count()) { await page.locator('.modal.cfb [data-v=true]').click(); await W(700); } ok(T + '计划：删掉一个时段', last('pause_set')[1].plan.off.length === 1 && await q('[data-sl]').count() === 2, last('pause_set')); await q('[data-del]').click(); await W(500); ok(T + '计划：删最后一个先问', /任何时间都可上网/.test(await page.locator('.modal.cfb').innerText())); await page.locator('.modal.cfb [data-v=true]').click(); await W(900); ok(T + '计划：删掉整个计划', last('pause_set')[1].plan === null && /未设置/.test(await txt('[data-t=pl]')));
		S.pz[A] = { plan: { slots: [{ d: [1, 2, 3, 4, 5], from: '16:00', to: '21:00' }, { d: [6, 7], from: '09:00', to: '22:00' }] }, pn: { ok: false, at: Math.floor(Date.now() / 1000) + 3600 } }; await esc(); await page.evaluate(() => { location.reload(); }); await W(2500); await page.evaluate(() => document.querySelectorAll('.modal,.tour').forEach((x) => x.remove()));
		await more(0); await q('[data-t=pl]').click(); await W(700); ok(T + '以前设的可上网时段：照原样显示', /可上网时段/.test(await txt('.lqtabs')) && await q('[data-from]').inputValue() === '16:00' && /开始/.test(await txt('.lqnf')) && /5 小时/.test(await txt('.lqdl .dc')) && await q('.lqseg').count() === 0); await shot('pl-old'); await fits('计划 以前的'); await q('.lqbk').click(); await W(600);
		/* 不走代理、名称和图标 */
		await q('[data-t=px]').click(); await W(700); ok(T + '走代理：关掉先说后果', /不走代理/.test(await page.locator('.modal.cfb').innerText())); await page.locator('.modal.cfb [data-v=true]').click(); await W(1500); ok(T + '走代理：关掉以后那一格变了', last('black_set')[1].on === true && /已关闭/.test(await txt('[data-t=px]')), await txt('[data-t=px]')); await page.evaluate(() => { const t = document.getElementById('toast'); t.classList.add('hidden'); });
		await q('[data-a=ed]').click(); await W(700); await fits('名称和图标'); await shot('icon'); ok(T + '图标：自动识别选中，15 个', await q('[data-ic]').count() === 15 && await q('[data-ic=""].on').count() === 1);
		await q('[data-ic=tv]').click(); await q('[data-nm]').fill('书房平板'); await W(500); ok(T + '图标：预览跟着变', /电视/.test(await txt('.lqcap'))); await shot('icon-tv'); await q('[data-ok]').click(); await W(1100); const rn = last('dev_rename')[1]; ok(T + '图标和名称一起存，标题跟着变', rn.name === '书房平板' && rn.icon === 'tv' && /书房平板/.test(await txt('.lqtx h3')), [rn, await txt('.lqtx h3')]);
		await esc(); ok(T + '关掉以后没有留下弹窗', await page.locator('.modal').count() === 0);
		/* 有线又开着硬件加速：网速拿不到，那一格平滑收掉；第二次打开直接没有。离线的写几天前 */
		await more(2); await W(900); ok(T + '拿不到网速：不显示那一格', await q('.lqhe').count() === 0); await fits('更多 长名字'); await esc(); await more(2); ok(T + '第二次打开：直接没有', await q('.lqhe').count() === 0); await esc();
		await more(3); await W(500); ok(T + '离线：写几天前、没有网速、能删除', /离线 2 天前/.test(await txt('.lqtx')) && await q('.lqhe').count() === 0 && /从列表删除/.test(await txt('.lqls')) && !/查看连接/.test(await txt('.lqls')), await txt('.lqtx')); await shot('more-off'); await q('[data-a=forget]').click(); await W(700); await fits('删除'); await shot('forget'); ok(T + '删除：说清楚会重新出现', /作为新设备出现/.test(await txt('.lqb'))); await esc();
		/* 切换节点 */
		await page.evaluate(() => ndLoad().then(() => { nodeSheet(); })); await W(1200); await fits('节点'); await shot('node');
		ok(T + '节点：地区字、延迟、信号格、画勾、露半行', await q('.lqnr .nb').first().innerText() === '港' && await q('.lqnr .nb').nth(2).innerText() === '台' && /42 ms/.test(await q('.lqnr').first().innerText()) && await q('.lqnr.sel').count() === 1 && await q('.lqbar.y').count() === 2 && await page.evaluate((b) => { const l = document.querySelector(b + ' .lqnd'), r = l.firstElementChild.offsetHeight, k = l.clientHeight / r % 1; return l.scrollHeight > l.clientHeight + 4 && k > .3 && k < .75; }, box), await page.evaluate((b) => { const l = document.querySelector(b + ' .lqnd'); return [l.clientHeight, l.scrollHeight, l.firstElementChild.offsetHeight]; }, box));
		await q('[data-qs="日本 02"]').click(); await W(600); ok(T + '节点：星标排到最前', await q('.lqnr').first().getAttribute('data-r') === '日本 02'); await q('[data-qn="日本 01"]').click(); await W(900); ok(T + '节点：切换成功收进提示', last('tool:switch_proxy')[1].node === '日本 01' && /已切换到 日本 01/.test(await page.innerText('#toast')) && await page.locator('.modal').count() === 0);
		S.fail = 'tool:switch_proxy'; await page.evaluate(() => ndLoad().then(() => { nodeSheet(); })); await W(900); await q('[data-qn="香港 01"]').click(); await W(700); ok(T + '节点：失败退回原来的，弹窗还在', await q('.lqnr.sel').getAttribute('data-r') === '日本 01' && /切换失败/.test(await page.innerText('#toast'))); S.fail = null; await q('[data-qg]').click(); await W(700); ok(T + '节点：能换策略组', await page.locator('.modal').last().locator('.mact').count() === 2); await page.locator('.modal').last().locator('.mact').nth(1).click(); await W(900); ok(T + '节点：换了策略组', await q('[data-qg] em').innerText() === 'AI 服务' && await q('.lqnr').count() === 6); await esc();
		/* 添加订阅 */
		await page.evaluate(() => { subAddSheet(); }); await W(900); await q('[data-ok]').click(); await W(500); await fits('添加订阅'); await shot('sub'); ok(T + '订阅：没填的标红写原因', JSON.stringify(await q('.lqfd.er .lqem').allInnerTexts()) === '["请输入名称","请输入订阅地址"]', await q('.lqem').allInnerTexts());
		await page.evaluate(() => navigator.clipboard.writeText('https://sub.fast-cloud.com/link/abc')); await q('[data-ps]').click(); await W(500); ok(T + '订阅：粘贴，照网址起名字，不再标红', await q('#sbU').inputValue() === 'https://sub.fast-cloud.com/link/abc' && await q('#sbN').inputValue() !== '' && await q('.lqfd.er').count() === 0, await q('#sbN').inputValue());
		await page.mouse.click(4, 4); await W(400); ok(T + '订阅：点外面关不掉', await q('#sbU').count() === 1); await q('[data-ok]').click(); await W(900); ok(T + '订阅：存下去并开始下载', last('oc_sec')[1].op === 'add' && last('oc_sec')[1].values.address === 'https://sub.fast-cloud.com/link/abc' && S.subs >= 1 && await page.locator('.modal').count() === 0);
		await page.evaluate(() => { subAddSheet(); }); await W(700); await q('[data-adv]').click(); await W(1200); ok(T + '订阅：高级选项打开原来的完整表单', /User-Agent/.test(await page.locator('.modal').last().innerText())); await page.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m.remove())); await W(300);
		/* 新版本 */
		const upd = (o) => page.evaluate((u) => { setUPD(u); updSheet(true); }, { newer: true, cur: '6.4.0', latest: '7.1.1', notes: NOTES, ...o }); await upd(); await W(900); await fits('新版本'); await shot('upd');
		ok(T + '新版本：分三组、标题写版本', JSON.stringify(await q('.ug span').allInnerTexts()) === '["新功能","优化","修复"]' && /新版本 v7\.1\.1/.test(await txt('.lqtx')) && /当前 v6\.4\.0/.test(await txt('.lqtx')) && (await txt('.lqmore')).includes(NOTES.match(/^• /gm).length + ' 项'));
		const h0 = await q('.lqup').evaluate((e) => e.offsetHeight); await q('.lqmore').click(); await W(800); const st = await q('.lqup').evaluate((e) => [e.offsetHeight, e.scrollHeight, e.closest('.modalbox').offsetHeight, innerHeight]); ok(T + '新版本：展开变高，最高 70%，能滑', st[0] > h0 && (h < 500 || st[2] <= st[3] * .7 + 2) && /收起/.test(await txt('.lqmore')), [h0, st]); await shot('upd-all'); await fits('新版本展开'); await q('[data-lt]').click(); await W(500);
		await upd({ force: true, ufail: { why: '闪存空间不足', left: 5 } }); await W(900); await fits('强制更新'); await shot('upd-force'); ok(T + '强制更新：写原因、暂不更新、重试，没有 ×', /闪存空间不足/.test(await txt('.lqb')) && /暂不更新\s*剩余 5 天/.test(await txt('.lqft')) && /重试/.test(await txt('.lqft')) && await q('.lqx').count() === 0); await page.mouse.click(4, 4); await W(400); ok(T + '强制更新：点外面关不掉', await q('.lqup').count() === 1); await page.evaluate(() => document.querySelectorAll('.modal').forEach((m) => m.remove()));
		/* 返回键：在里面那一页先退一页 */
		await more(1); await q('[data-t=rl]').click(); await W(700); await page.goBack(); await W(800); ok(T + '返回键：先退回「更多」', await q('.lqgr').count() === 1 && await page.locator('.modal').count() === 1); await page.goBack(); await W(800); ok(T + '再按返回：关掉弹窗', await page.locator('.modal').count() === 0);
		/* 半路点返回、连点：不卡住、不穿过去 */
		await more(1); await q('[data-t=pl]').click(); await W(120); await page.locator('.lqbk').last().click(); await W(900); ok(T + '推到一半点返回：退回来，不留东西', await page.evaluate(() => { const b = document.querySelector('.modalbox'); return b.querySelectorAll('.lqpg').length === 1 && !b.querySelector('.lqshade') && !b.style.height && !b.getAnimations().length; }));
		// 菜单按住往下滑着选
		if (ph && w !== 844) { const r = await q('.lqls .mact').first().boundingBox(), r2 = await q('.lqls .mact').nth(1).boundingBox(); await page.mouse.move(r.x + 60, r.y + 20); await page.mouse.down(); await page.mouse.move(r2.x + 60, r2.y + 24, { steps: 6 }); await W(200); ok(T + '菜单能滑着选', await q('.lqsl').count() === 1, await page.evaluate((b) => { const e = document.querySelector(b + ' .lqb'); return [e.scrollHeight, e.clientHeight]; }, box)); ok(T + '按住滑：高亮跟着手指', await page.evaluate(() => { const e = document.querySelector('.lqhl'); return !!e && +getComputedStyle(e).opacity > .5; })); await shot('slide'); await page.mouse.up(); await W(900); ok(T + '按住滑：松手就是选它', /名称和图标/.test(await txt('.lqtx h3'))); } await esc();
		ok(T + '背景能点', await page.evaluate(() => !document.querySelector('.modal'))); await ctx.close();
	}
	await browser.close(); server.close(); console.log(`${n - bad}/${n} 通过`); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log('出错', e); process.exit(1); });
