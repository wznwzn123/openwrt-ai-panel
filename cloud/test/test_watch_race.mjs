// 状态记录不重复（用户 11/30 13:07 截图：一台路由器 09:27 离线，09:31 回来，「在线，但有问题：DNS 有问题」记了两条一样的）
// 原因：定时检查先读了状态（还是「离线」），再去探测隧道（要等网络）；等的时候路由器的心跳和探测结果进来，判断成「在线，但有问题」记了一条；
// 定时检查回来还拿着旧的「离线」去比，又记一条。修法：探测完重新读一次再判断
import { load, memStorage } from './load.mjs';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
let T = 1.8e12; const realNow = Date.now; Date.now = () => T;
const C = new Map();
globalThis.caches = { default: { async match(r) { const v = C.get(r.url); return v ? new Response(v) : undefined; }, async put(r, res) { C.set(r.url, await res.text()); } } };
// 探测隧道：可以让它「卡住」，模拟等网络（holds 里排着的一个一个用）；pcode 是探测结果（路由器断了时隧道也不通）
const holds = []; let pcode = 200;
globalThis.fetch = async (u) => {
	if (String(u).startsWith('https://x/p')) { const h = holds.shift(); if (h) await h.p; return new Response('', { status: pcode }); }
	return new Response('{}');
};
const gate = () => { let r; const p = new Promise((z) => { r = z; }); return { p, open: r }; };
const env = { RKEY: 'rk', TKEY: 'tk', PANEL_TOKEN: 'pt', PROBE_URL: 'https://x/p', VAPID_PUB: '', VAPID_PRIV: '' };
const storage = memStorage();
const obj = new mod.Watch({ storage }, env);
env.W = { idFromName: (n) => n, get: () => obj };
const call = (path, body) => mod.default.fetch(new Request('https://r.example.com' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }), env);
const OK = { wan: 'ok', net: 'ok', dns: 'ok', tun: 'ok', panel: 'ok', clash: 'ok', ready: 4, up: 100, mem: 80 };
const DNSBAD = { ...OK, dns: 'down' };
const evs = async () => (await storage.get('ev')) || [];
const cnt = async (re) => (await evs()).filter((e) => re.test(e.msg)).length;

await call('/cloud/beat/r/rk', DNSBAD);
ok('开始：在线，但有问题（DNS）', (await storage.get('s')).state === 'partial' && (await cnt(/^在线，但有问题：DNS/)) === 1);
// 路由器断了：隧道也不通，定时检查判断离线
pcode = 530; T += 360e3; await obj.alarm(); T += 60e3; await obj.alarm();
ok('断了：定时检查判断「路由器离线」', (await storage.get('s')).state === 'down' && (await cnt(/^路由器离线/)) === 1, (await storage.get('s')).state);
// 路由器回来：心跳进来，外层 Worker 去探测隧道（要等网络）……
pcode = 200; T += 60e3;
const h1 = gate(), h2 = gate(); holds.push(h1, h2);
const b1 = call('/cloud/beat/r/rk', DNSBAD);
await new Promise((z) => setTimeout(z, 20));
// ……就在这时定时检查也到点了：读到的状态还是「离线」，也去探测（也在等网络）
const a1 = obj.alarm();
await new Promise((z) => setTimeout(z, 20));
// 外层 Worker 的探测先回来：判断成「在线，但有问题」
h1.open(); await b1;
ok('心跳回来：判断成「在线，但有问题：DNS」', (await storage.get('s')).state === 'partial' && (await cnt(/^在线，但有问题：DNS/)) === 2, JSON.stringify((await evs()).slice(0, 3).map((e) => e.msg)));
// 定时检查的探测回来了
h2.open(); await a1;
ok('定时检查探测完回来：不再多记一条（只有回来那一条）', (await cnt(/^在线，但有问题：DNS/)) === 2, JSON.stringify((await evs()).slice(0, 4).map((e) => e.msg)));
ok('状态还是「在线，但有问题」', (await storage.get('s')).state === 'partial');
// 反过来：定时检查先回来、心跳的探测后回来，也只记一条
pcode = 530; T += 400e3; await obj.alarm(); T += 60e3; await obj.alarm();
ok('又断了：离线', (await storage.get('s')).state === 'down', (await storage.get('s')).state);
pcode = 200; T += 60e3;
const h3 = gate(), h4 = gate(); holds.push(h3, h4);
const b2 = call('/cloud/beat/r/rk', DNSBAD); await new Promise((z) => setTimeout(z, 20));
const a2 = obj.alarm(); await new Promise((z) => setTimeout(z, 20));
h4.open(); await a2; h3.open(); await b2;
ok('定时检查先回来、心跳的探测后回来：也只记一条', (await cnt(/^在线，但有问题：DNS/)) === 3 && (await storage.get('s')).state === 'partial', JSON.stringify((await evs()).slice(0, 4).map((e) => e.msg)));
// 一切照旧时，定时检查等网络回来不加记录
T += 60e3; await call('/cloud/beat/r/rk', DNSBAD);
const n0 = (await evs()).length;
const h5 = gate(); holds.push(h5); const a3 = obj.alarm(); await new Promise((z) => setTimeout(z, 20)); h5.open(); await a3;
ok('一切照旧时定时检查不加记录', (await evs()).length === n0 && (await storage.get('s')).state === 'partial');
// 定时检查等网络时，心跳把 DNS 报好了：只记一条「恢复正常」
T += 200e3;
const h6 = gate(); holds.push(h6); const a4 = obj.alarm(); await new Promise((z) => setTimeout(z, 20));
await call('/cloud/beat/r/rk', OK);
h6.open(); await a4;
ok('等网络时 DNS 好了：只记一条「恢复正常」', (await cnt(/^恢复正常/)) === 1 && (await storage.get('s')).state === 'ok', JSON.stringify((await evs()).slice(0, 3).map((e) => e.msg)));
Date.now = realNow;
console.log(results.map((x) => (x[1] ? '✓ ' : '✗ ') + x[0] + (x[2] !== undefined && !x[1] ? '（' + String(x[2]).slice(0, 300) + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((x) => x[1]).length}/${results.length}`);
process.exit(results.every((x) => x[1]) ? 0 : 1);
