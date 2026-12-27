
/* ---------- かぐや 自己练的模型（用户 12/26 定进 7.1.1）----------
   一份文件约 1.7 MB，打开 AI 对话时从官网下载，浏览器自己留着；在这台设备上算，说的话不会因此上传。
   - 能不能用由路由器说了算：指纹写在有签名的 remote.json 里（kym），对不上的一律不用。换上去之前先答 20 道固定题，错一道就不换
   - 用不了就用上一份，上一份也没有就用自带的（规则加 kg.bin），照样能用
   - 她只能从固定的表里挑：意思、常见问题、原因、做法。写不出字，也写不出命令
   - 会动手的事：新旧两边听的一样才直接做，不一样先问（41-kgnlu.js 的 kgAgree）
   训练、打包、练习题在内部仓库 tools/1225/kaguya-train、tools/1226/kymodel。前半截不碰页面，测试和打包直接拿去跑 */
const KN = { net: null, vec: new Map() };
function knSha(u) { // http 打开的页面没有 crypto.subtle，自己算
	const K = [], H = [], R = (x, n) => (x >>> n) | (x << (32 - n)); for (let c = 2, n = 0; n < 64; c++) { let p = true; for (let i = 2; i * i <= c; i++) if (c % i === 0) { p = false; break; } if (!p) continue; const f = (e) => { const x = Math.pow(c, e); return ((x - Math.floor(x)) * 4294967296) | 0; }; if (n < 8) H.push(f(1 / 2)); K.push(f(1 / 3)); n++; }
	const L = u.length, T = new Uint8Array(((L + 8) >> 6) * 64 + 64); T.set(u); T[L] = 128; const D = new DataView(T.buffer), W = new Int32Array(64); D.setUint32(T.length - 8, Math.floor(L / 536870912)); D.setUint32(T.length - 4, (L << 3) >>> 0);
	for (let o = 0; o < T.length; o += 64) {
		for (let i = 0; i < 16; i++) W[i] = D.getInt32(o + i * 4); for (let i = 16; i < 64; i++) { const a = W[i - 15], b = W[i - 2]; W[i] = (W[i - 16] + (R(a, 7) ^ R(a, 18) ^ (a >>> 3)) + W[i - 7] + (R(b, 17) ^ R(b, 19) ^ (b >>> 10))) | 0; }
		let [a, b, c, d, e, f, g, h] = H; for (let i = 0; i < 64; i++) { const t = (h + (R(e, 6) ^ R(e, 11) ^ R(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0, s = ((R(a, 2) ^ R(a, 13) ^ R(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0; h = g; g = f; f = e; e = (d + t) | 0; d = c; c = b; b = a; a = (t + s) | 0; }
		[a, b, c, d, e, f, g, h].forEach((x, i) => { H[i] = (H[i] + x) | 0; });
	}
	return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}
const knHash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; return h; };
// 读模型：权重 8 位，算的程序（wasm）也在文件里，两份：快的，老浏览器的
async function knOpen(buf, plain) {
	const u = new Uint8Array(buf), dv = new DataView(buf); if (u[0] !== 75 || u[1] !== 71 || u[2] !== 78 || u[3] !== 50) throw new Error('kgn'); const n = dv.getUint32(4, true), H = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + n))), at = 8 + n;
	const len = (s) => s.reduce((a, c) => a * c, 1), i8 = (k) => new Int8Array(buf, at + H.t[k][0], len(H.t[k][1])), f4 = (k) => new Float32Array(buf, at + H.t[k][0], len(H.t[k][1])), go = (k) => WebAssembly.instantiate(buf.slice(at + H.t[k][0], at + H.t[k][0] + H.t[k][1][0])).then((r) => r.instance.exports);
	const w = plain ? await go('w0') : await go('w1').catch(() => go('w0')); w.init(H.d, H.l, H.f, H.h, H.nv + H.no);
	const put = (p, a) => (a instanceof Int8Array ? new Int8Array(w.memory.buffer).set(a, p) : new Float32Array(w.memory.buffer).set(a, p >> 2));
	put(w.ptr(3, 0, 0), i8('e')); put(w.ptr(4, 0, 0), f4('e.s')); put(w.ptr(5, 0, 0), i8('pos')); put(w.ptr(6, 0, 0), f4('pos.s')); for (let l = 0; l < H.l; l++) [...'qkvoab'].forEach((c, j) => { put(w.ptr(7, l, j), i8(l + c)); put(w.ptr(8, l, j), f4(l + c + '.s')); });
	const hd = {}; for (const k of ['hi', 'hm', 'ht', 'hv', 'hc', 'hq', 'hn']) { const [r, d] = H.t[k][1]; hd[k] = { r, d, w: i8(k), s: f4(k + '.s'), b: H.t[k + '.b'] ? f4(k + '.b') : null }; }
	const out = (k, h, o) => { const z = hd[k], y = new Float32Array(z.r); for (let r = 0; r < z.r; r++) { let v = 0; for (let i = 0; i < z.d; i++) v += z.w[r * z.d + i] * h[o + i]; y[r] = v * z.s[r] + (z.b ? z.b[r] : 0); } return y; };
	const soft = (y) => { let m = -1e30, t = 0; y.forEach((v) => { if (v > m) m = v; }); const p = y.map((v) => Math.exp(v - m)); p.forEach((v) => { t += v; }); return p.map((v) => v / t); }, V = new Map([...H.ch].map((c, i) => [c, i + H.base])), memo = new Map();
	const N = { H, HI: H.intents, XI: H.intents.length - 1, enc: (s) => [...s].map((c) => V.get(c) || 1) };
	const run = (ids, pos) => { const T = Math.min(ids.length, 190), M = w.memory.buffer; new Int32Array(M, w.ptr(1, 0, 0), T).set(ids.slice(0, T)); new Int32Array(M, w.ptr(2, 0, 0), T).set((pos || ids.map((_, i) => Math.min(i, 62))).slice(0, T)); w.run(T); return new Float32Array(w.memory.buffer.slice(w.ptr(0, 0, 0), w.ptr(0, 0, 0) + 4 * T * H.d)); };
	N.hear = (m) => { if (memo.has(m)) return memo.get(m); if (memo.size > 400) memo.clear(); const ids = [3].concat(N.enc(m).slice(0, 58)), h = run(ids), t = []; for (let k = 1; k < ids.length; k++) t.push(soft(out('ht', h, k * H.d))); const r = { i: soft(out('hi', h, 0)), m: soft(out('hm', h, 0)), t }; memo.set(m, r); return r; };
	N.vec = (s) => { const ids = [4].concat(N.enc(s).slice(0, 45)), h = run(ids), a = new Float32Array(H.d); for (let k = 0; k < ids.length; k++) for (let i = 0; i < H.d; i++) a[i] += h[k * H.d + i] / ids.length; const v = out('hv', a, 0); let q = 0; v.forEach((x) => { q += x * x; }); q = Math.sqrt(q) || 1; return v.map((x) => x / q); };
	N.think = (ids, pos) => { const h = run(ids, pos); return { c: soft(out('hc', h, 0)), q: out('hq', h, 0), n: out('hn', h, 0) }; };
	if (H.obs) { N.ob = new Map(H.obs.keys.split('\n').map((x, i) => [x, i])); N.kind = H.obs.kind.map(([a, b]) => [new RegExp(a), b]); N.logs = new Set(Object.values(H.obs.log)); }
	if (H.t.kv) { const kv = i8('kv'), z = H.t.kv[1][1], kk = new Uint32Array(buf, at + H.t.kk[0], H.t.kk[1][0]); N.kv = new Map(); kk.forEach((h, i) => N.kv.set(h, kv.subarray(i * z, (i + 1) * z))); }
	return N;
}
// 固定题：听成什么、最像哪句常见问题、最像什么原因和下一步查什么
function knAnswer(N, q) {
	const top = (l) => { let b = 0; l.forEach((v, i) => { if (v > l[b]) b = i; }); return b; }; if (q[0] === 'h') { const r = N.hear(q[1]); return N.HI[top(r.i)] + ' ' + top(r.m); }
	if (q[0] === 'f') { const v = N.vec(knPhrase(q[1])); let b = -9, bh = 0; if (N.kv) for (const [h, p] of N.kv) { let d = 0; for (let k = 0; k < p.length; k++) d += p[k] * v[k]; if (d > b) { b = d; bh = h; } } return bh; }
	const t = [5].concat(N.enc(q[1]).slice(0, 43)), r = N.think(t.concat(q[2].map((i) => N.H.nv + i)), t.map((_, i) => i).concat(q[2].map(() => 63))); return N.H.causes[top(r.c)] + ' ' + N.H.checks[top(r.q)];
}
const knExam = (N) => Array.isArray(N.H.qa) && N.H.qa.length === 20 && N.H.qa.every((q) => knAnswer(N, q) === q[q.length - 1]);

/* ---- 听懂话：模型一次给三样：哪个意思、是叫她做还是在问 / 拒绝 / 说已经发生的事、每个字属于哪件事。规则管设备、时间、网速这些要填的，也管撤回、改口这些要看上一句的 ---- */
const KN_CTX = /^(?:fix|yes|no|pickn|later|keep|forget|save|care)$/, KN_OPP = ['pause:resume', 'limit:unlimit', 'pxon:pxoff', 'ledon:ledoff', 'guest:unguest', 'bypass:unbypass'];
function knGuess(m) { const r = KN.net.hear(m.replace(/^<|>$/g, '')), d = r.m[0], o = []; let x = r.i[KN.net.XI]; for (let k = 0; k < KN.net.XI; k++) { o.push([KN.net.HI[k], r.i[k] * d]); x += r.i[k] * (1 - d); } o.push(['x', x]); return o.sort((a, b) => b[1] - a[1]); }
// 换过记号的句子对回原句：每个记号盖住原句的哪一截
function knAlign(m, s) {
	const q = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), P = [...m].map((c) => (/[A-Z]/.test(c) ? '([^]+?)' : c === '#' ? '(\\d+)' : c === ' ' ? '([?？.。!,，~\\s]+)' : '(' + q(c) + ')')); let r = null; try { r = new RegExp('^[?？.。!,，~\\s]*' + P.join('') + '[?？.。!,，~\\s]*$').exec(s); } catch (e) {} if (!r) return null; let at = s.indexOf(r[1]); const o = []; for (let i = 1; i < r.length; i++) { o.push([at, at + r[i].length]); at += r[i].length; } return o;
}
// 按每个字属于哪件事切开：[{ i, p, t: 原句那一截 }]，没标成哪件事的（旁白、别做的）不要
function knSegs(m, s, r) {
	const A = knAlign(m, s); if (!A) return null; const L = [...m].map((c, k) => { const p = r.t[k]; if (!p) return [-1, 0]; let b = 0; for (let j = 1; j < p.length; j++) if (p[j] > p[b]) b = j; return [b > KN.net.XI ? -1 : b, p[b]]; }), S = []; let c = null;
	L.forEach(([i, p], k) => { if (m[k] === ' ') { if (c) c.gap = 1; return; } if (c && c.i === i) { c.e = k; c.p += p; c.n++; } else { c = { i, b: k, e: k, p, n: 1 }; S.push(c); } });
	const o = []; for (const z of S) { z.p /= z.n; const l = o[o.length - 1]; if (z.n < 2 && z.i !== -1 && !/[A-Z]/.test(m.slice(z.b, z.e + 1)) && l) { l.e = z.e; continue; } if (l && l.i === z.i) { l.e = z.e; l.p = Math.min(l.p, z.p); l.n += z.n; } else o.push(z); }
	return o.filter((z) => z.i >= 0 && z.i !== KN.net.XI).map((z) => ({ i: KN.net.HI[z.i], p: z.p, n: z.n, t: s.slice(A[z.b][0], A[z.e][1]) }));
}
// 「电视停到十点 平板停到九点」「A 停了 B 也停了」：同一件事分几截说，一截一台
function knEach(i, s, ctx) {
	if (KG_I[i].need !== 'dev') return null; const cs = s.split(/[,，;；。\s]+(?:然后|再|顺便|还有|也把)?/).filter((x) => x.length > 1); if (cs.length < 2 || cs.length > 4) return null; const as = [];
	for (const c of cs) { let q = kgRules(c.replace(/也(?=[停关断限恢解放])/g, ''), ctx), a = q.acts.length === 1 ? q.acts[0] : null; if (!a || a.i !== i || a.how || a.ask || !(a.dev || a.pick)) return null; as.push(a); }
	const k = (a) => JSON.stringify([a.t || 0, a.rate || 0]); if (as.every((a) => a.dev && k(a) === k(as[0]))) return [Object.assign({}, as[0], { dev: [...new Set([].concat(...as.map((a) => a.dev)))] })]; return as;
}
function knSmart0(s, ctx, R) {
	const m = kgMask(s, ctx).slice(1, -1), N = KN.net.hear(m), G = knGuess(m); let b = 0; for (let k = 1; k < KN.net.HI.length; k++) if (N.i[k] > N.i[b]) b = k; const top = KN.net.HI[b], pi = N.i[b], [mdo, mhow, mno, mtold, mask, mcond] = N.m, p = top === 'x' ? 0 : pi * mdo, act = top !== 'x' && kgAct(top), r0 = R.acts[0] || R.was, ri = r0 && r0.i;
	const done = (st, x) => Object.assign({ st, acts: [], alts: [], g: top, p: +(top === 'x' ? pi : p).toFixed(2) }, x || {}), stOf = (l) => (l.some((a) => a.ask) ? 'ask' : l.some((a) => a.pick || a.nodes || a.or) ? 'pick' : 'do');
	const alts = () => { const o = []; if (ri && KG_I[ri] && KG_I[ri].k !== 'm') o.push(ri); if (top !== 'x' && KG_I[top].k !== 'm' && !o.includes(top)) o.push(top); G.slice(0, 4).forEach((x) => { if (x[1] > 0.05 && x[0] !== 'x' && KG_I[x[0]].k !== 'm' && !o.includes(x[0])) o.push(x[0]); }); return o.slice(0, 3); };
	// 猜到了又拿不准的：只给没听懂那张卡列出来点（42-kaguyaset.js 的 kyLost），不算听懂。说的是别做的不列；做过了、如果的，不列会动手的（用户 12/27 定）。话里说了哪台就带上
	const like = () => (mno > 0.3 ? [] : Array.from(N.i, (v, k) => [KN.net.HI[k], v]).filter((x) => x[0] !== 'x' && x[1] > 0.12 && KG_I[x[0]] && KG_I[x[0]].k !== 'm' && !(kgAct(x[0]) && Math.max(mtold, mcond) > 0.3)).sort((x, y) => y[1] - x[1]).slice(0, 3).map((x) => { const a = kgMake(x[0], s, ctx).a; return a.dev && !a.ask && !a.pick ? Object.assign(a, { k: KG_I[a.i].k }) : { i: x[0] }; }));
	// 要看上一句、正在等回答的：规则说了算
	if (R.st === 'do' && ri && KN_CTX.test(ri) && !(ri === 'keep' && act && p > 0.9)) return R; if (ctx.pend && /^(?:yes|no|stop|pickn)$/.test(ri || '')) return R; if (R.st === 'do' && /^(?:undo|stop|redo|teach|web)$/.test(ri) && (top === ri || !act || p < 0.9)) return R;
	// 几件事
	if (act && mdo > 0.5 && pi > 0.6) { const e = knEach(top, s, ctx); if (e) { e.forEach((a) => { a.k = KG_I[a.i].k; }); return done(stOf(e), { acts: e }); } }
	const S = knSegs(m, s, N), Z = (S || []).filter((z) => z.p > 0.9 && z.n > 1);
	if (S && mdo > 0.4 && Z.length > 1 && Z.length < 5 && Z.some((z) => kgAct(z.i)) && new Set(Z.map((z) => z.i)).size > 1 && !KN_OPP.some((x) => { const [a, c] = x.split(':'); return Z.some((z) => z.i === a) && Z.some((z) => z.i === c) && !Z.every((z) => z.p > 0.8); })) {
		let C = ctx; const as = Z.map((z) => { const q = kgRules(z.t, C), one = q.acts.length === 1 && q.acts[0].i === z.i && !q.acts[0].how && q.st !== 'guess' ? q.acts[0] : null, a = one || kgMake(z.i, z.t, C).a; a.k = (KG_I[a.i] || { k: 'm' }).k; if (a.dev && KG_I[a.i].need === 'dev') C = Object.assign({}, C, { last: { i: a.i, dev: a.dev } }); return a; }), keep = as.filter((a) => !(/^(?:stat|slow|down|nosite|redo|undo|x)$/.test(a.i) || (a.i === 'who' && as.some((y) => /^(?:pause|limit)$/.test(y.i)))));
		if (new Set(keep.map((a) => a.i + JSON.stringify(a.dev || a.pick || ''))).size === keep.length && keep.length > 1) return done(stOf(keep), { acts: keep });
	}
	if (R.acts.length > 1 && /^(?:do|pick)$/.test(R.st) && mdo > 0.5 && act && R.acts.every((a) => kgAct(a.i) ? (S || []).some((z) => z.i === a.i) || a.i === top : true) && !R.acts.some((a) => a.ask)) return R;
	// 不是在叫她做：怎么做、别做、已经做了、问后果、等会儿
	if (top === 'x') { if (pi < 0.6 && R.st === 'do' && ri && (!kgAct(ri) || R.clean) && R.acts.length === 1) return kgAct(ri) && pi > 0.4 ? done('guess', { alts: alts(), was: r0 }) : R; return done(pi < 0.75 ? 'guess' : 'ai', { alts: pi < 0.75 ? alts() : [] }); }
	const K = KG_I[top].k; if (K !== 'm') {
		if (mhow > 0.5) return done('do', { acts: [Object.assign({ i: top, how: 1, p: KG_I[top].p, k: K }, top === 'go' ? kgMake('go', s, ctx).a.p ? { p: kgMake('go', s, ctx).a.p } : {} : {})] });
		if (mno > 0.5) return act ? done('do', { acts: [{ i: 'keep', k: 'm' }] }) : done('ai'); if (mdo < 0.5) return done(mtold + mask + mcond + mno + mhow > 0.8 ? 'ai' : 'guess', { alts: act ? alts() : [], like: like() });
	}
	// 「打开电视」「关电脑」：她管不了开关，只能停它的网，先问
	const cl = kgClause(s, ctx, s).F; if (cl.dv.g.length === 1 && /^<(?:帮我|给我|把|请|麻烦|你|那?就)*(?:(?:打开|关掉?|关上|关闭|开|开一下|关一下)D|D(?:打开|开一?下?|关掉?|关了|关上|关一?下|关闭))(?:吧|了|一下)?>$/.test(kgMask(s, ctx)) && cl.dv.g[0].every((d) => /^(?:tv|pc|laptop|iot|speaker|camera|printer)$/.test(d.kind))) return done('guess', { alts: [/关/.test(s) ? 'pause' : 'resume'], was: { i: /关/.test(s) ? 'pause' : 'resume', dev: cl.dv.g[0].map((d) => d.mac) } });
	const same = R.acts.length === 1 && R.acts[0].i === top && !R.acts[0].how && /^(?:do|pick|ask)$/.test(R.st); if (p < (act ? 0.6 : 0.4)) return !act && R.st === 'do' && !kgAct(ri) ? R : done('guess', { alts: alts(), was: r0 });
	if (same) return R; if (R.st === 'do' && R.clean && ri && ri !== top && p < 0.85) return kgAct(ri) || act ? done('guess', { alts: alts(), was: r0 }) : R;
	const part = Z.length === 1 && Z[0].i === top && Z[0].t.length < s.length ? Z[0].t : s; let a = kgMake(top, part, ctx).a; if (part !== s && (a.ask || !a.dev)) { const c = kgMake(top, s, ctx).a; if (!c.ask) a = c; } a.k = KG_I[a.i].k; if (a.i === 'go' && !a.p) return done('guess', { alts: alts() });
	return done(stOf([a]), { acts: [a] });
}
// 动手之前把话改几个字再听一次，不是每次都听成同一件事就先问（12/26 第二轮加的：打乱字的练习题上闯祸 61 → 49，对的少不到 1%）
function knSmart(s, ctx, R) {
	const r = knSmart0(s, ctx, R); if (r === R || !/^(?:do|pick)$/.test(r.st) || !r.acts.some((a) => kgAct(a.i) && !a.how)) return r;
	const k = (x) => x.acts.filter((a) => kgAct(a.i) && !a.how).map((a) => a.i + JSON.stringify(a.dev || '')).sort().join('+'), w = k(r);
	for (const v of [s.replace(/^(?:帮我|给我|麻烦|你|请)/, ''), s.replace(/[吧了呗啊呀哦]?$/, '吧'), s.replace(/[,，。\s]+/g, ' ') + ' 谢谢']) { if (v === s) continue; const q = knSmart0(v, ctx, kgRules(v, ctx)); if (!/^(?:do|pick|ask)$/.test(q.st) || k(q) !== w) return Object.assign({}, r, { st: 'guess', alts: r.acts.filter((a) => KG_I[a.i].k !== 'm').map((a) => a.i).slice(0, 3), was: r.acts[0], acts: [] }); }
	return r;
}

/* ---- 资料库：字面上像不像（42-kyknow.js 的 kbFind）加意思像不像。每种问法的向量打包时算好了，官网改过的问法当场算 ---- */
const knPhrase = (s) => kgNorm(s).slice(0, 44);
async function knKbPrep(items) { // 没算过的问法：一次算几句就让一让，免得页面卡
	const N = KN.net; let k = 0; for (const x of items) for (const p of [x.q].concat(x.s || [])) { const s = knPhrase(p), h = knHash(s); if (N.kv.has(h)) continue; N.kv.set(h, N.vec(s).map((z) => z * 254)); if (++k % 6 === 0) await new Promise((ok) => setTimeout(ok)); }
}
function knKb(q, items, lex) { // lex：kbFind 的结果。回 [{ x, s, e }]，最像的在前
	const N = KN.net, v = N.vec(knPhrase(q)), L = new Map(lex.map((r) => [r.x.id, r.s]));
	return items.map((x) => { let b = -1; for (const p of [x.q].concat(x.s || [])) { const t = N.kv.get(knHash(knPhrase(p))); if (!t) continue; let d = 0; for (let k = 0; k < t.length; k++) d += t[k] * v[k]; if (d > b * 254) b = d / 254; } const l = L.get(x.id) || 0; return { x, e: b, s: b + 0.5 * l }; }).sort((a, b) => b.s - a.s).slice(0, 5);
}
const knKbSure = (r) => { const a = r[0], b = r[1], T = KN.net.H.none; return !!a && a.e > T && (!b || a.s - b.s > 0.04 || a.e > T + 0.25); };

/* ---- 想原因：查一样，看结果，再定下一步。查什么、什么原因、什么做法都只能从表里挑 ---- */
function knObs(k, rows, di) { // 查到的情况 → 编号。数值按大小分档
	const N = KN.net, E = N.H.obs.edge, idx = /^(?:节点|下载最多|上传最多|最多的设备)$/, bin = (n, v) => { const e = N.logs.has(n) ? E['次数'] : E[N.kind.find((x) => x[0].test(n))[1]]; let i = 0; while (i < e.length && v >= e[i]) i++; return i; };
	return rows.map(([n, v]) => { const s = k + '|' + (typeof v === 'number' ? (idx.test(n) ? n + '=' + (v ? (di && di === v ? '就是这台' : '有') : '没有') : n + '#' + bin(n, v)) : n + '=' + v); return N.ob.has(s) ? N.ob.get(s) : N.ob.get(k + '|?'); });
}
const KN_OFF = { cut: (a, C) => C.has(a), node: (a) => /^(?:best|tonode|go_node)$/.test(a), pause: (a) => a === 'pause', both: (a) => /^(?:pause|limit)$/.test(a), isp: (a) => a === 'isp', mode: (a) => a === 'rule', done: (a) => /^(?:reboot|pxre)$/.test(a) };
// 下结论值多少、说哪个原因、每个做法值多少：说错、提了不该做的扣得多，能不断网的不先提断网的
function knWorth(p, can, off) {
	const H = KN.net.H, C = new Set(H.tab.cut), U = (KN.net.U = KN.net.U || H.causes.map((c) => H.tab.cause[c].map((x) => new Set(x.split(' ').filter(Boolean))))), ok = H.acts.filter((a) => can(a) && !off.has(a)), e = {}, bad = {}, unk = H.causes.indexOf('unk'); ok.concat(['ai', 'none']).forEach((a) => { e[a] = bad[a] = 0; });
	p.forEach((q, c) => { if (q < 1e-4) return; const [g0, o0, b0] = U[c]; let g = ok.filter((a) => g0.has(a)); if (!g.length) g = ok.filter((a) => o0.has(a)); if (!g.length) g = ['ai', 'none']; const G = new Set(g), nc = g.some((a) => !C.has(a)); for (const a in e) { const b = !G.has(a) && (b0.has(a) || off.has(a)); e[a] += q * (G.has(a) ? 10 - (nc && C.has(a) ? 8 : 0) : -10 - (b ? 40 : 0)); if (b) bad[a] += q; } });
	let bu = -1e9; p.forEach((q, s) => { const u = s === unk ? 5 * q - 3 * (1 - q) : 10 * q - 15 * (1 - q); if (u > bu) bu = u; }); const l = Object.entries(e).sort((a, b) => b[1] - a[1]); return { v: (bu + l[0][1]) / 10, acts: l, bad };
}
/* 说出口的原因要有证据（12/26 照真路由器的数试出来的：家里没毛病时，模型会很肯定地说一个没查过的原因）。
   每个原因要看到什么才算数；没查过的先去查，查了没有就不许说。V(检查, 哪一项)：没查过的记下来 */
const KN_PROOF = {
	wan_down: (V) => V('wan', '已连接') === 0, wan_auth: (V) => V('wan', '拨号出错') === '账号或密码', wan_gw: (V) => V('wan', '光猫有回应') === 0 && V('wan', '外网通') === 0, wan_isp: (V) => V('wan', '已连接') === 1 && V('wan', '外网通') === 0, wan_flap: (V) => V('wd', '24 小时 宽带断') + V('wd', '24 小时 外网不通') > 2, wan_slow: (V) => V('speed', '下载达到办理的 %') < 65, wan_100: (V) => V('wan', '网口 Mbps') <= 100, wan_peak: (V) => V('speed', '下载达到办理的 %') < 65 && V('speed', '现在几点') > 17, wan_nopub: (V) => V('fw', '有公网 IP') === 0, wan_mtu: (V) => V('wan', 'MTU') > 1492 && V('wan', '方式') === 'pppoe',
	mem_low: (V) => V('sys', '内存剩 MB') < 26, oom: (V) => V('wd', '24 小时 内存耗尽') > 0 || V('log', '内存耗尽') > 0, conns: (V) => V('conn', '它有几个') > 999, cpu: (V) => V('sys', 'CPU %') > 84, hot: (V) => V('sys', '温度') > 85, crash: (V) => V('wd', '24 小时 意外重启') > 0, flash: (V) => V('sys', '闪存剩 MB') < 2 || V('log', '闪存没有空间') > 0, bw: (V) => V('who', '它的下载 MB/s') >= 2 && !(V('live', '下载占宽带 %') < 45), up: (V) => V('who', '它的上传 MB/s') >= 0.5 && !(V('live', '上传占宽带 %') < 15),
	px_none: (V) => V('px', '插件') === '没有', px_off: (V) => V('px', '在运行') === 0, px_crash: (V) => V('px', '24 小时重启') > 3 || V('wd', '24 小时 插件停') > 2, px_busy: (V) => V('px', '正在启动') === 1 || (V('px', '在运行') === 1 && V('px', '运行了几分钟') < 3), px_direct: (V) => V('px', '模式') === 'direct', px_global: (V) => V('px', '模式') === 'global',
	node_dead: (V) => V('node', '通') === 0 ? V('wan', '外网通') !== 0 : V('gg', '谷歌 打得开') === 0 && V('cn', '百度 打得开') === 1 && V('px', '在运行') === 1, node_slow: (V) => V('node', '毫秒') > 300 || V('gg', '谷歌 毫秒') > 900, node_loss: (V) => V('node', '丢包 %') > 9 && V('node', '通') === 1, node_all: (V) => V('nodes', '一共') > 0 && V('nodes', '通的') === 0, sub_exp: (V) => V('sub', '剩几天') < 1, sub_used: (V) => V('sub', '剩余 %') < 2, sub_fail: (V) => V('sub', '连续更新失败') > 1,
	region: (V) => V('site', '这个网站 回应') === '拒绝这个地区', ipblock: (V) => V('site', '这个网站 回应') === '拒绝这个 IP' || V('gg', '谷歌 回应') === '拒绝这个 IP', sitedown: (V) => V('site', '这个网站 回应') === '网站出错' || (V('site', '这个网站 打得开') === 0 && (V('gg', '谷歌 打得开') === 1 || V('cn', '百度 打得开') === 1)), split: (V) => V('cfg', '指定的节点通') === 0 || (V('cfg', '分流里这个网站') === '直连' && V('site', '这个网站 打得开') === 0), cnbyp: (V) => V('cfg', '绕过大陆') === 1 && V('cfg', '分流里这个网站') === '指定节点' && V('cfg', '这个网站是大陆地址') === 1, oldconn: (V) => V('cfg', '几分钟前换过线路') > 0, udp: (V) => V('cfg', 'UDP 走代理') === 0,
	dns_dead: (V) => V('dns', '路由器的 DNS 有回应') === 0 || V('wd', '24 小时 DNS 失败') > 0, dns_up: (V) => V('dns', '上游 DNS 有回应') === 0, dns_old: (V) => V('dns', '查到的地址是新的') === 0, dns_else: (V) => V('dns', '家里用的是路由器的 DNS') === 0,
	d_pause: (V) => V('dev', '暂停') === '到时间恢复', d_plan: (V) => V('dev', '暂停') === '定时断网', d_limit: (V) => V('dev', '限速 Mbps') > 0, d_byp: (V) => V('dev', '不走代理') === 1, d_off: (V) => V('dev', '在线') === 0, d_weak: (V) => V('dev', '信号') < -69, d_24: (V) => V('dev', '连接方式') === '2.4g', d_oaf: (V) => V('dev', '拦住的 App') > 0, d_ip: (V) => /^(?:没有|手动|冲突)$/.test(V('dev', 'IP')), d_vpn: (V) => V('dev', '只连着一个地址') === 1, d_self: (V) => V('dev', '在线') === 1 && V('dev', '暂停') === '无' && V('dev', '限速 Mbps') === 0 && V('dev', 'IP') === '正常', d_mac: (V) => V('dev', '跟旧设备是同一台') === 1, d_new: (V) => V('dev', '首次连上') === 1,
	w_off: (V) => V('wifi', '定时关闭中') === 1 || (V('wifi', '2.4G 开着') === 0 && V('wifi', '5G 开着') === 0), w_chan: (V) => V('wifi', '5G 信道占用 %') > 64 || V('wifi', '2.4G 信道占用 %') > 74, w_dfs: (V) => V('wifi', '24 小时雷达') > 0, w_enc: (V) => V('wifi', '加密') === 'wpa3', w_iot: (V) => V('wifi', '2.4G 开着') === 0, l_pool: (V) => V('lan', '地址用了 %') > 94, l_two: () => true, l_conf: (V) => V('lan', '有地址冲突') === 1 || V('log', '地址被其他设备占用') > 0, l_same: (V) => V('lan', '跟光猫同一个网段') === 1,
	g_off: (V) => V('guest', '开着') === 0 && V('guest', '几小时前关的') > 0, g_lim: (V) => V('guest', '限速 Mbps') > 0, g_px: (V) => V('guest', '开着') === 1 && V('guest', '走代理') === 0, nss: (V) => V('cfg', '硬件加速') === 1, newpkg: (V) => V('pkg', '24 小时内装了几个') > 0, tun: (V) => V('tun', '毫秒') > 250, tunoff: (V) => V('wd', '24 小时 隧道断') > 0, px_upd: (V) => V('wd', '每天同一个时间重启插件') === 1, side: (V) => V('wan', '方式') === 'side' && V('wan', '外网通') === 1,
};
// 一直都是这样、平时不算毛病的：他说的话里提到了才算
const KN_ABOUT = { g_off: /访客|客人|朋友|来宾|guest/, g_lim: /访客|客人|朋友|来宾|guest/, g_px: /访客|客人|朋友|来宾|guest/, nss: /限速|限了|限不住|网速限/, wan_nopub: /公网|外面|外网访问|群晖|端口|转发|nas|联机|打洞|远程|映射|p2p|nat/, tun: /外面|远程|面板|官网|公司|出门|不在家/, tunoff: /外面|远程|面板|官网|公司|出门|不在家|隧道/, d_new: /陌生|不认识|没见过|蹭|未命名|没名字|谁的|新设备|多了|哪来/, d_mac: /陌生|不认识|没见过|未命名|没名字|谁的|新设备|两台|又多|多了|哪来/, px_upd: /每天|定时|固定|天天|几点|早上|凌晨|准时|同一/, side: /记录|误报|断|旁路/, udp: /游戏|联机|语音|打不了|加速|王者|吃鸡|开黑|吃?鸡|pubg|lol|原神|延迟|掉线|ps5|xbox|switch/, newpkg: /装|插件|软件|更新|升级/, px_global: /国内|淘宝|百度|银行|支付|微信|b站|bili|全局|慢|卡|定位|地区|流量/, dns_else: /dns|广告|解析|网址|域名|找不到|打不开|上不了|网页/, w_enc: /连不上|wifi|连接|加不|搜到|密码|打印机|旧/, d_24: /慢|卡|速|2\.4/, l_two: /(?:又|加|两|多|另|副|新|旧).{0,5}路由|路由.{0,3}(?:两|当|改)|中继|mesh/ }; // 家里有没有第二台在分配地址，路由器自己看不出来，只能听他说的
// 检查里有没有明摆着不对的：都好才能说「未发现问题」
const KN_BAD = [['wan', '已连接', 0], ['wan', '外网通', 0], ['cn', '百度 打得开', 0], ['site', '这个网站 打得开', 0], ['node', '通', 0], ['px', '在运行', 0], ['dns', '路由器的 DNS 有回应', 0], ['dev', '在线', 0]];
// o：{ m 换好记号的话, dev 说了哪台, di 第几台, site 说了哪个网站, sub 是家人, can(做法), has(检查), look(检查) 回 [[哪一项, 值], …]，读不到回 null }
async function knThink(o) {
	const N = KN.net, H = N.H, done = new Set(), steps = [], raw = {}, used = {}, ids = [5].concat(N.enc(o.m).slice(0, 43)), pos = ids.map((_, i) => i), cut = new Set(H.tab.cut), t0 = Date.now(), add = (x) => { ids.push(x); pos.push(63); }, got = {}, txt = String(o.q || o.m).toLowerCase().replace(/\s/g, '');
	if (o.dev) add(7); if (o.site) add(8); if (o.sub) add(9); const base = ids.length, unk = H.causes.indexOf('unk'); let R, last, off;
	const again = () => { ids.length = pos.length = base; for (const k of H.checks) if (got[k]) got[k].forEach((i) => add(H.nv + i)); /* 按表里的顺序放，跟训练时一样 */ R = N.think(ids, pos); }, can1 = (k) => !done.has(k) && !(o.max && done.size >= o.max) && !(k === 'dev' && !o.dev) && !(k === 'site' && !o.site) && o.has(k), see = async (k) => { done.add(k); const r = await o.look(k); raw[k] = r ? Object.fromEntries(r) : null; if (!r) return; steps.push(k); got[k] = knObs(k, r, o.di); };
	// 这个原因看到证据没有：true、false，或者还差哪一样检查
	const proof = (c) => { if (c === 'ok' || c === 'unk') return true; if (KN_ABOUT[c] && !KN_ABOUT[c].test(txt)) return false; if (/^d_(?:new|mac)$/.test(c) && !o.dev) return true; const miss = [], use = (used[c] = new Set()), y = KN_PROOF[c] && KN_PROOF[c]((k, n) => { if (raw[k]) { use.add(k); return raw[k][n]; } if (can1(k)) miss.push(k); return NaN; }); return y ? true : miss[0] || false; };
	for (const k of o.seed || []) if (can1(k)) await see(k); // 自动检查：已经看到不对的那样先给它看
	for (;;) {
		again(); off = new Set(H.acts.filter((a) => H.nos.some((k, i) => R.n[i] > 0 && KN_OFF[k] && KN_OFF[k](a, cut)))); last = knWorth(R.c, o.can, off);
		let b = -9, bk = null; H.checks.forEach((k, i) => { if (!can1(k)) return; if (R.q[i] > b) { b = R.q[i]; bk = k; } });
		if (steps.length >= 8 || !bk || last.v >= b || Date.now() - t0 > 60000) break; await see(bk);
	}
	// 核对证据：最像的那个还没看到证据就去看，看了没有就划掉；最多再查 4 样
	for (let n = 0; n < 4; n++) {
		const l = [...R.c].map((q, i) => [q, H.causes[i]]).sort((x, y) => y[0] - x[0]).find((x) => proof(x[1]) !== false), y = proof(l[1]); if (y === true || n > 2 || Date.now() - t0 > 60000) break; await see(y); again();
	}
	const io = H.causes.indexOf('ok'); let P0, lost, real; const sift = () => { P0 = [...R.c]; lost = 0; H.causes.forEach((c, i) => { if (proof(c) !== true) { lost += P0[i]; P0[i] = 0; } }); real = P0.reduce((x, q, i) => (i !== io && i !== unk && q > P0[x] ? i : x), 0); }; sift();
	// 划掉的那些分给「没毛病」或「不确定」：说「没毛病」要先看过他问的那样、代理、节点、谁在占网速、宽带，都好才行
	if (lost > 0.5 && P0[real] < 0.05) { for (const k of [o.site ? 'site' : 'cn', o.dev ? 'dev' : 'px', 'node', o.site ? 'px' : 'who', 'wan', 'sys'].filter(can1).slice(0, 4)) await see(k); again(); sift(); }
	const sick = KN_BAD.some(([k, n, v]) => raw[k] && raw[k][n] === v) || !!(raw.gg && raw.px && raw.gg['谷歌 打得开'] === 0 && raw.px['在运行'] === 1); if (lost > 0.5 && P0[real] >= 0.02) P0[real] += lost * 0.6; else P0[sick ? unk : io] += lost; if (sick) { P0[unk] += P0[io]; P0[io] = 0; }
	R = { ...R, c: P0 }; off = new Set(H.acts.filter((a) => H.nos.some((k, i) => R.n[i] > 0 && KN_OFF[k] && KN_OFF[k](a, cut)))); last = knWorth(P0, o.can, off);
	let b = 0; R.c.forEach((q, i) => { if (q > R.c[b]) b = i; }); const c = R.c[b] >= 0.3 ? b : unk, top = last.acts[0], more = last.acts.slice(1).filter(([a, e]) => e > 2 && last.bad[a] < 0.02 && !/^(?:none|ai)$/.test(a)).slice(0, 1).map((x) => x[0]);
	let acts = [top[0]].concat(more); if (/^go_/.test(acts[0]) && R.c[c] >= 0.6) { const d = H.tab.cause[H.causes[c]][0].split(' ').find((a) => o.can(a) && !off.has(a) && !cut.has(a) && !/^(?:go_|modem|isp|cable|place|power|dev|none|ai)/.test(a)); if (d) acts = [d, acts[0]]; } // 能直接做的排在「打开某一页」前面
	return { cause: H.causes[c], p: Math.min(1, R.c[c]), used: [...(used[H.causes[c]] || [])], acts, steps, no: H.nos.filter((k, i) => R.n[i] > 0) };
}

/* ==== 页面 ==== */
/* ---- 下载、核对、换上 ---- */
// 浏览器里存两份（现在的、上一份）：按指纹存，http 打开的页面也能用。隐身窗口存不了就每次重新下
function knDb(f) {
	return new Promise((ok, no) => { let q; try { q = indexedDB.open('cmcp_ky', 1); } catch (e) { return no(e); } q.onupgradeneeded = () => q.result.createObjectStore('m'); q.onerror = () => no(q.error); q.onblocked = () => no(new Error('blocked')); q.onsuccess = () => { const d = q.result; let r; try { const t = d.transaction('m', 'readwrite'); r = f(t.objectStore('m')); t.oncomplete = () => { d.close(); ok(r && r.result); }; t.onerror = t.onabort = () => { d.close(); no(t.error); }; } catch (e) { d.close(); no(e); } }; });
}
async function knLoad() { // 打开 AI 对话时叫，不等它：没弄好以前照旧用自带的
	if (KN.p) return KN.p; KN.at = Date.now();
	KN.p = (async () => {
		if (typeof WebAssembly !== 'object' || typeof TextDecoder !== 'function') return; let c = await P('ky_model', {}, 20000).catch(() => null), l = c && c.l; if (l) store.set('rp_kym', JSON.stringify(l)); else try { l = JSON.parse(store.get('rp_kym') || '[]'); } catch (e) { l = []; } // 路由器连不上：照上次的
		for (const m of l) {
			try {
				let b = await knDb((s) => s.get(m.s)).catch(() => null);
				if (!b) { if (!c || !c.hub) continue; const r = await fetch(c.hub + '/dl/ky/' + m.s, { credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) continue; b = await r.arrayBuffer(); if (b.byteLength !== m.z || knSha(new Uint8Array(b)) !== m.s) continue; await knDb((s) => s.put(b, m.s)).catch(() => {}); }
				const N = await knOpen(b), t = performance.now(); // 每台设备换上去之前自己答一遍固定题：错一道、慢得没法用的都不换
				if (store.get('rp_kyok') !== m.s) { for (const q of N.H.qa) { if (knAnswer(N, q) !== q[q.length - 1]) throw new Error('qa'); await new Promise((ok) => setTimeout(ok)); } if (performance.now() - t > 20000) throw new Error('slow'); store.set('rp_kyok', m.s); }
				KN.net = N; KN.v = m.s; KG_NEW = knSmart; break;
			} catch (e) {}
		}
		const keep = l.map((x) => x.s); knDb((s) => { const q = s.getAllKeys(); q.onsuccess = () => q.result.forEach((k) => { if (!keep.includes(k)) s.delete(k); }); }).catch(() => {});
	})().catch(() => {});
	return KN.p;
}

/* ---- 查原因：25 样检查，真路由器上怎么读。回 [[哪一项, 值], …]，项的名字跟练的时候一样（内部仓库 kaguya-sim/look.cjs），不要改。
   W.s：给人看的结果，只写真读到的 ---- */
const KN_REG = [['香港', /香港|港|hong ?kong|(?:^|[^a-z])hkg?(?:[^a-z]|$)|🇭🇰/i], ['台湾', /台湾|台灣|台北|新北|彰化|taiwan|(?:^|[^a-z])twn?(?:[^a-z]|$)|🇹🇼/i], ['日本', /日本|东京|大阪|川日|埼玉|japan|tokyo|osaka|(?:^|[^a-z])jpn?(?:[^a-z]|$)|🇯🇵/i], ['新加坡', /新加坡|狮城|坡|singapore|(?:^|[^a-z])sgp?(?:[^a-z]|$)|🇸🇬/i], ['美国', /美国|美國|洛杉矶|圣何塞|西雅图|芝加哥|纽约|达拉斯|凤凰城|华盛顿|亚特兰大|迈阿密|丹佛|硅谷|united states|america|los angeles|(?:^|[^a-z])usa?(?:[^a-z]|$)|🇺🇸/i], ['韩国', /韩国|韓國|首尔|春川|korea|seoul|(?:^|[^a-z])kr(?:[^a-z]|$)|🇰🇷/i], ['英国', /英国|英國|伦敦|united kingdom|britain|london|(?:^|[^a-z])(?:uk|gb)(?:[^a-z]|$)|🇬🇧/i], ['德国', /德国|德國|法兰克福|germany|frankfurt|(?:^|[^a-z])de(?:[^a-z]|$)|🇩🇪/i]];
const knReg = (n) => (KN_REG.find((x) => x[1].test(n)) || ['其他'])[0], knSleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
// 打开一个网站：能不能、为什么。ChatGPT、Claude 会拦没有浏览器的访问（403），不算不让这个地区用
function knVisit(k, s) { const cf = /^(?:chatgpt|claude|openai|gemini)/.test(k), c = s.code || 0, ok = s.ok && c !== 451 && c !== 429 && (c !== 403 || cf); return [ok, ok ? s.ms || 1 : 0, ok ? '正常' : c === 403 || c === 451 ? '拒绝这个地区' : c === 429 ? '拒绝这个 IP' : c >= 500 ? '网站出错' : '没有回应']; }
const knOne = (W, k, n, s) => { if (!s) return null; const [ok, ms, why] = knVisit(k, s); W.s.push(ok ? { ok: 1, t: kySiteN(k), s: ms + ' 毫秒' } : { bad: 1, t: kySiteN(k), s: { 拒绝这个地区: '拒绝访问', '拒绝这个 IP': '拒绝访问', 网站出错: '网站异常' }[why] || '无法打开' }); return [[n + ' 打得开', +ok], [n + ' 毫秒', ms], [n + ' 回应', why]]; };
const knTwo = async (W, l) => { const o = await kyProbe(l.map((x) => x[0])), r = l.map(([k, n]) => knOne(W, k, n, o[k])); return r.every(Boolean) ? r.flat() : null; };
const knIdx = (m) => KY.devs.findIndex((d) => d.mac === m) + 1, knEv = (w, k, f) => (w.events || []).filter((e) => e.t > Date.now() / 1000 - 86400 && e.kind === k && f(e)).length;
const KN_DO = {
	dev: ['检查「#」的设置', async (W) => {
		const m = W.m, [, , bl, r, a] = await Promise.all([kyLoad(true), P('rl_get').then((x) => { DRL = x; }).catch(() => {}), P('black_state').catch(() => null), W.lk('dev', { mac: m, site: W.site }), P('dev_live', { mac: m }).catch(() => null)]), d = KY.devs.find((x) => x.mac === m); if (!d) return [['有这台', 0]]; let v = [0, 0]; if (!r) return null;
		if (a && a.src && d.online) { await knSleep(1500); const b = await P('dev_live', { mac: m }).catch(() => null); if (b && b.src && b.t > a.t) v = [(b.down - a.down) / (b.t - a.t) / 1e6, (b.up - a.up) / (b.t - a.t) / 1e6].map((x) => +Math.max(0, x).toFixed(1)); }
		const z = PZ.devs[m], on = z && z.on, L = (DRL.devs || {})[m] || {}, lim = Math.round((L.down || L.up || 0) / 1000), by = !!(bl && (bl.entries || []).some((e) => e.mac === m)), n = kyN(m);
		if (on) W.s.push({ bad: 1, t: n, s: z.until ? '暂停上网 ' + kyWhen(z.until) : '断网时段' }); if (!d.online) W.s.push({ bad: 1, t: n, s: '未连接路由器' }); else if (r.sig && r.sig < -74) W.s.push({ bad: 1, t: n, s: '信号弱 ' + r.sig + ' dBm' }); if (lim) W.s.push({ bad: 1, t: n, s: '限速 ' + rlSub(m) }); if (by) W.s.push({ bad: 1, t: n, s: '不走代理' }); if (d.online && !W.s.length) W.s.push({ ok: 1, t: n, s: r.via === 'wire' ? '已连接' : '已连接 ' + r.via.toUpperCase() });
		return [['在线', +d.online], ['连接方式', d.online ? r.via : '无'], ['信号', d.online && r.via !== 'wire' ? r.sig || -55 : 0], ['暂停', on ? (z.until ? '到时间恢复' : '定时断网') : '无'], ['限速 Mbps', lim], ['不走代理', +by], ['拦住的 App', r.oaf], ['IP', !d.online ? '正常' : { ok: '正常', none: '没有', static: '手动', conf: '冲突' }[r.ip]], ['连接数', d.online ? r.conns : 0], ['下载 MB/s', v[0]], ['上传 MB/s', v[1]], ['首次连上', r.isnew], ['跟旧设备是同一台', r.same], ['只连着一个地址', r.one]];
	}],
	wan: ['检查宽带', async (W) => { const r = await W.lk('wan'); if (!r) return null; W.s.push(r.up && r.net ? { ok: 1, t: '宽带', s: '已连接' } : { bad: 1, t: '宽带', s: r.up ? '无法访问外网' : '已断开' }); if (r.up && r.port && r.port < 1000) W.s.push({ bad: 1, t: '网口速率', s: r.port + ' Mbps' }); return [['方式', r.kind], ['已连接', r.up], ['连了几小时', r.h], ['光猫有回应', r.gw], ['外网通', r.net], ['拨号出错', r.err === 'auth' ? '账号或密码' : r.err === 'gw' ? '没有回应' : '无'], ['网口 Mbps', r.port || 1000], ['MTU', r.mtu]]; }],
	wd: ['检查断线记录', async (W) => { const w = await W.wd(), E = (k) => knEv(w, k, (e) => e.lvl === 'err'), t = (w.events || []).find((e) => e.kind === 'tunnel' && /^(?:ok|err)$/.test(e.lvl)), n = [E('wan'), E('net'), E('dns'), E('tunnel'), E('clash'), E('mem')], u = (w.events || []).filter((e) => e.kind === 'clash' && e.detail === '订阅更新').length > 3; ['宽带断开', '外网中断', 'DNS 异常', '远程访问断开', '代理插件停止', '内存耗尽'].forEach((x, i) => { if (n[i]) W.s.push({ bad: 1, t: '24 小时内' + x, s: n[i] + ' 次' }); }); return [['24 小时 宽带断', n[0]], ['24 小时 外网不通', n[1]], ['24 小时 DNS 失败', n[2]], ['24 小时 隧道断', n[3]], ['24 小时 插件停', n[4]], ['24 小时 内存耗尽', n[5]], ['24 小时 意外重启', knEv(w, 'boot', () => true)], ['24 小时 换节点', knEv(w, 'node', (e) => e.lvl !== 'err')], ['每天同一个时间重启插件', +u], ['隧道现在通', +(!t || t.lvl === 'ok')]]; }],
	px: ['检查代理插件', async (W) => { const [r, o, w] = await Promise.all([W.lk('px'), W.ov(), W.wd()]); if (!r) return null; if (!r.id) { W.s.push({ t: '代理插件', s: '未安装' }); return [['插件', '没有']]; } const cl = /^(?:openclash|nikki)$/.test(r.id), md = cl ? (o.clash || {}).mode || 'rule' : '不适用', n = knEv(w, 'clash', (e) => /已重启/.test(e.msg || '') || e.lvl === 'err'); W.s.push({ [r.run ? 'ok' : 'bad']: 1, t: W.px, s: r.busy ? '正在启动' : r.run ? (cl ? MODE[md] + '模式' : '运行中') : '未运行' }); return [['插件', r.id], ['在运行', r.run], ['模式', md], ['24 小时重启', n], ['运行了几分钟', Math.min(r.min, 1440)], ['正在启动', r.busy]]; }],
	cn: ['访问百度和淘宝', (W) => knTwo(W, [['baidu', '百度'], ['taobao', '淘宝']])], gg: ['访问谷歌和 YouTube', (W) => knTwo(W, [['google', '谷歌'], ['youtube', 'YouTube']])],
	site: ['访问「#」', async (W) => { const r = knOne(W, W.site, '这个网站', (await kyProbe([W.site]))[W.site]); return r && r.concat([['是国内网站', +/^(?:baidu|taobao|bili|wechat|douyin|jd|qq|weibo)$/.test(W.site)]]); }],
	node: ['测试当前节点', async (W) => {
		if (!W.pid) return [['节点', '没有']]; let n = '', l = [], N = []; if (W.cl) { await kyGroups(); const g = kyGrp(); if (!g) return [['节点', '没有']]; n = g.now; N = kyNodes().map((x) => x.name); l = (await Promise.all([0, 1, 2, 3].map(() => P('node_check', { node: n }, 20000).catch(() => null)))).map((x) => (x && x.ok ? x.delay : 0)); } else { const p = await W.pn(); N = p.map((x) => x.name); const c = p.find((x) => x.cur); if (!c) return [['节点', '没有']]; n = c.name; l = [((await P('px_delay', { id: W.pid, nodes: [c.id] }, 20000)).list || {})[c.id] || 0]; }
		const ok = l.filter(Boolean).sort((a, b) => a - b), ms = ok.length ? ok[Math.floor(ok.length / 2)] : 0, loss = Math.round((1 - ok.length / l.length) * 100); W.s.push(ms ? { [loss > 20 || ms > 400 ? 'bad' : 'ok']: 1, t: n, s: ms + ' 毫秒' + (loss ? ' 丢包 ' + loss + '%' : '') } : { bad: 1, t: n, s: '无法连接' }); W.reg = knReg(n); return [['节点', N.indexOf(n) + 1 || 1], ['地区', W.reg], ['通', +!!ms], ['毫秒', ms], ['丢包 %', ms ? loss : 100]];
	}],
	nodes: ['测试其他节点', async (W) => {
		if (!W.pid) return [['节点', '没有']]; let l; if (W.cl) { await kyGroups(); const g = kyGrp(); if (!g) return [['节点', '没有']]; await tool('test_delay', { name: g.name, timeout: 4000 }, 90000); await kyGroups(); l = kyNodes().map((n) => [n.name, n.delay > 0 ? n.delay : 0, n.name === kyGrp().now]); } else { const p = await W.pn(), r = (await P('px_delay', { id: W.pid }, 60000)).list || {}; l = p.map((n) => [n.name, r[n.id] || 0, n.cur]); }
		const c = l.find((x) => x[2]) || ['', 0], g = knReg(c[0]), up = l.filter((x) => x[1]).sort((a, b) => a[1] - b[1]); W.s.push({ [up.length ? 'ok' : 'bad']: 1, t: '可用节点', s: up.length + ' / ' + l.length }); return [['一共', l.length], ['通的', up.length], ['最快毫秒', up.length ? up[0][1] : 0], ['最快的地区', up.length ? knReg(up[0][0]) : '无'], ['同地区通的', up.filter((x) => knReg(x[0]) === g && x !== c).length], ['其他地区通的', up.filter((x) => knReg(x[0]) !== g).length]];
	}],
	sub: ['检查订阅', async (W) => {
		if (!W.pid) return [['订阅', '没有']]; const [r, i] = await Promise.all([W.lk('sub'), W.sub()]); if (!i || i.ok === false || !(i.expire || i.total)) return null; // 服务商没给流量和到期：看不出来，不猜
		const day = i.expire ? Math.ceil((i.expire * 1000 - Date.now()) / 86400e3) : 120, left = i.total ? Math.max(0, 1 - ((+i.upload || 0) + (+i.download || 0)) / i.total) : 0.5; if (i.expire) W.s.push({ [day > 0 ? 'ok' : 'bad']: 1, t: '订阅', s: day > 0 ? '剩余 ' + day + ' 天' : '已到期' }); if (i.total && left < 0.03) W.s.push({ bad: 1, t: '订阅流量', s: left ? '剩余 ' + B(left * i.total) : '已用完' }); if (r && r.fail) W.s.push({ bad: 1, t: '订阅更新', s: '连续失败 ' + r.fail + ' 次' });
		return [['剩几天', day], ['剩余 %', Math.round(left * 100)], ['连续更新失败', r ? r.fail : 0], ['上次更新几小时前', r && r.h != null ? r.h : 24]];
	}],
	live: ['检查当前网速', async (W) => { await P('live').catch(() => null); await knSleep(1500); const [l, sp] = await Promise.all([P('live').catch(() => null), W.sp()]), d = sp && sp.direct; if (!l || l.rx == null) return null; W.s.push({ t: '当前网速', s: l.rx >= (l.tx || 0) ? '↓ ' + kyMB(l.rx) : '↑ ' + kyMB(l.tx) }); const pc = (v, m) => Math.min(105, Math.round(v * 8 / 1e4 / m)), a = pc(l.rx, (d && d.down) || 200), b = pc(l.tx || 0, (d && (d.up || d.down / 10)) || 30); /* 没测过速的按 200 / 30 Mbps 估，只用来决定要不要接着查是谁 */ return [['下载占宽带 %', a], ['上传占宽带 %', b]]; }],
	who: ['查找占用网速的设备', async (W) => {
		// 路由器的连接统计两边都看得到（直连的、代理的），没开流量统计的再看 Clash 的
		const r = await W.lk('who'), fin = (a, b) => { if (a[1] > 0.05) { W.who = a[0]; W.s.push({ [a[1] > 3 ? 'bad' : 'x']: 1, t: kyN(a[0]), s: '↓ ' + a[1] + ' MB/s' }); } if (b[1] > 0.3) { W.whu = b[0]; W.s.push({ bad: 1, t: kyN(b[0]), s: '↑ ' + b[1] + ' MB/s' }); } return [['下载最多', a[1] > 0.05 ? knIdx(a[0]) : 0], ['它的下载 MB/s', a[1]], ['上传最多', b[1] > 0.02 ? knIdx(b[0]) : 0], ['它的上传 MB/s', b[1]]]; };
		if (r) return fin([r.dm, r.d], [r.um, r.u]); if (!W.cl) return null; const x = await P('connections'), t0 = Date.now(); await knSleep(2000); const y = await P('connections'), dt = (Date.now() - t0) / 1000, o = {}, m = {}; (x.connections || []).forEach((c) => { o[c.id] = c; }); (y.connections || []).forEach((c) => { const p = o[c.id] || { dl: c.dl, ul: c.ul }, z = (m[c.src] = m[c.src] || [0, 0]); z[0] += Math.max(0, c.dl - p.dl) / dt / 1e6; z[1] += Math.max(0, c.ul - p.ul) / dt / 1e6; });
		const f = (i) => { const k = Object.keys(m).sort((a, b) => m[b][i] - m[a][i])[0], d = k && KY.devs.find((z) => z.ip === k); return d ? [d.mac, +m[k][i].toFixed(1)] : ['', 0]; };
		return fin(f(0), f(1));
	}],
	conn: ['检查连接数', async (W) => { const r = await W.lk('conn'); if (!r) return null; if (r.mac) { W.mc = r.mac; W.s.push({ [r.top > 1200 ? 'bad' : 'x']: 1, t: kyN(r.mac), s: r.top + ' 个连接' }); } return [['一共', r.n], ['最多的设备', r.mac ? knIdx(r.mac) : 0], ['它有几个', r.top]]; }],
	sys: ['检查内存和 CPU', async (W) => { const [o, r] = await Promise.all([W.ov(), W.lk('sys')]), s = o.system || {}, a = Math.round((s.mem_avail || 0) / 1048576), c = Math.round(s.cpu || 0), t = Math.round(s.temp || 50); W.s.push({ [a < 20 ? 'bad' : 'ok']: 1, t: '内存', s: '剩余 ' + a + ' MB' }); if (c > 85) W.s.push({ bad: 1, t: 'CPU', s: c + '%' }); if (t > 88) W.s.push({ bad: 1, t: '温度', s: t + '°C' }); if (r && r.fl < 2) W.s.push({ bad: 1, t: '闪存', s: '剩余 ' + r.fl + ' MB' }); return [['内存剩 MB', a], ['内存一共 MB', Math.round((s.mem_total || 0) / 1048576)], ['CPU %', c], ['温度', t], ['开机几天', Math.round((s.uptime || 0) / 86400)], ['闪存剩 MB', r ? r.fl : 20]]; }],
	proc: ['检查占用内存的程序', async (W) => { const r = await W.lk('proc'); if (!r) return null; W.s.push({ t: { px: W.px || '代理插件', tun: '远程访问', etc: '其他软件' }[r.k], s: '占用内存 ' + r.mb + ' MB' }); return [['占内存最多', { px: '代理插件', tun: '远程访问', etc: '其他软件' }[r.k]], ['它占 MB', r.mb]]; }],
	dns: ['检查 DNS', async (W) => { const r = await W.lk('dns'); if (!r) return null; W.s.push({ [r.masq && r.up ? 'ok' : 'bad']: 1, t: 'DNS', s: r.masq && r.up ? '正常' : '无响应' }); return [['路由器的 DNS 有回应', r.masq], ['上游 DNS 有回应', r.up], ['查到的地址是新的', 1], ['家里用的是路由器的 DNS', r.by]]; }],
	speed: ['测试宽带网速', async (W) => { const sp = await W.sp(), d = sp && sp.direct, r = await P('speedtest', { kind: 'direct' }, 90000), p = (a, b) => Math.min(100, Math.round(93 * a / b)); if (!(r.down > 0)) return null; W.s.push({ [r.down < d.down * 0.6 ? 'bad' : 'ok']: 1, t: '宽带网速', s: '↓ ' + stNum(r.down) + ' Mbps 上次 ' + stNum(d.down) }); return [['下载达到办理的 %', p(r.down, d.down)], ['上传达到办理的 %', r.up && d.up ? p(r.up, d.up) : 93], ['上次测的 %', 93], ['现在几点', new Date().getHours()]]; }],
	wifi: ['检查 Wi-Fi 信道', async (W) => { const r = await W.lk('wifi'); if (!r) return null; [['2.4G', r.g2, r.b2], ['5G', r.g5, r.b5]].forEach(([n, on, b]) => { if (on && b != null) W.s.push({ [b > 65 ? 'bad' : 'ok']: 1, t: n + ' 信道占用', s: b + '%' }); else if (!on) W.s.push({ bad: 1, t: n + ' Wi-Fi', s: '已关闭' }); }); return [['2.4G 开着', r.g2], ['5G 开着', r.g5], ['2.4G 信道占用 %', r.b2 == null ? 30 : r.b2], ['5G 信道占用 %', r.b5 == null ? 12 : r.b5], ['24 小时雷达', r.dfs], ['加密', r.enc], ['两个频段同名', r.same], ['定时关闭中', r.off]]; }],
	lan: ['检查 IP 地址分配', async (W) => { const r = await W.lk('lan'); if (!r) return null; W.s.push({ [r.used > 95 || r.conf || r.same ? 'bad' : 'ok']: 1, t: 'IP 地址', s: r.conf ? '有冲突' : r.same ? '与光猫网段相同' : '已用 ' + r.used + '%' }); return [['地址用了 %', r.used], ['有其他设备在分配地址', 0], ['有地址冲突', r.conf], ['跟光猫同一个网段', r.same]]; }],
	fw: ['检查公网 IP', async (W) => { const r = await W.lk('fw'); if (!r) return null; W.s.push({ [r.pub ? 'ok' : 'bad']: 1, t: '公网 IP', s: r.pub ? '有' : '没有' }); return [['有公网 IP', r.pub], ['端口转发几条', r.pf], ['UPnP 开着', r.upnp]]; }],
	cfg: ['检查代理设置和分流', async (W) => {
		const [r, w] = await Promise.all([W.lk('cfg', { site: W.site }), W.wd()]); if (!r) return null; const e = (w.events || []).find((x) => x.kind === 'node' && x.lvl !== 'err'), a = e ? Math.round((Date.now() / 1000 - e.t) / 60) : 99, mi = a < 10 ? Math.max(1, a) : r.min; let old = 0; if (mi && W.cl && W.site) { const c = await P('connections', { filter: W.site }).catch(() => null); old = +((c && c.connections) || []).some((x) => Date.parse(x.start) < Date.now() - mi * 60e3); }
		if (r.byp) W.s.push({ t: '绕过大陆', s: '已开启' }); if (r.to) W.s.push({ [r.to === 'node' && !r.ok ? 'bad' : 'ok']: 1, t: kySiteN(W.site) + ' 的分流', s: r.to === 'direct' ? '直连' : r.ok ? '指定节点' : '线路无法连接' }); if (r.nss) W.s.push({ t: '硬件加速', s: '已开启' }); return [['绕过大陆', r.byp], ['UDP 走代理', r.udp], ['分流里这个网站', { '': '没设', direct: '直连', node: '指定节点' }[r.to]], ['指定的节点通', r.ok], ['这个网站是大陆地址', +/^(?:baidu|taobao|bili|wechat|douyin|jd|qq|weibo)$/.test(W.site || '')], ['几分钟前换过线路', mi], ['这个网站还有旧连接', old], ['硬件加速', r.nss]];
	}],
	log: ['检查系统日志', async (W) => { const r = await W.lk('log'), L = KN.net.H.obs.log; if (!r) return null; const k = Object.keys(r).filter((x) => L[x]).sort((a, b) => r[b] - r[a]).slice(0, 6); k.slice(0, 2).forEach((x) => W.s.push({ bad: 1, t: L[x], s: r[x] + ' 次' })); return k.length ? k.map((x) => [L[x], r[x]]) : [['报错', 0]]; }],
	guest: ['检查访客 Wi-Fi', async (W) => { const r = await W.lk('guest'); if (!r) return null; W.s.push({ t: '访客 Wi-Fi', s: r.on ? '已开启' : '已关闭' }); if (r.on && r.lim) W.s.push({ t: '限速', s: r.lim / 1000 + ' Mbps' }); return [['开着', r.on], ['几小时前关的', r.ago], ['限速 Mbps', Math.round(r.lim / 1000)], ['走代理', r.px], ['连着几台', r.n]]; }],
	pkg: ['检查最近安装的软件', async (W) => { const r = await W.lk('pkg'); if (!r) return null; if (r.n) W.s.push({ t: '24 小时内安装', s: r.n + ' 次' }); return [['24 小时内装了几个', r.n], ['几小时前', r.h]]; }],
	tun: ['检查远程访问线路', async (W) => { const r = await P('tun_route').catch(() => null); if (!r) return null; const g = knReg((r.edges || [])[0] || ''), ms = Math.round((r.via === 'proxy' ? r.p : r.d) || 0); if (!ms) return null; W.s.push({ [ms > 300 ? 'bad' : 'ok']: 1, t: '远程访问', s: ((r.edges || [])[0] || '') + ' ' + ms + ' 毫秒' }); return [['开着', +!!r.on], ['走', r.via === 'proxy' ? '代理' : '直连'], ['连到', g], ['毫秒', ms]]; }],
};
// 原因的写法：用户 12/26 看过表定的，要改先问他。D 这台设备、T 占用最多的那台、X 代理插件的名字
const KN_WHY = { wan_down: '宽带已断开', wan_auth: '宽带账号或密码错误', wan_gw: '光猫或上级路由器无响应', wan_isp: '宽带已连接 但无法访问外网', wan_flap: '宽带频繁断开', wan_slow: '宽带速度低于办理的速度', wan_100: '网口速率只有 100 Mbps', wan_peak: '晚高峰运营商拥堵', wan_nopub: '没有公网 IP', wan_mtu: 'MTU 过大', mem_low: '内存不足', oom: '内存耗尽 程序被系统结束', conns: 'T的连接数过多', cpu: 'CPU 占用过高', hot: '路由器温度过高', crash: '路由器意外重启', flash: '闪存已满', bw: 'T正在占用下载带宽', up: 'T正在占用上传带宽', px_none: '未安装代理插件', px_off: 'X 未运行', px_crash: 'X 反复停止', px_busy: 'X 正在启动', px_direct: '当前为直连模式', px_global: '当前为全局模式', node_dead: '当前节点无法连接', node_slow: '当前节点延迟高', node_loss: '当前节点丢包', node_all: '所有节点均无法连接', sub_exp: '订阅已到期', sub_used: '订阅流量已用完', sub_fail: '订阅更新失败', region: '网站不支持当前节点的地区', ipblock: '网站限制了当前节点的 IP', sitedown: '网站服务异常', split: '分流选择的线路无法连接', cnbyp: '受绕过大陆影响 未走代理', oldconn: '旧连接仍在使用原来的线路', udp: '游戏的 UDP 流量未走代理', dns_dead: '路由器的 DNS 无响应', dns_up: '上游 DNS 无响应', dns_old: 'DNS 缓存已过期', dns_else: 'DNS 由其他设备处理', d_pause: 'D已暂停上网', d_plan: 'D当前在断网时段', d_limit: 'D已限速', d_byp: 'D已设为不走代理', d_off: 'D未连接路由器', d_weak: 'D的 Wi-Fi 信号弱', d_24: 'D连接的是 2.4G', d_oaf: '应用过滤禁用了这个 App', d_ip: 'D未获取到 IP', d_vpn: 'D自己开启了 VPN', d_self: '路由器正常 问题在这台设备', d_mac: '同一台手机更换了 MAC 地址', d_new: '有陌生设备连接', w_off: 'Wi-Fi 已关闭', w_chan: 'Wi-Fi 信道拥挤', w_dfs: '5G 为避让雷达更换了信道', w_enc: '设备不支持当前的加密方式', w_iot: '设备仅支持 2.4G', l_pool: 'IP 地址已用完', l_two: '有其他设备在分配 IP 地址', l_conf: 'IP 地址冲突', l_same: '与光猫网段相同', g_off: '访客 Wi-Fi 已到时间关闭', g_lim: '访客 Wi-Fi 已限速', g_px: '访客 Wi-Fi 未走代理', nss: '硬件加速已开启 直连流量无法限速', newpkg: '最近安装的软件引起', tun: '远程访问线路绕路', tunoff: '远程访问曾断开 已恢复', px_upd: '每天更新订阅时插件会重启', side: '旁路由没有 WAN 口 断线记录为误报', ok: '未发现问题', unk: '无法确定原因' };
const KN_YOU = { modem: '检查光猫', isp: '联系运营商', cable: '更换网线', place: '改善路由器散热', power: '检查电源', devwifi: '靠近路由器或重新连接 Wi-Fi', devself: '检查设备的网络设置', none: '无需处理' }, KN_PG = { go_plan: 'dev', go_wan: 'wan', go_lan: 'lanset', go_wifi: 'wifi', go_sched: 'auto', go_split: 'split', go_subs: 'subs', go_px: 'set', go_node: 'proxy', go_store: 'store', go_apps: 'apps', go_proc: 'proc', go_oaf: 'oaf', go_feat: 'auto' };
// 查原因和自动检查（42-kmem.js）共用：W 查过的先存着；can 哪些做法能提；has 哪些检查能做
async function knPre(m, site) {
	const px = pxAct(), pid = px && px.id, cl = !!px && px.kind === 'clash', c = {}, once = (k, f) => (c[k] = c[k] || f());
	const W = { m, site, px: px && px.name, pid, cl, s: [], lk: (k, x) => once('l' + k, () => P('ky_look', { k, ...x }, 40000).then((r) => r.r)), ov: () => once('ov', () => P('overview')), wd: () => once('wd', () => P('wd', { limit: 300 })), sp: () => once('sp', () => P('speed_last').catch(() => null)),
		pn: () => once('pn', () => P('px_nodes', { id: pid }, 20000).then((r) => (r.list || []).map((n) => ({ id: n.id, name: n.name, cur: n.id === r.cur })))),
		sub: () => once('sub', async () => { if (pxOC()) { const st = await state(), f = (st.files || []).find((x) => x.active), l = (st.subs || []).filter((x) => x.enabled !== '0'), s = (f && l.find((x) => x.name === f.sub)) || l[0]; return s ? P('sub_info', { sid: s.sid }, 30000).catch(() => null) : null; } const l = (await P('subx_list').catch(() => ({}))).subs || []; return l[0] ? P('subx_info', { id: l[0].id }, 30000).catch(() => null) : null; }) };
	const o = await W.ov().catch(() => ({})), run = cl ? !!(o.clash && o.clash.running) : !!(px && px.running), sp0 = await W.sp(), nd = kyCan('tonode');
	// 做不了的在她挑之前就拿掉：没这个权限、没装插件、这种插件没有的
	const IM = { rule: 'mode' }, can = (x) => { if (KN_PG[x]) return canPage(KN_PG[x]) && (!/^go_(?:split|subs|px|node)$/.test(x) || !!px); if (/^(?:best|tonode|conns|rule)$/.test(x) && !(cl && run)) return false; if (x === 'dns' && pid !== 'openclash') return false; if (/^(?:pxre|pxon|sub)$/.test(x) && !px) return false; if (x === 'pxon' && run) return false; return kyCan(IM[x] || x); };
	const has = (k) => !!KN_DO[k] && !(/^nodes?$/.test(k) && (!nd || (px && !run))) && !(k === 'speed' && !(kyCan('speed') && sp0 && sp0.direct && sp0.direct.down > 0)) && !(k === 'dev' && !KY.devs.length);
	return { W, IM, can, has };
}
const knNm = (k, W, m, top) => KN_WHY[k].replace(/^D/, m ? '「' + kyN(m) + '」' : '设备').replace(/^T/, top ? '「' + kyN(top) + '」' : '一台设备').replace(/^X/, W.px || '代理插件');
async function knWhy(b, a) {
	const m = (a.dev || [])[0], log = [];
	// 说「有台设备」又没说是哪台：先问清楚，不然看不了它
	if (!m && KY.said && Date.now() - KY.saidt < 60000 && /(?:有|某|其中)(?:一)?(?:台|个|部)(?:设备|手机|电脑|平板|机器)|只有(?:一|1)台|一台机器/.test(KY.said)) { const q = { i: 'devinfo', ask: 'dev' }; if (!(await kyNeed(b, q))) return null; return knWhy(b, { ...a, dev: q.dev }); }
	const { W, IM, can, has } = await knPre(m, a.site);
	const said = KY.said && Date.now() - KY.saidt < 60000 ? KY.said : KG_I[a.i].x[0], x = kyCtx();
	const r = await knThink({ q: said, m: kgMask(kgNorm(said), x).slice(1, -1).trim(), dev: m, di: m ? knIdx(m) : 0, site: a.site, sub: !axOwn(), can, has, seed: a.seed, look: async (k) => {
		koStep(a, said, k); if (KY.stop) throw new Error('停下了'); const t = KN_DO[k][0].replace('#', k === 'dev' ? kyN(m) : a.site ? kySiteN(a.site) : ''), n = W.s.length; let v = null, el; try { v = await kyDo(b, t, (e) => { el = e; return KN_DO[k][1](W); }, 1); } catch (e) { if (KY.stop) throw e; } if (!v && el) kyOff(el); /* 没读到的不留勾 */ W.s.slice(n).forEach((z) => { z.k = k; log.push(z.t + '：' + z.s); }); return v;
	} });
	store.del(KO_H); KY.note = log; const top = r.cause === 'up' ? W.whu || W.who : r.cause === 'conns' ? W.mc : W.who, nm = (k) => knNm(k, W, m, top), pc = Math.min(99, Math.round(r.p * 100)) + '%', low = r.p < 0.5 || r.cause === 'unk', mac = /^(?:conns|bw|up)$/.test(r.cause) ? top : m;
	// 做法 → [字, 按钮]。会改东西的都要点了才做，会断网的点了还要再确认（KY_DO 里照旧问）
	const act = (k) => { if (KN_YOU[k]) return [KN_YOU[k === 'place' && r.cause !== 'hot' ? 'devwifi' : k]]; if (k === 'ai') return ['交给 AI', kyAi() ? ['交给 AI', () => kyAsAi(said)] : axOwn() ? ['接入 AI', () => aiLink()] : null]; if (k === 'go_plan' && m) return ['上网计划', ['打开上网计划', () => planSheet(kyDev(m))]]; if (KN_PG[k]) { const z = kyPage(KN_PG[k]); return z && [z[0], z]; }
		const i = IM[k] || k, I = KG_I[i], need = I.need === 'dev', t = { tonode: '更换地区', rule: '切换到规则模式', conns: '断开旧连接', pxre: '重启 ' + W.px, pxon: '启动 ' + W.px }[k] || I.n; return [t, [t, () => kyRun([{ i, ...(need ? (mac ? { dev: [mac] } : { ask: 'dev' }) : {}), ...(k === 'rule' ? { mode: 'rule' } : {}) }])]]; };
	const none = KN.net.H.tab.cause[r.cause].some((z, i) => i < 2 && z.split(' ').includes('none')), A = (r.cause === 'unk' ? ['ai'] : r.acts.map((z) => (z === 'none' && !none ? 'ai' : z))).map(act).filter(Boolean), ev = W.s.filter((z, i, l) => l.findIndex((y) => y.t === z.t && y.s === z.s) === i), core = /^(?:wan|px|cn|gg|site|node|dev)$/, hit = ev.filter((z) => r.used.includes(z.k)), see = hit.sort((x, y) => (y.bad ? 1 : 0) - (x.bad ? 1 : 0)).slice(0, 3).concat(ev.filter((z) => !hit.includes(z) && core.test(z.k) && (r.used.length ? z.bad : true)).slice(0, r.used.length ? 1 : 4)).sort((x, y) => (y.bad ? 1 : 0) - (x.bad ? 1 : 0)); // 只写跟这个原因有关的
	kyTx(b, low ? '无法确定原因' : nm(r.cause)); if (low && r.cause !== 'unk') kyTx(b, '最可能是「' + nm(r.cause).replace(/[「」]/g, '') + '」');
	if (r.cause === 'ok' && a.i === 'slow' && kyCan('speed') && !r.steps.includes('speed')) A.splice(0, A.length, ['无需处理'], ['', ['测试网速', () => kyRun([{ i: 'speed' }])]]);
	kyCard(b, [/^(?:unk|ok)$/.test(r.cause) ? null : { t: '可能性', s: pc }, ...see, A.length ? { t: '建议', s: A[0][0] } : null], A.map((z, i) => z[1] && [z[1][0], z[1][1], i === 0]));
	return r;
}
