/* ---------------- 7.1.1 第 35 项 离线操作（用户 12/26 看过方案和字同意，docs/1226-三项方案.md）----------------
 * 路由器离线时对かぐや说的事，恢复后由路由器执行（src/mcp/60-kyoff.uc），手机不执行，所以不会做两次
 *   每件事写成「哪一项 k、改成什么 v、说的时候是什么 was」。能做的只有：暂停和恢复上网、限速、不走代理、切换节点和模式、重命名、指示灯
 *   两条路：用这台手机的登录钥匙封好存到官网（官网打不开、造不出来）；面板还开着就等路由器回来直接交给它。编号一样，路由器只做一次
 *   时间按路由器的钟算：连着的时候记下差多少，跟官网的钟再对一遍，差得多取早的那个（早了只会早点作废） */
const KO_K = 'rp_off', KO_L = 'rp_offl', KO_H = 'rp_half', KO = { s: null, l: [], del: [], dn: 0, r: null, rd: false, u: null, tm: 0, busy: false, last: [], cards: [], out: [] };
const KO_I = { pause: 'p', resume: 'p', limit: 'l', unlimit: 'l', bypass: 'b', unbypass: 'b', rename: 'n', tonode: 'g', mode: 'm', ledon: 'd', ledoff: 'd' };
const koNow = () => Math.floor((Date.now() + ((KO.s && KO.s.skew) || 0)) / 1000), koHm = (t) => { const d = new Date(t * 1000 - ((KO.s && KO.s.skew) || 0)); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); };
const koOffErr = (e) => e instanceof OfflineError && /^(?:离线|隧道断开|无响应|手机未联网)$/.test(e.short || ''); // 超时的不算：路由器可能已经收到了，正在做

