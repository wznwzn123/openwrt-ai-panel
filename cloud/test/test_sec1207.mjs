// 12/07 全面检查修的（用户 12/07 弹窗定修 M1–M4 + 两个优化）：
// M1 封禁 / 回收站的路由器卸载后不退安装码；M2 编出来的兼容编号报补丁失败不暂停推送（托管版和尝鲜通过的照旧暂停）；
// M3 匿名的挤不掉真实反馈和后台记录；M4 每台路由器存着的文件最多 2GB；被刷提醒；后台补丁页写清是谁报的失败
// 在 cloud 目录里运行：node test/test_sec1207.mjs
import { load, memStorage } from './load.mjs';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);

/* ---------- 模拟 Cloudflare API、Resend ---------- */
const CF = { tunnels: new Map(), dns: new Map(), n: 0 };
const MAILS = [];
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url;
	if (url === 'https://api.resend.com/emails') { MAILS.push(JSON.parse(init.body)); return new Response('{"id":"m"}'); }
	const u = new URL(url), m = (init.method || 'GET').toUpperCase();
	if (u.hostname !== 'api.cloudflare.com') return new Response('{}', { status: 200 });
	const R = (result, st = 200) => new Response(JSON.stringify({ success: st < 300, result, errors: [] }), { status: st });
	const body = init.body ? JSON.parse(init.body) : null, p = u.pathname.replace('/client/v4', '');
	let x;
	if (m === 'POST' && p === '/accounts/acc1/cfd_tunnel') { const id = 'tun-' + ++CF.n; CF.tunnels.set(id, { name: body.name }); return R({ id, token: 'tok-' + id }); }
	if ((x = p.match(/^\/accounts\/acc1\/cfd_tunnel\/([^/]+)\/configurations$/)) && m === 'PUT') return R({});
	if ((x = p.match(/^\/accounts\/acc1\/cfd_tunnel\/([^/]+)\/token$/)) && m === 'GET') return R('tok-' + x[1]);
	if ((x = p.match(/^\/accounts\/acc1\/cfd_tunnel\/([^/]+)\/connections$/)) && m === 'DELETE') return R({});
	if ((x = p.match(/^\/accounts\/acc1\/cfd_tunnel\/([^/]+)$/)) && m === 'DELETE') { CF.tunnels.delete(x[1]); return R({}); }
	if (m === 'POST' && p === '/zones/zone1/dns_records') { const id = 'dns-' + ++CF.n; CF.dns.set(id, body); return R({ id }); }
	if ((x = p.match(/^\/zones\/zone1\/dns_records\/([^/]+)$/)) && m === 'DELETE') { CF.dns.delete(x[1]); return R({}); }
	return R(null, 404);
};

/* ---------- 模拟 Durable Object ---------- */
const env = { BASE_DOMAIN: 'panel.example', CF_API_TOKEN: 'cf-token', CF_ACCOUNT_ID: 'acc1', CF_ZONE_ID: 'zone1', ADMIN_KEY: 'admin-key-1234567890', ADMIN_EMAIL: 'admin@example.com', RESEND_API_KEY: 're_test', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const req = (method, url, body, headers = {}) => mod.default.fetch(new Request(url, { method, body: body == null ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } }), env);
const api = (method, path, body, h) => req(method, 'https://panel.example' + path, body, h);
const adm = (method, path, body) => api(method, '/api/admin' + path, body, { authorization: 'Bearer admin-key-1234567890' });
const hub = () => env.H.get('hub'), st = hub().ctx.storage;
const dev = async (sub) => st.get('d:' + sub);
const DAY = 86400e3;
let T = Date.UTC(2026, 11, 7, 2, 0, 0); Date.now = () => T;
// 管理员推送：记下来（被刷提醒、补丁暂停用）
// 改之前的代码没有 spike：补一个空的，让前面几段能跑出「改之前不过」
if (!mod.Hub.prototype.spike) mod.Hub.prototype.spike = async () => false;
const ADM = []; mod.Hub.prototype.admPush = async function (m) { ADM.push(m); return 1; };
const mkInv = async (max = 1) => (await (await adm('POST', '/invites', { direct: true, max, days: 30, note: 't' })).json()).invite.code;
const reg = async (code, ip) => (await api('POST', '/api/register', { invite: code, name: 'Kwrt', model: 'JD RE-SS-01', rid: Math.random().toString(36).slice(2).padEnd(20, 'x') }, { 'cf-connecting-ip': ip })).json();
const inv = async (c) => st.get('i:' + c);
const alog = async () => (await st.get('alog')) || [];

