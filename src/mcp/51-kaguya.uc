/* ---------------- 我们自己的机器人「かぐや」（用户 12/23 定）----------------
 * 听懂话、怎么做都在面板网页里（src/panel/41-kgnlu.js、42-kaguya.js），做事走现有的 P.*，这里没有新的权限。
 * 这个文件只存三样东西：
 *   kaguya.json  自己教的话、几个开关（主账号能改，家人能用）
 *   kaguya.img   换的头像（一张小图，data: 网址）
 *   kgcmd.json   自己写的命令。单独放：不进备份和搬家，还原到别的路由器要重新加（用户 12/23 23:31 弹窗）
 * 命令的规矩：只有主账号能加能用；加、改、关掉「每次先问」都要确认是本人；面板只能说「跑第几条」，不能直接给命令；路由器上关了命令行就不能用 */
const KGY_F = ETC + '/kaguya.json', KGY_IMG = ETC + '/kaguya.img', KGY_CMD = ETC + '/kgcmd.json';
const KGY_MAX = 60; // 最多教多少句
function kgy_rd(f) { let o = cmcp_readj(f, {}); return type(o) == 'object' ? o : {}; }
function kgy_str(s, n) { s = trim(replace('' + (s ?? ''), /[[:cntrl:]]/g, ' ')); return length(s) > n ? null : s; }
function kgy_out(a) {
	let o = kgy_rd(KGY_F), c = ROLE == 'owner' ? kgy_rd(KGY_CMD) : {}, say = [];
	for (let x in (type(o.say) == 'array' ? o.say : [])) {
		// 带命令的家人看不到也用不了
		if (ROLE != 'owner' && length(filter(x.acts ?? [], (a) => a.i == 'cmd'))) continue;
		push(say, x);
	}
	let cm = {}; for (let k in c) cm[k] = { n: c[k].n, c: c[k].c, ask: c[k].ask !== false };
	// 这台手机是哪台设备（「我的手机」「暂停这台」要用）：打开时问一次
	let me = null; if (a?.me) try { let ip = own_lan_ip() ?? own_clash_ip(); if (ip) me = own_ip_mac(ip); } catch (e) {}
	return { say, first: o.first !== false, ai: o.ai !== false, city: o.city ?? null, av: stat(KGY_IMG) ? '' + stat(KGY_IMG).mtime : null, me, cmds: cm, shell: ROLE == 'owner' && conf().allow_shell !== false };
}
P.kg_get = function(a) { return kgy_out(a); };
P.kg_img = function() { return { u: readfile(KGY_IMG) ?? null }; };
// 一件事能带哪些东西：只收认得的，长度都有上限
function kgy_act(a) {
	if (type(a) != 'object' || !re_all('' + (a.i ?? ''), /^[a-z0-9]{2,10}$/)) die('这件事认不出来');
	let o = { i: a.i };
	for (let k in ['mode', 'p', 'w', 'site', 'node', 'name', 'app', 'id']) if (a[k] != null) { let v = kgy_str(a[k], 120); if (v == null) die('这句太长了'); o[k] = v; }
	for (let k in ['ys', 'mo', 'top', 're', 'st', 'all', 'sw', 'tr']) if (a[k]) o[k] = true;
	if (type(a.dev) == 'array') { o.dev = []; for (let m in slice(a.dev, 0, 60)) if (re_all('' + m, MAC_RE)) push(o.dev, m); }
	// 取整用 aic_int，不能用 int()：30-plugin-switch.uc 里有同名变量盖住了它
	if (type(a.t) == 'object') { o.t = {}; if (+a.t.min > 0 && +a.t.min <= 10080) o.t.min = aic_int(a.t.min); if (re_all('' + (a.t.hm ?? ''), /^([01][0-9]|2[0-3]):[0-5][0-9]$/)) o.t.hm = a.t.hm; if (a.t.inf) o.t.inf = true; }
	if (type(a.rate) == 'object') { let v = +a.rate.v; if (!(v > 0 && v <= 10000)) die('网速不对'); o.rate = { v }; if (a.rate.up) o.rate.up = true; if (a.rate.dn) o.rate.dn = true; }
	return o;
}
P.kg_set = function(a) {
	if (ROLE != 'owner') die('只有主账号能改');
	let o = kgy_rd(KGY_F);
	if (type(o.say) != 'array') o.say = [];
	if (a?.first != null) o.first = !!a.first;
	if (a?.ai != null) o.ai = !!a.ai;
	if (exists(a ?? {}, 'city')) { let c = kgy_str(a.city, 40); o.city = length(c ?? '') ? c : null; }
	if (exists(a ?? {}, 'img')) {
		if (!a.img) unlink(KGY_IMG);
		else {
			if (length(a.img) > 60000) die('图片太大了');
			if (!re_all('' + a.img, /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+\/=]+$/)) die('这张图用不了');
			writefile(KGY_IMG, a.img);
		}
	}
	// 自己写的命令
	if (type(a?.cmd) == 'object') {
		if (conf().allow_shell === false) die('命令行在路由器上关掉了 不能加命令');
		need_sudo(a, true);
		let c = kgy_rd(KGY_CMD), x = a.cmd, id = '' + (x.id ?? '');
		if (x.del) { delete c[id]; }
		else {
			let n = kgy_str(x.n, 40), t = trim('' + (x.c ?? ''));
			if (!length(n ?? '')) die('起个名字');
			if (!length(t)) die('写上命令');
			if (length(t) > 2000) die('命令太长了');
			if (!c[id]) { if (length(keys(c)) >= 30) die('最多 30 条命令'); id = rand_str(8); }
			c[id] = { n, c: t, ask: x.ask !== false, at: time() };
		}
		cmcp_writej(KGY_CMD, c); sh('chmod 600 ' + shq(KGY_CMD));
		if (!x.del) { cmcp_writej(KGY_F, o); return { ...kgy_out(), cid: id }; }
	}
	if (a?.del != null) o.say = filter(o.say, (x) => x.id != '' + a.del);
	if (type(a?.say) == 'object') {
		let s = [], acts = [], c = kgy_rd(KGY_CMD), id = '' + (a.say.id ?? '');
		for (let t in slice(type(a.say.say) == 'array' ? a.say.say : [], 0, 12)) { let v = kgy_str(t, 90); if (v == null) die('要说的话最长 30 个字'); if (length(v) && index(s, v) < 0) push(s, v); }
		if (!length(s)) die('写上要说的话');
		for (let t in slice(type(a.say.acts) == 'array' ? a.say.acts : [], 0, 10)) { let v = kgy_act(t); if (v.i == 'cmd' && !c[v.id ?? '']) die('这条命令没有了 重新加一次'); push(acts, v); }
		if (!length(acts)) die('选一件要做的事');
		for (let x in o.say) if (x.id != id) for (let t in s) if (index(x.say, t) >= 0) die('「' + t + '」已经教过了 去改那一句');
		let x = { id: '', say: s, acts, at: time() }, hit = false;
		for (let i = 0; i < length(o.say); i++) if (o.say[i].id == id) { x.id = id; o.say[i] = x; hit = true; }
		if (!hit) { if (length(o.say) >= KGY_MAX) die('最多教 ' + KGY_MAX + ' 句 先删几句'); x.id = rand_str(8); push(o.say, x); }
	}
	cmcp_writej(KGY_F, o);
	return kgy_out();
};
// 跑一条自己写的命令：只认存好的编号
P.kg_run = function(a) {
	if (ROLE != 'owner') die('只有主账号能用命令');
	if (conf().allow_shell === false) die('命令行在路由器上关掉了');
	let x = kgy_rd(KGY_CMD)['' + (a?.id ?? '')];
	if (!x) die('这条命令没有了 重新加一次');
	if (x.ask !== false && a?.ok !== true) die('这条命令每次要先问你');
	sh('logger -t cmcp ' + shq('かぐや 执行命令：' + x.n));
	let has_to = length(trim(sh('command -v timeout').out)) > 0, r = sh(has_to ? 'timeout 60 sh -c ' + shq(x.c) : 'sh -c ' + shq(x.c));
	let out = ai_mask(join(' ', split(r.out ?? '', '\0')));
	return { code: r.code, to: has_to && (r.code == 124 || r.code == 143), cut: length(out) > 6000, out: length(out) > 6000 ? substr(out, 0, 6000) : out };
};
/* 自己的资料库：官网常见问题（官网 /api/help，公开的）。面板里自带一份 kb.json；后台改过的从官网拿，放内存盘，一天最多问一次。
   只下载，问了什么不上传。拿不到就用自带的。测试用 CMCP_KG_FAQ（文件）、CMCP_KG_HUB（官网地址） */
