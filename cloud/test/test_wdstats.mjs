// 看门狗统计（用户 11/30 16:33「后台再加一个统计看门狗报告的各种类型问题，要详细」；16:36「还能点进去查看是哪个路由器报错」）
// 官网按心跳判断的问题、路由器自己报的问题（从 11/30 起存：只存标题和 DNS 原因，不存日志）、重启 → 后台按类型汇总
import './nonet.mjs';
import { load, memStorage } from './load.mjs';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
let T = 1.8e12; const realNow = Date.now; Date.now = () => T;
const C = new Map();
globalThis.caches = { default: { async match(r) { const v = C.get(r.url); return v ? new Response(v) : undefined; }, async put(r, res) { C.set(r.url, await res.text()); } } };
globalThis.fetch = async (input) => {
	const url = typeof input === 'string' ? input : input.url, u = new URL(url);
	if (u.hostname === 'api.github.com' && u.pathname.endsWith('/releases/latest')) return new Response(JSON.stringify({ tag_name: 'v6.0.3', assets: [], body: '## 6.0.3', published_at: '2026-11-29T00:00:00Z' }));
	if (u.hostname === 'api.cloudflare.com') return new Response(JSON.stringify({ success: true, result: { id: 'x' }, errors: [] }));
	if (url === 'https://api.resend.com/emails') return new Response('{"id":"m"}');
	return new Response('', { status: 200 });
};
const env = { BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '', RESEND_API_KEY: 're' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const ADM = { authorization: 'Bearer admin-key-1234567890' };
const api = async (p, body, hdr = {}) => (await mod.default.fetch(new Request('http://localhost' + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'cf-connecting-ip': '127.0.0.9', ...hdr }, body: body ? JSON.stringify(body) : undefined }), env)).json();
const { evState, wdItems } = mod;
const { reasonKey, wdAggregate } = await import('../wdstats.js');

/* ---------- 1. 以前的事件没记 st / key：从文字认 ---------- */
ok('[认事件] 「在线，但有问题：DNS、隧道 有问题（…）」→ partial dns,tun', JSON.stringify(evState({ kind: 'cloud', msg: '在线，但有问题：DNS、隧道 有问题（隧道程序在运行，但连不上 Cloudflare）' })) === JSON.stringify({ st: 'partial', key: 'dns,tun', why: 'DNS、隧道 有问题（隧道程序在运行，但连不上 Cloudflare）' }));
ok('[认事件] 「路由器离线：…」→ down；「恢复正常（…）」→ ok；平板的不算', evState({ kind: 'cloud', msg: '路由器离线：可能断电' }).st === 'down' && evState({ kind: 'cloud', msg: '恢复正常（持续了 3 分钟）' }).st === 'ok' && evState({ kind: 'tablet', msg: '平板停止报告了' }) === null);
ok('[认事件] 新事件直接用 st / key', evState({ kind: 'cloud', st: 'partial', key: 'wan', msg: '在线，但有问题：宽带 有问题' }).key === 'wan');
ok('[原因分组] 数字算一种、去掉图标', reasonKey('⚠️ 内存只剩 23MB') === reasonKey('内存只剩 31MB') && reasonKey('⚠️ 内存只剩 23MB') === '内存只剩 NMB');

