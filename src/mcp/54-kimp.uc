/* ---------------- 6.7 第 28 项「帮助改进かぐや」（用户 12/25 定）----------------
 * 第一次跟她说话弹窗问，每个账号自己选；没选之前一句不发。只发她没听懂的、做错了被撤回或纠正的那几句。
 * 手机先把设备名、节点名这些换掉，这里再查一遍（家里的设备名、Wi-Fi 名、密码、地址），再匿名交给官网：
 *   不带账号、不带是哪台路由器，只带一个随机编号，用户点「全部删掉」时官网认它。
 * kimp.json：{ 账号或 'o'（没登录官网账号的）: { on, id } }。不进备份、不搬家 */
const KI_F = ETC + '/kimp.json';
function ki_who() { return tk_uid() ?? (ROLE == 'owner' ? 'o' : '' + (DEV?.uid ?? 'x')); }
function ki_all() { let o = cmcp_readj(KI_F, {}); return type(o) == 'object' ? o : {}; }
function ki_me() { let x = ki_all()[ki_who()]; return type(x) == 'object' ? x : null; }
function ki_out() { let x = ki_me(); return { on: x ? x.on === true : null }; }
function ki_post(path, o) {
	let t = trim(sh('umask 077; mktemp /tmp/cmcp_ki.XXXXXX').out ?? ''); if (!re_all(t, /^\/tmp\/cmcp_ki\.[A-Za-z0-9]+$/)) die('路由器无法创建临时文件');
	writefile(t, sprintf('%J', o));
	let r = sh(sprintf("curl -s -m 20 --connect-timeout 8 -A 'router-panel' -X POST -H 'Content-Type: application/json' --data-binary @%s %s", shq(t), shq((getenv('CMCP_COMPAT_HUB') || CL.ann_hub()) + '/api/kimp' + path))), j = null; unlink(t);
	try { j = json(r.out ?? ''); } catch (e) {}
	if (!j?.ok) die(j?.error ? '官网 ' + j.error : '无法连接官网');
	return j;
}
// 家里的名字：长的先换，两个字以下的不换（「电视」这种本来就是普通的词）
function ki_names() {
	let v = {}, add = (s) => { s = trim('' + (s ?? '')); if (length(s) >= 4) v[s] = 1; }, L = lease_map(), A = CL.dev_aliases();
	for (let ip in L) { add(L[ip].name); add(L[ip].orig); }
	for (let m in A) add(type(A[m]) == 'object' ? A[m].name : A[m]);
	for (let l in split(sh((conf().uci || 'uci') + ' -q show wireless 2>/dev/null').out ?? '', '\n')) { let m = match(l, /\.ssid='?(.*)$/); if (m) add(replace(m[1], /'$/, '')); }
	add(readfile('/proc/sys/kernel/hostname'));
	return sort(filter(keys(v), (s) => !re_all(s, /^(电视|手机|平板|电脑|音箱|路由器|iPad|iPhone|OpenWrt|Mac|TV|PC)$/)), (a, b) => length(b) - length(a));
}
function ki_str(s, N, V) {
	s = aic_u8(replace('' + (s ?? ''), /[[:cntrl:]]/g, ' '), 300); s = tk_str(s, V, 300);
	for (let k in N) if (index(s, k) >= 0) s = join('【名字】', split(s, k));
	s = replace(s, /[A-Za-z][A-Za-z0-9+.-]*:\/\/[^ ]*/g, '【网址】');
	s = replace(s, /[0-9A-Fa-f][0-9A-Fa-f]([:-][0-9A-Fa-f][0-9A-Fa-f])+/g, (m) => (length(m) == 17 ? '【MAC】' : m));
	return trim(replace(s, /[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/g, '【IP】'));
}
P.kimp_get = function() { return ki_out(); };
P.kimp_set = function(a) {
	let o = ki_all(), w = ki_who(), x = type(o[w]) == 'object' ? o[w] : {};
	x.on = a?.on === true; if (x.on && !re_all('' + (x.id ?? ''), /^[a-z0-9]{20}$/)) x.id = rand_str(20);
	o[w] = x; cmcp_writej(KI_F, o);
	return ki_out();
};
P.kimp_send = function(a) {
	let x = ki_me(); if (!x || x.on !== true) return { n: 0 }; // 没同意：一句不发
	let l = type(a?.l) == 'array' ? slice(a.l, 0, 10) : [], N = ki_names(), V = tk_secs(), out = [];
	for (let y in l) if (type(y) == 'object' && index(['lost', 'undo', 'fix'], y.k) >= 0) { let q = ki_str(y.q, N, V); if (length(q)) push(out, { k: y.k, q, a: ki_str(y.a, N, V), w: ki_str(y.w, N, V), c: ki_str(y.c, N, V), wc: ki_str(y.wc, N, V) }); }
	if (!length(out)) return { n: 0 };
	return { n: ki_post('', { id: x.id, v: ver_info().cur, l: out }).n ?? 0 };
};
P.kimp_list = function() { let x = ki_me(); return { ...ki_out(), l: x?.id ? ki_post('/mine', { id: x.id }).l ?? [] : [] }; };
P.kimp_del = function() { let x = ki_me(); if (x?.id) ki_post('/del', { id: x.id }); return { ok: true }; };
