/* ---------------- 6.7 对话记录：跟かぐや、跟 AI 说过的话，刷新、换手机都还在（用户 12/24 定）----------------
 * 路由器加密以后才上传，存在官网这台路由器自己的那一格里（cloud/worker.js 的 ch*），钥匙是 bk.key，只在这台路由器上，官网解不开。
 *   一问一答算一份，往后加、不改以前的，两台手机同时聊不会互相盖掉；每个账号一份，钥匙也按账号分开，家人互相看不到
 *   官网最多留 200 句、1 MB、30 天；移除家人、注销账号时马上删
 * 路由器上不留副本（用户：「能存进服务器的全部存进服务器给用户省内存」），只有 AI 正在聊的那几段还在 /tmp/cmcp_aic。
 * かぐや 的话手机整理好交过来（talk_sync）；AI 的话路由器说完自己存（tk_ai，手机关掉也存得上）。
 * 存之前去掉：这台路由器的密钥、Wi-Fi 和宽带密码、「密码是…」后面那段；AI 工具查出来的原始输出、图片和文件都不存。
 * 自建版、没登录官网账号打开的、关了「加密存云端」的：不上传，只把密码去掉还给手机，手机自己留着 */
const TK_F = ETC + '/talk.json', TK_KEY = ETC + '/bk.key', TK_BKC = MV_BKC, TK_HID = '（密码已隐藏）', TK_ONE = 40000;
function tk_offs() { let o = cmcp_readj(TK_F, {}); return type(o?.off) == 'array' ? o.off : []; }
const tk_on = (u) => u != null && index(tk_offs(), u) < 0 && !!stat(TK_BKC);