/* ---------- 2. 拆成一条条 ---------- */
const M = 60e3, t0 = 1e12;
const ev = [ // 存的时候新的在前
	{ t: t0 + 50 * M, kind: 'cloud', msg: '恢复正常（持续了 10 分钟）' },
	{ t: t0 + 40 * M, kind: 'cloud', msg: '在线，但有问题：DNS、隧道 有问题（隧道程序在运行，但连不上 Cloudflare）' },
	{ t: t0 + 30 * M, kind: 'cloud', msg: '在线，但有问题：DNS 有问题' },
	{ t: t0 + 20 * M, kind: 'cloud', msg: '路由器离线：可能断电，也可能家里断网（没有平板作证，暂时分不清是哪一种）', from: (t0 + 15 * M) / 1000 },
	{ t: t0 + 5 * M, kind: 'tablet', msg: '平板开始报告' },
];
let it = wdItems({ ev, s: { state: 'ok', since: t0 + 50 * M } }, t0 + 60 * M);
const byk = (k) => it.filter((x) => x.k === k);
ok('[拆] 离线：从最后一次听到路由器（from）到下一次变化', byk('down').length === 1 && byk('down')[0].t === t0 + 15 * M && byk('down')[0].e === t0 + 30 * M, JSON.stringify(byk('down')));
ok('[拆] DNS：从出现到消失（两条「在线，但有问题」连着算一次）', byk('p_dns').length === 1 && byk('p_dns')[0].t === t0 + 30 * M && byk('p_dns')[0].e === t0 + 50 * M, JSON.stringify(byk('p_dns')));
ok('[拆] 隧道程序：40 分到 50 分，原因带上', byk('p_tun').length === 1 && byk('p_tun')[0].t === t0 + 40 * M && byk('p_tun')[0].e === t0 + 50 * M && /连不上 Cloudflare/.test(byk('p_tun')[0].d));
it = wdItems({ ev: ev.slice(1), s: { state: 'partial', key: 'dns,tun', since: t0 + 40 * M }, rep: { dns: 'down' } }, t0 + 60 * M);
ok('[拆] 现在还没好的：e = 0', byk('p_dns')[0].e === 0 && byk('p_tun')[0].e === 0);
const wdl = [ // 新的在前
	{ t: t0 + 58 * M, tag: 'mem', lvl: 'warn', title: '内存只剩 23MB（清理缓存后还是不够），已自动重启 OpenClash 释放内存，会断网十几秒' },
	{ t: t0 + 45 * M, tag: 'dns', lvl: 'ok', title: 'DNS 恢复正常（坏了 3 分钟）' },
	{ t: t0 + 42 * M, tag: 'dns', lvl: 'err', title: 'DNS 解析失败：外网是通的，dnsmasq 没回应', why: '本机超时 局域网地址超时 · 53 端口：dnsmasq' },
	{ t: t0 + 41 * M, tag: 'clash', lvl: 'err', title: 'OpenClash 开着，但没在运行（要走代理的网站会打不开）' },
];
it = wdItems({ ev: [], wdl, rb: [{ t: t0 + 10 * M, up: 3 * 86400 }], s: { state: 'ok' }, rep: { clash: 'down' } }, t0 + 60 * M);
ok('[拆] 路由器报的 DNS：到「恢复正常」为止，带原因', byk('r_dns').length === 1 && byk('r_dns')[0].e === t0 + 45 * M && byk('r_dns')[0].b === '本机超时 局域网地址超时 · 53 端口：dnsmasq');
ok('[拆] 代理插件没等到恢复、心跳里还不正常：还没好', byk('r_clash')[0].e === 0);
ok('[拆] 内存：一下子的事，不算持续', byk('r_mem')[0].e === byk('r_mem')[0].t);
ok('[拆] 重启：写之前开机多久', byk('reboot').length === 1 && byk('reboot')[0].d === '之前开机 72 小时');

/* ---------- 3. 官网实际收数据 ---------- */
const inv = (await api('/api/admin/invites', { direct: true, max: 9, svc: 30, note: 'x' }, ADM)).invite.code;
const reg = async (name, model) => api('/api/register', { invite: inv, name, model });
const A = await reg('客厅 Kwrt', 'JDCloud RE-SS-01'), B = await reg('书房 iStoreOS', 'Hlink H28K'), D = await reg('卧室 OpenWrt', 'Redmi AX6000');
const WA = env.W.get('dev:' + A.sub), WB = env.W.get('dev:' + B.sub), WD = env.W.get('dev:' + D.sub);
// 心跳走真的路由（外层 Worker 探测隧道、交回结果，官网才判断状态、记事件）
const bt = (R, rep) => mod.default.fetch(new Request('https://' + R.sub + '.localhost/cloud/beat/r/' + R.rkey, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(rep) }), env);

