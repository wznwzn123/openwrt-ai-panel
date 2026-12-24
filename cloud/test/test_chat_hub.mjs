// 6.7 对话记录（官网这边）：只收加密过的、按账号分开、往后加不改以前的、200 句 / 1 MB / 30 天、清空、移除就删、到期自己删
import fs from 'fs';
const base = fs.readFileSync(new URL('./test_repair.mjs', import.meta.url), 'utf8'), head = base.slice(base.indexOf("import { load"), base.indexOf("let r = await call(A, '/api/account/repair'"));
fs.writeFileSync(new URL('./.tmp_chat.mjs', import.meta.url), head + `
export { call, beat, mine, A, B, R1, B0, ok, results, hub, W, post, mod, env };
`);
const { call, beat, A, B, R1, B0, ok, results, hub, W, mod, env } = await import('./.tmp_chat.mjs'); fs.rmSync(new URL('./.tmp_chat.mjs', import.meta.url));
const S = hub().ctx.storage, U = [...(await S.list({ prefix: 'u:' })).values()], a = U.find((x) => /alice/.test(x.email)).uid, b = U.find((x) => /bob/.test(x.email)).uid, w = () => W(R1.sub).ctx.storage;
const blob = (t, n = 80) => Buffer.from('CMCPCH1 ' + '0'.repeat(24) + ' ' + 'a'.repeat(64) + '\n' + t.padEnd(n, '.'));
const ch = async (m, uid, q = '', body, key = R1.rkey, host = R1.sub + '.panel.example') => { const r = await mod.default.fetch(new Request('https://' + host + '/cloud/ch/' + key + '/' + uid + q, { method: m, body }), env); let j = {}; try { j = await r.json(); } catch (e) {} return { st: r.status, j }; };
const txt = (x) => Buffer.from(x.d, 'base64').toString().split('\n')[1].replace(/\.+$/, '');
const mem = async () => { const l = await w().list({ prefix: 'cb:' }); return [...l.keys()]; };
await beat(R1, B0); let r;
{ const dv = await S.get('d:' + R1.sub); dv.users = [a, b]; dv.owner = a; dv.subs = { [b]: { perms: {}, v: 3, at: 1 } }; await S.put('d:' + R1.sub, dv); const ub = await S.get('u:' + b); ub.devs = [{ sub: R1.sub, at: 1 }]; await S.put('u:' + b, ub); }