const KGY_FAQ = getenv('CMCP_KG_FAQ') || '/tmp/cmcp_faq.json';
function kgy_faq_clean(j) {
	if (type(j) != 'object' || type(j.items) != 'array') return null;
	let l = [];
	for (let x in j.items) {
		if (length(l) >= 400) break;
		if (type(x) != 'object' || !re_all('' + (x.id ?? ''), /^[a-z0-9-]+$/) || length(x.id) > 40 || type(x.q) != 'string' || type(x.a) != 'string' || !length(x.q)) continue;
		push(l, { id: x.id, q: substr(x.q, 0, 400), a: substr(x.a, 0, 9000), kw: substr('' + (x.kw ?? ''), 0, 900) });
	}
	return length(l) >= 20 ? l : null;
}
P.kg_faq = function(a) {
	let st = stat(KGY_FAQ), fl = KGY_FAQ + '.fail', o = null;
	if ((!st || time() - st.mtime > 86400) && time() - (stat(fl)?.mtime ?? 0) > 600) {
		let tmp = KGY_FAQ + '.dl', hub = getenv('CMCP_KG_HUB') || CL.ann_hub();
		sh(sprintf('curl -sf -m 12 --max-filesize 800000 -o %s %s', shq(tmp), shq(hub + '/api/help')));
		let l = kgy_faq_clean(cmcp_readj(tmp, null));
		if (l) { cmcp_writej(KGY_FAQ, { v: substr(trim(sh('md5sum ' + shq(tmp)).out ?? ''), 0, 12), items: l }); unlink(fl); }
		else writefile(fl, '1');
		unlink(tmp);
	}
	o = cmcp_readj(KGY_FAQ, null);
	if (type(o) != 'object' || type(o.items) != 'array' || !length(o.v ?? '')) return { none: true };
	return a?.v && a.v == o.v ? { v: o.v, same: true } : o;
};