const OK = { wan: 'ok', net: 'ok', dns: 'ok', tun: 'ok', panel: 'ok', clash: 'ok', ready: 4, mem: 200 };
T = realNow(); const S = T;
await bt(A, { ...OK, up: 86400, ver: '6.0.2', hot: 8 });
await bt(B, { ...OK, up: 500, ver: '5.2.3' });
await bt(D, { ...OK, up: 900, ver: '6.0.3' });
// A：DNS 坏了 10 分钟又好了；又重启了一次
T += 60e3; await bt(A, { ...OK, dns: 'down', dnsw: '本机超时 · 53 端口：dnsmasq', up: 86460, ver: '6.0.2', hot: 8 });
T += 600e3; await bt(A, { ...OK, up: 87060, ver: '6.0.2', hot: 8 });
// 状态没变时心跳最多每 3 分钟交给官网一次：重启后第一次交上来时开机时长比上次的小
T += 200e3; await bt(A, { ...OK, up: 30, ver: '6.0.2', hot: 8 });
ok('[重启] 开机时长变小：记一次重启（时间按开机多久倒推）', ((await WA.ctx.storage.get('rb')) || []).length === 1 && Math.abs((await WA.ctx.storage.get('rb'))[0].t - (T - 30e3)) < 2000);
T += 200e3; await bt(A, { ...OK, up: 230, ver: '6.0.2', hot: 8 });
ok('[重启] 开机时长照常变大：不多记', ((await WA.ctx.storage.get('rb')) || []).length === 1);
// B（5.2.3）：DNS 一直坏着
T += 60e3; await bt(B, { ...OK, dns: 'down', up: 900, ver: '5.2.3' });
// 路由器自己报（经 /n/）
const n = (R, b) => mod.default.fetch(new Request('https://' + R.sub + '.localhost/cloud/n/' + R.rkey, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }), env);
T += 10e3; await n(B, { lvl: 'err', kind: 'dns', title: 'DNS 解析失败：外网是通的，但域名解析不出来', body: '\nNov 30 09:31:02 dnsmasq[1234]: query[A] secret-site.example from 192.168.1.5' });
T += 10e3; await n(A, { lvl: 'err', kind: 'dns', title: 'DNS 解析失败：外网是通的，dnsmasq 没回应', body: '本机超时 局域网地址超时 · 53 端口：dnsmasq\nNov 30 09:31:02 dnsmasq[1234]: query[A] secret-site.example' });
T += 10e3; await n(A, { lvl: 'ok', kind: 'dns', title: 'DNS 恢复正常（坏了 1 分钟）' });
T += 10e3; await n(A, { lvl: 'info', kind: 'newdev', title: '新设备连上了：iPhone' });
T += 10e3; await n(D, { lvl: 'warn', kind: 'mem', title: '内存快用完了（只剩 12MB），可能导致程序被系统杀掉', body: 'ps 列表 …' });
const la = await WA.ctx.storage.get('wdl'), lb = await WB.ctx.storage.get('wdl');
ok('[存] 路由器报的看门狗问题存下来，新设备这类不存', la.length === 2 && la.every((x) => x.tag === 'dns') && lb.length === 1);
ok('[存] 不存日志（不会把访问的网址记下来）：DNS 只存看门狗写的原因', !JSON.stringify(la).includes('secret-site') && !JSON.stringify(lb).includes('secret-site') && la[1].why === '本机超时 局域网地址超时 · 53 端口：dnsmasq' && !('why' in lb[0]));
ok('[存] 内存那条也不存正文', !JSON.stringify(await WD.ctx.storage.get('wdl')).includes('ps 列表'));

