// 官网页面（真浏览器）：首页、注册登录、配对绑定（含 ?pair= 自动绑定）、改名、解绑、退出、管理员页面
// 需要 Playwright：node test/test_site.mjs [--shots 目录]
import http from 'http';
import { createRequire } from 'module';
import { load, memStorage } from './load.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
const realFetch = globalThis.fetch;
let CFn = 0;
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url, u = new URL(url), m = (init.method || 'GET').toUpperCase();
	if (u.hostname === 'api.cloudflare.com') { const R = (result) => new Response(JSON.stringify({ success: true, result, errors: [] })); if (m === 'POST' && u.pathname.endsWith('/cfd_tunnel')) return R({ id: 'tun' + ++CFn, token: 'tok' }); if (m === 'POST') return R({ id: 'dns' + ++CFn }); return R({}); }
	if (u.hostname === 'localhost') return realFetch(input, init);
	if (u.hostname === 'api.github.com') return new Response(JSON.stringify({ tag_name: 'v1.3.2', assets: [{ name: 'router-panel.apk' }], body: '## 这个版本的更新\n- 测试', published_at: '2026-11-01T00:00:00Z' }));
	return new Response('{}');
};
const env = { OLD_ADMIN: '1', BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const server = http.createServer(async (req, res) => {
	const chunks = []; for await (const c of req) chunks.push(c);
	const body = chunks.length ? Buffer.concat(chunks) : undefined;
	const r = await mod.default.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body }), env);
	const h = {}; r.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; });
	const sc = r.headers.getSetCookie ? r.headers.getSetCookie() : []; if (sc.length) h['set-cookie'] = sc;
	res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((z) => server.listen(8127, z));