/* ---- 封条：只有这台手机和路由器有的那把登录钥匙算出来的。格式跟对话记录一样（cmcp-bkcrypt chopen） ---- */
const koU8 = (s) => new TextEncoder().encode(s), koHex = (h) => Uint8Array.from(h.match(/../g), (x) => parseInt(x, 16)), koCat = (...l) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; l.forEach((x) => { o.set(x, i); i += x.length; }); return o; };
const koRnd = (n) => { const a = new Uint8Array(n * 2), o = []; while (o.length < n) { crypto.getRandomValues(a); for (const x of a) if (x < 252 && o.length < n) o.push('abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]); } return o.join(''); };
function koMac(k, m) { const p = new Uint8Array(64); p.set(k); return knSha(koCat(p.map((x) => x ^ 0x5c), koHex(knSha(koCat(p.map((x) => x ^ 0x36), m))))); }
function koCha(key, nonce, data) { // ChaCha20（RFC 8439），计数从 0 开始
	const K = new DataView(key.buffer, key.byteOffset), N = new DataView(nonce.buffer, nonce.byteOffset), S = new Uint32Array(16), out = new Uint8Array(data.length), R = (x, n) => (x << n) | (x >>> (32 - n));
	S.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]); for (let i = 0; i < 8; i++) S[4 + i] = K.getUint32(i * 4, true); for (let i = 0; i < 3; i++) S[13 + i] = N.getUint32(i * 4, true);
	for (let o = 0; o < data.length; o += 64) {
		const x = new Uint32Array(S), Q = (a, b, c, d) => { x[a] += x[b]; x[d] = R(x[d] ^ x[a], 16); x[c] += x[d]; x[b] = R(x[b] ^ x[c], 12); x[a] += x[b]; x[d] = R(x[d] ^ x[a], 8); x[c] += x[d]; x[b] = R(x[b] ^ x[c], 7); };
		for (let i = 0; i < 10; i++) { Q(0, 4, 8, 12); Q(1, 5, 9, 13); Q(2, 6, 10, 14); Q(3, 7, 11, 15); Q(0, 5, 10, 15); Q(1, 6, 11, 12); Q(2, 7, 8, 13); Q(3, 4, 9, 14); }
		const b = new DataView(new ArrayBuffer(64)); for (let i = 0; i < 16; i++) b.setUint32(i * 4, x[i] + S[i], true); for (let i = 0; i < 64 && o + i < data.length; i++) out[o + i] = data[o + i] ^ b.getUint8(i); S[12]++;
	}
	return out;
}
function koSeal(x, cred, uid) {
	const m = koHex(knSha(koU8('cmcp-off|' + cred))), n = crypto.getRandomValues(new Uint8Array(12)), h = [...n].map((y) => y.toString(16).padStart(2, '0')).join('');
	const c = koCha(koHex(koMac(m, koU8('cmcp-chat-enc|' + uid))), n, koU8(JSON.stringify({ ...x, off: 1, dev: cred.slice(0, 8), uid }))), t = koMac(koHex(koMac(m, koU8('cmcp-chat-mac|' + uid))), koCat(koU8('CMCPCH1 ' + h + '\n'), c));
	return btoa(String.fromCharCode(...koCat(koU8('CMCPCH1 ' + h + ' ' + t + '\n'), c)));
}

/* ---- 连着的时候留一份：设备、节点、每一项现在是什么。开了面板锁的不留 ---- */
const koWho = () => lyWho() + '|' + String(store.get('rp_dev') || '').slice(0, 8);
function koSave() { if (!tkKeep()) { store.del(KO_K); store.del(KO_L); return; } if (KO.s) store.set(KO_K, JSON.stringify({ ...KO.s, u: KO.u })); const x = koPeer(), l = KO.l.concat(x.l), del = KO.del.concat(x.del).slice(-20); if (l.length || del.length) store.set(KO_L, JSON.stringify({ u: KO.u, l, del })); else store.del(KO_L); }
const koRead = (k) => { try { const x = JSON.parse(store.get(k) || 'null'); return x && x.u === KO.u ? x : null; } catch (e) { return null; } };
function koPeer() { // 两个页面同时开着：另一个页面说的留着不盖掉，另一个页面取消了的这边也不再交
	const x = koRead(KO_L) || {}, del = (x.del || []).filter((i) => !KO.del.includes(i) && !KO.out.includes(i)); if (del.length) KO.l = KO.l.filter((y) => !del.includes(y.id));
	return { del, l: (x.l || []).filter((y) => koNow() - y.at < 86400 && !KO.out.includes(y.id) && !KO.l.some((z) => z.id === y.id)) };
}
function koWipe() { clearTimeout(KO.tm); clearTimeout(KO.st); Object.assign(KO, { s: null, l: [], del: [], dn: 0, r: null, rd: false, u: null, last: [], cards: [], out: [] }); [KO_K, KO_L, KO_H, 'rp_offs'].forEach((k) => store.del(k)); } // 退出登录、换了账号：设备名、说过的事都清掉
function koInit() { // 换了账号、这台手机重新登录过：以前存的作废
	const u = koWho(); if (!token || !store.get('rp_role') || KO.u === u) return; Object.assign(KO, { u, s: null, l: [], del: [], r: null, rd: true, last: [], cards: [], out: [] });
	if (tkKeep()) { KO.s = koRead(KO_K); const x = koRead(KO_L); if (x) { KO.l = (x.l || []).filter((y) => koNow() - y.at < 86400); KO.del = x.del || []; } } else store.del(KO_L); const t = Math.max(0, ...KO.l.map((x) => x.at)); KO.last = KO.l.filter((x) => x.at === t).map((x) => x.id); koSave(); // 刷新以后说「取消」还认得最近那次说的
}
async function koSnap() {
	koInit(); if (!token || !KO.rd || KO.snap) return; KO.snap = true; const u = KO.u;
	try {
		const t0 = Date.now(), r = await P('off_state'); if (u !== KO.u || !r || !r.st) return; const o = KO.s || {}, n = { t: Date.now(), skew: Math.round(r.now * 1000 + 500 - (t0 + Date.now()) / 2), on: r.on, st: r.st, black: !!r.black, uid: r.uid || null, sig: r.sig || null, devs: o.devs || [], dt: o.dt || 0, g: o.g || null };
		if (Math.abs(n.skew) < 3000) n.skew = 0; // 几秒的差是路上花的时间
		if (!KY.devs.length && Date.now() - n.dt > 864e5) await P('devices').then((d) => { n.dl = (d.devices || []).filter((x) => x.mac); }).catch(() => {}); const l = KY.devs.length ? KY.devs : n.dl; delete n.dl;
		if (l && l.length) { n.dt = Date.now(); n.devs = l.slice(0, 80).map((d) => ({ mac: d.mac, name: d.name, ip: d.ip, icon: d.icon, orig: d.orig, renamed: d.renamed, online: d.online })); }
		const g = KY.groups.length ? kyGrp() : null; if (g) n.g = { name: g.name, now: g.now, nodes: g.nodes.filter((x) => !x.group).slice(0, 300).map((x) => x.name) }; if (u !== KO.u) return; KO.s = n; KO.dn = 0; koSave(); koGot();
	} catch (e) { if (koOffErr(e)) KO.dn = Date.now(); } finally { KO.snap = false; }
}
const koSnapSoon = () => { clearTimeout(KO.st); KO.st = setTimeout(koSnap, 2500); };
function koFill() { // 打开时就离线的：设备、节点用上次的，听得懂是哪台
	koInit(); const s = KO.s; if (!s) return; if (!KY.devs.length && s.devs.length) KY.devs = s.devs.map((d) => ({ ...d })); if (!KY.groups.length && s.g) KY.groups = [{ name: s.g.name, type: 'Selector', now: s.g.now, nodes: s.g.nodes.map((n) => ({ name: n, delay: 0 })) }];
}

/* ---- 现在是不是离线。平时不多问一次：页面上写着在线、刚才也没连不上过，就当在线 ---- */
async function koDown() {
	if (!KO.dn && isOnline()) return false;
	try { await P('whoami', {}, 6000); if (KO.dn) { KO.dn = 0; koBack(); } return false; } catch (e) { if (!(e instanceof OfflineError)) return false; if (e.short === '本地版' || svcExpired()) return false; KO.dn = Date.now(); koInit(); koFill(); koTick(); return true; }
}
const koOn = () => KO.rd && !kmOff('off') && !!store.get('rp_dev') && (!KO.s || KO.s.on !== false);
const koVal = (k) => { const p = KO.l.filter((x) => x.k === k && !x.done).pop(); if (p) return p.v; if (!KO.s) return null; if (k[0] === 'g') return KO.s.g && 'g:' + KO.s.g.name === k ? KO.s.g.now : null; const v = KO.s.st[k]; if (v != null) return v; return { p: 0, l: '0,0', b: 0, n: '' }[k[0]] != null && k[1] === ':' ? { p: 0, l: '0,0', b: 0, n: '' }[k[0]] : null; };
// 听懂的那件 → 几条；不能离线做的回 null
function koMap(a) {
	const t = KO_I[a.i], dev = (v) => (a.dev || []).map((m) => { const k = t + ':' + m; return { k, v: typeof v === 'function' ? v(k) : v, nm: kyN(m) }; }); if (!t) return null; let l = null;
	if (a.i === 'pause') { const u = kyUntil(a.t), v = pzFar(u) ? u : u + Math.round(((KO.s && KO.s.skew) || 0) / 1000); l = dev(v); } else if (a.i === 'resume') l = dev(0);
	else if (a.i === 'limit') { const r = kyRate(a.rate); l = dev((k) => { const o = String(koVal(k) || '0,0').split(','); return (r.down != null ? r.down : +o[0]) + ',' + (r.up != null ? r.up : +o[1]); }); } else if (a.i === 'unlimit') l = dev('0,0');
	else if (a.i === 'bypass') { if (KO.s && !KO.s.black) return null; l = dev(1); } else if (a.i === 'unbypass') l = dev(0); else if (a.i === 'rename') l = dev(String(a.name).trim());
	else if (a.i === 'tonode') { const g = kyGrp(); if (!g || !a.node) return null; l = [{ k: 'g:' + g.name, v: a.node, nm: '' }]; } else if (a.i === 'mode') l = [{ k: 'm', v: a.mode, nm: '' }]; else l = [{ k: 'd', v: a.i === 'ledon' ? 1 : 0, nm: '' }];
	return l.length ? l : null;
}
const koTxt = (x) => { const n = '「' + (x.nm || '设备') + '」', v = x.v; switch (x.k[0]) { case 'p': return !v ? '恢复' + n + '上网' : '暂停' + n + '上网' + (pzFar(v) ? '' : ' 到 ' + koHm(v)); case 'l': return (v === '0,0' ? '取消限速' : '限速') + n; case 'b': return n + (v ? '不走代理' : '恢复走代理'); case 'n': return '重命名' + n + ' ' + v; case 'g': return '切换到 ' + v; case 'm': return '切换到' + MODE[v] + '模式'; default: return v ? '开启指示灯' : '关闭指示灯'; } };

// 开了面板锁的：官网那份只凭钥匙，没输过锁，路由器不会自动做，要解锁面板点「执行」（用户 12/27 15:4x 选的）
const koWhen = (x) => (pcLock() ? '恢复后需确认' : koHm(x.at + 1800) + ' 前自动执行');
/* ---- 说了一件（kyRun 里，路由器离线时走这里） ---- */
async function koSay(b, a) {
	const m = koOn() ? koMap(a) : null; if (!m) { kyTx(b, '路由器离线 请在恢复后操作'); return true; }
	if (a.i === 'rename' && koU8(m[0].v).length > 60) { kyTx(b, '名字过长 最多 20 个字'); return true; }
	if (!(await kmHold(b, a))) return false; // 上次撤销过的先问，跟在线时一样
	if (KO.l.filter((x) => !x.done).length + m.length > 10) { kyTx(b, '最多同时保存 10 项'); return true; }
	// 平时要先确认的照样先确认，字跟平时一样
	if (a.i === 'pause' && KY.cfg.me && a.dev.includes(KY.cfg.me) && !(await kyOk(b, '暂停正在使用的这台手机', '面板无法打开 可改用手机流量打开', '暂停'))) return false;
	if (a.i === 'pause' && a.dev.length > 3 && !(await kyOk(b, '暂停 ' + a.dev.length + ' 台设备上网', kyNs(a.dev), '暂停'))) return false;
	if (a.i === 'bypass' && !(await kyOk(b, kyNs(a.dev) + ' 不走代理', '国内网站和 App 正常 谷歌、YouTube 等无法打开', '不走代理'))) return false;
	if (a.i === 'mode' && a.mode !== 'rule' && !(await kyOk(b, '切换到' + MODE[a.mode] + '模式', a.mode === 'global' ? '国内网站也走代理 可能变慢' : '所有流量不走代理 海外网站无法打开', '切换'))) return false;
	const at = Math.max(koNow(), ...KO.l.map((x) => x.at + 1)), l = m.map((x) => ({ ...x, id: koRnd(16), cut: koRnd(32), at, was: koVal(x.k), cl: 0 })); KO.l.push(...l); KO.last = l.map((x) => x.id); koSave();
	await kyDo(b, '正在保存', () => koPut(l)).catch(() => {}); const card = { b, ids: l.map((x) => x.id) }; KO.cards.push(card); koCard(card); koTick(); kmDraw(); return true;
}
function koCard(c) { // 一张卡：几件事、存到哪了、取消
	const l = KO.l.filter((x) => c.ids.includes(x.id) && !x.done); if (!l.length) return; const cl = l.every((x) => x.cl), rows = [{ t: '路由器离线 恢复后执行' }, ...l.map((x) => ({ t: koTxt(x) })), cl ? { t: '已保存到云端', sub: koWhen(l[0]) } : { t: '需保持面板打开' }], e = kyCardEl(rows, [['取消', () => koCut(l.map((x) => x.id)).catch(() => toast('取消失败 请联网后重试', true))]], 'kyoff');
	if (c.el && c.el.isConnected) { const o = c.el; axGrowBox(o, () => { o.innerHTML = e.innerHTML; }); c.cl = cl; } else { c.el = kyAdd(c.b, e); c.cl = cl; }
}
const koEnd = (c, t) => { if (c.el && c.el.isConnected) axGrowBox(c.el, () => { c.el.classList.add('off'); const g = c.el.querySelector('.kybs'), r = c.el.querySelectorAll('.kyl'); if (g) g.remove(); if (r.length) { const x = r[r.length - 1]; x.innerHTML = `<div class="kyt"><b class="ell">${esc(t)}</b></div>`; } }); KO.cards = KO.cards.filter((x) => x !== c); };

/* ---- 存到官网、取消 ---- */
const koCloud = () => !!(isHosted() && !LAN_HOME && KO.s && KO.s.uid && KO.s.sig && /^[a-z0-9]{8}\.[a-z0-9]{32}$/.test(store.get('rp_dev') || ''));
async function koPost(x) {
	const c = new AbortController(), t = setTimeout(() => c.abort(), 10000);
	try { const r = await fetch(cloudURL('off'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: cloudKey(), uid: KO.s.uid, sig: KO.s.sig, ...x }), cache: 'no-store', signal: c.signal }), j = await r.json().catch(() => null); if (!r.ok && r.status !== 409) throw new Error('云端 ' + r.status); return j || {}; } finally { clearTimeout(t); }
}
async function koPut(l) {
	if (!koCloud()) return; const t = await koPost({ op: 'now' }), d = Math.floor(t.now / 1000) - koNow();
	for (const x of l) {
		if (x.cl || x.done || koNow() - x.at > 1800) continue; if (d < -120) { x.v = x.k[0] === 'p' && x.v && !pzFar(x.v) ? x.v + d : x.v; x.at += d; } // 这台手机的钟比官网快：按官网的
		const cred = store.get('rp_dev'), r = await koPost({ op: 'put', id: x.id, dev: cred.slice(0, 8), cut: x.cut, d: koSeal({ id: x.id, at: x.at, k: x.k, v: x.v, was: x.was, nm: x.nm }, cred, KO.s.uid) }); if (r.ok || r.error === '编号重复') x.cl = 1; else throw new Error(r.error || '');
	}
	koSave();
}
async function koCut(ids) { // 官网那份删掉；路由器已经拿走了的，要它答应了才算取消。回已经做完了、取消不了的编号；有没取消成的就抛错，取消了的那几件照样算
	const l = KO.l.filter((x) => ids.includes(x.id) && !x.done), y = [], far = []; let no = [], bad = null;
	try {
		for (const x of l) { let n = 0; if (x.cl) { const r = await koPost({ op: 'cut', id: x.id, cut: x.cut }); if (!r.ok) throw new Error(''); n = r.n; } (x.sent || (x.cl && !n) ? far : y).push(x.id); }
		if (far.length) { no = (await P('off_put', { del: far }, 20000)).late || []; y.push(...far.filter((i) => !no.includes(i))); }
	} catch (e) { bad = e; }
	KO.del = KO.del.concat(y).slice(-20); KO.out = KO.out.concat(y).slice(-60); KO.l = KO.l.filter((x) => !y.includes(x.id)); koSave();
	KO.cards.slice().forEach((c) => { const n = c.ids.length; c.ids = c.ids.filter((i) => !y.includes(i)); if (!c.ids.length) koEnd(c, '已取消'); else if (c.ids.length < n) koCard(c); });
	kmDraw(); if (bad) throw bad; if (no.length) await koList().catch(() => {}); return no; // 做完了的照实写，带「撤销」
}
async function koStop(b) { // 说「取消」「撤回」
	const l = KO.l.filter((x) => KO.last.includes(x.id) && !x.done); if (!l.length) return false; const ids = l.map((x) => x.id), c = KO.cards.some((x) => x.ids.some((y) => ids.includes(y)));
	try { const no = await koCut(ids); if (!no.length) kyTx(b, '已取消'); else if (!c && KO.r) { const d = KO.r.done.filter((x) => no.includes(x.id)); if (d.length) { koDone(b, d); koSeen(d); kmDraw(); } } } catch (e) { kyTx(b, '取消失败 请联网后重试'); } return true;
}