/* ===== M1：封禁 / 回收站的卸载后不退码 ===== */
{
	const c1 = await mkInv(1), a = await reg(c1, '10.0.0.1');
	await adm('POST', '/devices/' + a.sub + '/off', {});
	ok('M1 封禁成功', (await dev(a.sub)).off && (await dev(a.sub)).offWhy === 'admin');
	const r = await (await api('POST', '/api/unregister', { sub: a.sub, rkey: a.rkey })).json();
	ok('M1 封禁中卸载：网址照样交还', r.ok && !(await dev(a.sub)), JSON.stringify(r));
	ok('M1 封禁中卸载：不告诉路由器能用同一个码重装', !r.again, JSON.stringify(r));
	ok('M1 封禁中卸载：安装码不退回（还算用过）', (await inv(c1)).used === 1 && !(await inv(c1)).keep, JSON.stringify(await inv(c1)));
	const b = await (await api('POST', '/api/register', { invite: c1, name: 'Kwrt', model: 'x', rid: 'z'.repeat(20) }, { 'cf-connecting-ip': '10.0.0.9' })).json();
	ok('M1 封禁中卸载后：同一个码重装不行', !b.sub && b.error, JSON.stringify(b));
	ok('M1 操作记录写清「封禁中，安装码没退回」', (await alog()).some((x) => x.op === 'unregister' && x.target === a.sub && /封禁中，安装码没退回/.test(x.detail)));

	const c2 = await mkInv(1), d = await reg(c2, '10.0.0.2');
	const dl = await adm('POST', '/devices/' + d.sub + '/delete', { confirm: d.sub });
	ok('M1 放进回收站', dl.status === 200 && (await dev(d.sub)).offWhy === 'deleted', await dl.text());
	const r2 = await (await api('POST', '/api/unregister', { sub: d.sub, rkey: d.rkey })).json();
	ok('M1 回收站里卸载：安装码不退回', r2.ok && !r2.again && (await inv(c2)).used === 1 && !(await inv(c2)).keep, JSON.stringify([r2, await inv(c2)]));
	ok('M1 操作记录写「在回收站里，安装码没退回」', (await alog()).some((x) => x.op === 'unregister' && x.target === d.sub && /在回收站里，安装码没退回/.test(x.detail)));

	const c3 = await mkInv(1), e = await reg(c3, '10.0.0.3');
	const r3 = await (await api('POST', '/api/unregister', { sub: e.sub, rkey: e.rkey })).json();
	ok('M1 正常的卸载：照旧退码，能用同一个码重装', r3.ok && r3.again && (await inv(c3)).used === 0 && (await inv(c3)).keep, JSON.stringify([r3, await inv(c3)]));
}