const B = 'http://localhost:8127';
const api = async (path, body, hdr = {}) => (await realFetch(B + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...hdr }, body: body ? JSON.stringify(body) : undefined })).json();
const ADM = { authorization: 'Bearer admin-key-1234567890' };
const inv = (await api('/api/admin/invites', { direct: true,  max: 5 }, ADM)).invite.code;
const R1 = await api('/api/register', { invite: inv, name: 'Kwrt', model: 'JDCloud AX1800' });
const R2 = await api('/api/register', { invite: inv, name: 'OpenWrt', model: 'Xiaomi AX3000T' });
const pairOf = async (R) => (await api('/api/pair/start', { sub: R.sub, rkey: R.rkey })).code;
const W = (ms) => new Promise((z) => setTimeout(z, ms));
const browser = await chromium.launch();
const errs = [];
for (const dark of [false, true]) {
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: SHOTS ? 2 : 1 });
	const page = await ctx.newPage(); page.on('pageerror', (e) => errs.push(e.message));
	page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? (/名字|名称/.test(d.message()) ? '客厅路由器' : d.message().includes('续期码') ? 'rnwcode234' : d.message().includes('续几天') ? '90' : d.message().includes('备注（给谁的') ? '阿明家，微信 ming' : 'alice-pass-1') : undefined));
	const shot = async (n) => { if (SHOTS) await page.screenshot({ path: SHOTS + '/site-' + n + (dark ? '-dark' : '') + '.png', fullPage: n === 'home' }); };
	const T = dark ? '（深色）' : '';
	await page.goto(B + '/'); await W(300);
	ok('首页能打开' + T, /用手机管好家里的/.test(await page.textContent('body')));
	await shot('home');
	if (dark) { await ctx.close(); continue; }
	// 注册
	await page.goto(B + '/app#login'); await W(500);
	ok('没登录：显示登录表单', await page.isVisible('#fLogin'));
	ok('没开邮件服务：注册不需要验证码', !(await page.isVisible('#fReg [data-mail]')));
	await page.click('[data-tab="reg"]');
	await page.fill('#fReg [name=email]', 'alice@x.com'); await page.fill('#fReg [name=password]', '123');
	await page.click('#fReg button.primary'); await W(300);
	ok('密码太短：浏览器先拦住（不提交）', await page.isVisible('#fReg'));
	await page.fill('#fReg [name=password]', 'alice-pass-1'); await page.click('#fReg button.primary'); await W(800);
	ok('注册后进入「我的路由器」，显示邮箱（打码，完整的在账号设置里验证后看）', await page.isVisible('#vDash') && (await page.textContent('#who')) === 'al***@x.com');
	ok('还没有路由器：提示去「装新路由器」', /暂无路由器/.test(await page.textContent('#devs')) && /添加路由器/.test(await page.textContent('#devs')));
	await shot('empty');
	// 绑定（5.2 以前装的老路由器：用配对码，收在「路由器已经装好了」里）
	await mod.default.fetch(new Request('https://' + R1.host + '/cloud/beat/r/' + R1.rkey, { method: 'POST', body: '{"ver":"1.3.1"}' }), env);
	if (!(await page.isVisible('#fBind [name=code]'))) await page.click('.oldpair summary');
	await page.fill('#fBind [name=code]', 'WRONG123'); await page.click('#fBind button'); await W(500);
	ok('配对码不对：提示', /配对码错误/.test(await page.textContent('#vDash')));
	await page.fill('#fBind [name=code]', await pairOf(R1)); await page.click('#fBind button'); await W(800);
	ok('输入配对码：绑定成功，出现在列表里', /Kwrt/.test(await page.textContent('#devs')) && /JDCloud AX1800/.test(await page.textContent('#devs')));
	ok('绑定好后自动弹出登录码（8 位），「打开面板」带着登录码', await page.isVisible('.mask') && /^[A-Z2-9]{4} [A-Z2-9]{4}$/.test((await page.textContent('.mask .lcode')).trim()) && new RegExp('^https://' + R1.host + '/panel/#code=[A-Z2-9]{8}$').test(await page.getAttribute('.mask a.btn', 'href')));
	await shot('logincode');
	await page.click('.mask [data-x]'); await W(300);
	ok('登录码弹窗能关掉', !(await page.isVisible('.mask')));
	ok('「打开面板」指向这台的专属网址', (await page.getAttribute('#devs a.btn', 'href')) === 'https://' + R1.host + '/panel/');
	await page.click('#devs [data-lc]'); await W(600);
	ok('每台托管版路由器下面有「获取登录码」，点了显示新的登录码', await page.isVisible('.mask') && /10 分钟内有效/.test(await page.textContent('.mask')));
	await page.click('.mask', { position: { x: 5, y: 5 } }); await W(300);
	ok('点弹窗外面也能关掉', !(await page.isVisible('.mask')));

	await realFetch(B.replace('localhost', R1.host).replace(':8127', ':8127') + '/', {}).catch(() => {});
	// 心跳后变在线（直接调云端）
	await mod.default.fetch(new Request('https://' + R1.host + '/cloud/beat/r/' + R1.rkey, { method: 'POST', body: '{"ver":"1.3.1"}' }), env);
	await page.reload(); await W(800);
	ok('路由器发心跳后：显示在线', /在线/.test(await page.textContent('#devs .meta')));
	ok('显示路由器的版本号（心跳里报的）', /v1\.3\.1/.test(await page.textContent('#devs .meta')));
	// 6.0 第 86 项：v2.0.1 及更早的一键更新用不了，标「要手动升级一次」，点一下复制升级命令（v2.0.2 起照旧标「可更新到」）
	ok('比最新版旧、又早于 v2.0.2：标「要手动升级一次」，是能点的按钮', /需手动升级/.test(await page.textContent('#devs .meta .pill.up')) && (await page.$('#devs .meta button.pill.up[data-upcmd]')) !== null);
	// 试用期：显示到期时间、续期
	if (!dark) {
		const H = env.H.get('hub'), dk = 'd:' + R1.sub, dv = await H.ctx.storage.get(dk); dv.exp = Date.now() + 2 * 86400e3; await H.ctx.storage.put(dk, dv);
		await H.ctx.storage.put('k:RNWCODE234', { days: 90, created: Date.now(), note: '', used: 0 });
		await page.reload(); await W(800);
		ok('试用的路由器：显示到期时间和还剩几天，快到期标黄', /托管服务 \d{4}-\d\d-\d\d 到期 剩余 2 天/.test(await page.textContent('#devs .expline')) && (await page.getAttribute('#devs .expline', 'class')).includes('warn'));
		await shot('trial');
		await page.click('#devs [data-renew]'); await W(1000);
		ok('点「续期」输入续期码：续上 90 天', /剩余 92 天/.test(await page.textContent('#devs .expline')), await page.textContent('#devs .expline'));
		// 到期：打开账号页自动弹出申请表
		const dv3 = await H.ctx.storage.get(dk); dv3.exp = Date.now() - 1000; await H.ctx.storage.put(dk, dv3); await H.cleanup(); await page.reload(); await W(1000);
		ok('到期暂停：打开账号页自动弹出「托管服务已到期」申请表', await page.isVisible('#fApply') && /托管服务已到期/.test(await page.textContent('.mask')));
		ok('申请表：用户账号自动填好（只读，打码）、申请日期是今天', (await page.inputValue('#fApply [name=acc]')) === 'al***@x.com' && (await page.inputValue('#fApply [name=day]')) === new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10));
		await shot('apply');
		await page.click('#fApply button.primary'); await W(300);
		ok('没选从哪里知道的：浏览器先拦住', await page.isVisible('#fApply'));
		await page.selectOption('#fApply [name=src]', '其他'); await W(100);
		ok('选「其他」：出现「具体是哪里」', await page.isVisible('#fApply [name=srcx]'));
		await page.fill('#fApply [name=srcx]', 'B 站'); await page.fill('#fApply [name=contact]', 'coolapk:alice'); await page.click('#fApply button.primary'); await W(1000);
		ok('提交后：显示「已提交，等待审核」，按钮变成「审核中」不能再点', !(await page.isVisible('.mask')) && /等待审核/.test(await page.textContent('#devs .expline')) && await page.isDisabled('#devs [data-apply]'));
		await page.reload(); await W(800);
		ok('审核中：刷新也不会再弹申请表', !(await page.isVisible('.mask')));
		const ap = await H.ctx.storage.get('ap:' + R1.sub);
		ok('申请内容存好了：从哪里知道（其他：B 站）、相关账号', ap && ap.source === '其他：B 站' && ap.contact === 'coolapk:alice' && ap.status === 'pending');
		await H.decide(R1.sub, true, { days: 90 }); await page.reload(); await W(800);
		ok('管理员通过后：恢复，显示「已通过，续了 90 天」', /已通过 已续期 90 天/.test(await page.textContent('#devs .expline')) && /剩余 90 天/.test(await page.textContent('#devs .expline')));
		const dv2 = await H.ctx.storage.get(dk); delete dv2.exp; await H.ctx.storage.put(dk, dv2); await H.ctx.storage.delete('ap:' + R1.sub); await page.reload(); await W(800);
		ok('不限期的路由器：不显示到期，也没有续期按钮', !(await page.$('#devs .expline')) && !(await page.$('#devs [data-renew]')));
	}
	// 改名
	await page.click('#devs [data-ren]'); await W(800);
	ok('改名', /客厅路由器/.test(await page.textContent('#devs')));
	await shot('dash');
	// ?pair= 自动绑定
	await page.goto(B + '/app?pair=' + (await pairOf(R2))); await W(1200);
	await page.waitForFunction(() => document.querySelectorAll('#devs .dev').length === 2, null, { timeout: 5000 }).catch(() => {});
	ok('打开带 ?pair= 的链接：已登录时自动绑定', /OpenWrt/.test(await page.textContent('#devs')) && (await page.locator('#devs .dev').count()) === 2);
	ok('自动绑定后地址栏里的配对码去掉了', !(await page.evaluate(() => location.search)));
	await page.waitForSelector('.mask', { timeout: 2500 }).catch(() => {});
	if (await page.isVisible('.mask')) { await page.click('.mask [data-x]'); await W(400); }
	// 解绑
	await page.click('#devs .dev:last-child [data-unb]'); await W(800);
	// 5.2：主账号解绑要先确认是本人（没开邮件服务时验证码留空就行）
	ok('主账号解绑：先确认是本人', await page.isVisible('.mask [data-c]'));
	if (await page.isVisible('.mask [data-c]')) { await page.click('.mask [data-ok]'); await W(1200); }
	ok('解绑（先确认）', (await page.locator('#devs .dev').count()) === 1);
	// 退出、未登录时 ?pair=
	await page.click('#outBtn'); await W(500);
	ok('退出：回到登录页（欢迎页）', await page.isVisible('#lgWelcome') && !(await page.isVisible('#vDash')));
	await page.goto(B + '/app?pair=' + (await pairOf(R2))); await W(600);
	ok('没登录打开配对链接：提示登录后会自动绑定', /登录或注册后自动绑定这台路由器/.test(await page.textContent('#vAuth')));
	await page.fill('#fLogin [name=email]', 'alice@x.com'); await page.fill('#fLogin [name=password]', 'wrong-pass'); await page.click('#fLogin button.primary'); await W(500);
	ok('密码错：提示', /邮箱或密码错误/.test(await page.textContent('#fLogin')));
	await page.fill('#fLogin [name=password]', 'alice-pass-1'); await page.click('#fLogin button.primary'); await W(1500);
	ok('登录后自动绑定那台路由器', (await page.locator('#devs .dev').count()) === 2);
	if (await page.isVisible('.mask')) { await page.click('.mask [data-x]'); await W(300); }
	ok('不横向滚动', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
	// 账号设置：我的主页上的「账号设置」进去，返回键回到我的主页
	await page.click('#setBtn'); await W(500);
	ok('[账号设置] 点「账号设置」：进到账号设置（资料、密码、已登录的设备、注销），我的主页藏起来', await page.isVisible('#vSet') && !(await page.isVisible('#vDash')) && await page.isVisible('#fPw') && await page.isVisible('#sessList') && await page.isVisible('#delBtn') && await page.isVisible('#meEdit') && /al\*\*\*@x\.com/.test(await page.textContent('#setWho')));
	ok('[账号设置] 我的主页上不再有密码和设备这两块', (await page.locator('#vDash #fPw, #vDash #sessList, #vDash [data-blk="sess"], #vDash [data-blk="acct"]').count()) === 0);
	ok('[账号设置] 不横向滚动', (await page.evaluate(() => document.documentElement.scrollWidth)) <= 390);
	await page.goBack(); await W(500);
	ok('[账号设置] 返回键：回到我的主页', await page.isVisible('#vDash') && !(await page.isVisible('#vSet')));
	await page.click('a.d-stat[href="#settings"]'); await W(500);
	ok('[账号设置] 点顶上的「登录设备」也进到账号设置', await page.isVisible('#vSet'));
	await page.click('#setBack'); await W(500);
	ok('[账号设置] 点「我的主页」回去', await page.isVisible('#vDash') && !(await page.isVisible('#vSet')) && !/#settings/.test(page.url()));
	await page.goto(B + '/app#settings'); await W(1500);
	ok('[账号设置] 直接打开 /app#settings（面板里的「官网账号设置」）：已登录就是账号设置', await page.isVisible('#vSet') && !(await page.isVisible('#vDash')));
	await page.click('#setBack'); await W(500);
	ok('[账号设置] 直接打开的点「我的主页」：回到我的主页（不离开官网）', await page.isVisible('#vDash') && page.url().endsWith('/app'));
	await page.goto(B + '/app#settings'); await W(1200);
	// 改密码
	await page.fill('#fPw [name=old]', 'alice-pass-1'); await page.fill('#fPw [name=password]', 'alice-pass-2'); await page.click('#fPw button'); await W(600);
	await page.waitForFunction(() => /密码已修改/.test(document.getElementById('toast').textContent), null, { timeout: 5000 }).catch(() => {});
	ok('修改密码成功', /密码已修改/.test(await page.textContent('#toast')));
	// 管理员页面
	await page.goto(B + '/admin/old'); await W(400);
	await page.fill('#fKey [name=k]', 'wrong-key-1234567890'); await page.click('#fKey button'); await W(500);
	ok('管理页：密钥不对进不去', /密钥不对/.test(await page.textContent('#vKey')));
	await page.fill('#fKey [name=k]', 'admin-key-1234567890'); await page.click('#fKey button'); await W(800);
	ok('管理页：统计（已开通 / 名额、在线、试用中、续过期、不限期、快到期、已停用、本周新开通、旧版本）', /^2 \/ 50/.test(await page.textContent('#stats .card:first-child b')) && (await page.$$('#stats .card')).length === 9 && /旧版本/.test(await page.textContent('#stats')) && /试用中/.test(await page.textContent('#stats')) && /本周新开通/.test(await page.textContent('#stats')), await page.textContent('#stats'));
	ok('管理页：列出路由器和绑定的账号数', /Kwrt/.test(await page.textContent('#devs')) && /1 个账号/.test(await page.textContent('#devs')));
	await page.fill('#fInv [name=note]', '给朋友'); await page.click('#fInv button'); await W(800);
	ok('管理页：生成邀请码', /给朋友/.test(await page.textContent('#invs')));
	// 公告：发布、修改、删除；公开接口能拿到
	await page.fill('#fAnn [name=title]', '4.0 发布了' + (dark ? '（深色）' : '')); await page.fill('#fAnn [name=body]', '面板里新加了「通知」，所有消息都在一个地方。'); await page.selectOption('#fAnn [name=level]', 'important'); await page.fill('#fAnn [name=days]', '7');
	await page.click('#fAnn [data-go]'); await W(800);
	ok('管理页：发布重要公告', /4\.0 发布了/.test(await page.textContent('#anns')) && /重要/.test(await page.textContent('#anns')) && /以后不再显示/.test(await page.textContent('#anns')) && /条在显示/.test(await page.textContent('#annN')));
	ok('管理页：公开接口拿得到这条公告', (await api('/api/notices')).list.some((x) => x.title.startsWith('4.0 发布了') && x.level === 'important'));
	const annRow = page.locator('#anns [data-ann]', { hasText: '4.0 发布了' + (dark ? '（深色）' : '') }).first();
	await annRow.locator('[data-aed]').click(); await W(300);
	ok('管理页：点「修改」把内容填回表单，按钮变「保存修改」', (await page.inputValue('#fAnn [name=title]')).startsWith('4.0 发布了') && (await page.textContent('#fAnn [data-go]')) === '保存修改' && await page.isVisible('#fAnn [data-cancel]'));
	await page.fill('#fAnn [name=title]', '4.0 已发布' + (dark ? '（深色）' : '')); await page.click('#fAnn [data-go]'); await W(800);
	ok('管理页：保存修改后表单复原', /4\.0 已发布/.test(await page.textContent('#anns')) && (await page.inputValue('#fAnn [name=title]')) === '' && (await page.textContent('#fAnn [data-go]')) === '发布公告');
	await page.fill('#fAnn [name=title]', '临时公告'); await page.click('#fAnn [data-go]'); await W(800);
	await page.locator('#anns [data-ann]', { hasText: '临时公告' }).first().scrollIntoViewIfNeeded();
	await shot('admin-ann');
	await page.locator('#anns [data-ann]', { hasText: '临时公告' }).first().locator('[data-adel]').click(); await W(800);
	ok('管理页：删除公告', !/临时公告/.test(await page.textContent('#anns')));
	ok('管理页：公告区排版不重叠', await page.evaluate(() => { const els = [...document.querySelectorAll('#fAnn > div, #anns [data-ann] > *, #anns [data-ann] button')]; for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { if (els[i].contains(els[j]) || els[j].contains(els[i])) continue; const a = els[i].getBoundingClientRect(), c = els[j].getBoundingClientRect(); if (a.width && c.width && a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) return false; } return document.documentElement.scrollWidth <= innerWidth; }));
	await page.click('#devs [data-sub="' + R2.sub + '"] [data-op="off"]'); await W(800);
	ok('管理页：封禁', /已封禁/.test(await page.textContent('#devs [data-sub="' + R2.sub + '"]')));
	await page.click('#devs [data-sub="' + R2.sub + '"] [data-op="on"]'); await W(800);
	ok('管理页：解封', !/已封禁/.test(await page.textContent('#devs [data-sub="' + R2.sub + '"]')));
	if (!dark) {
		await page.click('#devs [data-sub="' + R2.sub + '"] [data-op="delete"]'); await W(400);
		ok('管理页：点「删除」弹出确认框，说明先进回收站、30 天内能恢复；不输编号不能点', await page.isVisible('.dlg') && /回收站/.test(await page.textContent('.dlg')) && /30 天内可以一键恢复/.test(await page.textContent('.dlg')) && await page.isDisabled('.dlg [data-go]'));
		await page.fill('.dlg [data-in]', 'wrongsub'); await W(100);
		ok('管理页：编号输错，还是不能点', await page.isDisabled('.dlg [data-go]'));
		await page.fill('.dlg [data-in]', R2.sub); await W(100);
		await shot('admin-delete');
		await page.click('.dlg [data-go]'); await W(1200);
		ok('管理页：删除后进「回收站」，显示彻底删除日期，有「恢复」「彻底删除」', /回收站（1 台）/.test(await page.textContent('#devs')) && /彻底删除/.test(await page.textContent('#devs [data-sub="' + R2.sub + '"]')) && !!(await page.$('#devs [data-sub="' + R2.sub + '"] [data-op="restore"]')));
		await shot('admin-trash');
		await page.click('#devs [data-sub="' + R2.sub + '"] [data-op="restore"]'); await W(1200);
		ok('管理页：点「恢复」，回到正常列表', !/回收站/.test(await page.textContent('#devs')) && !!(await page.$('#devs [data-sub="' + R2.sub + '"] [data-op="delete"]')));
		await page.click('#devs [data-sub="' + R2.sub + '"] [data-op="protect"]'); await W(1000);
		ok('管理页：点「保护」后显示「受保护」，删除按钮没了', /受保护/.test(await page.textContent('#devs [data-sub="' + R2.sub + '"]')) && !(await page.$('#devs [data-sub="' + R2.sub + '"] [data-op="delete"]')));
		await page.click('#devs [data-sub="' + R2.sub + '"] [data-op="unprotect"]'); await W(1000);
		// 筛选
		await page.click('#fchips [data-f="bin"]'); await W(300);
		ok('管理页：筛选「回收站」：没有就不显示正常列表的路由器', !/Kwrt/.test(await page.textContent('#devs')) || !(await page.$('#devs [data-op="delete"]')));
		await page.click('#fchips [data-f="all"]'); await W(300);
		ok('管理页：筛选按钮带数量', /全部 2/.test(await page.textContent('#fchips')), await page.textContent('#fchips'));
		// 备注
		await page.click('#devs [data-sub="' + R2.sub + '"] [data-op="note"]'); await W(1000);
		ok('管理页：写备注，显示在路由器下面，也能搜', /阿明家/.test(await page.textContent('#devs [data-sub="' + R2.sub + '"]')));
		await page.fill('#q', '阿明'); await W(200);
		ok('管理页：按备注搜索', (await page.$$('#devs [data-sub]')).length === 1); await page.fill('#q', ''); await W(200);
		// 加天数（不限期的没有这个按钮）
		const hasExt = !!(await page.$('#devs [data-sub="' + R2.sub + '"] [data-op="extend"]'));
		const dv2 = await env.H.get('hub').ctx.storage.get('d:' + R2.sub);
		ok('管理页：有到期时间的才有「加天数」按钮', hasExt === !!dv2.exp);
		if (hasExt) {
			await page.click('#devs [data-sub="' + R2.sub + '"] [data-op="extend"]'); await W(400);
			ok('管理页：「加天数」弹出选天数，默认 30 天，显示新的到期时间', await page.isVisible('.dlg') && (await page.inputValue('.dlg [data-in]')) === '30' && /加 30 天/.test(await page.textContent('.dlg [data-prev]')));
			await page.click('.dlg [data-d="90"]'); await W(100); await page.click('.dlg [data-go]'); await W(1200);
			ok('管理页：加了 90 天', Math.abs((await env.H.get('hub').ctx.storage.get('d:' + R2.sub)).exp - (dv2.exp + 90 * 86400e3)) < 5 && /已加 90 天/.test(await page.textContent('#toast')));
		}
		// 账号
		ok('管理页：账号列表（邮箱、注册时间、最近登录、绑定的路由器）', /alice@x\.com/.test(await page.textContent('#users')) && /最近登录/.test(await page.textContent('#users')) && /路由器：/.test(await page.textContent('#users')));
		// 操作记录
		ok('管理页：操作记录里有刚才的删除、恢复、备注', /删除路由器/.test(await page.textContent('#logs')) && /恢复路由器/.test(await page.textContent('#logs')) && /改备注/.test(await page.textContent('#logs')), await page.textContent('#logs'));
		await shot('admin-users');
	}
	await page.reload(); await W(800);
	ok('管理页：刷新后还在（密钥存在这个标签页）', await page.isVisible('#vMain'));
	if (!dark) {
		const H = env.H.get('hub'), dk = 'd:' + R1.sub, dv = await H.ctx.storage.get(dk);
		dv.exp = Date.now() - 1000; await H.ctx.storage.put(dk, dv); await H.cleanup();
		await H.apply((await H.ctx.storage.get('e:alice@x.com')), 'alice@x.com', { sub: R1.sub, source: '酷安', contact: 'coolapk:alice', note: '想继续用' });
		await page.reload(); await W(1000);
		ok('管理页：续期申请列表（账号、从哪里知道、相关账号、申请日期、已到期），标出待审核几份', /alice@x\.com/.test(await page.textContent('#aps')) && /酷安/.test(await page.textContent('#aps')) && /coolapk:alice/.test(await page.textContent('#aps')) && /已到期暂停/.test(await page.textContent('#aps')) && /1 份待审核/.test(await page.textContent('#apN')));
		await shot('admin-apply');
		ok('管理页：待审核的申请显示「现在到期」', /现在到期/.test(await page.textContent('#aps')));
		await page.click('#aps [data-ok]'); await W(500);
		ok('管理页：点「通过」弹出选天数（30 / 90 / 180 / 365 + 自己填），默认 90 天并显示新的到期时间', await page.isVisible('.dlg') && (await page.$$('.dlg [data-d]')).length === 4 && (await page.inputValue('.dlg [data-in]')) === '90' && /续 90 天/.test(await page.textContent('.dlg [data-prev]')) && /→/.test(await page.textContent('.dlg [data-prev]')));
		await page.fill('.dlg [data-in]', '半年'); await W(150);
		ok('管理页：填的不是数字，提示「天数不对」，不能点确定', /天数不对/.test(await page.textContent('.dlg [data-prev]')) && await page.isDisabled('.dlg [data-go]'));
		await page.fill('.dlg [data-in]', '１８０天'); await W(150);
		ok('管理页：填「１８０天」也认得，「180 天」按钮跟着选中', /续 180 天/.test(await page.textContent('.dlg [data-prev]')) && /on/.test(await page.getAttribute('.dlg [data-d="180"]', 'class')) && !(await page.isDisabled('.dlg [data-go]')));
		await shot('admin-approve');
		await page.click('.dlg [data-d="180"]'); await W(100); await page.click('.dlg [data-go]'); await W(1200);
		const dvA = await H.ctx.storage.get(dk);
		ok('管理页：确定后真的续了 180 天，路由器恢复', !dvA.off && Math.abs(dvA.exp - (Date.now() + 180 * 86400e3)) < 120e3, JSON.stringify({ exp: dvA.exp }));
		ok('管理页：审核记录显示「到期 旧 → 新」和「续了 180 天」', /通过，续了 180 天/.test(await page.textContent('#aps')) && /到期 \S+ → \S+/.test(await page.textContent('#aps')) && !(await page.$('#aps [data-ok]')));
		await page.click('#mailTest'); await W(800);
		ok('管理页：「发测试邮件」没设邮箱时提示去设置 ADMIN_EMAIL', /ADMIN_EMAIL/.test(await page.textContent('#toast')));
		env.ADMIN_EMAIL = 'boss@x.com'; env.RESEND_API_KEY = 're_test';
		await W(2700); await page.click('#mailTest'); await W(800);
		ok('管理页：「发测试邮件」发出去后告诉你发到哪个邮箱', /测试邮件已发到 boss@x\.com/.test(await page.textContent('#toast')), await page.textContent('#toast'));
		const mb = await page.locator('#mailTest').boundingBox(), hb = await page.locator('h2:has(#apN)').boundingBox();
		ok('管理页：「发测试邮件」按钮和「续期申请」标题在同一行', mb && hb && Math.abs((mb.y + mb.height / 2) - (hb.y + hb.height / 2)) < 14);
		delete env.ADMIN_EMAIL; delete env.RESEND_API_KEY;
	}
	await shot('admin');
	await ctx.close();
}
ok('页面没有报错', !errs.length, errs.join(' | '));
// 新账号免费试用卡片、首页常见问题（被删后怎么恢复）
{
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 });
	const page = await ctx.newPage(); page.on('pageerror', (e) => errs.push(e.message));
	await page.goto(B + '/app#login'); await W(500);
	await page.click('[data-tab="reg"]');
	await page.fill('#fReg [name=email]', 'newbie@x.com'); await page.fill('#fReg [name=password]', 'newbie-pass-1'); await page.click('#fReg button.primary'); await W(900);
	ok('[试用] 新注册的账号：「装新路由器」里显示「免费试用 7 天」和领取按钮', await page.isVisible('#trialRow .trialrow') && /免费试用 7 天/.test(await page.textContent('#trialRow')) && await page.isVisible('#trialGo'));
	await page.click('#trialGo'); await W(900);
	const tc = await page.locator('.inst').first().textContent();
	const m = /安装码\s*([A-Z2-9]{10})/.exec(tc);
	ok('[试用] 点领取：显示安装码和带着这个码的安装命令，可以复制', !!m && (await page.locator('.inst pre.cmd').first().textContent()).includes('--invite ' + m[1]) && await page.locator('.inst [data-cp]').first().isVisible(), tc.slice(0, 120));
	if (SHOTS) await page.screenshot({ path: SHOTS + '/site-trial-card.png' });
	await page.goto(B + '/#faq-restore'); await W(500);
	{ const body = await page.textContent('body');
	ok('[安全说明] 不再写「进不了你的路由器」这种绝对的话，如实写明云端备份里有密钥、一律在路由器上加密后才上传，并说明一键更新和 Cloudflare 这两个环节的风险', !/进不了/.test(body) && !/不保存密钥|这个网站也没有|托管服务也没有/.test(body) && /云端备份/.test(body) && /在路由器上加密后才上传/.test(body) && /在路由器上加密后才上传/.test(body) && /云端只存看不懂的密文/.test(body) && /(要说明的|已知)风险/.test(body) && /Cloudflare 加密转发/.test(body)); }
	ok('[常见问题] 首页有「被停用、到期、删除了怎么恢复」，答案直接展开，从链接进来滚到这一条', await page.evaluate(() => { const e = document.getElementById('faq-restore'), r = e.getBoundingClientRect(); return r.top < innerHeight && r.bottom > 0 && e.offsetHeight > 100; }) && /重新领一个安装码/.test(await page.textContent("#faq-restore")));
	if (SHOTS) { await page.locator('#faq').scrollIntoViewIfNeeded(); await page.screenshot({ path: SHOTS + '/site-faq.png' }); }
	await ctx.close();
}
// 账号页：登录过的设备（两台手机各登录一次，在其中一台上把另一台退出）
{
	const mk = async (ua) => { const c = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: ua, deviceScaleFactor: SHOTS ? 2 : 1 }); const p = await c.newPage(); const e = []; p.on('pageerror', (x) => e.push(x.message)); p.on('dialog', (d) => d.accept()); return { c, p, e }; };
	const login = async (p) => { await p.goto(B + '/app#login'); await W(500); await p.fill('#fLogin [name=email]', 'sess@x.com'); await p.fill('#fLogin [name=password]', 'sess-pass-1'); await p.click('#fLogin button.primary'); await W(900); };
	const X = await mk('Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 EdgA/130.0.0.0');
	await X.p.goto(B + '/app#login'); await W(500);
	await X.p.click('[data-tab="reg"]').catch(() => {}); await W(200);
	await X.p.fill('#fReg [name=email]', 'sess@x.com'); await X.p.fill('#fReg [name=password]', 'sess-pass-1'); await X.p.click('#fReg button.primary'); await W(1200);
	const Y = await mk('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36');
	await login(Y.p);
	await X.p.goto(B + '/app#settings'); await X.p.reload(); await W(1200);
	// 6.0 第 63 项：完整邮箱和已登录的设备，验证一下才给
	ok('[登录设备] 没验证：设备列表锁着，邮箱打码', /验证身份后查看/.test(await X.p.textContent('#sessList')) && !/Windows/.test(await X.p.textContent('#sessList')) && (await X.p.textContent('#setWho')) === 'se***@x.com', await X.p.textContent('#setWho'));
	if (SHOTS) { await X.p.locator('#sessList').scrollIntoViewIfNeeded(); await X.p.screenshot({ path: SHOTS + '/site-sessions-lock.png' }); }
	await X.p.click('#sessList [data-sess-sudo]'); await W(400);
	await X.p.click('.mask [data-ok]'); await W(1300);
	ok('[登录设备] 验证后：显示完整邮箱', (await X.p.textContent('#setWho')) === 'sess@x.com', await X.p.textContent('#setWho'));
	let t = await X.p.textContent('#sessList');
	ok('[登录设备] 账号页列出两台：安卓手机 · Edge（这台设备）、Windows 电脑 · Chrome（有「退出」）', /安卓手机 · Edge/.test(t) && /这台设备/.test(t) && /Windows 电脑 · Chrome/.test(t) && await X.p.locator('#sessList [data-out]').count() === 1, t);
	ok('[登录设备] 有别的设备时显示「退出其他所有设备」', await X.p.isVisible('#sessAll'));
	if (SHOTS) { await X.p.locator('#sessList').scrollIntoViewIfNeeded(); await X.p.screenshot({ path: SHOTS + '/site-sessions.png' }); }
	await X.p.click('#sessList [data-out]'); await X.p.waitForFunction(() => document.querySelectorAll('#sessList [data-sess]').length === 1, null, { timeout: 6000 }).catch(() => {}); await W(200);
	ok('[登录设备] 点「退出」（确认后）：列表只剩这台，按钮藏起来', (await X.p.locator('#sessList [data-sess]').count()) === 1 && !(await X.p.isVisible('#sessAll')));
	await Y.p.reload(); await W(900);
	ok('[登录设备] 被退出的那台：回到登录页', await Y.p.isVisible('#lgWelcome') && !(await Y.p.isVisible('#vDash')));
	await Y.p.goto(B + '/app#settings'); await W(500);
	ok('[账号设置] 没登录、页面上跳到 #settings：显示登录框', await Y.p.isVisible('#fLogin'));
	await Y.p.reload(); await W(900);
	ok('[账号设置] 没登录打开 /app#settings：直接是登录框', await Y.p.isVisible('#fLogin') && !(await Y.p.isVisible('#vSet')));
	await Y.p.fill('#fLogin [name=email]', 'sess@x.com'); await Y.p.fill('#fLogin [name=password]', 'sess-pass-1'); await Y.p.click('#fLogin button.primary'); await W(1200);
	ok('[账号设置] 登录后直接进到账号设置', await Y.p.isVisible('#vSet') && !(await Y.p.isVisible('#vDash')));
	const Z = await mk('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'); await login(Z.p);
	await X.p.reload(); await W(1200);
	ok('[账号设置] 刷新后还在账号设置', await X.p.isVisible('#vSet'));
	await X.p.click('#sessAll'); await W(900);
	ok('[登录设备] 「退出其他所有设备」：只剩这台，提示退出了 2 台', (await X.p.locator('#sessList [data-sess]').count()) === 1 && /已退出 2 台设备/.test(await X.p.textContent('body')));
	await Z.p.reload(); await W(900);
	ok('[登录设备] 其他设备都回到登录页', await Z.p.isVisible('#lgWelcome') && !(await Z.p.isVisible('#vDash')));
	ok('[登录设备] 页面没有报错', ![...X.e, ...Y.e, ...Z.e].length, [...X.e, ...Y.e, ...Z.e].join(' | '));
	await X.c.close(); await Y.c.close(); await Z.c.close();
}
// 管理页：安装失败报告带的日志能打开看
{
	await realFetch(B + '/api/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: 'install', text: '面板版本：3.0.0\n错误：依赖安装失败', log: '==> 安装依赖\n ✗ 依赖安装失败：cloudflared 不在软件源里' }) });
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 });
	const page = await ctx.newPage(); const e3 = []; page.on('pageerror', (x) => e3.push(x.message));
	await page.goto(B + '/admin/old'); await W(400); await page.fill('#fKey [name=k]', 'admin-key-1234567890'); await page.click('#fKey button'); await W(1200);
	{ // 版本号：路由器心跳报上来的面板版本，最新版（v1.3.2）以前的标「旧版」
		for (const [R, v] of [[R1, '1.3.1'], [R2, 'v1.3.2']]) { const w = env.W.get('dev:' + R.sub); const r = (await w.ctx.storage.get('r')) || {}; r.last = Date.now(); r.rep = { ...(r.rep || {}), ver: v }; await w.ctx.storage.put('r', r); }
		await page.reload(); await W(400); await page.fill('#fKey [name=k]', 'admin-key-1234567890', { timeout: 3000 }).catch(() => {}); await page.click('#fKey button', { timeout: 3000 }).catch(() => {}); await W(1500);
		const row1 = await page.textContent(`#devs [data-sub="${R1.sub}"]`).catch(() => ''), row2 = await page.textContent(`#devs [data-sub="${R2.sub}"]`).catch(() => '');
		ok('[版本] 每台路由器显示面板版本；比最新版旧的标「旧版」', /v1\.3\.1 · 旧版/.test(row1) && /v1\.3\.2/.test(row2) && !/旧版/.test(row2), row1.slice(0, 80) + ' | ' + row2.slice(0, 80));
		ok('[版本] 统计里有「旧版本（最新 v1.3.2）」1 台，下面列出各版本几台', /旧版本（最新 v1\.3\.2）/.test(await page.textContent('#stats')) && /v1\.3\.2 1 台/.test(await page.textContent('#vdist')) && /v1\.3\.1 1 台/.test(await page.textContent('#vdist')), await page.textContent('#vdist'));
		await page.click('#fchips [data-f="old"]'); await W(300);
		ok('[版本] 筛「旧版本」：只剩旧版的那台', (await page.locator('#devs .item').count()) === 1 && /v1\.3\.1/.test(await page.textContent('#devs')));
		if (SHOTS) await page.screenshot({ path: SHOTS + '/admin-versions.png', fullPage: false });
		await page.click('#fchips [data-f="all"]'); await W(200);
	}
	ok('[管理页] 安装失败报告：标着「安装失败（终端上报）」，有「查看安装日志」按钮', /安装失败（终端上报）/.test(await page.textContent('#fbs')) && await page.locator('#fbs [data-log]').count() >= 1);
	await page.locator('#fbs [data-log]').first().click(); await W(800);
	ok('[管理页] 点开：弹出完整的安装日志', await page.isVisible('.dlg pre') && /cloudflared 不在软件源里/.test(await page.textContent('.dlg pre')));
	if (SHOTS) await page.screenshot({ path: SHOTS + '/admin-installlog.png' });
	await page.click('.dlg [data-x]'); await W(300);
	ok('[管理页] 关闭日志窗口', !(await page.isVisible('.dlg')));
	// 标已修复：弹窗写补充说明、勾发邮件；撤回也能发
	// 6.0 第 67 项：官网报告要先登录（这里用一个已登录的账号 fix.me@example.org）
	{ const H0 = env.H.get('hub'), ruid = 'f' + 'x'.repeat(9), rsid = 'e'.repeat(32); await H0.ctx.storage.put('u:' + ruid, { uid: ruid, email: 'fix.me@example.org', devs: [], sids: [rsid] }); await H0.ctx.storage.put('s:' + rsid, { uid: ruid, exp: Date.now() + 3650 * 86400e3, kid: 'k4', at: Date.now(), last: Date.now() });
	await realFetch(B + '/api/report', { method: 'POST', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '8.8.4.4', cookie: '__Host-sid=' + rsid }, body: JSON.stringify({ kind: 'other', text: '常见问题页在手机上打不开，一直在转圈', contact: '邮箱 fix.me@example.org' }) }); }
	env.RESEND_API_KEY = 're_test';
	await page.reload(); await W(400); await page.fill('#fKey [name=k]', 'admin-key-1234567890', { timeout: 3000 }).catch(() => {}); await page.click('#fKey button', { timeout: 3000 }).catch(() => {}); await W(1200);
	{ // 带截图的反馈：管理页要能真的显示出来（页面安全设置要允许 blob: 图片）
		const HB = env.H.get('hub'), png = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));
		await HB.ctx.storage.put('fbi:imgtest234:0:0', png);
		const l = (await HB.ctx.storage.get('fbl')) || []; l.unshift({ id: 'imgtest234', at: Date.now(), sub: 'x', name: '截图测试', emails: [], text: '带一张截图的反馈', contact: '', diag: '面板版本：3.0.0', done: 0, imgs: [{ type: 'image/png', size: png.length, n: 1 }] }); await HB.ctx.storage.put('fbl', l);
		await page.reload(); await W(400); await page.fill('#fKey [name=k]', 'admin-key-1234567890', { timeout: 3000 }).catch(() => {}); await page.click('#fKey button', { timeout: 3000 }).catch(() => {}); await W(1500);
		const nw = await page.evaluate(() => { const i = document.querySelector('#fbs [data-img="imgtest234:0"] img'); return i ? i.naturalWidth : -1; });
		ok('[截图] 管理页里截图真的显示出来了（没被页面安全设置拦掉）', nw === 1, nw);
		ok('[截图] 路由器信息能展开看', /面板版本：3\.0\.0/.test(await page.textContent('#fbs')));
	}
	const it = page.locator('#fbs [data-fb]', { hasText: '常见问题页在手机上打不开' });
	// 一条反馈里：文字、进度条、按钮这些互相不重叠，也不超出卡片
	const fbOverlap = (sel) => page.evaluate((sel) => {
		const row = document.querySelector(sel); if (!row) return 'no row'; const R = row.getBoundingClientRect(), bad = [];
		const groups = [[...row.querySelector('.l').children], [...row.querySelectorAll('.fbacts > *')], [...row.querySelectorAll('.fsteps > div')], ...[...row.querySelectorAll('.fsteps > div')].map((d) => [...d.children])];
		for (const g of groups) { const v = g.filter((e) => e.getBoundingClientRect().height);
			for (const e of v) { const r = e.getBoundingClientRect(); if (r.left < R.left - 1 || r.right > R.right + 1) bad.push('超出 ' + e.textContent.trim().slice(0, 8)); }
			for (let i = 0; i < v.length; i++) for (let j = i + 1; j < v.length; j++) { const a = v[i].getBoundingClientRect(), b = v[j].getBoundingClientRect(); if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) bad.push(v[i].textContent.trim().slice(0, 8) + '×' + v[j].textContent.trim().slice(0, 8)); } }
		return bad.join('；');
	}, sel);
	const sel = (t) => `#fbs [data-fb="${FL.find((x) => x.text.includes(t))?.id}"]`;
	const FL = await env.H.get('hub').feedbacks();
	ok('[进度] 新反馈：进度条在第 1 段，只有三段的名字', (await it.locator('.fsteps').getAttribute('data-stage')) === '1' && (await it.locator('.fsteps').textContent()).replace(/[✓✕\d\s]/g, '') === '反馈成功开发人员已收到已修复');
	ok('[按钮] 没处理的反馈有：标为已收到、标为已修复、标为无法修复、发补充说明、删除', (await it.locator('.fbacts button').allTextContents()).join('|') === '标为已收到|标为已修复|标为无法修复|发补充说明|删除', (await it.locator('.fbacts button').allTextContents()).join('|'));
	ok('[排版] 反馈卡片里不重叠、不超出', (await fbOverlap(sel('常见问题页'))) === '', await fbOverlap(sel('常见问题页')));
	if (SHOTS) { await it.scrollIntoViewIfNeeded(); await page.evaluate(() => scrollBy(0, -60)); await page.screenshot({ path: SHOTS + '/admin-fblist.png' }); }
	// 标为已收到
	await it.locator('[data-ack="1"]').click(); await W(800);
	ok('[已收到] 点了以后：提示、进度到第 2 段、按钮变成「撤回已收到」', /已标为已收到/.test(await page.textContent('#toast')) && (await it.locator('.fsteps').getAttribute('data-stage')) === '2' && /撤回已收到/.test(await it.locator('[data-ack]').textContent()));
	// 标为已修复
	await it.locator('[data-fs="fixed"]').click(); await W(400);
	const dt = await page.textContent('.dlg');
	ok('[回复] 弹窗：有补充说明框，默认勾着「发邮件告诉对方：fix.me@example.org」', await page.isVisible('.dlg [data-note]') && /发邮件告诉对方：fix\.me@example\.org/.test(dt) && await page.isChecked('.dlg [data-mail]'), dt);
	await page.fill('.dlg [data-note]', '已经修好了，刷新一下就行'); if (SHOTS) await page.screenshot({ path: SHOTS + '/admin-fbdone.png' });
	await page.click('.dlg [data-go]'); await W(1200);
	ok('[回复] 确定后：提示已标为已修复、邮件发给了谁', /已标为已修复，邮件已发给 fix\.me@example\.org/.test(await page.textContent('#toast')), await page.textContent('#toast'));
	await page.click('#fbAll').catch(() => {}); await W(300);
	const it2 = page.locator('#fbs [data-fb]', { hasText: '常见问题页在手机上打不开' });
	ok('[回复] 列表里：只剩「撤回为未处理、发补充说明、删除」，进度第 3 段，有处理记录', (await it2.locator('.fbacts button').allTextContents()).join('|') === '撤回为未处理|发补充说明|删除' && (await it2.locator('.fsteps').getAttribute('data-stage')) === '3' && /处理记录（1）/.test(await it2.textContent()) && /标为已修复/.test(await it2.textContent()) && /已经修好了，刷新一下就行/.test(await it2.textContent()) && /已发邮件给 fix\.me@example\.org/.test(await it2.textContent()));
	await it2.locator('[data-fs="open"]').click(); await W(400);
	ok('[回复] 撤回也弹窗、也能发邮件', /撤回为未处理/.test(await page.textContent('.dlg h3')) && await page.isChecked('.dlg [data-mail]'));
	await page.click('.dlg [data-x]'); await W(300);
	ok('[回复] 取消：什么都不改', !(await page.isVisible('.dlg')) && /撤回为未处理/.test(await it2.locator('.fbacts').textContent()));
	// 发补充说明：进度不变，必须写内容
	await it2.locator('[data-fs="note"]').click(); await W(400);
	await page.click('.dlg [data-go]'); await W(300);
	ok('[补充说明] 空的不让发，提示「不能是空的」', await page.isVisible('.dlg') && await page.isVisible('.dlg [data-err]') && /不能是空的/.test(await page.textContent('.dlg [data-err]')));
	await page.fill('.dlg [data-note]', '顺便说一下：安卓 Edge 也测过了'); await page.uncheck('.dlg [data-mail]'); await page.click('.dlg [data-go]'); await W(1000);
	ok('[补充说明] 发了以后：提示、进度还是第 3 段（已修复）、记录里有「发了补充说明」', /补充说明已发布/.test(await page.textContent('#toast')) && (await it2.locator('.fsteps').getAttribute('data-stage')) === '3' && /发了补充说明/.test(await it2.textContent()) && /安卓 Edge 也测过了/.test(await it2.textContent()));
	// 标为无法修复：必须写原因；没邮箱也能标
	const it3 = page.locator('#fbs [data-fb]', { hasText: '依赖安装失败' }).first();
	await it3.locator('[data-fs="nofix"]').click(); await W(400);
	ok('[无法修复] 弹窗：标题「标为无法修复」，要写原因；没留邮箱的勾选框不能点', /标为无法修复/.test(await page.textContent('.dlg h3')) && /没法修复的原因/.test(await page.textContent('.dlg')) && /对方没留邮箱/.test(await page.textContent('.dlg')) && await page.isDisabled('.dlg [data-mail]'));
	await page.click('.dlg [data-go]'); await W(300);
	ok('[无法修复] 不写原因不让标', await page.isVisible('.dlg') && /为什么没法修复/.test(await page.textContent('.dlg [data-err]')));
	await page.fill('.dlg [data-note]', '这是固件自带的 opkg 的问题，面板这边改不了。'); if (SHOTS) await page.screenshot({ path: SHOTS + '/admin-nofix.png' });
	await page.click('.dlg [data-go]'); await W(1000);
	ok('[无法修复] 标好了，不提邮件', /^已标为无法修复$/.test((await page.textContent('#toast')).trim()), await page.textContent('#toast'));
	const it4 = page.locator('#fbs [data-fb]', { hasText: '依赖安装失败' }).first();
	ok('[无法修复] 列表里：标 ⛔，进度第三段是「✕ 无法修复」，记录里有原因', /⛔/.test(await it4.locator('b').first().textContent()) && (await it4.locator('.fsteps .bad').textContent()) === '✕无法修复' && /标为无法修复/.test(await it4.textContent()) && /opkg 的问题/.test(await it4.textContent()));
	const id4 = FL.find((x) => x.text.includes('依赖安装失败'))?.id;
	ok('[排版] 无法修复的卡片：不重叠、不超出', (await fbOverlap(`#fbs [data-fb="${id4}"]`)) === '', await fbOverlap(`#fbs [data-fb="${id4}"]`));
	if (SHOTS) { await it4.scrollIntoViewIfNeeded(); await page.evaluate(() => scrollBy(0, -60)); await page.screenshot({ path: SHOTS + '/admin-fbnofix-item.png' }); }
	delete env.RESEND_API_KEY;
	ok('[管理页] 页面没有报错', !e3.length, e3.join(' | '));
	await ctx.close();
}
// 隐私政策、安全说明、报告表单
{
	const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SHOTS ? 2 : 1 });
	const page = await ctx.newPage(); const e2 = []; page.on('pageerror', (e) => e2.push(e.message));
	await page.goto(B + '/'); await W(300);
	ok('[隐私/安全] 首页底部有隐私政策、安全说明、报告问题的链接', await page.locator('footer a[href="/privacy"]').count() === 1 && await page.locator('footer a[href="/security"]').count() === 1 && await page.locator('footer a[href="/security#report"]').count() === 1);
	await page.goto(B + '/app#login'); await W(300);
	ok('[隐私/安全] 账号页底部也有', await page.locator('a[href="/privacy"]').count() >= 1 && await page.locator('a[href="/security"]').count() >= 1);
	let r = await page.goto(B + '/privacy'); await W(300);
	let t = await page.textContent('body');
	ok('[隐私] 打开 /privacy：写了存哪些数据、存多久、交给谁、怎么删', r.status() === 200 && /存了哪些数据、存多久/.test(t) && /交给了谁/.test(t) && /你能做什么/.test(t) && /Cloudflare/.test(t) && /PushPlus/.test(t) && /可能在中国大陆以外/.test(t) && /两天内自动删除/.test(t));
	ok('[隐私] 如实写云端备份：一律加密后才上传、以前没加密的旧备份会换成加密的', /一律在路由器上加密后才上传/.test(t) && /以前没加密就上传的旧备份/.test(t));
	ok('[隐私] 页面头：不能被嵌入、限制外部脚本', /frame-ancestors 'none'/.test(r.headers()['content-security-policy'] || '') && r.headers()['x-frame-options'] === 'DENY');
	const pw = await page.evaluate(() => document.documentElement.scrollWidth);
	ok('[隐私] 手机宽度不横向滚动（表格变成一条一条）', pw <= 390, pw);
	if (SHOTS) await page.screenshot({ path: SHOTS + '/site-privacy.png' });
	r = await page.goto(B + '/security'); await W(300); t = await page.textContent('body');
	ok('[安全] 打开 /security：做了哪些措施、没覆盖的风险、被入侵了怎么办', r.status() === 200 && /做了哪些措施/.test(t) && /没覆盖的风险/.test(t) && /签过名的安装包/.test(t) && /先验签名、再核对 SHA256/.test(t) && !/没有签名/.test(t) && /Cloudflare 能看到流量/.test(t) && /更换登录密钥/.test(t));
	// 只看页面上的文字（样式、脚本里的 100% 不算）
	const words = await page.evaluate(() => { const c = document.body.cloneNode(true); c.querySelectorAll('style,script').forEach((e) => e.remove()); return c.textContent; });
	ok('[安全] 不写「所有安全问题都已解决」「进不了」这类绝对的话', !/所有安全问题|进不了|绝对安全|100%/.test(words), (words.match(/.{0,30}(所有安全问题|进不了|绝对安全|100%).{0,30}/) || [''])[0]);
	// 报告表单（6.0 第 67 项：要先登录官网账号）
	ok('[报告] 没登录：不显示表单，提示先登录，有「登录 / 注册」按钮', !(await page.isVisible('#rpForm')) && await page.isVisible('#rpLogin') && (await page.getAttribute('#rpLogin a', 'href')) === '/app#login');
	{ const li = await page.$$eval('ul.measures > li', (xs) => xs.map((x) => x.textContent.trim())); ok('[安全] 措施列表没有重复的条目', li.length > 10 && new Set(li).size === li.length, li.length + ' 条'); }
	if (SHOTS) await page.screenshot({ path: SHOTS + '/site-security.png', fullPage: true });
	ok('[隐私/安全] 页面没有报错', !e2.length, e2.join(' | '));
	await ctx.close();
}
// 反馈进度：首页显眼的查询框、账号页「我的反馈」、报告表单的邮箱
{
	// 页面里的块互相不重叠、不超出屏幕
	const lay = (page, sel) => page.evaluate((sel) => {
		const bad = [], els = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().height);
		for (const e of els) { const r = e.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.left < -1) bad.push('超出 ' + e.textContent.trim().slice(0, 10)); }
		for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { if (els[i].contains(els[j]) || els[j].contains(els[i])) continue; const a = els[i].getBoundingClientRect(), c = els[j].getBoundingClientRect(); if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) bad.push(els[i].textContent.trim().slice(0, 8) + '×' + els[j].textContent.trim().slice(0, 8)); }
		if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('页面横向超出');
		return bad.join('；');
	}, sel);
	for (const dark of [false, true]) {
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: SHOTS ? 2 : 1 });
		const page = await ctx.newPage(); const e5 = []; page.on('pageerror', (x) => e5.push(x.message)); const T = dark ? '（深色）' : '';
		await page.goto(B + '/'); await W(400);
		ok('[顶栏] 没有「查进度」，有 GitHub 按钮（官方图标，打开项目主页；手机上在菜单里）；首页下面仍有查进度框' + T, !(await page.locator('.nav a[href="/r"]').count()) && (await page.locator('.nav .nav__gh svg').count()) === 1 && (await page.getAttribute('.nav .nav__gh', 'href')) === 'https://github.com/wznwzn123/openwrt-ai-panel' && (await page.locator('#fbq').count()) === 1 && /反馈过问题/.test(await page.textContent('.fbq')));
		await page.locator('#fbq').scrollIntoViewIfNeeded(); await W(400);
		ok('[查进度] 手机宽度：顶栏和查询框不重叠、不横向超出' + T, (await lay(page, '.nav__logo, .nav__actions > .btn, .nav__toggle, #fbq > *')) === '', await lay(page, '.nav__logo, .nav__actions > .btn, .nav__toggle, #fbq > *'));
		if (SHOTS) { await page.locator('#fbq').scrollIntoViewIfNeeded(); await page.evaluate(() => scrollBy(0, -200)); await page.screenshot({ path: SHOTS + '/site-fbq' + (dark ? '-dark' : '') + '.png' }); }
		if (dark) { ok('[查进度] 页面没有报错' + T, !e5.length, e5.join('|')); await ctx.close(); continue; }
		await page.fill('#fbq [name=c]', 'k7f2q90b'); await page.click('#fbq button'); await W(300);
		ok('[查进度] 首页输了 0：提示，不跳转', /0、1、O、L/.test(await page.textContent('#fbqErr')) && new URL(page.url()).pathname === '/');
		await page.fill('#fbq [name=c]', ' abcd 2345 '); await page.click('#fbq button'); await W(600);
		ok('[查进度] 首页输编号：跳到 /r/编号', new URL(page.url()).pathname === '/r/ABCD2345');
		// 没登录：不能报告（6.0 第 67 项）
		await page.goto(B + '/security#report'); await W(500);
		ok('[报告邮箱] 没登录：不显示表单，提示先登录', !(await page.isVisible('#rpForm')) && await page.isVisible('#rpLogin'));
		// 登录：注册账号、绑定路由器；面板里发一条反馈；登录后在官网报告一条
		await page.goto(B + '/app#login'); await W(500); await page.click('[data-tab="reg"]');
		await page.fill('#fReg [name=email]', 'fbuser@x.com'); await page.fill('#fReg [name=password]', 'fbuser-pass-1'); await page.click('#fReg button.primary'); await W(900);
		// 5.2：R2 已经有主账号（alice）了，别人绑不上；这里用一台还没人绑的新路由器
		const R3 = await api('/api/register', { invite: (await api('/api/admin/invites', { direct: true, max: 1 }, ADM)).invite.code, name: '书房', model: 'x86' });
		if (!(await page.isVisible('#fBind [name=code]'))) await page.click('.oldpair summary');
		await page.fill('#fBind [name=code]', await pairOf(R3)); await page.click('#fBind button'); await W(900); await page.click('.mask [data-x]').catch(() => {}); await W(300);
		const pf = await api('/api/dev/feedback', { sub: R3.sub, rkey: R3.rkey, text: '面板里发的：首页流量一直是 0' });
		await page.goto(B + '/security#report'); await W(700);
		ok('[报告邮箱] 登录了：邮箱自动填账号邮箱（打码）、灰掉不能改，写着会显示在账号页', (await page.inputValue('#rpForm [name=email]')) === 'fb***@x.com' && await page.isDisabled('#rpForm [name=email]') && /账号页「我的反馈」/.test(await page.textContent('#rpMe')));
		await page.fill('#rpForm [name=text]', '太短'); await page.click('#rpGo'); await W(300);
		ok('[报告] 太短：页面上直接提示，不提交', await page.isVisible('#rpErr') && /至少 10 个字/.test(await page.textContent('#rpErr')));
		await page.evaluate(() => { document.querySelector('#rpForm [name=website]').value = 'http://spam'; });
		await page.fill('#rpForm [name=text]', '机器人提交的垃圾内容垃圾内容'); const n1 = (await env.H.get('hub').feedbacks()).length;
		await page.click('#rpGo'); await W(600); await page.waitForSelector('#rpOk', { state: 'visible', timeout: 4000 }).catch(() => {});
		ok('[报告] 陷阱字段被填（机器人）：页面显示成功，但不存', await page.isVisible('#rpOk') && (await env.H.get('hub').feedbacks()).length === n1);
		await page.goto(B + '/security#report'); await page.reload(); await W(700);
		if (SHOTS) { await page.locator('#rpForm').scrollIntoViewIfNeeded(); await page.screenshot({ path: SHOTS + '/site-rpmail.png' }); }
		ok('[报告邮箱] 表单排版不重叠', (await lay(page, '#rpForm > *:not(.hp)')) === '', await lay(page, '#rpForm > *:not(.hp)'));
		await page.fill('#rpForm [name=text]', '登录后报告：账号页的设备列表不显示城市'); await page.click('#rpGo'); await W(800);
		const lg = (await env.H.get('hub').feedbacks()).find((x) => /不显示城市/.test(x.text));
		ok('[报告邮箱] 登录后报告：用账号邮箱，记在这个账号下', lg && JSON.stringify(lg.emails) === '["fbuser@x.com"]' && !!lg.uid);
		// 标一下进度，看账号页
		const ADMIN_LIST = (await api('/api/admin/feedback', null, ADM)).list, pid = ADMIN_LIST.find((x) => x.code === pf.code).id, lid = ADMIN_LIST.find((x) => x.id === lg.id).id;
		await api('/api/admin/feedback/' + pid + '/ack', { on: true }, ADM);
		await api('/api/admin/feedback/' + lid + '/done', { state: 'nofix', note: '城市是按 IP 粗略判断的，有时候判断不出来', mail: false }, ADM);
		await page.goto(B + '/app#login'); await W(1200);
		await page.waitForFunction(() => document.querySelectorAll('#fbList .fbrow').length >= 2, null, { timeout: 5000 }).catch(() => {});
		const rows = await page.$$eval('#fbList .fbrow', (e) => e.map((x) => ({ st: x.querySelector('.st').textContent, href: x.getAttribute('href'), stage: x.querySelector('.fsteps').dataset.stage || x.querySelectorAll('.fsteps .on').length, t: x.querySelector('.t').textContent })));
		ok('[账号页] 我的反馈：有面板发的（开发人员已收到）、登录后报告的（无法修复），没有别人的', rows.length === 2 && rows.some((x) => x.st === '开发人员已收到' && /首页流量/.test(x.t)) && rows.some((x) => x.st === '无法修复' && /不显示城市/.test(x.t)) && !rows.some((x) => /字太小了/.test(x.t)), JSON.stringify(rows));
		ok('[账号页] 点一条：到这条的处理进度页 /r/编号', rows.every((x) => /^\/r\/[A-Z2-9]{8}$/.test(x.href)));
		ok('[账号页] 进度条只有三段的名字', (await page.$$eval('#fbList .fsteps', (e) => e.map((x) => x.textContent.replace(/[✓✕\d\s]/g, '')))).every((t) => t === '反馈成功开发人员已收到已修复' || t === '反馈成功开发人员已收到无法修复'));
		ok('[账号页] 反馈区排版不重叠、不横向超出', (await lay(page, '#fbList .fbrow .h > *, #fbList .fbrow > *, #fbList .fsteps > div, #fFbq > *')) === '', await lay(page, '#fbList .fbrow .h > *, #fbList .fbrow > *, #fbList .fsteps > div, #fFbq > *'));
		if (SHOTS) { await page.locator('#fbSec').scrollIntoViewIfNeeded(); await page.evaluate(() => scrollBy(0, -20)); await page.screenshot({ path: SHOTS + '/site-acctfb.png' }); }
		await page.fill('#fFbq [name=c]', 'abc'); await page.click('#fFbq button'); await W(200);
		ok('[账号页] 输编号查：格式不对提示', /8 位/.test(await page.textContent('#fbqErr')));
		await page.fill('#fFbq [name=c]', pf.code); await page.click('#fFbq button'); await W(800);
		ok('[账号页] 输编号查：跳到处理进度页', new URL(page.url()).pathname === '/r/' + pf.code.toUpperCase() && /开发人员已收到，正在处理/.test(await page.textContent('#box')));
		ok('[查进度] 页面没有报错', !e5.length, e5.join('|'));
		await ctx.close();
	}
}
// 登录页（欢迎页 → 账号登录 / 管理员登录 / 注册新账号）、用户须知、用户使用协议；各种屏幕、深浅色都不重叠、不超出
{
	const lay2 = (page, sel) => page.evaluate((sel) => {
		const bad = [], els = [...document.querySelectorAll(sel)].filter((e) => e.getBoundingClientRect().height && getComputedStyle(e).visibility !== 'hidden');
		for (const e of els) { const r = e.getBoundingClientRect(); if (r.right > innerWidth + 1 || r.left < -1) bad.push('超出 ' + e.textContent.trim().slice(0, 10)); }
		for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) { if (els[i].contains(els[j]) || els[j].contains(els[i])) continue; const a = els[i].getBoundingClientRect(), c = els[j].getBoundingClientRect(); if (a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1) bad.push(els[i].textContent.trim().slice(0, 8) + '×' + els[j].textContent.trim().slice(0, 8)); }
		if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('页面横向超出');
		return bad.join('；');
	}, sel);
	const DEVS = [['iPhone SE', 320, 568], ['安卓', 390, 844], ['iPad', 820, 1180], ['电脑', 1280, 800]];
	for (const [dn, w, h] of DEVS) for (const dark of [false, true]) {
		const T = '［' + dn + (dark ? ' 深色' : '') + '］';
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900, colorScheme: dark ? 'dark' : 'light', deviceScaleFactor: SHOTS ? 2 : 1 });
		const page = await ctx.newPage(); const e6 = []; page.on('pageerror', (x) => e6.push(x.message));
		await page.goto(B + '/'); await W(300);
		const NAV = '.nav__logo, .nav__links > .nav__item, .nav__actions > *, .nav__toggle';
		ok('[顶栏] 首页顶栏不重叠、不超出；电脑上 GitHub 按钮看得到，手机和平板上是菜单按钮' + T, (await lay2(page, NAV)) === '' && (w > 1023 ? await page.isVisible('.nav .nav__gh svg') : await page.isVisible('.nav__toggle')), await lay2(page, NAV));
		if (w <= 1023) { await page.click('.nav__toggle'); await W(700); const vis = await page.isVisible('.nav__item > a.nav__link[href="#start"]') && await page.isVisible('.nav .nav__gh'); ok('[顶栏] 菜单：打开后能点「安装」，GitHub 也在里面' + T, vis && (await page.getAttribute('.nav__toggle', 'aria-expanded')) === 'true', vis); await page.click('.nav__item > a.nav__link[href="#start"]'); await W(1200); ok('[顶栏] 菜单点完收起，到了「怎么装」' + T, (await page.getAttribute('.nav__toggle', 'aria-expanded')) === 'false' && await page.evaluate(() => Math.abs(document.getElementById('start').getBoundingClientRect().top) < 120), ''); }
		{ const r = await page.evaluate(async () => { const f = [...document.fonts].find((x) => x.family.includes('Geist')); try { await f.load(); } catch (e) {} await new Promise((z) => setTimeout(z, 1500)); return { font: f && f.status, sw: document.documentElement.scrollWidth, cta: document.querySelectorAll('.hero a[href="/app#reg"]').length, shot: [...document.querySelectorAll('#stage img')].filter((i) => i.getBoundingClientRect().width > 0).every((i) => i.complete && i.naturalWidth > 0), cards: document.querySelectorAll('#stage .pc').length }; }); ok('[首页] 字体从本站加载、没有横向超出、首屏一个主按钮；首屏的面板截图和旁边的看门狗卡片都显示出来' + T, r.font === 'loaded' && r.sw <= w && r.cta === 1 && r.shot && r.cards >= 1, JSON.stringify(r)); }
		ok('[首页] 没有报错' + T, !e6.length, e6.join(' | '));
		if (SHOTS && !dark) await page.screenshot({ path: SHOTS + '/site-top-' + w + '.png' });
		await page.goto(B + '/app'); await W(700);
		const st = await page.evaluate(() => ({ welcome: !document.getElementById('lgWelcome').classList.contains('hidden'), card: !document.getElementById('lgCard').classList.contains('hidden'), top: getComputedStyle(document.querySelector('.nav')).display, h1: document.querySelector('.lgwelcome h1').textContent, logo: (document.querySelector('.lgbiglogo img') || {}).naturalWidth === 256, foot: [...document.querySelectorAll('.lgfoot a')].map((a) => a.textContent + a.getAttribute('href')).join(','), admin: document.getElementById('goAdmin').getAttribute('href'), canvas: document.getElementById('lgbg').width > 0 }));
		ok('[登录页] 打开是欢迎页：路由器面板的图标和名字、账号登录、管理员登录、注册新账号；顶栏收起' + T, st.welcome && !st.card && st.top === 'none' && st.h1 === '欢迎使用路由器面板' && st.logo && st.admin === '/admin' && st.canvas, JSON.stringify(st));
		ok('[登录页] 下面是用户须知、用户使用协议、隐私政策（没有工作室名字）' + T, /用户须知\/notice/.test(st.foot) && /用户使用协议\/terms/.test(st.foot) && /隐私政策\/privacy/.test(st.foot) && !/工作室/.test(await page.textContent('body')), st.foot);
		ok('[登录页] 欢迎页排版不重叠、不超出' + T, (await lay2(page, '.lgwelcome > *, .lgfoot a')) === '', await lay2(page, '.lgwelcome > *, .lgfoot a'));
		if (SHOTS) await page.screenshot({ path: SHOTS + '/site-lgwelcome-' + w + (dark ? '-dark' : '') + '.png' });
		await page.click('#goLogin'); await W(500);
		ok('[登录页] 点「账号登录」：卡片里是登录表单，网址带 #login' + T, await page.isVisible('#fLogin') && !(await page.isVisible('#lgWelcome')) && page.url().endsWith('#login'));
		ok('[登录页] 登录卡片排版不重叠、不超出' + T, (await lay2(page, '.lgcardtop > *, .lgcard .tabs button, #fLogin > *, .lgnote, .lgfoot a')) === '', await lay2(page, '.lgcardtop > *, .lgcard .tabs button, #fLogin > *, .lgnote, .lgfoot a'));
		if (SHOTS) await page.screenshot({ path: SHOTS + '/site-lglogin-' + w + (dark ? '-dark' : '') + '.png' });
		await page.click('#lgBack'); await W(500);
		ok('[登录页] 返回按钮：回到欢迎页，网址里的 #login 去掉' + T, await page.isVisible('#lgWelcome') && !(await page.isVisible('#lgCard')) && !page.url().includes('#'));
		await page.click('#goReg'); await W(500);
		ok('[登录页] 点「注册新账号」：直接是注册表单' + T, await page.isVisible('#fReg') && !(await page.isVisible('#fLogin')) && (await page.getAttribute('[data-tab="reg"]', 'class')) === 'on');
		await page.goBack(); await W(500);
		ok('[登录页] 手机返回键：回到欢迎页（还在官网）' + T, await page.isVisible('#lgWelcome') && new URL(page.url()).pathname === '/app');
		if (!dark && w === 390) {
			await page.goto(B + '/app#reg'); await W(600);
			ok('[登录页] 直接打开 /app#reg：注册表单', await page.isVisible('#fReg'));
			await page.click('#lgBack'); await W(400);
			ok('[登录页] 直接打开的再点返回：回欢迎页，不会退出官网', await page.isVisible('#lgWelcome') && new URL(page.url()).pathname === '/app');
			await page.click('#goAdmin'); await W(800);
			ok('[登录页] 点「管理员登录」：到管理后台登录页（跟以前一样）', new URL(page.url()).pathname === '/admin' || new URL(page.url()).pathname === '/admin/');
		}
		for (const [u, t] of [['/notice', '用户须知'], ['/terms', '用户使用协议']]) {
			await page.goto(B + u); await W(300);
			const tx = await page.textContent('body');
			ok('[' + t + '] 页面能打开，内容是这个项目的（路由器面板、托管服务），没有别的项目的内容' + T, (await page.textContent('h1')) === t && /路由器/.test(tx) && /托管服务/.test(tx) && !/售后|抖店|工作室|1012968575/.test(tx));
			ok('[' + t + '] 排版不超出' + T, (await lay2(page, '.nav__logo, .nav__actions > .btn, .nav__toggle, h1, .ds > h2, .doc-tabs a, .site-foot .legal > *')) === '', await lay2(page, '.nav__logo, .nav__actions > .btn, .nav__toggle, h1, .ds > h2, .doc-tabs a, .site-foot .legal > *'));
			if (SHOTS && w === 390) await page.screenshot({ path: SHOTS + '/site' + u.replace('/', '-') + (dark ? '-dark' : '') + '.png' });
		}
		// 用户 11/27 截图：别的页面（常见问题等）往下滑以后点右上角展开，菜单被截在顶栏里、透明叠在页面上——要盖满整屏、不透明
		if (w <= 1023) for (const u of ['/help', '/changelog', '/compat', '/notice']) {
			await page.goto(B + u); await W(400);
			await page.evaluate(() => scrollTo(0, 600)); await W(300);
			await page.click('.nav__toggle'); await W(500);
			const m = await page.evaluate(() => { const l = document.querySelector('.nav__links'), r = l.getBoundingClientRect(), bg = getComputedStyle(l).backgroundColor, nb = getComputedStyle(document.querySelector('.nav')).backdropFilter; return { top: Math.round(r.top), bottom: Math.round(r.bottom), H: innerHeight, bg, nb, a: /rgba?\(([^)]+)\)/.exec(bg)?.[1].split(',').map(Number)[3] }; });
			ok('[顶栏] ' + u + ' 往下滑以后展开菜单：盖满屏幕、不透明' + T, m.top <= 60 && m.bottom >= m.H - 2 && (m.a === undefined || m.a >= 0.99) && (m.nb === 'none' || !m.nb), JSON.stringify(m));
			if (SHOTS && w === 390 && u === '/help') await page.screenshot({ path: SHOTS + '/site-menu-help' + (dark ? '-dark' : '') + '.png' });
			await page.click('.nav__toggle'); await W(300);
		}
		ok('[登录页] 页面没有报错' + T, !e6.length, e6.join('|'));
		await ctx.close();
	}
	// 带绑定码从路由器跳过来：直接是登录卡片，写着登录后自动绑定
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
		const page = await ctx.newPage();
		await page.goto(B + '/app?pair=ABCD2345'); await W(700);
		ok('[登录页] 从路由器带绑定码来：直接是登录表单和「会自动绑定」的说明', await page.isVisible('#fLogin') && /自动绑定这台路由器/.test(await page.textContent('#lgCard')));
		await ctx.close();
	}
	// 新设备登录：密码对了还要邮箱验证码，输对才进
	{
		delete env.RESEND_API_KEY;
		await api('/api/account/register', { email: 'newdev@x.com', password: 'newdev-pass-1' });
		env.RESEND_API_KEY = 're_test';
		for (const [w, h] of [[390, 844], [1280, 800]]) {
			const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900 });
			const page = await ctx.newPage(); const e7 = []; page.on('pageerror', (x) => e7.push(x.message));
			await page.goto(B + '/app#login'); await W(800);
			await page.fill('#fLogin [name=email]', 'newdev@x.com'); await page.fill('#fLogin [name=password]', 'newdev-pass-1'); await page.click('#fLogin button.primary'); await W(1200);
			ok('[新设备] 密码对了：出现验证码页，写着发到哪个邮箱（打码）［' + w + '］', await page.isVisible('#fCode') && !(await page.isVisible('#fLogin')) && /ne\*\*\*@x\.com/.test(await page.textContent('#fCode')));
			ok('[新设备] 还没进账号页［' + w + '］', !(await page.isVisible('#vDash')));
			if (SHOTS) await page.screenshot({ path: SHOTS + '/site-newdev-' + w + '.png' });
			const pl = [...(await env.H.get('hub').ctx.storage.list({ prefix: 'pl:' })).values()].sort((a, b) => b.exp - a.exp)[0];
			await page.fill('#fCode [name=code]', pl.code === '111111' ? '222222' : '111111'); await page.click('#fCode button.primary'); await W(800);
			ok('[新设备] 验证码错：提示，还在这一页［' + w + '］', /验证码错误/.test(await page.textContent('#fCode [data-err]')) && await page.isVisible('#fCode'));
			await page.fill('#fCode [name=code]', pl.code); await page.click('#fCode button.primary'); await W(1500);
			ok('[新设备] 验证码对：进了账号页［' + w + '］', await page.isVisible('#vDash') && /ne\*\*\*@x\.com/.test(await page.textContent('#who')));
			await page.click('#outBtn'); await W(1200);
			await page.goto(B + '/app#login'); await W(800);
			await page.fill('#fLogin [name=email]', 'newdev@x.com'); await page.fill('#fLogin [name=password]', 'newdev-pass-1'); await page.click('#fLogin button.primary'); await W(1500);
			ok('[新设备] 验证过的设备再登录：只要密码［' + w + '］', await page.isVisible('#vDash'));
			ok('[新设备] 页面没有报错［' + w + '］', !e7.length, e7.join(' | '));
			await env.H.get('hub').ctx.storage.delete('r:ml1:' + (await env.H.get('hub').ctx.storage.get('e:newdev@x.com')));
			await ctx.close();
		}
		delete env.RESEND_API_KEY;
	}
	// 浏览器没记住登录状态（关了 Cookie、无痕、微信里打开）：不再跳回注册页，直接说清楚怎么办，并报给开发者
	for (const [w, h] of [[390, 844], [1280, 800]]) {
		const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 900, hasTouch: w < 900 });
		const page = await ctx.newPage(); const e8 = []; page.on('pageerror', (x) => e8.push(x.message));
		// 模拟浏览器不保存 Cookie：读账号总是「请先登录」
		await ctx.route(/\/api\/account\/me$/, (r) => r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: '请先登录', login: true }) }));
		const n0 = ((await env.H.get('hub').ctx.storage.get('el')) || []).length;
		await page.goto(B + '/app#reg'); await W(800);
		const em = 'nocookie' + w + '@x.com';
		await page.fill('#fReg [name=email]', em); await page.fill('#fReg [name=password]', 'nocookie-pass-1'); await page.click('#fReg button.primary'); await W(1500);
		const t1 = await page.textContent('#fLogin [data-err]');
		ok('[进不去] 注册成功但浏览器没记住登录：转到登录页，说清楚原因和怎么办（不是又回到注册页）［' + w + '］', await page.isVisible('#fLogin') && !(await page.isVisible('#fReg')) && /未保存登录状态/.test(t1) && /\/app/.test(t1), t1);
		await page.fill('#fLogin [name=email]', em); await page.fill('#fLogin [name=password]', 'nocookie-pass-1'); await page.click('#fLogin button.primary'); await W(1500);
		ok('[进不去] 再登录：还停在登录页，提示同样的原因［' + w + '］', await page.isVisible('#fLogin') && !(await page.isVisible('#fReg')) && /未保存登录状态/.test(await page.textContent('#fLogin [data-err]')));
		const el = (await env.H.get('hub').ctx.storage.get('el')) || [];
		ok('[进不去] 报给了开发者（后台出错记录里有浏览器信息）［' + w + '］', el.some((x) => /登录成功但读不到账号/.test(JSON.stringify(x))), JSON.stringify(el.slice(0, 2)).slice(0, 300));
		if (SHOTS) await page.screenshot({ path: SHOTS + '/site-nocookie-' + w + '.png' });
		ok('[进不去] 页面没有报错［' + w + '］', !e8.length, e8.join(' | '));
		await ctx.close();
	}
	// 显示「我的路由器」时哪一块出错：留在账号页，不退回登录页
	{
		const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
		const page = await ctx.newPage();
		await page.goto(B + '/app#reg'); await W(800);
		await page.fill('#fReg [name=email]', 'renderbug@x.com'); await page.fill('#fReg [name=password]', 'renderbug-pass-1');
		await page.evaluate(() => { window.layApply = () => { throw new Error('测试：显示出错'); }; });
		await page.evaluate(() => { const o = window.renderTrial; window.__bad = true; });
		await page.route('**/api/account/me', async (r) => { const res = await r.fetch(); const j = await res.json(); j.devs = null; await r.fulfill({ response: res, body: JSON.stringify(j) }); });
		await page.click('#fReg button.primary'); await W(2000);
		ok('[进不去] 账号页某一块显示出错：还是进了账号页（不退回登录 / 注册页）', await page.isVisible('#vDash') && !(await page.isVisible('#vAuth')));
		await ctx.close();
	}
	// 12/01 用户截图：登录了官网账号，手机顶栏的菜单按钮被挤出屏幕（375–419 宽：头像、「我的路由器」、菜单放不下）
	// 12/01 23:40 用户截图「头像没了」：首页 375–419 宽头像被藏、空一块。12/02 00:01 用户「官网那顶上不要出现我的路由这个按钮」：登录后顶栏（手机、电脑、打开的菜单）只留头像；英文页 359 以下登录后名字收起只留图标
	for (const p of ['/changelog', '/', '/en/', '/en/changelog']) for (const w of [320, 340, 360, 375, 386, 393, 414, 420, 430, 768, 1280]) {
		const mob = w < 1024, c = await browser.newContext({ viewport: { width: w, height: 800 }, isMobile: mob, hasTouch: mob });
		const pg = await c.newPage();
		await pg.goto(B + p); await W(500);
		await pg.evaluate(() => window.navMe && window.navMe({ email: 'someone@example.com', name: '测试用户', avatar: '' }));
		await W(200);
		const q = () => pg.evaluate(() => { const t = document.querySelector('.nav__toggle'), me = document.querySelector('.nav .nav__me'), lg = document.querySelector('.lang-btn'); const vis = (e) => !!e && getComputedStyle(e).display !== 'none' && e.getBoundingClientRect().width > 0; const b = (e) => e.getBoundingClientRect(); return { cta: document.querySelectorAll('.nav .btn').length, hero: [...document.querySelectorAll('a.btn, a.pill')].filter((x) => !x.closest('.nav') && /我的路由器|My routers/.test(x.textContent)).length, me: vis(me), meL: Math.round(b(me).left), meR: Math.round(b(me).right), lgR: Math.round(b(lg).right), tv: vis(t), tL: Math.round(b(t).left), tR: Math.round(b(t).right), W: innerWidth, sx: document.documentElement.scrollWidth }; });
		const r = await q();
		ok(`[顶栏 登录了 ${p} ${w}] 只有头像、没有「我的路由器」按钮，${mob ? '菜单按钮在屏幕里，' : ''}不横向滚动`, r.me && r.cta === 0 && r.sx <= w && r.meL > r.lgR && (mob ? r.tv && r.tR <= r.W && r.meR < r.tL : r.meR <= r.W), JSON.stringify(r));
		if (p === '/' || p === '/en/') ok(`[顶栏 登录了 ${p} ${w}] 正文里的按钮换成「进入我的路由器」`, r.hero >= 1, JSON.stringify(r));
		if (mob && (w === 320 || w === 393)) {
			await pg.click('.nav__toggle'); await W(600);
			const o = await pg.evaluate(() => { const me = document.querySelector('.nav .nav__me'), gh = document.querySelector('.nav .nav__gh'), b = (e) => e.getBoundingClientRect(); return { cta: document.querySelectorAll('.nav .btn').length, me: [Math.round(b(me).left), Math.round(b(me).right)], gh: [Math.round(b(gh).left), Math.round(b(gh).right)], sx: document.documentElement.scrollWidth }; });
			ok(`[顶栏 登录了 ${p} ${w}] 打开菜单：没有「我的路由器」按钮，头像那行跟 GitHub 一样宽`, o.cta === 0 && Math.abs(o.me[0] - o.gh[0]) <= 1 && Math.abs(o.me[1] - o.gh[1]) <= 1 && o.sx <= w, JSON.stringify(o));
		}
		await c.close();
	}
	for (const [u, k] of [['/notice', 'notice'], ['/terms', 'terms']]) {
		const r = await realFetch(B + u);
		ok('[' + u + '] 返回 200、带安全头', r.status === 200 && /frame-ancestors 'none'/.test(r.headers.get('content-security-policy') || ''));
	}
}
await browser.close(); server.close();
console.log(results.map((x) => (x[1] ? '✓ ' : '✗ ') + x[0] + (x[2] && !x[1] ? '（' + String(x[2]).slice(0, 300) + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((x) => x[1]).length}/${results.length}`);
process.exit(results.every((x) => x[1]) ? 0 : 1);
