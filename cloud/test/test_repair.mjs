// 12/06 修复面板（官网这边）：「我的路由器」显示改过几个、主账号点「修复面板」→ 路由器下次心跳带回指令 →
// 路由器报开始 / 做完（rp = 编号:run|ok|fail）→ 指令清掉、账号页显示结果；跟切换版本共用一个指令位，互相不覆盖
import { load, memStorage } from './load.mjs';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url, u = new URL(url), m = (init.method || 'GET').toUpperCase();
	const R = (result) => new Response(JSON.stringify({ success: true, result, errors: [] }));
	if (u.hostname !== 'api.cloudflare.com') return new Response('{}');
	if (m === 'POST' && u.pathname.endsWith('/cfd_tunnel')) return R({ id: 'tun1', token: 'tok1' });
	return R({ id: 'x' + Math.random() });
};
const env = { BASE_DOMAIN: 'panel.example', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', VAPID_PUB: '', VAPID_PRIV: '', TRIAL_DAYS: '7' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const hub = () => env.H.get('hub'), S = () => hub().ctx.storage, W = (sub) => env.W.get('dev:' + sub);
let ipn = 0;
async function call(c, path, body) {
	const h = { 'content-type': 'application/json', origin: 'https://panel.example', 'cf-connecting-ip': '1.1.1.' + (++ipn % 200) };
	if (c && c.sid) h.cookie = '__Host-sid=' + c.sid;
	const res = await mod.default.fetch(new Request('https://panel.example' + path, { method: body === undefined ? 'GET' : 'POST', headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), env);
	const sc = res.headers.get('set-cookie');
	if (c && sc) { const m = /sid=([a-z2-9]*);/.exec(sc); if (m) c.sid = m[1]; }
	let j = {}; try { j = await res.json(); } catch (e) {}
	return { st: res.status, j };
}
const post = async (path, body, hdr = {}, host = 'panel.example') => { const r = await mod.default.fetch(new Request('https://' + host + path, { method: 'POST', headers: { 'content-type': 'application/json', ...hdr }, body: JSON.stringify(body) }), env); let j = {}; try { j = await r.json(); } catch (e) {} return { st: r.status, j }; };
const ADM = { authorization: 'Bearer admin-key-1234567890' };
const admGet = async (path) => { const r = await mod.default.fetch(new Request('https://panel.example' + path, { headers: ADM }), env); return { st: r.status, j: await r.json() }; };
const beat = (R, rep) => post('/cloud/beat/r/' + R.rkey, rep, {}, R.sub + '.panel.example');
const B0 = { wan: 'ok', net: 'ok', dns: 'ok', tun: 'ok', panel: 'ok', clash: 'ok', ver: '6.2.0', ed: 'ai' };
const mine = async (c, sub) => (await call(c, '/api/account/me')).j.devs.find((x) => x.sub === sub);

const A = { sid: '' }, B = { sid: '' };
await call(A, '/api/account/register', { email: 'alice@x.com', password: 'pass-alic-123' });
await call(B, '/api/account/register', { email: 'bob@x.com', password: 'pass-bob-1234' });
const tr = (await call(A, '/api/account/trial', {})).j;
const R1 = (await post('/api/register', { invite: tr.code, name: 'Home', model: 'AX3000T' }, { 'cf-connecting-ip': '9.9.9.1' })).j;
ok('开通一台 AI 版', R1.sub && R1.rkey, JSON.stringify(R1).slice(0, 200));

let r = await call(A, '/api/account/repair', { sub: R1.sub });
ok('还没上线：不能修复，说清楚', r.st === 409 && /不在线/.test(r.j.error || ''), JSON.stringify(r.j));
await beat(R1, B0);
let dv = await mine(A, R1.sub);
ok('老版本路由器（心跳不报 fc）：账号页 fc 是 null（不显示「修复面板」）', dv && dv.fc === null && dv.repJob === null, JSON.stringify(dv).slice(0, 300));
r = await call(A, '/api/account/repair', { sub: R1.sub });
ok('老版本路由器：先更新到最新版', r.st === 409 && /版本过低/.test(r.j.error || ''), JSON.stringify(r.j));
await beat(R1, { ...B0, fc: 3, rp: '' });
dv = await mine(A, R1.sub);
ok('心跳报了改过 3 个：账号页显示', dv.fc === 3, JSON.stringify(dv).slice(0, 300));
await beat(R1, { ...B0, fc: -1 });
ok('fc 是 -1（这版还不会核对）、乱写的：当成 null', (await mine(A, R1.sub)).fc === null);
await beat(R1, { ...B0, fc: 'x"<' });
ok('fc 不是数字：当成 null', (await mine(A, R1.sub)).fc === null);
await beat(R1, { ...B0, fc: 2 });
const ad = (await admGet('/api/admin/devices')).j, al = ad.list || ad.devices || ad;
const ar = Array.isArray(al) ? al.find((x) => x.sub === R1.sub) : null;
ok('管理后台也能看到改过几个', ar && ar.fc === 2, JSON.stringify(ar || ad).slice(0, 200));

r = await call(B, '/api/account/repair', { sub: R1.sub });
ok('别人的路由器不能修', r.st === 403 && /主账号/.test(r.j.error || ''), JSON.stringify(r.j));
r = await call(null, '/api/account/repair', { sub: R1.sub });
ok('没登录不能修', r.st === 401 || r.st === 403, JSON.stringify(r));
r = await call(A, '/api/account/repair', { sub: R1.sub });
ok('主账号点修复：不用再确认本人，记下等路由器执行', r.st === 200 && r.j.ok && r.j.job && r.j.job.st === 'wait' && /^[a-z2-9]{10}$/.test(r.j.job.id), JSON.stringify(r.j));
const id1 = r.j.job.id;
r = await call(A, '/api/account/repair', { sub: R1.sub });
ok('还在等：不能再点', r.st === 409 && /正在修复/.test(r.j.error || ''), JSON.stringify(r.j));
await call(A, '/api/account/sudo_code', {}); await call(A, '/api/account/sudo', { code: '000000' });
r = await call(A, '/api/account/edition', { sub: R1.sub, to: 'local' });
ok('正在修复：切换版本先等（不把修复的指令覆盖掉）', r.st === 409 && /正在修复面板/.test(r.j.error || ''), JSON.stringify(r.j));
r = await beat(R1, { ...B0, fc: 2 });
ok('路由器下次心跳时带回修复指令', r.j.cmd && r.j.cmd.id === id1 && r.j.cmd.to === 'repair', JSON.stringify(r.j));
r = await beat(R1, { ...B0, fc: 2, rp: 'zzzzzzzzzz:run' });
ok('报的是别的编号：指令照样带', r.j.cmd && r.j.cmd.id === id1, JSON.stringify(r.j));
r = await beat(R1, { ...B0, fc: 2, rp: id1 + ':run' });
ok('路由器报开始了：这次就不再带指令', !r.j.cmd && !(await W(R1.sub).getCfg()).cmd, JSON.stringify(r.j));
dv = await mine(A, R1.sub);
ok('账号页：正在修复', dv.repJob && dv.repJob.id === id1 && dv.repJob.st === 'run', JSON.stringify(dv.repJob));
r = await call(A, '/api/account/repair', { sub: R1.sub });
ok('正在修复：不能再点', r.st === 409, JSON.stringify(r.j));
await beat(R1, { ...B0, fc: 0, rp: id1 + ':ok' });
dv = await mine(A, R1.sub);
ok('路由器报修好了：账号页显示 ok、改过的变成 0 个', dv.repJob.st === 'ok' && dv.fc === 0, JSON.stringify(dv).slice(0, 300));
await beat(R1, { ...B0, fc: 0, rp: id1 + ':ok<script>' });
ok('rp 格式不对：不认', (await mine(A, R1.sub)).repJob.st === 'wait' || (await mine(A, R1.sub)).repJob.st === 'lost', JSON.stringify((await mine(A, R1.sub)).repJob));
await beat(R1, { ...B0, fc: 1, rp: id1 + ':ok' });

// 路由器一直没报：20 分钟算没收到；开始了 30 分钟没报完也算
r = await call(A, '/api/account/repair', { sub: R1.sub });
const id2 = r.j.job && r.j.job.id;
ok('修好以后还能再修', r.st === 200 && id2 && id2 !== id1, JSON.stringify(r.j));
let d = await S().get('d:' + R1.sub); d.repJob.at -= 21 * 60e3; await S().put('d:' + R1.sub, d);
dv = await mine(A, R1.sub);
ok('20 分钟没报：没收到（lost），可以再点', dv.repJob.st === 'lost', JSON.stringify(dv.repJob));
{ const c = await W(R1.sub).getCfg(); c.cmd.at -= 21 * 60e3; await W(R1.sub).ctx.storage.put('cfg', c); }
r = await beat(R1, { ...B0, fc: 1 });
ok('20 分钟没送到的修复指令作废：路由器过后再上线也不会突然修复', !r.j.cmd && !(await W(R1.sub).getCfg()).cmd, JSON.stringify(r.j));
r = await call(A, '/api/account/repair', { sub: R1.sub });
const id3 = r.j.job && r.j.job.id;
ok('没收到的可以再点', r.st === 200 && id3, JSON.stringify(r.j));
await beat(R1, { ...B0, fc: 1, rp: id3 + ':run' });
d = await S().get('d:' + R1.sub); d.repJob.at -= 31 * 60e3; await S().put('d:' + R1.sub, d);
ok('开始了 30 分钟还没报完：也算没做完', (await mine(A, R1.sub)).repJob.st === 'lost');
await beat(R1, { ...B0, fc: 1, rp: id3 + ':fail' });
ok('报失败：账号页显示 fail', (await mine(A, R1.sub)).repJob.st === 'fail');

// 切换版本的指令还没做完：修复先等
await W(R1.sub).setCmd({ id: 'edcmdabcde', to: 'local', at: Date.now() });
r = await call(A, '/api/account/repair', { sub: R1.sub });
ok('正在切换版本：修复先等（不把切换版本的指令覆盖掉）', r.st === 409 && /正在切换版本/.test(r.j.error || ''), JSON.stringify(r.j));
ok('切换版本的指令还在', (await W(R1.sub).getCfg()).cmd.id === 'edcmdabcde');
await W(R1.sub).setCmd(null);

// 次数限制：一小时 6 次
let lim = null;
for (let i = 0; i < 8; i++) {
	r = await call(A, '/api/account/repair', { sub: R1.sub });
	if (r.st === 429) { lim = i; break; }
	const j = r.j.job; await beat(R1, { ...B0, fc: 1, rp: j.id + ':fail' });
}
ok('一小时最多 6 次', lim != null && lim <= 6 && /过于频繁/.test(r.j.error || ''), 'lim=' + lim + ' ' + JSON.stringify(r.j));

// 到期：不能修
await hub()._setOff(R1.sub, true, 'exp');
r = await call(A, '/api/account/repair', { sub: R1.sub });
ok('托管到期：先续期', r.st === 403 && /到期/.test(r.j.error || ''), JSON.stringify(r.j));
await hub().setOff(R1.sub, false);

let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + note)); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