/* ===== M2：补丁失败上报 ===== */
const HOSTED = await reg(await mkInv(1), '10.0.1.1');
{
	const k = 'hr:6.0.0-5', fresh = () => ({ base: '6.0.0', n: 5, made: T, at: T, notes: '', okn: 0, okk: [], fails: [], log: [], stage: 'p10' });
	const setHr = (r) => hub()._hrPut(k, r);
	await setHr(fresh());
	const rep = (b, ip = '198.51.100.' + (1 + Math.floor(Math.random() * 200))) => api('POST', '/api/router/hotrep', { v: '6.0.0', n: 5, ok: false, ...b }, { 'cf-connecting-ip': ip });
	// 谁都能建的兼容记录
	const fake = 'fakefakefake2345';
	const cp = await api('POST', '/api/compat', { id: fake, ver: '6.0.0', model: 'X', sys: 'OpenWrt 24.10' }, { 'cf-connecting-ip': '203.0.113.7' });
	ok('M2 前提：/api/compat 不用钥匙就能建记录', cp.status === 200 && !!(await st.get('cp:' + fake)), await cp.text());
	let r = await (await rep({ id: fake, err: '解压失败' })).json();
	let h = await st.get(k);
	ok('M2 编出来的编号报装失败：不暂停', !r.paused && h.stage === 'p10', JSON.stringify([r, h.stage]));
	ok('M2 编出来的编号报装失败：照样记下（kind u），后台看得到', h.fails.some((x) => x.kind === 'u' && x.err === '解压失败'), JSON.stringify(h.fails));
	ok('M2 不发「已自动暂停」邮件和推送', !MAILS.some((m) => /自动暂停/.test(m.subject || '')) && !ADM.some((m) => /自动暂停/.test(m.title)));
	// 21 个编出来的编号：最多留 20 条，托管版的失败挤不掉
	await setHr({ ...fresh(), stage: 'paused', prev: 'p10' });
	r = await (await rep({ s: HOSTED.sub, rk: HOSTED.rkey, err: '托管版装坏了' })).json();
	for (let i = 0; i < 25; i++) { const id = ('fk' + i.toString(32)).padEnd(16, 'q').replace(/[01lo]/g, 'z'); await api('POST', '/api/compat', { id, ver: '6.0.0', model: 'X' }, { 'cf-connecting-ip': '203.0.113.' + (10 + i) }); await rep({ id, err: '假的 ' + i }); }
	h = await st.get(k);
	ok('M2 没尝鲜的自建版最多留 20 条', h.fails.filter((x) => x.kind === 'u').length === 20, h.fails.length);
	ok('M2 托管版的失败没被挤掉', h.fails.some((x) => x.kind === 'h' && x.err === '托管版装坏了'));
	// 尝鲜通过的自建版：照旧暂停
	await setHr(fresh());
	const beta = 'betabetabeta2345';
	await st.put('cp:' + beta, { at: T, last: T, model: 'R2S', ap: { st: 'ok', at: T } });
	hub()._hrb = null;
	r = await (await rep({ id: beta, err: '装完面板打不开' })).json();
	h = await st.get(k);
	ok('M2 尝鲜通过的自建版装失败：照旧自动暂停', r.paused && h.stage === 'paused', JSON.stringify([r, h.stage]));
	ok('M2 尝鲜的失败记成 kind b', h.fails.some((x) => x.kind === 'b'));
	ok('M2 尝鲜暂停的邮件写「尝鲜的自建版」', MAILS.some((m) => /自动暂停/.test(m.subject || '') && /尝鲜的自建版/.test(m.text || m.html || '')), JSON.stringify(MAILS.map((m) => m.subject)));
	// 托管版：照旧暂停
	await setHr(fresh());
	r = await (await rep({ s: HOSTED.sub, rk: HOSTED.rkey, err: '解压失败' })).json();
	ok('M2 托管版装失败：照旧自动暂停', r.paused && (await st.get(k)).stage === 'paused', JSON.stringify(r));
}