/* ---- 去掉密码 ---- */
function tk_secs() { // Wi-Fi、宽带这些密码的原文，长的在前
	let v = {};
	for (let l in split(sh(sprintf('for f in wireless network; do %s -q show $f 2>/dev/null; done', conf().uci || 'uci')).out ?? '', '\n')) {
		let m = match(l, /\.(key[0-9]?|password|passwd|sae_password|psk|secret|auth_secret|priv_key_pwd)='?(.*)$/);
		if (m) { let s = replace(m[2], /'$/, ''); if (length(s) >= 6) v[s] = 1; }
	}
	return sort(keys(v), (a, b) => length(b) - length(a));
}
function tk_str(s, V, n) {
	s = '' + s; n = n ?? 12000; if (length(s) > n) s = aic_u8(s, n) + '…（内容过长 后面未保存）';
	s = ai_mask(s);
	for (let k in V) if (index(s, k) >= 0) s = join(TK_HID, split(s, k));
	return replace(s, /(密码|口令|[Pp]assword|passwd)((是|为|改成|设成|换成|改为|设为|：|:|=|\*| |`|"|「|“)*)([!-~]+)/g, (m, a, b, c, d) => (length(d) >= 4 ? a + b + TK_HID : m));
}
function tk_walk(x, V, d) { // 只留字、数、真假、列表和对象；字都去一遍密码
	let t = type(x);
	if (t == 'string') return tk_str(x, V);
	if (t == 'int' || t == 'double' || t == 'bool') return x;
	if (d > 5) return null;
	if (t == 'array') return map(slice(x, 0, d ? 80 : 600), (y) => tk_walk(y, V, d + 1));
	if (t == 'object') { let o = {}, n = 0; for (let k in x) { if (++n > 24) break; if (length(k) <= 8) o[k] = tk_walk(x[k], V, d + 1); } return o; }
	return null;
}
function tk_cut(x, n) { return type(x) == 'string' ? (length(x) > n ? aic_u8(x, n) + '…（内容过长 后面未保存）' : x) : type(x) == 'array' ? map(x, (y) => tk_cut(y, n)) : x; }
function tk_fit(o) { // 太长：先把最长的几段缩短，再不行就从最早的开始不要
	for (let lim in [6000, 2500, 900, 300]) {
		if (length(sprintf('%J', o)) <= TK_ONE) return o;
		o.x = map(o.x ?? [], (y) => { if (type(y) != 'object') return y; let z = {}; for (let k in y) z[k] = tk_cut(y[k], lim); return z; });
	}
	while (length(o.x ?? []) > 1 && length(sprintf('%J', o)) > TK_ONE) { shift(o.x); if (o.i != null) o.i++; }
	return o;
}
// 一份：c 哪段对话，k = k かぐや说的 / a 跟 AI 的 / x 删掉这段；n、i 排在 AI 对话的第几条
function tk_piece(p, V) {
	if (type(p) != 'object' || !aic_id_ok(p.c) || index(['k', 'a', 'x'], p.k) < 0) die('对话记录无效');
	let o = { c: '' + p.c, k: p.k, at: aic_int(p.at) };
	for (let f in ['n', 'i']) if (p[f] != null) { let z = aic_int(p[f]); o[f] = z < 0 ? 0 : z > 9999 ? 9999 : z; }
	if (length(p.t ?? '')) o.t = tk_str(p.t, V, 60);
	if (p.k != 'x') o.x = tk_walk(type(p.x) == 'array' ? p.x : [], V, 0);
	return tk_fit(o);
}

/* ---- 跟官网存取 ---- */
function tk_key() { // 没开过云端备份的还没有钥匙：建一把，跟云端备份用同一个文件（两行，各 64 位十六进制）
	if (length(trim(readfile(TK_KEY) ?? ''))) return;
	let t = TK_KEY + '.' + rand_str(6);
	sh(sprintf('umask 077; : > %s', shq(t)));
	writefile(t, seal_rand(32) + '\n' + seal_rand(32) + '\n');
	// 刚好别的程序也在建：谁先建好用谁的，不能盖掉
	sh(sprintf('ln %s %s 2>/dev/null || [ -s %s ] || mv -f %s %s; rm -f %s', shq(t), shq(TK_KEY), shq(TK_KEY), shq(t), shq(TK_KEY), shq(t)));
	if (!length(trim(readfile(TK_KEY) ?? ''))) die('保存失败 路由器闪存可能已满');
}
function tk_dir() { let d = trim(sh('umask 077; mktemp -d /tmp/cmcp_tk.XXXXXX').out ?? ''); if (!re_all(d, /^\/tmp\/cmcp_tk\.[A-Za-z0-9]+$/)) die('路由器无法创建临时文件'); return d; }
function tk_http(m, uid, q, d, file) {
	let c = hub_conf(true); if (!c?.URL || !c?.RKEY) die('无法连接官网');
	let r = sh(sprintf("curl -s -m 25 --connect-timeout 8 -o %s -w '%%{http_code}' -X %s %s %s", shq(d + '/r'), m, file ? "-H 'Content-Type: application/octet-stream' --data-binary @" + shq(file) : '', shq(c.URL + '/ch/' + c.RKEY + '/' + uid + (q ?? '')))), o = null;
	try { o = json(readfile(d + '/r') ?? ''); } catch (e) {}
	if (trim(r.out ?? '') != '200' || !o?.ok) die(o?.error ? '官网 ' + o.error : '无法连接官网');
	return o;
}
function tk_put(uid, l) { // 几份同一段对话的合成一个密文；回编号
	tk_key(); let d = tk_dir(), n = 0, r = null, e = null;
	for (let p in l) for (let x in p.x ?? []) if (x.r == 'u' || x.u != null) n++;
	try {
		writefile(d + '/p', sprintf('%J', l));
		let z = sh(sprintf('%s chseal %s %s %s %s 2>&1', TK_BKC, shq(TK_KEY), uid, shq(d + '/p'), shq(d + '/s')));
		if (z.code != 0) die('加密失败 ' + trim(z.out ?? ''));
		r = tk_http('POST', uid, '?n=' + (n < 1 ? 1 : n > 20 ? 20 : n), d, d + '/s');
	} catch (x) { e = type(x) == 'object' ? x.message : '' + x; }
	sh('rm -rf ' + shq(d)); if (e != null) die(e);
	return r;
}
function tk_get(uid, q) { // 拿几份回来解开；解不开的（钥匙换过了）跳过，数一下
	let d = tk_dir(), o = null, e = null, out = [], bad = 0;
	try {
		o = tk_http('GET', uid, q, d);
		let l = type(o.l) == 'array' ? o.l : [];
		for (let i = 0; i < length(l); i++) writefile(d + '/' + i + '.e', b64dec('' + l[i].d) ?? '');
		if (length(l)) sh(sprintf('%s chopen %s %s %s 2>/dev/null', TK_BKC, shq(TK_KEY), uid, shq(d)));
		for (let i = 0; i < length(l); i++) { let p = null; try { p = json(readfile(d + '/' + i + '.t') ?? ''); } catch (x) {} if (type(p) == 'array') push(out, { s: l[i].s, p }); else bad++; }
	} catch (x) { e = type(x) == 'object' ? x.message : '' + x; }
	sh('rm -rf ' + shq(d)); if (e != null) die(e);
	return { cs: o.cs ?? 0, first: o.first ?? 0, last: o.last ?? 0, l: out, ...(bad ? { bad } : {}) };
}

/* ---- 跟 AI 的：说完了路由器自己存 ---- */
function tk_aix(x) {
	if (x.r == 'u') return { r: 'u', t: x.t, ...(length(x.a ?? []) ? { a: map(x.a, (f) => ({ n: f.n, k: f.k })) } : {}) };
	if (x.r == 't') return { r: 't', name: x.name, b: x.b, ok: x.ok, ms: x.ms };
	if (x.r == 'e') return { r: 'e', t: x.t, d: x.d, ...(x.tk ? { tk: x.tk } : {}), ...(x.nt ? { nt: x.nt } : {}) };
	let o = { r: 'a' }; for (let k in ['t', 'm', 'rm', 'ef', 'rt', 'hm', 'cut', 'tk']) if (x[k] != null) o[k] = x[k];
	if (length(x.c ?? [])) o.c = length(x.c);
	return o;
}
// w_<编号>：还有没存上的；p_<编号>：存到第几条了。存不上（断网）留着，下次打开这一页或者再说一句时补
function tk_ai(id) {
	let c = aic_conv(id), w = AIC_D + '/w_' + id, pf = AIC_D + '/p_' + id, lk = AIC_D + '/tklk';
	if (!c?.u || !stat(w)) return;
	if (!tk_on(c.u)) { unlink(w); return; }
	let st = stat(lk); if (st && time() - st.mtime > 90) rmdir(lk);
	if (!mkdir(lk)) return;
	let e = null;
	try {
		let up = aic_int(trim(readfile(pf) ?? '0')), n = length(c.l); if (up > n) up = n;
		if (up < n) {
			let V = tk_secs(), at = c.at; for (let i = up; i < n; i++) if (c.l[i].r == 'u') { at = c.l[i].at; break; }
			tk_put(c.u, [tk_piece({ c: id, k: 'a', i: up, at, t: c.t, x: map(slice(c.l, up), tk_aix) }, V)]);
			writefile(pf, '' + n);
		}
		if (length(aic_conv(id)?.l ?? []) == n) unlink(w);
	} catch (x) { e = x; }
	rmdir(lk); if (e) die(type(e) == 'object' ? e.message : '' + e);
}
function tk_flush(uid) { // 上次没存上的补一下
	let r = aic_rd('run.json', null), on = aic_alive(r) ? r.cid : null;
	for (let x in aic_rd('idx.json', [])) if (x.id != on && stat(AIC_D + '/w_' + x.id) && aic_conv(x.id)?.u == uid) try { tk_ai(x.id); } catch (e) { return; }
}
aic_doneh = tk_ai;

/* ---- 给面板用的 ---- */
// 存新的、拿别处新加的。put：几份还没存的；after：手机看到第几号了
P.talk_sync = function(a) {
	let u = tk_uid(), on = tk_on(u), put = type(a?.put) == 'array' ? slice(a.put, 0, 20) : [];
	if (length(put) && length(sprintf('%J', put)) > 400000) die('单次保存内容过多');
	if (length(put)) { let V = tk_secs(); put = map(put, (p) => tk_piece(p, V)); }
	let out = { on, u, now: time(), put };
	if (!on) return out;
	try {
		if (ROLE == 'owner') tk_flush(u);
		// 同一段对话的合成一份（删一段的时候整份删，不能跟别的混在一起）
		let g = {}; for (let i = 0; i < length(put); i++) { let c = put[i].c; g[c] = g[c] ?? []; push(g[c], i); }
		let ss = [], n0 = 0; out.s = ss; for (let i = 0; i < length(put); i++) push(ss, 0);
		for (let c in g) {
			let b = [], z = 0, go = () => { if (!length(b)) return; let r = tk_put(u, map(b, (i) => put[i])); for (let i in b) ss[i] = r.s; b = []; z = 0; };
			for (let i in g[c]) { let k = length(sprintf('%J', put[i])); if (z + k > TK_ONE) go(); push(b, i); z += k; }
			go();
		}
		let r = tk_get(u, '?max=40&after=' + aic_int(a?.after)); r.l = filter(r.l, (x) => index(ss, x.s) < 0);
		return { ...out, ...r };
	} catch (e) { return { ...out, err: type(e) == 'object' ? e.message : '' + e }; }
};
// 往上翻：第几号以前的
P.talk_old = function(a) {
	let u = tk_uid(); if (!tk_on(u)) return { l: [], first: 0 };
	let m = aic_int(a?.max); return tk_get(u, sprintf('?max=%d&before=%d', m < 1 || m > 40 ? 20 : m, aic_int(a?.before) || 999999999999));
};
// 清空（all）；删一段（c + 它在云端的那几份）
P.talk_clear = function(a) {
	let u = tk_uid(), on = tk_on(u), all = a?.all === true, c = '' + (a?.c ?? ''), run = ROLE == 'owner' ? aic_rd('run.json', null) : null;
	if (!all && !aic_id_ok(c)) die('对话不存在');
	if (run && aic_alive(run) && (all || run.cid == c)) die('AI 正在回答 停止后才能删除');
	let ss = filter(map(type(a?.s) == 'array' ? slice(a.s, 0, 200) : [], aic_int), (x) => x > 0), cs = 0;
	if (on) {
		let d = tk_dir(), e = null;
		try { if (all) cs = tk_http('DELETE', u, '', d).cs; else if (length(ss)) tk_http('DELETE', u, '?s=' + join(',', ss), d); } catch (x) { e = x; }
		sh('rm -rf ' + shq(d)); if (e) die('删除失败 ' + (type(e) == 'object' ? e.message : '' + e));
		if (!all) try { tk_put(u, [{ c, k: 'x', at: time() }]); } catch (x) {} // 叫别的手机也删
	}
	if (ROLE == 'owner') for (let x in aic_rd('idx.json', [])) if (all || x.id == c) aic_drop_conv(x.id);
	return { ok: true, cs };
};
// 「加密存云端」开关：每个账号自己的。关掉先把云端的删干净，删不成就不算关掉
P.talk_set = function(a) {
	let u = tk_uid(); if (!u) die('使用官网账号打开面板后才能保存到云端');
	let l = filter(tk_offs(), (x) => x != u);
	if (a?.on === false) {
		let d = tk_dir(), e = null; try { tk_http('DELETE', u, '?keep=1', d); } catch (x) { e = x; }
		sh('rm -rf ' + shq(d)); if (e) die('关闭失败 ' + (type(e) == 'object' ? e.message : '' + e));
		push(l, u); while (length(l) > 20) shift(l);
	}
	if (length(l)) cmcp_writej(TK_F, { off: l }); else unlink(TK_F);
	return { on: tk_on(u) };
};
