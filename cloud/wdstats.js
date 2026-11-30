// 后台「看门狗统计」（用户 11/30 16:33「后台再加一个统计看门狗报告的各种类型问题，要详细」；16:36「还能点进去查看是哪个路由器报错」）
// 每台路由器的 Watch 给出这段时间的问题（worker.js wdItems），这里按类型汇总：次数、几台、持续多久、还没好的、最近一次、
// 原因分组、版本和型号分布、每台的明细；再按路由器排一遍。只读官网已有的数据，不让路由器多报东西
import { vNewer } from './oldver.js';

// 类型：官网按心跳判断的、路由器自己报的、重启
export const WD_TYPES = {
	down: { n: '路由器离线', g: 'cloud' },
	power: { n: '断电或死机', g: 'cloud' },
	net: { n: '家里断网', g: 'cloud' },
	tunnel: { n: '隧道断开', g: 'cloud' },
	noreport: { n: '报告发不出来', g: 'cloud' },
	p_wan: { n: '宽带断了', g: 'cloud' },
	p_net: { n: '外网不通', g: 'cloud' },
	p_dns: { n: 'DNS 有问题', g: 'cloud' },
	p_tun: { n: '隧道程序有问题', g: 'cloud' },
	p_panel: { n: '面板服务没响应', g: 'cloud' },
	p_clash: { n: '代理插件停了', g: 'cloud' },
	r_dns: { n: 'DNS 解析失败', g: 'router' },
	r_clash: { n: '代理插件没在运行', g: 'router' },
	r_panel: { n: '面板服务没响应', g: 'router' },
	r_mem: { n: '内存不够', g: 'router' },
	r_kernel: { n: '内核报错', g: 'router' },
	r_watchdog: { n: '隧道和看门狗', g: 'router' },
	reboot: { n: '重启', g: 'reboot' },
};
const DAYS = [1, 7, 30];
// 原因分组：数字换成 N（「内存只剩 23MB」和「内存只剩 31MB」算一种）；去掉推送标题前面的图标
export const reasonKey = (s) => String(s || '').replace(/^[^\p{L}\p{N}（(「]+/u, '').replace(/\d+(?:\.\d+)?/g, 'N').trim() || '（没写原因）';
const cnt = (m, k, by = 1) => m.set(k, (m.get(k) || 0) + by);
const top = (m, n = 20) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
const vt = (v, h) => (v ? 'v' + String(v).replace(/^v/, '') + (h ? ' V' + h : '') : '版本未知');

// devs：[{ sub, name, model, ... }]；res：每台 Watch.wdStats 的结果（同一顺序，读不出来的是 null）
export function wdAggregate(devs, res, { now, since, latest }) {
	const T = new Map(), per = [];
	let cutN = 0, cutAt = 0, probN = 0;
	const old = (ver) => !!latest && (!ver || vNewer(latest, String(ver).replace(/^v/, '')));
	devs.forEach((d, i) => {
		const r = res[i];
		if (!r) return;
		if (r.cut && r.cut > since) { cutN++; cutAt = Math.max(cutAt, r.cut); }
		const me = { sub: d.sub, name: d.name || d.sub, model: d.model || '', owner: d.ownerEmail || '', ver: r.ver, hot: r.hot, ed: r.ed, st: r.st, last: r.last, old: old(r.ver), n: 0, open: 0, dur: 0, k: {} };
		for (const x of r.items) {
			const ty = WD_TYPES[x.k];
			if (!ty) continue;
			let a = T.get(x.k);
			if (!a) T.set(x.k, (a = { k: x.k, n: 0, open: 0, dur: 0, durN: 0, last: 0, subs: new Map(), why: new Map(), whyEx: new Map(), ver: new Map(), model: new Map() }));
			const st = Math.max(x.t, since), en = x.e === 0 ? now : x.e > 0 ? x.e : 0;
			const du = en ? Math.max(0, en - st) : 0;
			a.n++; me.n++; me.k[x.k] = (me.k[x.k] || 0) + 1;
			if (x.e === 0) { a.open++; me.open++; }
			if (en && x.e !== x.t) { a.dur += du; a.durN++; me.dur += du; }
			a.last = Math.max(a.last, x.t);
			const rk = reasonKey(x.d);
			cnt(a.why, rk);
			if (!a.whyEx.has(rk) || (x.b && !a.whyEx.get(rk).b)) a.whyEx.set(rk, { d: x.d, b: x.b || '' });
			let s = a.subs.get(d.sub);
			if (!s) a.subs.set(d.sub, (s = { sub: d.sub, name: me.name, model: me.model, owner: me.owner, ver: r.ver, hot: r.hot, old: me.old, n: 0, open: 0, dur: 0, last: 0, d: '', b: '' }));
			s.n++; if (x.e === 0) s.open++; s.dur += en && x.e !== x.t ? du : 0;
			if (x.t >= s.last) { s.last = x.t; s.d = x.d; s.b = x.b || ''; }
		}
		if (me.n) { probN++; per.push(me); }
	});
	const types = [...T.values()].map((a) => {
		const L = [...a.subs.values()].sort((x, y) => y.open - x.open || y.n - x.n || y.last - x.last);
		for (const s of L) { cnt(a.ver, vt(s.ver, s.hot)); cnt(a.model, s.model || '型号未知'); }
		return {
			k: a.k, name: WD_TYPES[a.k].n, g: WD_TYPES[a.k].g, n: a.n, routers: L.length, open: a.open, dur: a.dur, avg: a.durN ? Math.round(a.dur / a.durN) : 0, last: a.last,
			why: top(a.why).map(([k, n]) => { const e = a.whyEx.get(k) || {}; return { k, n, ex: e.d || k, b: e.b || '' }; }),
			ver: top(a.ver).map(([v, n]) => ({ v, n })), model: top(a.model).map(([m, n]) => ({ m, n })),
			list: L.slice(0, 200), old: L.filter((s) => s.old).map((s) => s.sub),
		};
	}).sort((x, y) => y.open - x.open || y.n - x.n);
	per.sort((x, y) => y.open - x.open || y.n - x.n || y.dur - x.dur);
	return { since, now, routers: devs.length, probN, n: types.reduce((s, t) => s + t.n, 0), open: types.reduce((s, t) => s + t.open, 0), types, per: per.slice(0, 300), cutN, cutAt, latest: latest || '' };
}

export function installWdStats(Hub) {
	Object.assign(Hub.prototype, {
		// days：1 / 7 / 30。只算开着的（没删、没在回收站）路由器；每台问它自己的 Watch，20 台一批
		async wdStats(days, latest) {
			days = DAYS.includes(+days) ? +days : 7;
			const now = Date.now(), since = now - days * 864e5;
			const all = (await this.devices()).filter((d) => d.state === 'ok' && d.offWhy !== 'deleted');
			// 主人账号（用户 11/30 16:55「必须看到路由器主人的账号」）
			const uids = [...new Set(all.map((d) => d.owner).filter(Boolean))], em = new Map();
			for (let i = 0; i < uids.length; i += 100) for (const [k, u] of await this.ctx.storage.get(uids.slice(i, i + 100).map((x) => 'u:' + x))) if (u && u.email) em.set(k.slice(2), u.email);
			const devs = all.map((d) => ({ sub: d.sub, name: d.name, model: d.model, ownerEmail: em.get(d.owner) || '' }));
			const res = [];
			for (let i = 0; i < devs.length; i += 20) res.push(...(await Promise.all(devs.slice(i, i + 20).map(async (d) => { try { return await this.watch(d.sub).wdStats(since); } catch (e) { return null; } }))));
			return { days, ...wdAggregate(devs, res, { now, since, latest }) };
		},
	});
}