/* ---- 面板开着等它回来 ---- */
function koTick() { clearTimeout(KO.tm); if (KO.l.some((x) => !x.done) || KO.del.length || KO.dn) KO.tm = setTimeout(koLoop, KO.dn ? 10000 : 12000); }
async function koLoop() {
	if (document.hidden || KO.busy) return koTick(); KO.busy = true;
	try {
		KO.l = KO.l.filter((x) => koNow() - x.at < 86400);
		try { await P('whoami', {}, 6000); if (KO.dn) { KO.dn = 0; setTimeout(() => refresh(true), 0); } await koBack(); } catch (e) { if (!(e instanceof OfflineError)) throw e; KO.dn = Date.now(); if (KO.l.some((x) => !x.cl && !x.done)) { await koPut(KO.l.filter((x) => !x.done)).catch(() => {}); KO.cards.forEach((c) => { if (!c.cl && KO.l.some((x) => c.ids.includes(x.id) && x.cl)) koCard(c); }); } }
	} catch (e) {} finally { KO.busy = false; koTick(); }
}
async function koBack() { // 回来了：交给它（编号一样，官网那份它不会再做一遍），再看做到哪
	koSave(); const l = KO.l.filter((x) => !x.done && !x.sent); if (l.length || KO.del.length) { const d = KO.del.slice(); await P('off_put', { l: l.map(({ id, at, k, v, was, nm }) => ({ id, at, k, v, was, nm })), del: d }, 20000); l.forEach((x) => { x.sent = 1; }); KO.del = KO.del.filter((x) => !d.includes(x)); KO.out = KO.out.concat(d).slice(-60); koSave(); }
	if (KO.l.length || (KO.r && KO.r.wait.length)) await koList();
}
async function koList() { const r = await P('off_list', {}, 15000); if (r && Array.isArray(r.wait) && Array.isArray(r.done)) { KO.r = r; koGot(); } return KO.r; }
function koGot() { // 做完的：对话里那张卡写上结果，页面上那一行出来
	const r = KO.r; if (r) { const m = Object.fromEntries(r.done.concat(r.wait).map((x) => [x.id, x])); let ch = false; KO.l.forEach((x) => { if (m[x.id]) { x.done = 1; ch = true; } else if (x.sent && Array.isArray(r.soon) && !r.soon.includes(x.id) && (x.re = (x.re || 0) + 1) < 3) x.sent = 0; }); /* 交过去了又没了（它重启过）：再交一次，编号一样不会做两次 */ if (ch) { KO.cards.slice().forEach((c) => { const l = c.ids.map((i) => m[i]).filter(Boolean); if (!l.length || l.length !== c.ids.length) return; const d = l.filter((x) => x.st), w = l.filter((x) => !x.st); koEnd(c, w.length ? '等待确认' : d[0].st === '已执行' ? '已执行 ' + koHm(d[0].t) : d[0].st); if (d.length) { koDone(c.b, d); koSeen(d); } if (w.length) koAsk(c.b, w); }); KO.out = KO.out.concat(KO.l.filter((x) => x.done).map((x) => x.id)).slice(-60); KO.l = KO.l.filter((x) => !x.done); koSave(); koSnapSoon(); kyLoad(true); } }
	kmDraw();
}
const koSt = (x) => (x.off ? '已撤销' : x.st === '已执行' ? '已执行 ' + koHm(x.t) : x.st || (x.why === 'chg' ? '已被修改' : ''));
function koDone(b, l) { const u = l.filter((x) => x.un), n = l.filter((x) => x.st === '已执行').length; kyCard(b, [n ? { t: '已执行 ' + n + ' 项离线操作' } : null, ...l.map((x) => ({ [x.st === '已执行' ? (x.off ? 'gone' : 'ok') : 'bad']: 1, t: x.s, sub: koSt(x) }))], [u.length ? [u.length > 1 ? '全部撤销' : '撤销', async () => koUndo(u.map((x) => x.id), b)] : null]); }
function koAsk(b, l) { // 对话里直接能点「执行」，不用回首页找
	const ids = l.map((x) => x.id), act = async (yes) => { KO.r = await P('off_go', { ids, yes }, 90000); koGot(); koSnapSoon(); kyLoad(true); const k = e.querySelector('.kybs'); if (k) axGrowBox(e, () => { k.remove(); e.classList.add('off'); }); const d = KO.r.done.filter((x) => ids.includes(x.id)); if (yes && d.length) { koDone(b, d); koSeen(d); kmDraw(); } else if (!yes) kyTx(b, '已取消'); };
	const e = kyCard(b, [{ t: '执行离线时的 ' + l.length + ' 项操作' }, ...l.map((x) => ({ t: x.s, sub: x.why === 'chg' ? '已被修改' : '' }))], [['不执行', () => act(false)], ['执行', () => act(true), 1]]);
}
async function koUndo(ids, b) {
	const r = await P('off_undo', { ids }, 60000), bad = r.r.filter((x) => x.st !== '已撤销'); KO.r = r; koGot(); koSnapSoon(); kyLoad(true); if (!bad.length) toast('已撤销'); else toast(bad[0].st === '已被修改' ? '撤销失败 设置已被修改' : bad[0].st, true); if (b) document.querySelectorAll('#axList .kycd [data-ky]').forEach((e) => { if (/^(?:全部)?撤销$/.test(e.textContent) && b.contains(e)) e.closest('.kybs').remove(); });
}

