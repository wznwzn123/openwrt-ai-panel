// 第 46 项 封禁账号、第 47 项 防恶意批量反馈（用户 12/27）：官网那边 + 后台页面（真浏览器）
// 用法：cd cloud; node test/test_ban.mjs [--shots 目录]（先打包后台和官网）
import http from 'http';
import { createRequire } from 'module';
import { load, memStorage } from './load.mjs';
const { chromium } = createRequire(import.meta.url)('playwright');
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note === undefined ? '' : typeof note === 'string' ? note : JSON.stringify(note)]);
const SHOTS = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : '';
const realFetch = globalThis.fetch; let CFn = 0; const MAILS = [];
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url, u = new URL(url), m = (init.method || 'GET').toUpperCase();
	if (u.hostname === 'api.cloudflare.com') { const R = (result) => new Response(JSON.stringify({ success: true, result, errors: [] })); if (m === 'POST' && u.pathname.endsWith('/cfd_tunnel')) return R({ id: 'tun' + ++CFn, token: 'tok' }); if (m === 'POST') return R({ id: 'dns' + ++CFn }); return R({}); }
	if (url === 'https://api.resend.com/emails') { MAILS.push(JSON.parse(init.body)); return new Response('{"id":"m"}'); }
	if (u.hostname === 'localhost') return realFetch(input, init);
	return new Response('{}');
};
const env = { BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', ADMIN_EMAIL: 'admin@x.com', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const H = () => env.H.get('hub'), S = () => H().ctx.storage; let ip = 0;
const call = async (c, path, body, hdr = {}) => {
	const h = { 'content-type': 'application/json', origin: 'https://localhost', 'cf-connecting-ip': '1.2.' + ((++ip >> 8) & 255) + '.' + (ip & 255), ...hdr }; if (c && c.sid) h.cookie = '__Host-sid=' + c.sid;
	const res = await mod.default.fetch(new Request('https://localhost' + path, { method: body === undefined ? 'GET' : 'POST', headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), env), m = /__Host-sid=([a-z2-9]*);/.exec(res.headers.get('set-cookie') || '');
	if (c && m) c.sid = m[1]; let j = {}; try { j = await res.json(); } catch (e) {} return { st: res.status, j };
};
const ADM = { authorization: 'Bearer admin-key-1234567890' }, adm = (p, b) => call(null, '/api/admin/' + p, b, ADM);
const inv = (await adm('invites', { direct: true, max: 9 })).j.invite.code, reg = async (name) => (await call(null, '/api/register', { invite: inv, name, model: 'AX3000T' })).j;
const R1 = await reg('客厅'), R2 = await reg('书房'), R3 = await reg('爸妈家'), R4 = await reg('到期的'), P = 'pass-word-1234';
const mk = async (email) => { const c = { sid: '' }; await call(c, '/api/account/register', { email, password: P }); return Object.assign(c, { email, uid: await S().get('e:' + email) }); };
const A = await mk('alice@x.com'), B = await mk('bob@x.com'), M = await mk('admin@x.com');
const put = async (R, owner, subs = []) => { const d = await S().get('d:' + R.sub), us = [owner, ...subs]; d.users = us; d.owner = owner; d.subs = Object.fromEntries(subs.map((x) => [x, { perms: ['msg'], v: 3, at: 1 }])); await S().put('d:' + R.sub, d); for (const x of us) { const u = await S().get('u:' + x); u.devs = [...(u.devs || []), { sub: R.sub, at: 1 }]; await S().put('u:' + x, u); } };
await put(R1, A.uid, [B.uid]); await put(R2, A.uid); await put(R3, B.uid, [A.uid]); await put(R4, A.uid);
const dev = (R) => S().get('d:' + R.sub), cfg = (R) => env.W.get('dev:' + R.sub).getCfg();
let r, d;
// ---- 封禁
{ const x = await dev(R4); x.exp = Date.now() - 86400e3; await S().put('d:' + R4.sub, x); await H()._setOff(R4.sub, true, 'exp'); }
const L = async (u) => (await adm('users')).j.list.find((x) => x.uid === u.uid);
r = await L(A); ok('账号列表：名下 3 台能一起封禁（自己是家人的那台不算，到期的算）', r.devs.filter((x) => x.own).length === 3 && !r.ban, r.devs);
ok('不写原因不行', (await adm('famuser/' + A.uid + '/ban', { why: ' ' })).st === 400); ok('管理员自己不能封禁', (await adm('famuser/' + M.uid + '/ban', { why: '测' })).st === 403);
ok('没有管理员密钥不行', (await call(A, '/api/admin/famuser/' + B.uid + '/ban', { why: '测' })).st === 401);
const code = await H().loginCode(A.uid, R1.sub); // 封禁前拿到的登录码
await S().put('ot:' + 'a'.repeat(24), { sub: R1.sub, uid: A.uid, exp: Date.now() + 60e3 }); // 封禁前拿到的打开面板的票
await S().put('aa:abcdefgh', { key: 'k'.repeat(24), at: Date.now(), exp: Date.now() + 600e3, st: 'ok', uid: A.uid }); // 封禁前允许了 App 登录
r = await adm('famuser/' + A.uid + '/ban', { why: '<b>刷反馈', devs: true }); ok('封禁：成功，3 台一起封禁', r.st === 200 && r.j.n === 3 && !r.j.bad, r);
ok('官网马上退出', (await call(A, '/api/account/me')).st === 401);
r = await call({ sid: '' }, '/api/account/login', { email: A.email, password: P }); ok('登录：密码对，写账号已封禁', r.st === 403 && r.j.error === '账号已封禁\n原因已发送到邮箱', r);
r = await call({ sid: '' }, '/api/account/login', { email: A.email, password: 'wrong-pass-1' }); ok('登录：密码不对，不说封禁', r.st === 401 && !/封禁/.test(r.j.error), r);
await S().put('c:reset:' + A.email, { code: '123456', exp: Date.now() + 600e3, tries: 0 }); r = await call({ sid: '' }, '/api/account/reset', { email: A.email, code: '123456', password: 'new-pass-1234' }); ok('找回密码也进不去', r.st === 403 && /封禁/.test(r.j.error), r);
r = await call({ sid: '' }, '/api/account/register', { email: A.email, password: P }); ok('同一个邮箱不能重新注册', r.st === 409, r);
await H()._setOff(R1.sub, false); { const x = await dev(R1); x.off = 0; await S().put('d:' + R1.sub, x); }
r = await H().devLoginCode({ sub: R1.sub, rkey: R1.rkey, code: code.code }); ok('封禁前拿的登录码：不能用', r.st === 403 && /封禁/.test(r.error), r);
r = await H().devTicket({ sub: R1.sub, rkey: R1.rkey, ticket: 'a'.repeat(24) }); ok('封禁前拿的票：打不开面板', r.st === 403 && /封禁/.test(r.error), r);
r = await H().appPoll({ code: 'abcdefgh', key: 'k'.repeat(24), dev: {} }); ok('封禁前允许的 App 登录：拿不到', r.st === 403 && /封禁/.test(r.error), r);
{ const u = await S().get('u:' + A.uid); u.sids = ['z'.repeat(32).replace(/z/g, 'a')]; await S().put('u:' + A.uid, u); await S().put('s:' + 'a'.repeat(32), { uid: A.uid, exp: Date.now() + 1e6, h: 1 }); ok('漏掉的登录也不认', (await call({ sid: 'a'.repeat(32) }, '/api/account/me')).st === 401); }
d = await dev(R2); ok('路由器封禁了，记着是跟着账号的', d.off > 0 && d.offWhy === 'admin' && d.banBy === A.uid && (await cfg(R2)).off === true, d.offWhy);
ok('他是家人的那台没封禁，只退他的手机', !(await dev(R3)).off && (await dev(R3)).kick[A.uid] > 0 && (await cfg(R3)).famc.lan === 0 && !(await cfg(R3)).off); ok('自己的路由器：家里登录的也退', (await cfg(R2)).famc.lan === 1);
ok('他的家人账号不受影响', (await call(B, '/api/account/me')).st === 200);
ok('不能重复封禁', (await adm('famuser/' + A.uid + '/ban', { why: '测' })).st === 409); r = await L(A); ok('列表：写着封禁时间和原因', r.ban && r.ban.why === '<b>刷反馈' && r.devs.some((x) => x.bw), r);
ok('查看全部记录里也有', (await adm('users/' + A.uid + '/full')).j.profile.ban.at > 0); ok('记进操作记录', (await adm('log')).j.list.some((x) => x.op === 'user-ban' && x.target === A.email && /同时封禁 3 台路由器/.test(x.detail)));
ok('续期码、到期恢复都解不开', (await H()._setOff(R4.sub, true, 'exp'), (await dev(R4)).offWhy === 'admin'));
// ---- 解封
r = await adm('famuser/' + A.uid + '/unban', {}); ok('解封：不用写原因', r.st === 200 && r.j.ok, r); d = await dev(R2); ok('一起封禁的路由器解封', !d.off && !d.banBy && d.dns && (await cfg(R2)).off === false, d);
d = await dev(R4); ok('原来到期的：还是到期暂停，续期能恢复', d.off > 0 && d.offWhy === 'exp' && !d.banBy, d.offWhy); r = await call(A, '/api/account/login', { email: A.email, password: P }); ok('能登录了', r.st === 200 && (await call(A, '/api/account/me')).st === 200, r); ok('不能重复解封', (await adm('famuser/' + A.uid + '/unban', {})).st === 409);
await H().setOff(R2.sub, true); await adm('famuser/' + A.uid + '/ban', { why: '再来', devs: false }); ok('没勾路由器：不动', !(await dev(R1)).off && !(await dev(R1)).banBy); r = await adm('famuser/' + A.uid + '/unban', {}); ok('单独封禁的路由器，解封账号时不动', (await dev(R2)).off > 0 && r.j.n === 0, r); await H().setOff(R2.sub, false); await call(A, '/api/account/login', { email: A.email, password: P });
// ---- 防刷
env.RESEND_API_KEY = 'k'; const am = () => MAILS.filter((x) => [].concat(x.to).includes('admin@x.com')); MAILS.length = 0;
const fb = (R, uid, t) => H().feedback({ sub: R.sub, rkey: R.rkey, uid, text: t || '面板里发的反馈内容' }), rp = (c, t) => call(c, '/api/report', { kind: 'other', text: t || '官网报告的内容写满十个字' });
let n = 0; for (let i = 0; i < 3; i++) if ((await rp(A)).st === 200) n++; for (let i = 0; i < 4; i++) if ((await fb(R1, A.uid)).st === 200) n++; ok('一个账号一天 5 条：官网和面板合计，换 IP 也算', n === 5, n); r = await rp(A); ok('超过：写今天提交次数过多', r.st === 429 && r.j.error === '今天提交次数过多 请明天重试', r);
ok('他的家人各算各的', (await fb(R1, B.uid, '家人发的反馈内容')).st === 200); ok('一小时 10 条以内：每条都有邮件', am().length === 6, am().length);
for (let i = 0; i < 8; i++) await H().report({ kind: 'install', text: '安装失败：失败的步骤 下载', ip: '9.9.9.' + i });
ok('超过 10 条：再发一封总的，之后不发', am().length === 11 && am()[10].subject === '反馈过多 已暂停逐条邮件', am().map((x) => x.subject)); { const s = await S().get('fbn'); s.h--; await S().put('fbn', s); } await H().report({ kind: 'install', text: '安装失败：失败的步骤 下载', ip: '8.8.8.8' }); ok('下一小时恢复', am().length === 12, am().length);
let F = (await adm('feedback')).j.list; ok('反馈都在后台', F.length === 15, F.length); const fa = F.filter((x) => x.acct && x.acct.uid === A.uid), fz = F.filter((x) => !x.acct);
ok('认得出是谁：官网和面板的都算他的；认不出的没有封禁按钮', fa.length === 5 && fa[0].acct.fb === 5 && fa[0].acct.email === A.email && fa[0].acct.own === 3 && fz.length === 9, [fa.length, fz.length, fa[0] && fa[0].acct]);
ok('没选：不删', (await adm('feedback/del', { ids: ['x;'] })).st === 400); ok('没密钥不能删', (await call(A, '/api/admin/feedback/del', { ids: [fz[0].id] })).st === 401); r = await adm('feedback/del', { ids: [fz[0].id, fz[1].id, 'zzzzzzzzzz'] }); ok('批量删除', r.j.n === 2 && (await adm('feedback')).j.list.length === 13, r);
ok('封禁账号的邮件：有原因、特殊符号转掉', (await adm('famuser/' + A.uid + '/ban', { why: '<b>刷', devs: false, fb: true })).j.fb === 5 && MAILS.some((x) => x.subject === '你的账号已封禁' && [].concat(x.to).includes(A.email) && /&lt;b&gt;刷/.test(x.html) && !/<b>刷/.test(x.html))); F = (await adm('feedback')).j.list; ok('同时删除他的反馈，别人的不动', !F.some((x) => x.acct && x.acct.uid === A.uid) && F.length === 8 && F.some((x) => x.acct && x.acct.uid === B.uid), F.length);
await adm('famuser/' + A.uid + '/unban', {}); ok('解封邮件', MAILS.some((x) => x.subject === '你的账号已解封')); delete env.RESEND_API_KEY;
// ---- 后台页面
const server = http.createServer(async (req, res) => { const ch = []; for await (const c of req) ch.push(c); const rs = await mod.default.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: { ...req.headers, 'cf-connecting-ip': '127.0.0.1' }, body: ['GET', 'HEAD'].includes(req.method) ? undefined : ch.length ? Buffer.concat(ch) : undefined }), env); const h = {}; rs.headers.forEach((v, k) => { if (k !== 'set-cookie') h[k] = v; }); res.writeHead(rs.status, h); res.end(Buffer.from(await rs.arrayBuffer())); });
await new Promise((z) => server.listen(8147, z)); const BU = 'http://localhost:8147', W = (ms) => new Promise((z) => setTimeout(z, ms)), browser = await chromium.launch();
for (const [w, h, dark] of [[320, 640, 0], [390, 844, 1], [430, 932, 0], [1440, 900, 0]]) {
	const T = '［' + w + (dark ? ' 深色' : '') + '］', errs = [], shot = async (p, x) => { if (SHOTS) await p.screenshot({ path: `${SHOTS}/ban-${x}-${w}.png` }); };
	for (const k of (await S().list({ prefix: 'r:' })).keys()) await S().delete(k);
	for (let i = 0; i < 4; i++) await fb(R1, A.uid, '恶意刷的反馈 第 ' + (i + 1) + ' 条');
	const c = await browser.newContext({ viewport: { width: w, height: h }, isMobile: w < 640, hasTouch: w < 1024, colorScheme: dark ? 'dark' : 'light' }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); const dlg = () => p.locator('[role=dialog]').last();
	const flat = async () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
	await p.goto(BU + '/admin'); await W(1200); await p.fill('input[type=password]', 'admin-key-1234567890'); await p.click('button[type=submit]'); await W(2000); await p.goto(BU + '/admin#/feedback'); await W(1600);
	const rows = () => p.locator('.hub-row'), bad = rows().filter({ hasText: '恶意刷的反馈' });
	ok('反馈：认得出账号的有「封禁账号」，认不出的没有' + T, await bad.first().locator('button', { hasText: '封禁账号' }).isVisible() && (await rows().filter({ hasText: '安装失败（终端上报）' }).first().locator('button', { hasText: '封禁账号' }).count()) === 0); await shot(p, 'fb');
	await p.locator('button', { hasText: '多选' }).click(); await W(400); ok('没选时「删除」点不了' + T, await p.locator('.fb-pick button', { hasText: '删除' }).isDisabled());
	await bad.nth(0).locator('.fb-ck').click(); await bad.nth(1).locator('.fb-ck').click(); await W(400); ok('选了 2 条：删除 2 条' + T, await p.locator('.fb-pick button', { hasText: '删除 2 条' }).isVisible() && await flat()); await shot(p, 'pick');
	await p.locator('.fb-pick button', { hasText: '删除 2 条' }).click(); await W(500); let t = await dlg().textContent(); ok('确认框写几条和后果' + T, /删除 2 条反馈/.test(t) && /截图和日志同时删除 无法恢复/.test(t), t); await shot(p, 'delask'); await dlg().locator('button', { hasText: '删除' }).last().click(); await W(1400); ok('删掉了 2 条，退出多选' + T, (await bad.count()) === 2 && await p.locator('button', { hasText: '多选' }).isVisible());
	await p.locator('button', { hasText: '多选' }).click(); await W(300); await p.locator('.fb-pick button', { hasText: '全选' }).click(); await W(300); ok('全选' + T, await p.locator('.fb-pick button', { hasText: '取消全选' }).isVisible() && (await p.locator('.fb-pick button', { hasText: /删除 \d+ 条/ }).textContent()).includes(String(await rows().count()))); await p.locator('.fb-pick button').filter({ hasText: /^\s*取消\s*$/ }).click(); await W(300);
	await bad.first().locator('button', { hasText: '封禁账号' }).click(); await W(600); t = await dlg().textContent(); ok('封禁弹窗：标题、后果、两个勾选默认勾上' + T, /封禁 alice@x\.com/.test(t) && /官网和面板都会退出\s*解封前无法登录/.test(t) && /同时封禁名下 3 台路由器/.test(t) && /同时删除他的 2 条反馈/.test(t) && (await dlg().locator('input[type=checkbox]:checked').count()) === 2, t); await shot(p, 'dlg');
	await dlg().locator('button', { hasText: '封禁' }).last().click(); await W(300); ok('没写原因：提示，不关' + T, /要写一句原因/.test(await dlg().textContent()));
	await dlg().locator('textarea').fill('刷'); await dlg().locator('label', { hasText: '同时封禁名下' }).click(); await dlg().locator('button', { hasText: '封禁' }).last().click(); await W(1500); ok('封禁成功：去掉勾的路由器不动，反馈删掉' + T, !!(await S().get('u:' + A.uid)).ban && !(await dev(R1)).off && (await bad.count()) === 0);
	await p.goto(BU + '/admin#/users'); await W(1500); ok('账号：正常里没有他' + T, (await rows().filter({ hasText: 'alice@x.com' }).count()) === 0 && (await rows().filter({ hasText: 'admin@x.com' }).locator('button', { hasText: '封禁' }).count()) === 0); await p.locator('button, [role=tab]').filter({ hasText: /^已封禁/ }).first().click(); await W(600);
	const al = rows().filter({ hasText: 'alice@x.com' }); ok('已封禁里有他，写着原因，按钮是「解封」' + T, /已封禁/.test(await al.textContent()) && /封禁 · 刷/.test(await al.textContent()) && await al.locator('button', { hasText: '解封' }).isVisible() && await flat(), await al.textContent()); await shot(p, 'users');
	await al.locator('button', { hasText: '解封' }).click(); await W(500); t = await dlg().textContent(); ok('解封确认' + T, /解封 alice@x\.com/.test(t) && /恢复登录/.test(t) && !/一起封禁/.test(t), t); await shot(p, 'unban'); await dlg().locator('button', { hasText: '解封' }).last().click(); await W(1300); ok('解封了' + T, !(await S().get('u:' + A.uid)).ban);
	if (w === 390) { // 官网登录时看到的
		await adm('famuser/' + A.uid + '/ban', { why: '测' }); await p.goto(BU + '/app'); await W(1500); await p.locator('button, a', { hasText: '账号登录' }).first().click(); await W(900); await p.fill('#fLogin input[name=email]', 'alice@x.com').catch(() => {}); await p.fill('#fLogin input[name=password]', P).catch(() => {}); await p.locator('#fLogin button').first().click().catch(() => {}); await W(1500); ok('官网登录：账号已封禁，分两行', /账号已封禁\n原因已发送到邮箱/.test(await p.locator('#fLogin [data-err]').textContent()) && await p.locator('#fLogin [data-err]').evaluate((e) => getComputedStyle(e).whiteSpace === 'pre-line'), await p.locator('#fLogin [data-err]').textContent()); await shot(p, 'login'); await adm('famuser/' + A.uid + '/unban', {});
	}
	ok('页面没有报错' + T, !errs.length, errs); await c.close();
}
await browser.close(); server.close();
for (const [n2, c, x] of results) if (!c) console.log('✗ ' + n2 + (x ? '（' + x.slice(0, 400) + '）' : ''));
const pass = results.filter((x) => x[1]).length; console.log(`通过 ${pass}/${results.length}`); process.exit(pass === results.length ? 0 : 1);
