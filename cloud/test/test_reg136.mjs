// #136（12/06）：开通时「安装码不对」写具体（位数不对、输成上报编号、认错 0 1 L O），开通失败记下来后台能查
// 改之前：都只回「邀请码（安装码）不对」，官网不记输了什么
import { load, memStorage } from './load.mjs';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);

/* ---------- 模拟 Cloudflare API ---------- */
const CF = { tunnels: new Map(), dns: new Map(), n: 0, fail: null, calls: [], probes: [] };
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url;
	const u = new URL(url), m = (init.method || 'GET').toUpperCase();
	if (u.hostname !== 'api.cloudflare.com') { CF.probes.push(url); return new Response('{}', { status: 200 }); }
	CF.calls.push(m + ' ' + u.pathname);
	const auth = (init.headers || {}).authorization;
	const R = (result, st = 200) => new Response(JSON.stringify({ success: st < 300, result, errors: st < 300 ? [] : [{ message: 'mock error ' + st }] }), { status: st });
	if (auth !== 'Bearer cf-token') return R(null, 403);
	const body = init.body ? JSON.parse(init.body) : null;
	const p = u.pathname.replace('/client/v4', '');
	let x;
	if (CF.fail && p.includes(CF.fail)) return R(null, 500);
	if (m === 'POST' && p === '/accounts/acc1/cfd_tunnel') { const id = 'tun-' + ++CF.n; CF.tunnels.set(id, { name: body.name, src: body.config_src, cfg: null }); return R({ id, token: 'tok-' + id }); }
	if ((x = p.match(/^\/accounts\/acc1\/cfd_tunnel\/([^/]+)\/configurations$/)) && m === 'PUT') { const t = CF.tunnels.get(x[1]); if (!t) return R(null, 404); t.cfg = body.config; return R({}); }
	if ((x = p.match(/^\/accounts\/acc1\/cfd_tunnel\/([^/]+)\/token$/)) && m === 'GET') return R('tok-' + x[1]);
	if ((x = p.match(/^\/accounts\/acc1\/cfd_tunnel\/([^/]+)\/connections$/)) && m === 'DELETE') return R({});
	if ((x = p.match(/^\/accounts\/acc1\/cfd_tunnel\/([^/]+)$/)) && m === 'DELETE') { if (!CF.tunnels.delete(x[1])) return R(null, 404); return R({}); }
	if (m === 'POST' && p === '/zones/zone1/dns_records') { const id = 'dns-' + ++CF.n; CF.dns.set(id, body); return R({ id }); }
	if ((x = p.match(/^\/zones\/zone1\/dns_records\/([^/]+)$/)) && m === 'DELETE') { if (!CF.dns.delete(x[1])) return R(null, 404); return R({}); }
	return R(null, 404);
};