/* ===== M3：匿名的挤不掉真实反馈和后台记录 ===== */
{
	// 路由器发的反馈 5 条
	for (let i = 0; i < 5; i++) { T += 1000; await api('POST', '/api/dev/feedback', { sub: HOSTED.sub, rkey: HOSTED.rkey, text: '真实的反馈 ' + i }); }
	// 匿名安装失败上报：每个 IP 5 条，换 IP 刷 150 条（隔天刷，绕开全站每天 100 条）
	let n = 0;
	for (let day = 0; day < 2; day++) { for (let ip = 0; ip < 15; ip++) for (let i = 0; i < 5; i++) { T += 1000; const r = await api('POST', '/api/report', { kind: 'install', text: '刷的安装失败上报 ' + day + '-' + ip + '-' + i }, { 'cf-connecting-ip': '192.0.2.' + (day * 20 + ip) }); if (r.status === 200) n++; } T += DAY; }
	const l = await st.get('fbl');
	ok('M3 前提：匿名上报进来了 150 条', n === 150, n);
	ok('M3 匿名的最多留 100 条', l.filter((x) => x.web && !x.uid).length === 100, l.filter((x) => x.web && !x.uid).length);
	ok('M3 路由器发的 5 条反馈都还在', l.filter((x) => x.sub === HOSTED.sub).length === 5, l.filter((x) => x.sub === HOSTED.sub).length);
	// 全站每天 100 条刷满以后：认得出账号的安装失败上报（带路由器钥匙）照样能报
	for (let ip = 0; ip < 21; ip++) for (let i = 0; i < 5; i++) await api('POST', '/api/report', { kind: 'install', text: '刷满全站每天的上限 ' + ip + '-' + i }, { 'cf-connecting-ip': '198.18.0.' + ip });
	const blocked = await api('POST', '/api/report', { kind: 'install', text: '认不出是谁的又来一条' }, { 'cf-connecting-ip': '198.18.1.1' });
	ok('M3 前提：认不出是谁的，全站每天 100 条满了', blocked.status === 429, blocked.status);
	// 官网账号领的安装码装失败：认得出是谁
	await st.put('u:uidrep0001', { uid: 'uidrep0001', email: 'r@x.com', devs: [], inst: ['REPCODE001'] });
	await st.put('i:REPCODE001', { code: 'REPCODE001', uid: 'uidrep0001', max: 1, used: 0, exp: T + DAY, at: T });
	const own = await api('POST', '/api/report', { kind: 'install', text: '装到一半失败了 真实上报', inv: 'REPCODE001' }, { 'cf-connecting-ip': '198.18.1.2' });
	ok('M3 认得出账号的（官网领的安装码）照样能报', own.status === 200, await own.text());

	// 切换版本失败回报：每台每小时只记 5 条操作记录
	const before = (await alog()).filter((x) => x.op === 'edfail').length;
	for (let i = 0; i < 40; i++) await api('POST', '/api/dev/edres', { sub: HOSTED.sub, rkey: HOSTED.rkey, to: 'local', ok: false, step: 'tunnel', why: '刷 ' + i });
	ok('M3 切换版本失败回报刷 40 次：操作记录只多 5 条', (await alog()).filter((x) => x.op === 'edfail').length - before === 5, (await alog()).filter((x) => x.op === 'edfail').length - before);
	ok('M3 封禁、卸载这些操作记录还在', (await alog()).some((x) => x.op === 'off') && (await alog()).some((x) => x.op === 'unregister'));
	const ej = (await dev(HOSTED.sub)).edJob;
	ok('M3 超过次数的回报：「切换版本」状态照样更新（官网页面要看）', ej && ej.state === 'fail' && ej.why === '刷 39', JSON.stringify(ej));

	// 同一次开通重拿结果：操作记录最多 3 条
	const c = await mkInv(1), rid = 'r'.repeat(24);
	await api('POST', '/api/register', { invite: c, name: 'K', model: 'x', rid }, { 'cf-connecting-ip': '10.0.2.1' });
	for (let i = 0; i < 10; i++) await api('POST', '/api/register', { invite: c, name: 'K', model: 'x', rid }, { 'cf-connecting-ip': '10.0.2.1' });
	ok('M3 同一次开通重拿 10 次：操作记录最多 3 条', (await alog()).filter((x) => x.op === 'reg-again').length === 3, (await alog()).filter((x) => x.op === 'reg-again').length);

	// 面板报错：最多占 100 条，官网程序自己的出错记录挤不掉
	await hub().errLog('/api/x', '官网程序出错了');
	for (let i = 0; i < 150; i++) await api('POST', '/api/cerr', { msg: '刷的报错 ' + i, where: '/panel/' }, { 'cf-connecting-ip': '100.64.' + Math.floor(i / 25) + '.' + (i % 25) });
	const el = await st.get('el');
	ok('M3 面板报错最多 100 条', el.filter((x) => x.c).length === 100, el.filter((x) => x.c).length);
	ok('M3 官网程序自己的出错记录还在', el.some((x) => !x.c && x.msg === '官网程序出错了'));
}

