// 6.7 恢复默认布局（官网这边）：路由器报谁改过 → 只有他自己看得到按钮 → 点了下次心跳带回去 → 路由器报编号就不再带
import fs from 'fs';
const base = fs.readFileSync(new URL('./test_repair.mjs', import.meta.url), 'utf8'), head = base.slice(base.indexOf("import { load"), base.indexOf("let r = await call(A, '/api/account/repair'"));
fs.writeFileSync(new URL('./.tmp_layout.mjs', import.meta.url), head + `
export { call, beat, mine, A, B, R1, B0, ok, results, hub, W, post };
`);
const { call, beat, mine, A, B, R1, B0, ok, results, hub, W } = await import('./.tmp_layout.mjs'); fs.rmSync(new URL('./.tmp_layout.mjs', import.meta.url));
let r, d; const V = { ...B0, ver: '6.7.0' };
await beat(R1, B0); d = await mine(A, R1.sub); ok('旧版本路由器不报：没有按钮', d.lay === false && d.layWait === false, JSON.stringify(d).slice(0, 200)); r = await call(A, '/api/account/layreset', { sub: R1.sub }); ok('没改过：说现在就是默认', r.st === 400, JSON.stringify(r));
// B 加成子账号
const ua = (await hub().ctx.storage.list({ prefix: 'u:' })), U = [...ua.values()], a = U.find((x) => /alice/.test(x.email)).uid, b = U.find((x) => /bob/.test(x.email)).uid;
{ const S = hub().ctx.storage, dv = await S.get('d:' + R1.sub); dv.users = [a, b]; dv.owner = a; dv.subs = { [b]: { perms: {}, v: 3, at: 1 } }; await S.put('d:' + R1.sub, dv); const ub = await S.get('u:' + b); ub.devs = [{ sub: R1.sub, at: 1 }]; await S.put('u:' + b, ub); }
await beat(R1, { ...V, ly: b }); ok('家人改过：家人有，主账号没有', (await mine(B, R1.sub)).lay === true && (await mine(A, R1.sub)).lay === false);
await beat(R1, { ...V, ly: 'owner' }); ok('没有编号的 owner 算主账号', (await mine(A, R1.sub)).lay === true && (await mine(B, R1.sub)).lay === false);
await beat(R1, { ...V, ly: '"><x' }); ok('乱写的不认', (await mine(A, R1.sub)).lay === false);
await beat(R1, { ...V, ly: a + ',' + b }); r = await call(B, '/api/account/layreset', { sub: R1.sub }); ok('家人能点', r.st === 200 && r.j.ok, JSON.stringify(r)); d = await mine(B, R1.sub); ok('家人那边写正在恢复，主账号不受影响', d.layWait === true && (await mine(A, R1.sub)).layWait === false);
r = await call(B, '/api/account/layreset', { sub: R1.sub }); ok('不能连着点', r.st === 409, JSON.stringify(r)); r = await call(A, '/api/account/layreset', { sub: R1.sub }); ok('主账号接着点：合成一次', r.st === 200);
r = await beat(R1, { ...V, ly: a + ',' + b, x: 1 }); const l = r.j.lyr || ''; ok('心跳带回去两个人的', /^[a-z0-9]{10}:/.test(l) && l.includes(a) && l.includes(b) && l.includes('owner'), JSON.stringify(r)); r = await beat(R1, { ...V, ly: a + ',' + b }); ok('没做完一直带', r.j.lyr === l);
ok('不占切换版本和修复的位置', !(await W(R1.sub).getCfg()).cmd);
r = await beat(R1, { ...V, ly: '', lyd: l.split(':')[0] }); ok('路由器报了编号：不再带', !r.j.lyr, JSON.stringify(r)); d = await mine(A, R1.sub); ok('按钮没了', !d.lay && !d.layWait);
await beat(R1, { ...V, ly: a, lyd: 'x' }); await call(A, '/api/account/layreset', { sub: R1.sub }); { const w = W(R1.sub), c = await w.getCfg(); c.lyr.at -= 21 * 60e3; await w.ctx.storage.put('cfg', c); } ok('20 分钟没做完：能再点', (await mine(A, R1.sub)).layWait === false); r = await beat(R1, { ...V, ly: a, lyd: 'x' }); ok('过期的不再带', !r.j.lyr);
const C = { sid: '' }; await call(C, '/api/account/register', { email: 'eve@x.com', password: 'pass-eve-1234' }); r = await call(C, '/api/account/layreset', { sub: R1.sub }); ok('不是成员：不行', r.st === 403, JSON.stringify(r)); r = await call({ sid: '' }, '/api/account/layreset', { sub: R1.sub }); ok('没登录：不行', r.st === 401, JSON.stringify(r));
let lim = 0; for (let i = 0; i < 9; i++) { r = await call(A, '/api/account/layreset', { sub: R1.sub }); if (r.st === 429) { lim = 1; break; } const c = await W(R1.sub).getCfg(); await beat(R1, { ...V, ly: a, lyd: c.lyr.id }); } ok('一小时最多 6 次', lim, JSON.stringify(r));
await hub()._setOff(R1.sub, true, 'exp'); r = await call(B, '/api/account/layreset', { sub: R1.sub }); ok('到期：先续期', r.st === 403, JSON.stringify(r));
let f = 0; for (const [n, c, note] of results) if (!c) { f++; console.log('✗ ' + n + '  ' + note); } console.log(`恢复默认布局（官网）：${results.length - f}/${results.length} 通过`); process.exit(f ? 1 : 0);