/* ---------- 4. 后台汇总 ---------- */
T += 60e3;
const no = await api('/api/admin/wdstats?days=7');
ok('[接口] 不是管理员：不给', !no.ok);
const r = await api('/api/admin/wdstats?days=7', null, ADM);
const ty = (k) => r.types.find((x) => x.k === k);
ok('[汇总] 3 台里 3 台出过问题', r.ok && r.routers === 3 && r.probN === 3, JSON.stringify({ routers: r.routers, probN: r.probN }));
ok('[汇总] DNS 有问题（官网判断）：2 台 2 次，1 台现在还没好（5.2.3 那台）', ty('p_dns') && ty('p_dns').n === 2 && ty('p_dns').routers === 2 && ty('p_dns').open === 1, JSON.stringify(ty('p_dns')).slice(0, 300));
ok('[汇总] 还没好的排在前面；每台写名字、型号、版本、最近一次', ty('p_dns').list[0].name === '书房 iStoreOS' && ty('p_dns').list[0].open === 1 && ty('p_dns').list[0].model === 'Hlink H28K' && ty('p_dns').list[0].ver === '5.2.3');
ok('[汇总] 版本分布、型号分布', ty('p_dns').ver.some((x) => x.v === 'v6.0.2 V8') && ty('p_dns').ver.some((x) => x.v === 'v5.2.3') && ty('p_dns').model.length === 2);
ok('[汇总] DNS 解析失败（路由器报的）：原因分组，带看门狗写的原因', ty('r_dns').n === 2 && ty('r_dns').why.some((w) => w.k === 'DNS 解析失败：外网是通的，dnsmasq 没回应' && w.b === '本机超时 局域网地址超时 · 53 端口：dnsmasq'), JSON.stringify(ty('r_dns').why));
ok('[汇总] 旧版本的列出来（一键提醒用）：6.0.2 和 5.2.3 是旧的，6.0.3 不是', ty('p_dns').old.length === 2 && !r.types.some((t) => t.old.includes(D.sub)) && r.latest === '6.0.3');
ok('[汇总] 重启、内存都算进去', ty('reboot').n === 1 && ty('r_mem').n === 1);
ok('[汇总] 按路由器：还没好的在前', r.per[0].sub === B.sub && r.per.length === 3);
ok('[汇总] 持续时间：DNS 坏了 10 分钟那次算进去', ty('p_dns').list.find((x) => x.sub === A.sub).dur >= 590e3 && ty('p_dns').list.find((x) => x.sub === A.sub).dur <= 610e3, ty('p_dns').list.find((x) => x.sub === A.sub).dur);
// 24 小时：8 天前的不算
T += 2 * 86400e3; await bt(D, { ...OK, up: 900 + 2 * 86400, ver: '6.0.3' });
const r1 = await api('/api/admin/wdstats?days=1', null, ADM);
ok('[时间] 24 小时：两天前好了的不算，还没好的照算', r1.days === 1 && !r1.types.some((t) => t.k === 'r_mem') && r1.types.find((t) => t.k === 'p_dns').n === 1 && r1.types.find((t) => t.k === 'p_dns').open === 1, JSON.stringify(r1.types.map((t) => t.k + ':' + t.n)));
const r30 = await api('/api/admin/wdstats?days=99', null, ADM);
ok('[时间] 不认识的天数按 7 天', r30.days === 7);
// 后台详细信息里有路由器报的问题
const det = await api('/api/admin/devices/' + A.sub + '/detail', null, ADM);
ok('[详细信息] 有路由器报的问题和重启', det.w.wdl.length === 2 && det.w.rb.length === 1);
// 删了的路由器不算
await api('/api/admin/devices/' + D.sub + '/delete', { confirm: D.sub }, ADM);
const rd = await api('/api/admin/wdstats?days=30', null, ADM);
ok('[范围] 回收站里的不算', rd.routers === 2 && !rd.per.some((x) => x.sub === D.sub), rd.routers);
// 纯函数：读不出来的那台跳过；记满了的提示
const ag = wdAggregate([{ sub: 'a' }, { sub: 'b' }], [null, { items: [], cut: 5e12 }], { now: 6e12, since: 4e12, latest: '' });
ok('[汇总] 读不出来的跳过；只留了最近 300 条的记下来', ag.routers === 2 && ag.probN === 0 && ag.cutN === 1);
// 宽带一断外网也不通：同一段时间只算宽带；外网先坏、或者宽带好了外网还没好的照样算（用户 11/30 18:0x）
{
	const H = 3600e3, now = 10 * 864e5, since = now - 864e5;
	const items = [
		{ k: 'p_wan', t: now - 5 * H, e: 0, d: '宽带、外网 有问题' }, { k: 'p_net', t: now - 5 * H, e: 0, d: '宽带、外网 有问题' }, // 一起坏、都没好 → 只算宽带
		{ k: 'p_wan', t: now - 20 * H, e: now - 18 * H, d: 'x' }, { k: 'p_net', t: now - 20 * H, e: now - 18 * H, d: 'x' }, // 一起坏一起好 → 只算宽带
		{ k: 'p_net', t: now - 12 * H, e: now - 11 * H, d: '外网 有问题' }, // 只有外网 → 算
	];
	const b = { items: [{ k: 'p_wan', t: now - 3 * H, e: now - 2 * H, d: 'y' }, { k: 'p_net', t: now - 3 * H, e: now - H, d: 'y' }] }; // 宽带好了外网还没好 → 都算
	const g = wdAggregate([{ sub: 'a' }, { sub: 'b' }], [{ items }, b], { now, since, latest: '' });
	const tn = (k) => g.types.find((t) => t.k === k);
	ok('[宽带外网] 跟宽带一起坏的外网不再单算', tn('p_wan').n === 3 && tn('p_net').n === 2 && tn('p_net').routers === 2, JSON.stringify(g.types.map((t) => [t.k, t.n])));
	ok('[宽带外网] 还没好的只算一个', g.open === 1 && tn('p_net').open === 0);
	ok('[宽带外网] 按路由器也不重复', g.per.find((x) => x.sub === 'a').k.p_net === 1 && g.per.find((x) => x.sub === 'a').k.p_wan === 2);
}
// 这段时间开始以前就离线、到现在还没回来：单独一类「离线超过 24 小时」，不算进出过问题、问题次数、现在还没好（用户 11/30 18:0x）
{
	const H = 3600e3, now = 10 * 864e5;
	for (const [days, nm] of [[1, '离线超过 24 小时'], [7, '离线超过 7 天'], [30, '离线超过 30 天']]) {
		const since = now - days * 864e5;
		const devs = [{ sub: 'old1' }, { sub: 'old2' }, { sub: 'new1' }, { sub: 'back1' }, { sub: 'pw' }];
		const res = [
			{ items: [{ k: 'down', t: since - 3 * 864e5, e: 0, d: '路由器离线' }] }, // 早就离线、没回来
			{ items: [{ k: 'down', t: since - H, e: 0, d: '路由器离线' }] }, // 这段时间开始前 1 小时离线
			{ items: [{ k: 'down', t: now - 2 * H, e: 0, d: '路由器离线' }] }, // 这段时间里离线的照常算
			{ items: [{ k: 'down', t: since - 2 * H, e: now - H, d: '路由器离线' }] }, // 早就离线但这段时间里回来了：照常算
			{ items: [{ k: 'power', t: since - 864e5, e: 0, d: '断电或死机' }] }, // 断电、家里断网也一样
		];
		const g = wdAggregate(devs, res, { now, since, latest: '' });
		const lo = g.types.find((t) => t.k === 'down_old'), dn = g.types.find((t) => t.k === 'down');
		ok(`[早就离线 ${days} 天] 单独一类「${nm}」，排在最后`, lo && lo.name === nm && lo.routers === 3 && g.types[g.types.length - 1].k === 'down_old', JSON.stringify(g.types.map((t) => [t.k, t.name, t.routers])));
		ok(`[早就离线 ${days} 天] 这段时间里离线的、回来了的照常算「路由器离线」`, dn && dn.routers === 2 && !g.types.some((t) => t.k === 'power'));
		ok(`[早就离线 ${days} 天] 不算进出过问题、问题次数、现在还没好`, g.probN === 2 && g.n === 2 && g.open === 1 && g.per.length === 2 && !g.per.some((x) => /old|pw/.test(x.sub)), JSON.stringify({ p: g.probN, n: g.n, o: g.open }));
	}
}
Date.now = realNow;
console.log(results.map((x) => (x[1] ? '✓ ' : '✗ ') + x[0] + (x[2] !== undefined && !x[1] ? '（' + String(x[2]).slice(0, 400) + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((x) => x[1]).length}/${results.length}`);
process.exit(results.every((x) => x[1]) ? 0 : 1);
