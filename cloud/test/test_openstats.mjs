// 后台「打开方式」（6.1 #125，用户 11/30 18:1x「两个都加」、18:16 要单独统计页）：路由器心跳带 pc（a+App 版本 / b 浏览器），
// 官网记进上线记录，后台按安卓 App / 浏览器 / 没报汇总：几台、几次、多久、App 版本分布、按路由器列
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
const { openAggregate } = await import('../openstats.js');
const inv = (await api('/api/admin/invites', { direct: true, max: 9, svc: 30, note: 'x' }, ADM)).invite.code;
const reg = async (name, model) => api('/api/register', { invite: inv, name, model });
const A = await reg('客厅 Kwrt', 'JDCloud RE-SS-01'), B = await reg('书房 iStoreOS', 'Hlink H28K'), D = await reg('卧室 OpenWrt', 'Redmi AX6000');
const bt = (R, rep) => mod.default.fetch(new Request('https://' + R.sub + '.localhost/cloud/beat/r/' + R.rkey, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(rep) }), env);
const OK = { wan: 'ok', net: 'ok', dns: 'ok', tun: 'ok', panel: 'ok', clash: 'ok', ready: 4, mem: 200, up: 9000 };
T = realNow();
const s0 = Math.floor(T / 1000);
// A：先用 App 6.1.0 开 3 分钟，隔一小时又用浏览器开
await bt(A, { ...OK, ver: '6.1.0', po: s0, pa: 0, pc: 'a6.1.0' }); T += 60e3;
await bt(A, { ...OK, ver: '6.1.0', po: s0 + 60, pa: 0, pc: 'a6.1.0' }); T += 120e3;
await bt(A, { ...OK, ver: '6.1.0', po: s0 + 180, pa: 0, pc: 'a6.1.0' }); T += 3600e3;
await bt(A, { ...OK, ver: '6.1.0', po: s0 + 3780, pa: 0, pc: 'b' });
// B：老路由器（6.0.2），不报 pc
await bt(B, { ...OK, ver: '6.0.2', po: s0 + 3780, pa: 0 });
// D：App 6.0.2，还有乱填的 pc 不收
await bt(D, { ...OK, ver: '6.1.0', po: s0 + 3780, pa: 0, pc: 'a6.0.2' });
// E：电脑版（7.1.1）
const E = await reg('公司', 'x86'); await bt(E, { ...OK, ver: '7.1.1', po: s0 + 3000, pa: 0, pc: 'p7.1.1' });
T += 60e3;
await bt(D, { ...OK, ver: '6.1.0', po: s0 + 3840, pa: 0, pc: '<script>' });
const no = await api('/api/admin/openstats?days=7');
ok('[权限] 没登录后台看不了', !no.ok);
const r = await api('/api/admin/openstats?days=7', null, ADM);
ok('[汇总] App 2 台 2 次（A、D 各一次，乱填的不收）、浏览器 1 台、没报 1 台', r.ok && r.kinds.app.routers === 2 && r.kinds.app.n === 2 && r.kinds.web.routers === 1 && r.kinds.web.n === 1 && r.kinds.x.routers === 1, JSON.stringify(r.kinds));
ok('[汇总] 用了多久：A 的 App 那次 4 分钟、D 那次 2 分钟（每分钟记一次，最后一分钟也算）', r.kinds.app.secs === 240 + 120, JSON.stringify(r.kinds.app));
ok('[App 版本] 按台、新的在前', JSON.stringify(r.appVers) === JSON.stringify([{ v: '6.1.0', n: 1 }, { v: '6.0.2', n: 1 }]), JSON.stringify(r.appVers));
ok('[汇总] 电脑版单独算，不混进浏览器', r.kinds.pc.routers === 1 && r.kinds.pc.n === 1, JSON.stringify(r.kinds.pc)); const pe = r.per.find((p) => p.sub === E.sub); ok('[按路由器] 电脑版那台：最近一次是电脑版，不算 App 版本', pe && pe.pc === 1 && pe.lastK === 'pc' && !pe.appVer, JSON.stringify(pe));
const pa = r.per.find((p) => p.sub === A.sub);
ok('[按路由器] A：2 次、App 1 次浏览器 1 次、最近一次是浏览器、App 版本、主人邮箱字段在', pa && pa.n === 2 && pa.app === 1 && pa.web === 1 && pa.lastK === 'web' && pa.appVer === '6.1.0' && 'owner' in pa, JSON.stringify(pa));
ok('[按路由器] 最近打开的排前面', r.per[0].sub === D.sub, r.per.map((p) => p.name).join());
const det = await api('/api/admin/devices/' + A.sub + '/detail', null, ADM);
ok('[详细信息] 上线记录每次带用什么打开的', det.w && det.w.poh.length === 2 && det.w.poh[0].c === 'b' && det.w.poh[1].c === 'a6.1.0', JSON.stringify(det.w && det.w.poh));
ok('[时间范围] 乱填的按 7 天', (await api('/api/admin/openstats?days=99', null, ADM)).days === 7);
// 纯函数：空的
const e = openAggregate([{ sub: 'x', name: 'x' }], [null]);
ok('[空] 没打开过的不列', e.used === 0 && e.per.length === 0 && e.kinds.app.n === 0);
console.log(results.map((x) => (x[1] ? '✓ ' : '✗ ') + x[0] + (x[1] || !x[2] ? '' : '（' + x[2] + '）')).join('\n'));
const pass = results.filter((x) => x[1]).length;
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
