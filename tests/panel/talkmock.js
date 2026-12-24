// 假的「路由器 + 官网」存对话那一段，跟 src/mcp/53-talk.uc、cloud/worker.js 一样的规矩：编号一直往上、一次最多给 40 份、清空记到第几号、删一段再放一条「x」
const SEC = '（密码已隐藏）';
module.exports = function (o) {
	const C = { on: true, seq: 0, cs: 0, l: [], err: '', calls: [], drop: false, delay: 0, ...o };
	const now = () => Math.floor(Date.now() / 1000), hide = (x) => (typeof x === 'string' ? x.split('homewifi88').join(SEC) : Array.isArray(x) ? x.map(hide) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, hide(v)])) : x);
	C.put = (p) => { C.l.push([++C.seq, JSON.stringify(p)]); return C.seq; };
	C.pcs = () => C.l.flatMap((x) => JSON.parse(x[1]).map((p) => ({ ...p, s: x[0] })));
	C.api = (m, p) => {
		if (!/^talk_/.test(m)) return undefined; C.calls.push([m, JSON.parse(JSON.stringify(p))]); if (C.drop) throw new Error('无法连接路由器');
		const out = (l) => l.map((x) => ({ s: x[0], p: JSON.parse(x[1]) })), rng = { first: C.l.length ? C.l[0][0] : 0, last: C.seq };
		if (m === 'talk_sync') {
			const put = hide(p.put || []); if (put.some((x) => !/^[a-z0-9]{10}$/.test(x.c) || !['k', 'a', 'x'].includes(x.k))) throw new Error('对话记录无效'); const r = { on: C.on, u: 'u'.repeat(12), now: now(), put }; if (!C.on) return r;
			if (C.err) return { ...r, s: put.map(() => 0), l: [], last: 0, first: 0, err: C.err };
			const s = []; const g = {}; put.forEach((x, i) => (g[x.c] = g[x.c] || []).push(i)); for (const k in g) { const n = C.put(g[k].map((i) => put[i])); g[k].forEach((i) => { s[i] = n; }); }
			return { ...r, s, cs: C.cs, l: out(C.l.filter((x) => x[0] > (p.after || 0)).slice(0, 40)), first: C.l.length ? C.l[0][0] : 0, last: C.seq };
		}
		if (m === 'talk_old') { if (!C.on) return { l: [], first: 0 }; const l = C.l.filter((x) => !p.before || x[0] < p.before); return { cs: C.cs, ...rng, l: out(l.slice(-p.max)) }; }
		if (m === 'talk_clear') { if (p.all) { C.cs = C.seq; C.l = []; return { ok: true, cs: C.cs }; } C.l = C.l.filter((x) => !(p.s || []).includes(x[0])); C.put([{ c: p.c, k: 'x', at: now() }]); return { ok: true, cs: 0 }; }
		if (m === 'talk_set') { C.on = p.on !== false; if (!C.on) { C.cs = C.seq; C.l = []; } return { on: C.on }; }
	};
	return C;
};
