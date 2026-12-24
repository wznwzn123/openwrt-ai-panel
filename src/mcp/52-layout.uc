/* ---------------- 6.7 面板布局：首页、概览的卡片和左边菜单怎么排（用户 12/24 定，说话能改、手动也能改）----------------
 * 每个人一份，存 layout.json：{ who: "账号,账号", u: { 账号: { main, home, hide, pin, nhide, at, v } } }
 *   main 首页的卡片（按顺序，概览的卡片能搬过来）· home 概览剩下的 · hide 藏起来的卡片 · pin 菜单置顶 · nhide 菜单里藏起来的
 * 只存先后和藏了哪些，不碰面板文件，所以改不坏；跟默认一样就整条删掉。怎么画在面板 src/panel/42-layout.js。
 * v 每存一次换一个：手机存的时候带着自己看到的 v，对不上说明别处刚改过，不存、把新的给它（不然开着没关的旧手机一点就把新的盖掉）
 * who 给看门狗用：心跳里报哪几个账号改过，官网才在他自己的「我的路由器」里显示「恢复默认布局」。
 * 主账号从家里地址、应急登录码进来，还有 AI 改的时候，都没有账号编号：用官网缓存里的主账号编号，再用上次记下的 own，都没有就记成 owner */
const LAY_F = ETC + '/layout.json';
const LAY_M = ['live', 'today', 'dev', 'fb'], LAY_H = ['net', 'px', 'stat', 'pg', 'oc', 'quick', 'nc', 'wan', 'sys'];
const LAY_N = { live: '实时流量', today: '今日流量', dev: '在线设备', fb: '反馈', net: '网络状态', px: '代理', stat: '连接和负载', pg: '代理插件', oc: 'OpenClash', quick: '快捷操作', nc: '网络检测', wan: '宽带', sys: '系统' };
const LAY_P = { aic: 'AI 助手', home: '概览', conn: '连接', traf: '流量统计', usage: '上网统计', speed: '网速测试', wd: '断线记录', auto: '特色功能', slog: '系统日志', proc: '进程', mon: '实时监控', proxy: '节点', split: '分流', subs: '订阅', cfg: '配置文件', ow: '覆写设置', rules: '规则', black: '不走代理', set: '插件设置', log: 'OpenClash 日志', dev: '设备', wifi: 'Wi-Fi', wan: '上网设置', wisp: '无线中继', lanset: '局域网设置', pf: '端口转发', ndiag: '网络诊断', oaf: '应用过滤', apps: '应用管理', fwup: '固件升级', svcsw: '常用服务', store: '软件中心', term: '终端', files: '文件管理', cbk: '云端备份', move: '切换路由器', lfull: '完整原版后台', wg: '加密通道', xpage: '远程页面', notice: '通知', chat: '实时联系开发者', myfb: '我的反馈' };
const LAY_LK = '/tmp/cmcp_lay.lock';
// 坏掉的那几条当没有（手改过、恢复了坏的备份），别人的和官网恢复照常
function lay_read() {
	let o = cmcp_readj(LAY_F, {}), u = {}, own = type(o) == 'object' && type(o.own) == 'string' ? o.own : '';
	if (type(o) == 'object' && type(o.u) == 'object') for (let k in o.u) {
		let x = o.u[k]; if (type(x) != 'object') continue;
		let y = { at: type(x.at) == 'int' ? x.at : 0, v: type(x.v) == 'int' ? x.v : 0 };
		for (let f in ['main', 'home', 'hide', 'pin', 'nhide']) y[f] = type(x[f]) == 'array' ? x[f] : [];
		u[k] = y;
	}
	return { u, own };
}
// 一次只让一个人改：两个人同一刻存，后写的会把先写的盖掉
function lay_lock(fn) {
	let ok = false, r = null, e = null;
	for (let i = 0; i < 60 && !ok; i++) {
		ok = !!mkdir(LAY_LK); if (ok) break;
		let st = stat(LAY_LK); if (st && (time() - st.mtime > 10 || st.mtime - time() > 10)) { rmdir(LAY_LK); continue; }
		sleep(50);
	}
	if (!ok) die('其他人的布局正在保存 请稍后重试');
	try { r = fn(); } catch (x) { e = type(x) == 'object' ? x.message : '' + x; }
	rmdir(LAY_LK);
	if (e != null) die(e);
	return r;
}
// 一台路由器最多 1 个主账号、10 个家人，超过 14 份就删以前的人的：先删已经不是成员的，主账号的不删
function lay_write(o) {
	let ks = keys(o.u);
	if (length(ks) > 14) {
		let f = fam_read(), w = (k) => (k == 'owner' || k == o.own || k == f?.owner ? 2 : type(f?.subs) == 'object' && exists(f.subs, k) ? 1 : 0);
		ks = sort(ks, (x, y) => w(y) - w(x) || o.u[y].at - o.u[x].at);
		for (let i = 14; i < length(ks); i++) delete o.u[ks[i]];
		ks = keys(o.u);
	}
	if (!length(ks)) unlink(LAY_F); else cmcp_writej(LAY_F, { who: join(',', ks), own: o.own, u: o.u });
}
// 现在是谁
function lay_key(o) {
	for (let u in [DEV?.uid, fam_read()?.owner, o.own]) { u = '' + (u ?? ''); if (length(u) == 12 && re_all(u, /^[a-z2-9]+$/)) return u; }
	return 'owner';
}
const lay_own = () => ROLE != 'sub';
function lay_cur(o) { return o.u[lay_key(o)] ?? (lay_own() ? o.u.owner : null) ?? null; }
function lay_same(a, b) { return sprintf('%J', a) == sprintf('%J', b); }
// 只收认得的卡片；没提到的补在后面（以后版本新加的卡片，面板会放到默认位置）；跟默认一样回 null
function lay_clean(l) {
	if (type(l) != 'object') die('布局无效');
	let L = (x) => (type(x) == 'array' ? x : []), all = [...LAY_M, ...LAY_H], o = { main: [], home: [], hide: [], pin: [], nhide: [] };
	for (let x in L(l.main)) if (index(all, x) >= 0 && index(o.main, x) < 0) push(o.main, x);
	for (let x in L(l.home)) if (index(LAY_H, x) >= 0 && index(o.main, x) < 0 && index(o.home, x) < 0) push(o.home, x);
	for (let x in LAY_M) if (index(o.main, x) < 0) push(o.main, x);
	for (let x in LAY_H) if (index(o.main, x) < 0 && index(o.home, x) < 0) push(o.home, x);
	for (let x in L(l.hide)) if (index(all, x) >= 0 && index(o.hide, x) < 0) push(o.hide, x);
	for (let k in ['pin', 'nhide']) for (let x in L(l[k])) {
		if (type(x) != 'string' || !length(x) || length(x) > 90 || match(x, /[[:cntrl:]<>"'\\]/) || length(o[k]) >= (k == 'pin' ? 30 : 150)) continue;
		if (index(o[k], x) < 0 && x != 'main' && !(k == 'nhide' && (x == 'more' || index(o.pin, x) >= 0))) push(o[k], x);
	}
	return lay_same(o, { main: LAY_M, home: LAY_H, hide: [], pin: [], nhide: [] }) ? null : o;
}
// 存一份，回存下来的。v：手机看到的是哪一次的（没带就不核对：AI）
function lay_save(l, v) {
	return lay_lock(() => {
		let o = lay_read(), k = lay_key(o), cur = lay_cur(o);
		if (v != null && +v != (cur?.v ?? 0)) return { l: cur, old: true };
		if (lay_own()) { delete o.u.owner; o.own = k == 'owner' ? '' : k; }
		let t = clock(true), n = t[0] * 1000 + (t[1] - t[1] % 1000000) / 1000000;
		if (l) o.u[k] = { ...l, at: time(), v: n > (cur?.v ?? 0) ? n : cur.v + 1 }; else delete o.u[k];
		lay_write(o);
		return { l: l ? o.u[k] : null };
	});
}
function lay_out(x) { return x ? { main: x.main, home: x.home, hide: x.hide, pin: x.pin, nhide: x.nhide, v: x.v } : null; }
P.layout_get = function() { return { l: lay_out(lay_cur(lay_read())) }; };
P.layout_set = function(a) { let r = lay_save(a?.reset ? null : lay_clean(a?.l), a?.v); return { l: lay_out(r.l), ...(r.old ? { old: true } : {}) }; };
// 官网点的「恢复默认布局」：看门狗在路由器上跑 CMCP_CLI=layout_reset，网页请求进不来（90-rpc.uc main）
function lay_reset(s) {
	return lay_lock(() => {
		let o = lay_read(), n = 0;
		for (let k in split('' + (s ?? ''), ',')) if (exists(o.u, k)) { delete o.u[k]; n++; }
		if (stat(LAY_F)) lay_write(o); // 坏掉的几条顺便清掉
		return { n };
	});
}
// 打开面板时「我是谁」顺便带上布局，不多发一次请求
const lay_who0 = P.whoami;
P.whoami = function(a) {
	let r = lay_who0(a);
	try {
		let o = lay_read(), u = '' + (DEV?.uid ?? '');
		// 主账号还没有编号的时候存的那份（家里地址、应急登录码、AI）：他用账号进来就记到他名下，以后换了主账号也不会变成别人的
		if (o.u.owner && lay_own() && length(u) == 12 && lay_key(o) == u) o = lay_lock(() => { let z = lay_read(); if (z.u.owner) { z.u[u] = z.u[u] ?? z.u.owner; delete z.u.owner; z.own = u; lay_write(z); } return z; });
		r.lay = lay_out(lay_cur(o));
	} catch (e) { r.lay = null; }
	return r;
};

/* 给 AI 用的：看、改、恢复。改的是主账号自己的那份（连接器和对话都仅主账号可以用） */
T.panel_layout = function(a) {
	// 路由器刚重启、还没人打开过面板：先问一次官网主账号是谁，不然换过主账号的会改到以前那个人的
	try { if (is_hosted() && !fam_read()) fam_view(); } catch (e) {}
	let act = '' + (a?.action ?? 'show'), cur = lay_clean(lay_cur(lay_read()) ?? {}) ?? { main: LAY_M, home: LAY_H, hide: [], pin: [], nhide: [] };
	let nm = (l, m) => (length(l) ? join('、', map(l, (x) => (m[x] ?? replace(x, /^[kg]:/, '')) + '（' + x + '）')) : '无');
	let txt = (l) => '首页：' + nm(filter(l.main, (x) => index(l.hide, x) < 0), LAY_N) + '\n概览：' + nm(filter(l.home, (x) => index(l.hide, x) < 0), LAY_N) + '\n藏起来的卡片：' + nm(l.hide, LAY_N) + '\n菜单置顶：' + nm(l.pin, LAY_P) + '\n菜单里藏起来的：' + nm(l.nhide, LAY_P);
	if (act == 'show') return txt(cur) + '\n菜单页面编号：' + join('，', map(keys(LAY_P), (k) => k + ' ' + LAY_P[k]));
	if (act == 'reset') { lay_save(null); return '已恢复默认布局。用户回到首页就能看到'; }
	if (act != 'set') die('action 只能是 show、set、reset');
	let all = [...LAY_M, ...LAY_H], G = (k, ok, tip) => {
		if (a[k] == null) return null;
		if (type(a[k]) != 'array') die(k + ' 要是数组');
		for (let x in a[k]) if (!ok(x)) die(k + ' 里的 ' + x + ' 不认识。' + tip);
		return a[k];
	};
	let ct = '卡片编号：' + join('，', map(all, (x) => x + ' ' + LAY_N[x])), pt = '先用 action=show 看页面编号', pok = (x) => type(x) == 'string' && (exists(LAY_P, x) || index(cur.pin, x) >= 0 || index(cur.nhide, x) >= 0); // 插件页（k:、g:）只认已经在用的，写不存在的不能说改好了
	let hc = G('home_cards', (x) => index(all, x) >= 0, ct), oc = G('overview_cards', (x) => index(LAY_H, x) >= 0, '只有概览自己的卡片能放回概览。' + ct), hd = G('hide', (x) => index(all, x) >= 0, ct), pi = G('menu_top', pok, pt), nh = G('menu_hide', pok, pt);
	if (hc == null && oc == null && hd == null && pi == null && nh == null) die('没写要改什么');
	let mn = hc != null ? [...hc, ...filter(cur.main, (x) => index(LAY_M, x) >= 0 && index(hc, x) < 0)] : filter(cur.main, (x) => index(oc ?? [], x) < 0);
	let home = oc != null ? [...oc, ...filter(cur.home, (x) => index(oc, x) < 0)] : [...cur.home, ...filter(cur.main, (x) => index(LAY_H, x) >= 0 && index(mn, x) < 0)];
	let l = lay_clean({ main: mn, home, hide: hd ?? cur.hide, pin: pi ?? cur.pin, nhide: nh ?? filter(cur.nhide, (x) => index(pi ?? [], x) < 0) });
	lay_save(l);
	return '改好了：\n' + (l ? txt(l) : '与默认布局相同') + '\n用户回到首页就能看到。';
};