/* ---- 首页和 AI 对话里的那一行 ---- */
const koSeenT = () => +store.get('rp_offs') || 0, koSeen = (l) => { const t = Math.max(koSeenT(), ...l.map((x) => x.t || 0)); store.set('rp_offs', String(t)); };
const koBtn = (k, t, p) => `<button type="button" class="btn sm${p ? ' primary' : ''}" data-ko="${k}">${t}</button>`, koRow = (t, s, b) => `<div class="kmr"><div class="kmt"><b>${esc(t)}</b>${s.map((x) => `<span>${esc(x)}</span>`).join('')}</div><div class="kmb">${b}</div></div>`;
const KO_N = 10, koWait = () => ((KO.r && KO.r.wait) || []).slice(0, KO_N), koNew = () => ((KO.r && KO.r.done) || []).filter((x) => x.t > koSeenT()); // 点「执行」只做写出来的这几件
function koRowH(home) {
	const p = KO.l.filter((x) => !x.done), w = koWait(), d = koNew(), n = d.filter((x) => x.st === '已执行').length, un = d.filter((x) => x.un); let h = '';
	// 还没执行的：首页一直看得到、能取消；对话里有那张卡就不重复（刷新以后卡没了，出这一行）
	if (p.length && (home || !KO.cards.some((c) => c.el && c.el.isConnected))) h += koRow('路由器离线 恢复后执行', p.map(koTxt).concat(p.every((x) => x.cl) ? ['已保存到云端 ' + koWhen(p[0])] : ['需保持面板打开']), koBtn('cut', '取消'));
	if (w.length) h += koRow('执行离线时的 ' + w.length + ' 项操作', [KO.r.when, ...w.map((x) => x.s + (x.why === 'chg' ? ' 已被修改' : ''))].filter(Boolean), koBtn('no', '不执行') + koBtn('yes', '执行', 1));
	if (d.length) h += koRow(n ? '已执行 ' + n + ' 项离线操作' : '离线操作未执行', d.slice(0, KO_N).map((x) => x.s + ' ' + koSt(x)), koBtn('ok', '忽略') + (un.length ? koBtn('undo', un.length > 1 ? '全部撤销' : '撤销', 1) : ''));
	const f = koHalf(); if (f) h += koRow('上次检查未完成', ['已完成 ' + f.k.length + ' 步'], koBtn('hno', '忽略') + koBtn('hgo', '继续检查', 1)); return h;
}
document.addEventListener('click', (e) => {
	const b = e.target.closest('[data-ko]'); if (!b) return; const k = b.dataset.ko, r = KO.r;
	if (k === 'hno') { store.del(KO_H); return kmDraw(); } if (k === 'hgo') return void koMore().catch(handleErr); if (k === 'cut') return void busy(b, () => koCut(KO.l.filter((x) => !x.done).map((x) => x.id)).then((no) => { if (!no.length) toast('已取消'); }, () => toast('取消失败 请联网后重试', true))); if (!r) return; const w = koWait().map((x) => x.id), d = koNew();
	if (k === 'ok') { koSeen(d); return kmDraw(); }
	if (k === 'undo') return void busy(b, async () => { await koUndo(d.filter((x) => x.un).map((x) => x.id)); koSeen(d); kmDraw(); });
	busy(b, async () => { KO.r = await P('off_go', { ids: w, yes: k === 'yes' }, 90000); koGot(); koSnapSoon(); kyLoad(true); if (k !== 'yes') toast('已取消'); });
});