/* ===== M4：每台路由器存着的文件最多 2GB ===== */
{
	const G = 1024 * 1024 * 1024, MB = 1024 * 1024, owner = 'd' + HOSTED.sub;
	const start = (o, size) => hub().fileStart({ owner: o, ctx: 'chat', name: 'v.mp4', size, type: 'video/mp4', ip: '10.9.' + Math.floor(Math.random() * 250) + '.1' });
	const ids = [];
	for (let day = 0; day < 2; day++) { for (let i = 0; i < 5; i++) { const r = await start(owner, 200 * MB); if (r.st === 200) { ids.push(r.id); await hub().fileDone(r.id, r.tok, true); } } T += DAY; }
	ok('M4 两天传了 2GB（每天 1GB）', ids.length === 10, ids.length);
	let r = await start(owner + '.familyuid01', 100 * MB);
	ok('M4 第三天：这台存着的到 2GB，家人也不能再传', r.st === 429 && /2 GB/.test(r.error), JSON.stringify(r));
	r = await start('admin', 200 * MB);
	ok('M4 管理员照样能传', r.st === 200, JSON.stringify(r));
	await hub().fileGone(ids.slice(0, 2));
	r = await start(owner, 200 * MB);
	ok('M4 删掉（或过期）2 个以后：空出来的又能传', r.st === 200, JSON.stringify(r));
	// 全站快满：别人不能传，管理员还有 1GB
	await st.put('m:fbytes', 8 * G - 50 * MB);
	r = await start('dothersub', 100 * MB);
	ok('M4 全站 8GB 快满：别的路由器不能传', r.st === 507, JSON.stringify(r));
	r = await start('admin', 100 * MB);
	ok('M4 全站 8GB 快满：管理员（公告）还能传', r.st === 200, JSON.stringify(r));
}

/* ===== 被刷提醒 ===== */
{
	ADM.length = 0;
	T = Date.UTC(2026, 11, 20, 0, 0, 0);
	// 前 24 小时每小时 2 次
	for (let h = 0; h < 24; h++) { for (let i = 0; i < 2; i++) await hub().spike('compat', T + h * 3600e3 + i); }
	const t0 = T + 24 * 3600e3;
	let told = 0;
	for (let i = 0; i < 29; i++) if (await hub().spike('compat', t0 + i)) told++;
	ok('被刷提醒：平时每小时 2 次，这一小时 29 次还不提醒（最少 30 次）', told === 0 && !ADM.length);
	for (let i = 0; i < 10; i++) if (await hub().spike('compat', t0 + 100 + i)) told++;
	ok('被刷提醒：超过 30 次推一次', told === 1 && ADM.length === 1 && /兼容上报被刷/.test(ADM[0].title) && /平均每小时 2 次/.test(ADM[0].body), JSON.stringify(ADM));
	ok('被刷提醒：写进操作记录', (await alog()).some((x) => x.op === 'spike' && x.target === 'compat'));
	for (let i = 0; i < 100; i++) await hub().spike('compat', t0 + 200 + i);
	ok('被刷提醒：同一小时只推一次', ADM.length === 1);
	// 平时就多的入口：要到 10 倍才提醒
	for (let h = 0; h < 24; h++) for (let i = 0; i < 20; i++) await hub().spike('notices', T + h * 3600e3 + i);
	let tn = 0; for (let i = 0; i < 150; i++) if (await hub().spike('notices', t0 + i)) tn++;
	ok('被刷提醒：平时每小时 20 次，这一小时 150 次不提醒', tn === 0);
	for (let i = 0; i < 60; i++) if (await hub().spike('notices', t0 + 1000 + i)) tn++;
	ok('被刷提醒：超过 200 次（10 倍）才提醒', tn === 1);
	// 真入口接上了：刷 /api/compat
	ADM.length = 0; T = Date.UTC(2026, 11, 25, 0, 0, 0);
	for (let i = 0; i < 31; i++) await api('POST', '/api/compat', { id: ('sp' + i.toString(32)).padEnd(16, 'w').replace(/[01lo]/g, 'z'), ver: '6.0.0', model: 'X' }, { 'cf-connecting-ip': '203.0.114.' + i });
	ok('被刷提醒：/api/compat 接上了', ADM.some((m) => /兼容上报被刷/.test(m.title)), JSON.stringify(ADM));
}

console.log(results.map((x) => (x[1] ? '✓ ' : '✗ ') + x[0] + (x[2] != null && !x[1] ? '（' + String(x[2]).slice(0, 300) + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((x) => x[1]).length}/${results.length}`);
process.exit(results.every((x) => x[1]) ? 0 : 1);
