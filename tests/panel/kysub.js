// かぐや 添加订阅、更换订阅地址（6.7 第 33 项）：弹表单、校验、下载完自己接话、失败写原因、重试、使用此订阅、家人不行、别的插件、直接贴地址不留在对话里
// ONE=1 只跑 390 深色；截图 tests/panel/shots/sub-*.png
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), { respond } = require('./mock');
const ROOT = path.join(__dirname, '..', '..', 'src', 'www', 'panel'), SHOT = path.join(__dirname, 'shots'), results = [], problems = [], PORT = +process.env.PORT || 8236;
const ok = (n, c, note) => { results.push(!!c); if (!c) problems.push(n + (note != null ? '：' + String(typeof note === 'string' ? note : JSON.stringify(note)).slice(0, 500) : '')); if (process.env.V) console.log(c ? '✓' : '✗', n); };
const W = (ms) => new Promise((r) => setTimeout(r, ms)), G = 1073741824, EXP = Math.floor(Date.now() / 1000) + 40 * 86400; let S; const TOK = 'https://sub.happynet.example/api/v1/client/subscribe?token=SECRETTOKEN123';
const reset = (x) => { S = { calls: [], role: null, px: 'openclash', cur: null, subs: [{ sid: 'cfg1', name: 'zou', address: 'https://old.example/s?token=OLDSECRET1', enabled: '1' }, { sid: 'cfg2', name: '备用', address: 'https://b.example/s', enabled: '1' }], files: [{ name: 'zou.yaml', active: true, sub: 'zou', size: 9e4, mtime: 1 }], res: [], nk: { on: true, running: true, subs: [{ id: 'sub1', name: '家里用', active: true }] }, sent: [], ...(x || {}) }; };
const PX = { openclash: { id: 'openclash', name: 'OpenClash', kind: 'clash' }, nikki: { id: 'nikki', name: 'Nikki', kind: 'clash' }, passwall: { id: 'passwall', name: 'PassWall', kind: 'other' } };
const pxs = () => (S.px ? { list: [{ ...PX[S.px], enabled: true, running: true }], active: S.px } : { list: [], active: null });
function api(m, p) {
	switch (m) {
	case 'kg_get': return { say: [], first: true, ai: true, av: null, me: null, cmds: {}, shell: true }; case 'kg_faq': return { none: true };
	case 'aic_get': if (S.role) throw new Error('仅主账号可以使用'); return { cur: S.cur, list: S.cur ? [{ v: 'deepseek', name: 'DeepSeek', model: 'x' }] : [], cap: 1e6, use: 0, mode: 'ask', shell: true, hist: [], run: null, hosted: false };
	case 'aic_send': S.sent.push(p); return { cid: 'conv000001', n: 1 }; case 'aic_poll': return { on: false, use: 1, n: 2, l: [{ r: 'u', t: 'x' }, { r: 'a', t: '好的' }].slice(p.after || 0), live: null };
	case 'px': return pxs(); case 'overview': case 'home_stats': case 'main': { const o = respond(m, p); return o ? { ...o, px: pxs() } : undefined; }
	case 'oc_state': return { ...respond('oc_state', p), subs: S.subs, files: S.files };
	case 'oc_sec': if (p.op === 'add') { const s = { sid: 'cfgnew' + S.subs.length, ...p.values }; S.subs.push(s); return { ok: true, sid: s.sid }; } Object.assign(S.subs.find((s) => s.sid === p.sid), p.values); return { ok: true, sid: p.sid };
	case 'sub_update': S.poll = 0; return { ok: true, t: 100, o: 5 }; case 'nk_sub_save': { const id = p.id || 'subnew'; if (!p.id) S.nk.subs.push({ id, name: p.name }); return { ok: true, id }; } case 'nk_sub_update': S.poll = 0; return { ok: true };
	case 'sub_res': if (S.poll++ < 1) return { busy: true }; return S.res.length > 1 ? S.res.shift() : S.res[0] || { ok: true, n: 28 };
	case 'sub_info': case 'subx_info': return { ok: true, upload: G, download: 79 * G, total: 200 * G, expire: EXP };
	case 'nk_get': return S.nk; case 'cfg_switch': case 'nk_use': return { ok: true }; case 'jobs': return { jobs: {}, log: '' };
	}
	return undefined;
}
const server = http.createServer((req, res) => { let b = ''; req.on('data', (d) => (b += d)); req.on('end', () => { const u = new URL(req.url, 'http://x');
	if (u.pathname.startsWith('/cgi-bin/mcp/')) { const y = JSON.parse(b || '{}'), J = (o) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ jsonrpc: '2.0', id: y.id, ...o })); }; if (y.method === 'tools/call') return J({ result: { content: [{ type: 'text', text: '{}' }] } });
		const m = y.method.replace(/^panel\//, ''), p = y.params || {}; S.calls.push([m, p]); try { const r = api(m, p); if (r !== undefined) return J({ result: r }); } catch (e) { return J({ error: { code: -32000, message: e.message } }); }
		if (m === 'whoami') return J({ result: { ...respond('whoami', p), ai: true, ...(S.role ? { role: S.role, perms: ['proxy'] } : {}) } }); return J({ result: respond(m, p) }); }
	if (u.pathname.startsWith('/cloud/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true,"subs":[]}'); }
	const p = u.pathname.replace(/^\/panel\//, '') || 'index.html', f = path.join(ROOT, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(''); }
	res.writeHead(200, { 'content-type': p.endsWith('.html') ? 'text/html; charset=utf-8' : p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' }); res.end(fs.readFileSync(f)); }); });
(async () => {
	fs.mkdirSync(SHOT, { recursive: true }); reset(); await new Promise((r) => server.listen(PORT, r)); const browser = await chromium.launch();
	for (const [w, h, dark] of (process.env.ONE ? [[390, 844, true]] : [[320, 640, false], [390, 844, true], [430, 932, false], [1280, 860, false]])) {
		const T = `［${w}${dark ? ' 深色' : ''}］`, tag = w + (dark ? '-dark' : ''), touch = w < 900;
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: touch, hasTouch: touch, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' }), page = await ctx.newPage(); page.on('pageerror', (e) => problems.push('页面错误' + T + '：' + e.message));
		await page.addInitScript(() => { for (const [k, v] of Object.entries({ rp_token: 'testtoken1234567890', rp_ai: '1', rp_aic1: '1', rp_axv: '1', rp_tour: '1' })) localStorage.setItem(k, v); });
		const open = async () => { await page.goto(`http://localhost:${PORT}/panel/?p=main`); await W(1500); await page.evaluate(() => document.querySelector('#sidenav button[data-p="aic"]').click()); await W(1300); };
		const say = async (t, ms) => { await page.fill('#axText', t); await page.click('#axSend'); await W(ms || 900); }, last = () => page.evaluate(() => { const l = document.querySelectorAll('#axList .kyr'); return l.length ? l[l.length - 1].innerText : ''; }), all = () => page.evaluate(() => document.querySelector('#axList').innerText);
		const btn = (t) => page.locator('#axList .kyr').last().locator('.btn', { hasText: t }).last(), mod = () => page.evaluate(() => { const m = document.querySelector('.modal:not(.closing)'); return m ? m.innerText : ''; }), shot = (n) => page.screenshot({ path: path.join(SHOT, `sub-${tag}-${n}.png`) }), calls = (m) => S.calls.filter((c) => c[0] === m);
		const lay = async (n) => { const o = await page.evaluate(() => { const V = document.documentElement.clientWidth, o = []; if (document.documentElement.scrollWidth > V + 1) o.push('横向溢出'); const R = document.querySelector('.modal:not(.closing) .modalbox') || document.querySelector('#axBody'); R.querySelectorAll('button,b,.kyv,input,h3,label').forEach((e) => { const r = e.getBoundingClientRect(); if (r.width && (r.right > V + 1 || r.left < -1)) o.push(e.textContent.slice(0, 20)); }); return o; }); ok('布局：' + n + T, !o.length, o); };
		/* 添加 */
		reset(); await open(); await say('添加订阅'); let t = await mod(); ok('弹出表单：标题、名称、订阅地址、取消、添加' + T, /^添加订阅/.test(t) && (await page.getAttribute('#sbN', 'placeholder')) === '名称' && (await page.getAttribute('#sbU', 'placeholder')) === '订阅地址' && /取消/.test(t) && /添加$/.test(t.trim()), t); await lay('表单'); await shot('1-表单');
		await page.click('.modal [data-ok]'); await W(400); ok('没填：提示请输入名称' + T, /请输入名称/.test(await page.locator('.modal').innerText()));
		await page.fill('#sbU', 'abc'); await page.fill('#sbN', 'x'); await page.click('.modal [data-ok]'); await W(400); ok('地址不对' + T, /必须以 http/.test(await page.locator('.modal').innerText())); await page.fill('#sbN', '');
		await page.fill('#sbU', TOK); await W(100); ok('照网址先填了名字' + T, (await page.inputValue('#sbN')) === 'happynet', await page.inputValue('#sbN'));
		await page.fill('#sbN', 'zou'); await page.click('.modal [data-ok]'); await W(400); ok('重名：名称已存在' + T, /名称已存在/.test(await page.locator('.modal').innerText())); await page.fill('#sbN', 'a b'); await page.click('.modal [data-ok]'); await W(400); ok('名称带空格：不支持' + T, /不支持空格/.test(await page.locator('.modal').innerText())); ok('还没存' + T, !calls('oc_sec').length);
		await page.fill('#sbN', '备用线'); await page.click('.modal [data-ok]'); await W(900); ok('接话：正在下载节点' + T, /正在下载节点/.test(await last()), await last()); await shot('2-下载中'); await W(4200); t = await last();
		ok('接话：已添加，节点、剩余流量、到期' + T, /已添加「备用线」/.test(t) && /节点\s*28 个/.test(t) && /剩余流量\s*120(?:\.0)? GB/.test(t) && /到期\s*\d{4}\/\d+\/\d+/.test(t) && /使用此订阅/.test(t), t); await lay('已添加'); await shot('3-已添加');
		ok('存的对：带启用、不转换' + T, calls('oc_sec').some((c) => c[1].op === 'add' && c[1].values.name === '备用线' && c[1].values.address === TOK && c[1].values.enabled === '1' && c[1].values.sub_convert === '0') && calls('sub_update').some((c) => c[1].name === '备用线') && calls('sub_res').some((c) => c[1].o === 5 && c[1].t === 100), calls('oc_sec'));
		/* 使用 */
		await btn('使用此订阅').click(); await W(700); t = await last(); ok('先确认：切换到、代理插件将重新启动、断网' + T, /切换到「备用线」/.test(t) && /代理插件将重新启动\n预计断网 10–30 秒/.test(t) && !calls('cfg_switch').length, t); await lay('确认'); await shot('4-确认'); await btn('切换').click(); await W(6500); t = await last(); ok('已切换' + T, /已切换到「备用线」/.test(t) && calls('cfg_switch')[0][1].name === '备用线.yaml', t); await shot('5-已切换');
		/* 取消 */
		await say('加个机场'); ok('「加个机场」也懂' + T, /^添加订阅/.test(await mod())); await page.click('.modal [data-no]'); await W(700); ok('取消：已取消，没填过不出按钮' + T, /已取消/.test(await last()) && !/继续填写/.test(await last()), await last());
		await say('添加订阅'); await page.fill('#sbU', TOK); await page.fill('#sbN', '写一半'); await page.mouse.click(w / 2, 30); await W(400); ok('碰到外面不会关' + T, (await page.inputValue('#sbN').catch(() => '')) === '写一半'); await page.click('.modal [data-no]'); await W(700); t = await last(); ok('填过再取消：给「继续填写」' + T, /已取消/.test(t) && /继续填写/.test(t) && !/SECRETTOKEN/.test(await all()), t); await shot('12-继续填写'); await btn('继续填写').click(); await W(700); ok('继续填写：填的都在，还是「添加订阅」' + T, (await page.inputValue('#sbN')) === '写一半' && (await page.inputValue('#sbU')) === TOK && /^添加订阅/.test(await mod())); await page.click('.modal [data-ok]'); await W(4800); ok('接着填完能添加' + T, /已添加「写一半」/.test(await last()), await last());
		/* 失败 */
		S.res = [{ ok: false, why: 'net' }]; await say('添加订阅'); await page.fill('#sbU', TOK); await page.fill('#sbN', 'bad1'); await page.click('.modal [data-ok]'); await W(4800); t = await last(); ok('打不开：下载失败、无法访问订阅地址、修改地址、重试' + T, /下载失败/.test(t) && /无法访问订阅地址/.test(t) && /修改地址/.test(t) && /重试/.test(t), t); await lay('失败'); await shot('6-失败');
		const na = calls('oc_sec').filter((c) => c[1].op === 'add').length; S.res = [{ ok: false, why: 'empty' }]; await btn('重试').click(); await W(4600); t = await last(); ok('重试：不会再加一个；没有节点只给修改地址' + T, calls('oc_sec').filter((c) => c[1].op === 'add').length === na && /订阅中没有节点/.test(t) && !/重试/.test(t), t);
		S.res = [{ ok: true, n: 3 }]; await btn('修改地址').click(); await W(700); ok('修改地址：刚才填的还在，标题是更换' + T, (await page.inputValue('#sbU')) === TOK && /^更换订阅地址/.test(await mod()), await mod()); await page.fill('#sbU', 'https://ok.example/s'); await page.click('.modal [data-ok]'); await W(4800); t = await last(); ok('改好以后：已添加' + T, /已添加「bad1」/.test(t) && /3 个/.test(t) && calls('oc_sec').some((c) => c[1].op === 'edit' && c[1].values.address === 'https://ok.example/s'), t);
		/* 更换 */
		await say('更换订阅地址'); t = await last(); ok('有几个：选择要更换的订阅' + T, /选择要更换的订阅/.test(t) && /zou/.test(t) && /备用/.test(t), t); await shot('7-选哪个'); await btn('zou').click(); await W(700); t = await mod(); ok('正在使用的：写会断网；旧地址不显示' + T, /更换订阅地址/.test(t) && /代理插件将重新启动\n预计断网 10–30 秒/.test(t) && (await page.inputValue('#sbU')) === '', t); await lay('更换'); await shot('8-更换'); await page.fill('#sbU', 'https://new.example/s'); await page.click('.modal [data-ok]'); await W(4800); t = await last(); ok('已更换，正在使用的不给「使用此订阅」' + T, /已更换「zou」的订阅地址/.test(t) && !/使用此订阅/.test(t), t);
		/* 直接贴地址：接了 AI 也不发给它，对话里不显示 */
		reset({ cur: 'deepseek' }); await open(); await say('帮我加个订阅 ' + TOK); ok('贴着地址说：表单里填好了' + T, (await page.inputValue('#sbU')) === TOK && (await page.inputValue('#sbN')) === 'happynet'); ok('对话里不显示地址' + T, !/SECRETTOKEN/.test(await all()) && /订阅地址已隐藏/.test(await all()), await all()); await page.click('.modal [data-no]'); await W(600); await say(TOK); ok('只贴一个地址：一样' + T, (await page.inputValue('#sbU').catch(() => '')) === TOK && !/SECRETTOKEN/.test(await all())); await page.click('.modal [data-ok]'); await W(5500); ok('没发给 AI' + T, !S.sent.length && !calls('aic_send').length); ok('手机上没存下地址' + T, !(await page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }))).includes('SECRETTOKEN')); await shot('9-贴地址');
		/* Nikki */
		reset({ px: 'nikki' }); await open(); await say('添加订阅'); await page.fill('#sbU', TOK); await page.fill('#sbN', '我的 订阅'); await page.click('.modal [data-ok]'); await W(4800); t = await last(); ok('Nikki：一样，名称能带空格' + T, /已添加「我的 订阅」/.test(t) && calls('nk_sub_save')[0][1].url === TOK && calls('sub_res').some((c) => c[1].id === 'subnew'), t); await btn('使用此订阅').click(); await W(600); await btn('切换').click(); await W(6500); ok('Nikki：切换' + T, calls('nk_use').some((c) => c[1].id === 'subnew' && c[1].restart === true) && /已切换到/.test(await last()), await last());
		/* 别的插件、没装、家人 */
		reset({ px: 'passwall' }); await open(); await say('添加订阅'); t = await last(); ok('PassWall：去它自己的页面' + T, /在「PassWall」的页面中添加订阅/.test(t) && /打开 PassWall/.test(t) && !(await mod()), t); await shot('10-passwall');
		reset({ px: null }); await open(); await say('添加订阅'); ok('没装：未安装代理插件' + T, /未安装代理插件/.test(await last()), await last()); reset({ role: 'sub' }); await open(); await say('添加订阅'); ok('家人：仅限主账号使用' + T, /仅限主账号使用/.test(await last()) && !(await mod()), await last()); await shot('11-家人');
		await ctx.close();
	}
	await browser.close(); server.close(); problems.forEach((p) => console.log('✗', p)); console.log(`かぐや 添加订阅：${results.filter(Boolean).length}/${results.length} 通过`); process.exit(problems.length ? 1 : 0);
})();