/* ---- 查找原因查到一半关了面板：2 小时内问要不要继续 ---- */
function koHalf() { try { const f = JSON.parse(store.get(KO_H) || 'null'); if (f && f.u === lyWho() && f.id !== KO.hid && Date.now() - f.at < 72e5 && f.k.length) return f; if (f && Date.now() - f.at >= 72e5) store.del(KO_H); } catch (e) {} return null; }
KO.hid = koRnd(8);
const koStep = (a, q, k) => { if (!tkKeep()) return; let f = null; try { f = JSON.parse(store.get(KO_H) || 'null'); } catch (e) {} if (!f || f.id !== KO.hid || f.q !== q) f = { id: KO.hid, u: lyWho(), q, a: { i: a.i, dev: a.dev, site: a.site }, k: [] }; if (!f.k.includes(k)) f.k.push(k); f.at = Date.now(); store.set(KO_H, JSON.stringify(f)); };
async function koMore() { // 10 分钟以内的接着上次查到的那几样；更久的前面查到的已经不准，从头查
	const f = koHalf(); if (!f) return; store.del(KO_H); kmDraw(); if (page !== 'aic') { await go('aic'); await new Promise((ok) => setTimeout(ok, 500)); } await kyLoad(); if (KY.busy) return toast('上一件还在做 说「取消」能停下');
	KY.said = f.q; KY.saidt = Date.now(); await kyRun([{ ...f.a, ...(Date.now() - f.at < 6e5 ? { seed: f.k } : {}) }]);
}
async function koShow() { // 推送点进来：到首页，那一行一定在（对话恢复了旧的就没有那一行）
	if (page !== 'main') await go('main'); try { await koList(); } catch (e) {}
}
setTimeout(() => { koInit(); if (KO.l.length) koTick(); kmDraw(); }, 1200);
setInterval(() => { if (!document.hidden && token && !KO.dn && isOnline()) koSnap(); }, 300000);