ok('钥匙不对：不行', (await ch('GET', a, '', undefined, 'x'.repeat(32))).st === 403); ok('账号编号乱写：不行', (await ch('GET', '../../etc')).st >= 400 && (await ch('GET', 'ABCDEFGHJKLM')).st === 400);
ok('没加密的不收', (await ch('POST', a, '', Buffer.from('x'.repeat(200)))).st === 400); ok('太大的不收', (await ch('POST', a, '', blob('x', 70000))).st === 400); ok('太小的不收', (await ch('POST', a, '', Buffer.from('CMCPCH1 '))).st === 400);
r = await ch('GET', a); ok('还没有：空的', r.st === 200 && !r.j.l.length && r.j.last === 0 && r.j.cs === 0, JSON.stringify(r.j));
for (let i = 1; i <= 5; i++) r = await ch('POST', a, '', blob('a' + i)); ok('一份一个编号，往后加', r.j.s === 5 && r.j.first === 1, JSON.stringify(r.j));
await ch('POST', b, '', blob('b1')); r = await ch('GET', b); ok('每个账号一份，互相看不到', r.j.l.length === 1 && txt(r.j.l[0]) === 'b1', JSON.stringify(r.j));
r = await ch('GET', a, '?after=3'); ok('只拿新的', r.j.l.map(txt).join() === 'a4,a5' && r.j.last === 5, r.j.l.map(txt).join()); r = await ch('GET', a, '?before=99999&max=2'); ok('先拿最近的几份', r.j.l.map(txt).join() === 'a4,a5' && r.j.first === 1); r = await ch('GET', a, '?before=4&max=2'); ok('再往上翻', r.j.l.map(txt).join() === 'a2,a3');
{ const x = await Promise.all([ch('POST', a, '', blob('p1')), ch('POST', a, '', blob('p2')), ch('POST', a, '', blob('p3'))]); r = await ch('GET', a, '?after=5'); ok('三台同时存：一份都不丢', new Set(x.map((y) => y.j.s)).size === 3 && r.j.l.map(txt).sort().join() === 'p1,p2,p3', JSON.stringify(x.map((y) => y.j))); }
ok('存的是密文，值不超过 128 KB', (await w().get('cb:' + a + ':1')).byteLength < 131072);
// 上限
for (let i = 0; i < 12; i++) await ch('POST', a, '?n=20', blob('n' + i)); r = await ch('GET', a, '?before=9999&max=60'); { const m = await w().get('cm:' + a); ok('超过 200 句：删最早的', m.l.reduce((s, x) => s + x[2], 0) <= 200 && !m.l.some((x) => x[0] === 1) && txt(r.j.l[r.j.l.length - 1]) === 'n11', m.l.length); ok('删掉的内容也没了，不留垃圾', (await mem()).filter((k) => k.startsWith('cb:' + a)).length === m.l.length, (await mem()).length); }
for (let i = 0; i < 25; i++) await ch('POST', a, '', blob('big' + i, 60000)); { const m = await w().get('cm:' + a), z = m.l.reduce((s, x) => s + x[3], 0); ok('超过 1 MB：删最早的', z <= 1048576 && m.l.length > 10, z); r = await ch('GET', a, '?before=99999&max=60'); ok('一次最多回 256 KB，剩下的再翻', r.j.l.length >= 3 && r.j.l.length < 8 && txt(r.j.l[r.j.l.length - 1]) === 'big24', r.j.l.length); }
// 清空
r = await ch('DELETE', a, '?keep=1'); ok('关掉「加密存云端」：云端删光，不叫别的手机删', r.j.ok && r.j.cs === 0 && !(await mem()).some((k) => k.startsWith('cb:' + a)) && !(await ch('GET', a)).j.l.length, JSON.stringify(r.j)); { const s0 = (await ch('GET', a)).j.last; r = await ch('POST', a, '', blob('again')); ok('再打开：编号接着往上，不从头来', r.j.s === s0 + 1, JSON.stringify(r.j)); }
r = await ch('DELETE', a); ok('清空：记下到第几号给别的手机看', r.j.cs > 0 && (await ch('GET', a)).j.cs === r.j.cs && !(await ch('GET', a)).j.l.length); ok('清空我的，别人的还在', (await ch('GET', b)).j.l.length === 1);
{ const s1 = (await ch('POST', a, '', blob('d1'))).j.s, s2 = (await ch('POST', a, '', blob('d2'))).j.s; r = await ch('DELETE', a, '?s=' + s1); ok('只删一段对话的那几份', r.j.n === 1 && (await ch('GET', a)).j.l.map(txt).join() === 'd2' && !(await w().get('cb:' + a + ':' + s1)), JSON.stringify(r.j)); ok('编号乱写不认', (await ch('DELETE', a, '?s=1;x')).st === 400 && (await ch('GET', a)).j.l.length === 1); await ch('DELETE', a, '?s=' + s2); }
// 到期自己删
await ch('POST', a, '', blob('old')); await ch('POST', a, '', blob('new')); { const m = await w().get('cm:' + a); m.l[0][1] -= 31 * 864e5; await w().put('cm:' + a, m); await w().put('chn', Date.now() - 1); r = await ch('GET', a); ok('过了 30 天的不给', r.j.l.map(txt).join() === 'new', JSON.stringify(r.j.l.length)); await W(R1.sub).chAlarm(Date.now()); ok('定时把过期的删掉', (await mem()).filter((k) => k.startsWith('cb:' + a)).length === 1 && (await w().get('chn')) > Date.now() + 29 * 864e5); }
// 太多账号：挤掉最久没用的
{ const L = 'abcdefghjkmnpq'; for (const c of L) await ch('POST', c.repeat(12), '', blob(c)); const k = [...(await w().list({ prefix: 'cm:' })).keys()]; ok('一台路由器最多 14 个账号', k.length <= 14, k.length); for (const c of L) await W(R1.sub).chDel(c.repeat(12)); await ch('POST', a, '', blob('a')); await ch('POST', b, '', blob('b')); }
// 移除、退出、注销
r = await call(B, '/api/account/fam/leave', { sub: R1.sub }); ok('家人自己退出：他的马上删，主账号的还在', r.st === 200 && !(await w().get('cm:' + b)) && !(await mem()).some((k) => k.startsWith('cb:' + b)) && (await ch('GET', a)).j.l.length >= 1, JSON.stringify(r));
{ const dv = await S.get('d:' + R1.sub); dv.users = [a, b]; dv.subs = { [b]: { perms: {}, v: 3, at: 1 } }; await S.put('d:' + R1.sub, dv); const ub = await S.get('u:' + b); ub.devs = [{ sub: R1.sub, at: 1 }]; await S.put('u:' + b, ub); await ch('POST', b, '', blob('b')); r = await call(B, '/api/account/delete', { password: 'pass-bob-1234' }); ok('自己注销账号：马上删', r.st === 200 && !(await w().get('cm:' + b)), JSON.stringify(r)); }
await hub()._setOff(R1.sub, true, 'exp'); ok('停用的路由器：存不了也拿不到', (await ch('GET', a)).st === 404); await hub()._setOff(R1.sub, false, '');
{ const x = await hub()._unbind(a, R1.sub, {}); ok('主账号解绑：都删', x.st === 200 && !(await mem()).length && !(await w().list({ prefix: 'cm:' })).size, JSON.stringify(x)); }
await ch('POST', a, '', blob('z')); await hub()._remove(R1.sub); ok('路由器彻底删除：一点不留', !(await w().list({ prefix: 'c' })).size);
{ const e0 = { RKEY: 'rk', TKEY: 'tk', PANEL_TOKEN: 'pt', W: env.W }; const x = await mod.default.fetch(new Request('https://r.example/cloud/ch/rk/' + a), e0); ok('自建版没有这个', x.status === 404); }
let f = 0; for (const [n, c, note] of results) if (!c) { f++; console.log('✗ ' + n + '  ' + note); } console.log(`对话记录（官网）：${results.length - f}/${results.length} 通过`); process.exit(f ? 1 : 0);
