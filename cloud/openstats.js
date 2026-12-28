// 后台「打开方式」（6.1 #125，用户 11/30 18:1x「两个都加」、18:16「我要一个单独统计app和网站使用情况，还能打开对应的设备查看使用情况」）：
// 大家用安卓 App 还是浏览器打开面板：几台、几次、多久、App 版本分布；按路由器列出来，点一台打开它的「详细信息」。
// 数据是每台路由器 Watch 里的上线记录（poh，每次 { a 开始, b 最后一次用（秒）, c 'a6.1.0' / 'b' }），6.1 以前的路由器没有 c，算「没报」
const DAYS = [1, 7, 30];
const kindOf = (c) => (!c ? 'x' : c[0] === 'a' ? 'app' : c[0] === 'p' ? 'pc' : 'web'); // p：电脑版（7.1.1）
// 一次用了多久：面板开着时每分钟记一次，最后一分钟也算上
const secsOf = (x) => Math.max(60, (x.b - x.a) + 60);

export function openAggregate(devs, res) {
	const K = () => ({ routers: 0, n: 0, secs: 0 });
	const kinds = { app: K(), pc: K(), web: K(), x: K() }, vers = new Map(), per = [];
	devs.forEach((d, i) => {
		const r = res[i];
		if (!r || !r.h || !r.h.length) return;
		const p = { sub: d.sub, name: d.name, model: d.model || '', owner: d.ownerEmail || '', ver: r.ver, hot: r.hot, n: 0, secs: 0, app: 0, pc: 0, web: 0, x: 0, appVer: '', last: 0, lastK: 'x' };
		const seen = new Set();
		for (const x of r.h) { // 最新的在前
			const k = kindOf(x.c), s = secsOf(x);
			p.n++; p.secs += s; p[k]++;
			kinds[k].n++; kinds[k].secs += s; seen.add(k);
			if (!p.appVer && k === 'app') p.appVer = x.c.slice(1);
			if (x.b > p.last) { p.last = x.b; p.lastK = k; }
		}
		for (const k of seen) kinds[k].routers++;
		if (p.appVer) vers.set(p.appVer, (vers.get(p.appVer) || 0) + 1);
		p.last *= 1000;
		per.push(p);
	});
	per.sort((a, b) => b.last - a.last);
	const cmpV = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0); return 0; };
	return { routers: devs.length, used: per.length, kinds, appVers: [...vers].map(([v, n]) => ({ v, n })).sort((a, b) => cmpV(a.v, b.v)), per };
}

export function installOpenStats(Hub) {
	Object.assign(Hub.prototype, {
		async openStats(days) {
			days = DAYS.includes(+days) ? +days : 7;
			const since = Date.now() - days * 864e5;
			const all = (await this.devices()).filter((d) => d.state === 'ok' && d.offWhy !== 'deleted');
			const uids = [...new Set(all.map((d) => d.owner).filter(Boolean))], em = new Map();
			for (let i = 0; i < uids.length; i += 100) for (const [k, u] of await this.ctx.storage.get(uids.slice(i, i + 100).map((x) => 'u:' + x))) if (u && u.email) em.set(k.slice(2), u.email);
			const devs = all.map((d) => ({ sub: d.sub, name: d.name, model: d.model, ownerEmail: em.get(d.owner) || '' }));
			const res = [];
			for (let i = 0; i < devs.length; i += 20) res.push(...(await Promise.all(devs.slice(i, i + 20).map(async (d) => { try { return await this.watch(d.sub).openStats(since); } catch (e) { return null; } }))));
			return { days, ...openAggregate(devs, res) };
		},
	});
}