const env = { BASE_DOMAIN: 'panel.example', CF_API_TOKEN: 'cf-token', CF_ACCOUNT_ID: 'acc1', CF_ZONE_ID: 'zone1', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '30', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { objs, idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const req = (method, url, body, headers = {}) => mod.default.fetch(new Request(url, { method, body: body == null ? undefined : JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers } }), env);
const api = (method, path, body, h) => req(method, 'https://panel.example' + path, body, h);
const adm = (method, path, body) => api(method, '/api/admin' + path, body, { authorization: 'Bearer admin-key-1234567890' });
const reg = async (invite, ip = '1.1.1.1') => { const r = await api('POST', '/api/register', { invite, name: 'Kwrt', model: 'Redmi AX6' }, { 'cf-connecting-ip': ip }); return { st: r.status, ...(await r.json()) }; };
const hub = () => env.H.get('hub');
// 安装脚本只在报错以「邀请码」「安装码」开头时让用户重输（install.sh case "$e" in 邀请码*|安装码*）
const retry = (e) => /^(邀请码|安装码)/.test(String(e || ''));

let r = await reg('PKIUD8WX');
ok('输成上报编号（8 位、跟上报编号同一套字母）：说这是上报编号', r.st === 403 && /^安装码不对：这是上报编号，不是安装码/.test(r.error) && /10 位/.test(r.error), r.error);
ok('  安装脚本还会让他重输', retry(r.error));
r = await reg('pkiud8wx');
ok('小写的上报编号也认得出', /上报编号/.test(r.error), r.error);
r = await reg('ABC12');
ok('位数不对：写出要几位、输了几位', r.st === 403 && r.error === '安装码不对：安装码有 10 位，你输的是 5 位', r.error);
ok('  安装脚本还会让他重输', retry(r.error));
r = await reg('ABCDEFGHJKMN');
ok('多了也说位数', /有 10 位，你输的是 12 位/.test(r.error), r.error);
r = await reg('PKIUD8W0');
ok('8 位但带 0（上报编号里没有 0）：不说是上报编号，说位数', /你输的是 8 位/.test(r.error) && !/上报编号/.test(r.error), r.error);
r = await reg('ABCDEFGH10');
ok('10 位但带 0 1 L O（安装码里没有）：提示认错了', r.st === 403 && /^安装码不对：安装码里没有 0、1、L、O/.test(r.error), r.error);
r = await reg('ABCDEFGHJK');
ok('10 位、字母也对，就是官网没有：照旧', r.st === 403 && r.error === '邀请码（安装码）不对', r.error);

// 记下开通失败（码的前 4 位和位数、原因、IP、时间）
let a = await (await adm('GET', '/regfail')).json();
ok('后台能查开通失败', a.ok && Array.isArray(a.list) && a.list.length === 7, JSON.stringify(a).slice(0, 300));
const x0 = (a.list || [])[0] || {}; a.list = a.list || [];
ok('新的在前、只记前 4 位和位数、原因、IP、时间', x0.c === 'ABCD' && x0.n === 10 && x0.why === 'none' && x0.ip === '1.1.1.1' && x0.at > 0, JSON.stringify(x0));
ok('不存完整的码', !JSON.stringify(a.list).includes('ABCDEFGHJK') && !JSON.stringify(a.list).includes('PKIUD8WX'), JSON.stringify(a.list));
ok('各条原因对得上', JSON.stringify(a.list.map((x) => x.why)) === JSON.stringify(['none', 'chars', 'len', 'len', 'len', 'report', 'report']), JSON.stringify(a.list.map((x) => x.why)));
let u = await api('GET', '/api/admin/regfail');
ok('没登录后台查不了', u.status === 401 || u.status === 403, u.status);

// 码是对的但用过了 / 过期 / 没兑换：也记，带上是哪个账号的
const st = hub().ctx.storage;
await st.put('u:uid000000001', { uid: 'uid000000001', email: 'zhang@example.com', devs: [] });
await st.put('i:USEDCODE22', { uid: 'uid000000001', max: 1, used: 1, created: Date.now(), exp: Date.now() + 7 * 86400e3 });
await st.put('i:OLDCODE222', { uid: 'uid000000001', max: 1, used: 0, created: Date.now() - 9 * 86400e3, exp: Date.now() - 86400e3 });
await st.put('i:RAWINVITE2', { max: 5, used: 0, created: Date.now(), exp: 0 });
r = await reg('USEDCODE22', '2.2.2.2');
ok('用过的照旧提示', /已经用过了/.test(r.error), r.error);
r = await reg('OLDCODE222', '2.2.2.2');
ok('过期的照旧提示', /过期/.test(r.error), r.error);
r = await reg('RAWINVITE2', '2.2.2.2');
ok('没兑换的邀请码照旧提示', /先在官网兑换/.test(r.error), r.error);
a = await (await adm('GET', '/regfail')).json();
a.list = a.list || [];
ok('用过、过期、没兑换都记', JSON.stringify(a.list.slice(0, 3).map((x) => x.why)) === JSON.stringify(['raw', 'expired', 'used']), JSON.stringify(a.list.slice(0, 3)));
ok('认得出账号的带上邮箱（后台照常看完整邮箱）', (a.list[1] || {}).email === 'zhang@example.com' && (a.list[2] || {}).email === 'zhang@example.com' && !(a.list[0] || {}).email, JSON.stringify(a.list.slice(0, 3)));
ok('存的是账号编号，不是邮箱', !String(JSON.stringify(await st.get('regfail'))).includes('zhang@'), '');

// 开通成功的不记
const C = (await (await adm('POST', '/invites', { direct: true, max: 1, days: 30 })).json()).invite.code;
const n0 = ((await st.get('regfail')) || []).length;
r = await reg(C, '3.3.3.3');
ok('开通成功不记', r.sub && ((await st.get('regfail')) || []).length === n0, JSON.stringify(r).slice(0, 120));

// 刷的：同一个 IP 一小时输错 20 次就先停（用户 12/06 04:1x 弹窗「安装码输错次数加限制」），停的这段时间不再记
for (let i = 0; i < 20; i++) await reg('ZZ' + i, '9.9.9.9');
const fl = (await st.get('regfail')) || [];
ok('输错的 20 次都记下', fl.filter((x) => x.ip === '9.9.9.9').length === 20, fl.filter((x) => x.ip === '9.9.9.9').length);
r = await reg('ZZ99', '9.9.9.9');
ok('第 21 次：先停一小时（不以「安装码」开头，安装脚本不再让重输）', r.st === 429 && r.error === '输错太多次了：一小时后再试' && !retry(r.error), JSON.stringify(r));
const C2 = (await (await adm('POST', '/invites', { direct: true, max: 1, days: 30 })).json()).invite.code;
r = await reg(C2, '9.9.9.9');
ok('停的时候对的码也不让开通（不然可以接着猜）', r.st === 429 && !r.sub, JSON.stringify(r).slice(0, 120));
ok('停的时候不再记', ((await st.get('regfail')) || []).filter((x) => x.ip === '9.9.9.9').length === 20);
r = await reg(C2, '8.8.8.8');
ok('别的 IP 不受影响', !!r.sub, JSON.stringify(r).slice(0, 120));
const rk = (await st.get('r:rfx:9.9.9.9')) || []; await st.put('r:rfx:9.9.9.9', rk.map((t) => t - 3601e3));
r = await reg('ZZ98', '9.9.9.9');
ok('过了一小时又能试', r.st === 403 && /有 10 位/.test(r.error), JSON.stringify(r));
ok('最多留 200 条', fl.length <= 200, fl.length);

// 30 天后删（每小时的清理）
await st.put('regfail', [{ at: Date.now() - 31 * 86400e3, c: 'OLD1', n: 10, why: 'none', ip: '4.4.4.4' }, ...((await st.get('regfail')) || [])]);
await hub().gcRate(Date.now());
ok('超过 30 天的删掉', !((await st.get('regfail')) || []).some((x) => x.c === 'OLD1'), '');
await st.put('regfail', [{ at: Date.now() - 31 * 86400e3, c: 'OLD2', n: 10, why: 'none', ip: '4.4.4.4' }]);
await hub().gcRate(Date.now());
ok('全过期了整条删掉', (await st.get('regfail')) === undefined, JSON.stringify(await st.get('regfail')));

let fail = 0;
for (const [n, c, note] of results) { console.log((c ? 'ok   ' : 'FAIL ') + n + (c ? '' : '  → ' + note)); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
