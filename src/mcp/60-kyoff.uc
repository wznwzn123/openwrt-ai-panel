/* ---------------- 7.1.1 第 35 项 离线操作（用户 12/26 看过方案同意，docs/1226-三项方案.md）----------------
 * 路由器离线时对かぐや说的事，恢复后由路由器执行。只有这里执行，手机不执行
 *   每件事都写成「哪一项 k、改成什么 v、说的时候是什么 was」：
 *     p:MAC 暂停到几点（0 = 恢复） · l:MAC 限速 下载,上传（0,0 = 取消） · b:MAC 不走代理 1/0 · n:MAC 名字 · g:策略组 节点 · m 代理模式 · d 指示灯 1/0
 *   不在这张表里的一律不做，所以重启、改 Wi-Fi、执行命令这类从这里进不来
 * 从两条路来：官网存的一份（手机用自己的登录钥匙封好，官网打不开也造不出来）、面板开着时直接交来的（P.off_put，照常核对通行证）
 * 逐条核对，有一条不过就不做：① 封条对、是这台手机封的 ② 手机没被移除、账号现在还有权限 ③ 编号没做过、时间没过 ④ 在上面的表里、设备和节点还在 ⑤ 说了以后没人改过
 * 30 分钟内自动做；30 分钟到 24 小时、或者被改过的，放着等人点「执行」；超过 24 小时删掉
 * 做过的编号先写进闪存再做：做到一半断电，宁可没做也不会做两次 */
const OF_F = ETC + '/offline.json', OF_IN = getenv('CMCP_OFF_IN') || '/tmp/cmcp_off_in.json', OF_FLAG = getenv('CMCP_OFF_FLAG') || '/tmp/cmcp_off', OF_LOCK = OF_FLAG + '.lock';
const OF_AUTO = 1800, OF_DAY = 86400, OF_MAX = 10, OF_ALL = 40, OF_SKEW = 120;
const OF_PM = { p: 'pause_set', l: 'rl_set', b: 'black_set', n: 'dev_rename', g: 'tools:switch_proxy', m: 'set_mode', d: 'svcsw_set' };
for (let m in ['off_state', 'off_put', 'off_list', 'off_go', 'off_undo']) push(FAM_GROUPS.view, m); // 谁都能叫，里面每一件再按各自的权限查
function of_id(s) { return type(s) == 'string' && length(s) == 16 && re_all(s, /^[a-z0-9]+$/); }
function of_int(v) { return type(v) == 'int' || (type(v) == 'double' && v == v && v > -1e15 && v < 1e15) ? aic_int(v) : null; } // 取整用 aic_int：int 在接口程序里是别的东西
function of_split(k) { let i = index('' + k, ':'); return i < 0 ? ['' + k, ''] : [substr(k, 0, i), substr(k, i + 1)]; }
function of_str(s, n) { return type(s) == 'string' && length(s) <= n && !match(s, /[[:cntrl:]]/); }
// 是不是表里的事、改成的值对不对；不对回 null
function of_clean(x) {
	if (type(x) != 'object' || !of_id(x.id) || type(x.k) != 'string') return null;
	let at = of_int(x.at), sp = of_split(x.k), t = sp[0], w = sp[1], v = x.v, now = time();
	if (at == null || at < 1600000000) return null;
	if (t == 'p' || t == 'l' || t == 'b' || t == 'n') { if (length(w) != 17 || !re_all(w, /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/)) return null; }
	else if (t == 'g') { if (!length(w) || !of_str(w, 120)) return null; }
	else if ((t != 'm' && t != 'd') || length(w) || x.k != t) return null;
	if (t == 'p') { v = of_int(v); if (v == null || v < 0 || v > at + 11 * 366 * OF_DAY) return null; }
	else if (t == 'l') { let m = type(v) == 'string' ? re_all(v, /^([0-9]+),([0-9]+)$/) : null; if (!m || length(v) > 20 || +m[1] > 10000000 || +m[2] > 10000000 || (+m[1] > 0 && +m[1] < 100) || (+m[2] > 0 && +m[2] < 100)) return null; }
	else if (t == 'b' || t == 'd') { v = of_int(v); if (v !== 0 && v !== 1) return null; }
	else if (t == 'n') { if (!of_str(v, 60)) return null; v = trim(v); }
	else if (t == 'g') { if (!of_str(v, 200) || !length(v)) return null; }
	else if (index(['rule', 'global', 'direct'], v) < 0) return null;
	let was = x.was; if (t == 'p' || t == 'b' || t == 'd') was = of_int(was); else if (type(was) != 'string' || length(was) > 300) was = null;
	return { id: x.id, at, k: x.k, v, was, nm: substr(trim(replace('' + (x.nm ?? ''), /[[:cntrl:]<>"]/g, '')), 0, 60) };
}

/* ---- 现在是什么、改成什么、写成字 ---- */
function of_led() { return length(led_list()) ? (led_off_now() ? 0 : 1) : null; }
function of_cur(k) { // 读不到回 null
	let sp = of_split(k), t = sp[0], w = sp[1];
	if (t == 'p') { let u = +(cmcp_readj('/etc/claude-mcp/pause.json', {})?.[w]?.until ?? 0); return u > time() ? aic_int(u) : 0; }
	if (t == 'l') { let o = rl_read()[w]; return aic_int(+(o?.down ?? 0)) + ',' + aic_int(+(o?.up ?? 0)); }
	if (t == 'b') return length(filter(bl_load(), (x) => x?.mac == w)) ? 1 : 0;
	if (t == 'n') { let d = CL.readj(CL.DN_PATH, {}); return '' + (d?.[w]?.name ?? ''); }
	if (t == 'g') { let g = null; try { g = api('GET', '/proxies/' + urlenc(w), null, 5); } catch (e) {} return type(g?.now) == 'string' ? g.now : null; }
	if (t == 'm') { let c = null; try { c = api('GET', '/configs', null, 5); } catch (e) {} return type(c?.mode) == 'string' ? lc(c.mode) : null; }
	return t == 'd' ? of_led() : null;
}
function of_same(k, a, b) { // 暂停：过了时间的跟没停一样
	if (a == null || b == null) return false;
	if (substr(k, 0, 2) == 'p:') { let n = time(); a = +a > n ? +a : 0; b = +b > n ? +b : 0; return a == b; }
	return '' + a == '' + b;
}
function of_do(k, v, nm) {
	let sp = of_split(k), t = sp[0], w = sp[1];
	if (t == 'p') return P.pause_set(+v > time() ? { mac: w, until: +v, name: length(nm ?? '') ? nm : null } : { mac: w, resume: true });
	if (t == 'l') { let m = split(v, ','); return P.rl_set({ mac: w, down: +m[0], up: +m[1], name: nm }); }
	if (t == 'b') {
		// 第一次用「不走代理」要重启代理插件，这里不做
		if (v == 1 && !nk_on() && !bl_custom_ready()) die('不走代理未启用');
		let ip = null; for (let i, e in lease_map()) if (e?.mac == w) ip = i;
		for (let e in bl_load()) if (e?.mac == w && !ip) ip = e.ip;
		if (v == 1 && !ip) die('设备没有 IP');
		return P.black_set({ mac: w, ip, name: nm, on: v == 1 });
	}
	if (t == 'n') return P.dev_rename({ mac: w, name: v });
	if (t == 'g') { let r = T.switch_proxy({ group: w, node: v }); nc_bump(); return r; }
	if (t == 'm') { let r = P.set_mode({ mode: v }); nc_bump(); if (!r?.live) die('代理插件未运行'); return r; }
	return P.svcsw_set({ led: { on: v == 1 } });
}
function of_text(x) {
	let t = of_split(x.k)[0], n = '「' + (length(x.nm ?? '') ? x.nm : '设备') + '」', v = x.v;
	if (t == 'p') {
		if (!(+v > 0)) return '恢复' + n + '上网';
		if (+v - x.at > 9 * 366 * OF_DAY) return '暂停' + n + '上网';
		let a = localtime(aic_int(+v)), b = localtime(time()), hm = sprintf('%02d:%02d', a.hour, a.min);
		return '暂停' + n + '上网 到 ' + (a.mday == b.mday && a.mon == b.mon ? hm : sprintf('%d月%d日 %s', a.mon, a.mday, hm));
	}
	if (t == 'l') return (v == '0,0' ? '取消限速' : '限速') + n;
	if (t == 'b') return n + (v == 1 ? '不走代理' : '恢复走代理');
	if (t == 'n') return '重命名' + n + (length(v) ? ' ' + v : '');
	if (t == 'g') return '切换到 ' + v;
	if (t == 'm') return '切换到' + ({ rule: '规则', global: '全局', direct: '直连' })[v] + '模式';
	return v == 1 ? '开启指示灯' : '关闭指示灯';
}

/* ---- 记在闪存里的：做过的编号、等确认的、做完的（撤销用） ---- */
function of_read() {
	let o = cmcp_readj(OF_F, {}), t = time(); if (type(o) != 'object') o = {};
	let r = { ids: {}, wait: [], done: [] };
	for (let k in keys(o.ids ?? {})) if (of_id(k) && t - +(o.ids[k] ?? 0) < 2 * OF_DAY) r.ids[k] = +o.ids[k];
	r.wait = filter(type(o.wait) == 'array' ? o.wait : [], (x) => of_clean(x) && t - x.at < OF_DAY);
	r.done = filter(type(o.done) == 'array' ? o.done : [], (x) => of_clean(x) && t - +(x.t ?? 0) < OF_DAY);
	return r;
}
function of_write(o) {
	let ks = keys(o.ids); if (length(ks) > 400) for (let k in slice(sort(ks, (a, b) => o.ids[a] - o.ids[b]), 0, length(ks) - 400)) delete o.ids[k];
	o.done = slice(o.done, -OF_ALL); o.wait = slice(o.wait, -OF_ALL);
	let s = sprintf('%J', o); if (writefile(OF_F + '.tmp', s) != length(s)) die('保存失败 路由器闪存可能已满');
	rename(OF_F + '.tmp', OF_F); if (trim(readfile(OF_F) ?? '') != s) die('保存失败 路由器闪存可能已满');
}
function of_in() { let l = cmcp_readj(OF_IN, []); return filter(type(l) == 'array' ? l : [], (x) => of_clean(x) && time() - x.at < OF_DAY); }
function of_in_save(l) { if (length(l)) { writefile(OF_IN + '.tmp', sprintf('%J', l)); sh('chmod 600 ' + shq(OF_IN + '.tmp')); rename(OF_IN + '.tmp', OF_IN); } else unlink(OF_IN); }
function of_flag() { if (!stat(OF_FLAG)) writefile(OF_FLAG, split(readfile('/proc/uptime') ?? '0', '.')[0]); }
function of_lock(wait) {
	for (let i = 0; i <= wait; i++) {
		if (mkdir(OF_LOCK)) return true;
		let s = stat(OF_LOCK); if (s && time() - s.mtime > 300) { sh('rm -rf ' + shq(OF_LOCK)); continue; }
		if (i < wait) sh('sleep 1');
	}
	return false;
}
function of_unlock() { sh('rmdir ' + shq(OF_LOCK) + ' 2>/dev/null'); }
function of_off() { return index(P.remote_flags().off, 'offline') >= 0; } // 官网远程数据里的总开关

/* ---- 核对 ---- */
let OF_DEVS = null;
function of_known(mac) { // 家里有没有这台（离线过的也算）；家人只看得到自己的
	if (OF_DEVS?.who != DEV_ID) { OF_DEVS = { who: DEV_ID, m: {} }; for (let d in (P.devices().devices ?? [])) if (d.mac) OF_DEVS.m[lc(d.mac)] = 1; for (let k in CL.readj(CL.DN_PATH, {}) ?? {}) if (!own_only()) OF_DEVS.m[k] = 1; }
	return !!OF_DEVS.m[mac];
}
// 换成那台手机的身份再查权限，跟它自己发请求一样；回 null = 能做
function of_who(dev, uid) {
	let d = devs_read()[dev];
	if (type(d) != 'object' || dev_lan_gone(d) || (d.uid ?? null) != (uid ?? null)) return '无权限';
	DEV_ID = dev; DEV = d;
	if (is_hosted() && fam_check()) return '无权限';
	return null;
}
function of_may(x) {
	let sp = of_split(x.k), t = sp[0], w = sp[1], m = OF_PM[t];
	if (!m || (is_hosted() && !fam_allowed(m, null)) || svc_gate({ method: 'panel/' + m }, null)) return '无权限';
	if (t == 'p' || t == 'l' || t == 'b' || t == 'n') { try { own_check(w); if (t == 'p') own_guard_pause(w); } catch (e) { return '无权限'; } if (!of_known(w)) return '设备不存在'; }
	if (t == 'p' && +x.v > 0 && +x.v <= time()) return '已过期';
	if (time() - x.at >= OF_DAY) return '已过期';
	return null;
}
// 节点在不在：0 不在，1 在，null 代理插件还没起来
function of_node(x) {
	let sp = of_split(x.k), t = sp[0], w = sp[1]; if (t != 'g') return 1;
	let g = null; try { g = api('GET', '/proxies', null, 8)?.proxies; } catch (e) {}
	if (type(g) != 'object') return null;
	return g[w]?.type == 'Selector' && index(g[w].all ?? [], x.v) >= 0 ? 1 : 0;
}
// 做一件；o 是闪存那份。编号先记下再做
function of_exec(o, x, cur) {
	let r = { id: x.id, at: x.at, k: x.k, v: x.v, was: x.was, nm: x.nm, dev: x.dev, uid: x.uid, t: time() };
	o.ids[x.id] = time(); of_write(o);
	if (of_same(x.k, cur, x.v)) r.st = '已执行'; // 本来就是这样：不用动，也没有可撤销的
	else { let bad = false; try { of_do(x.k, x.v, x.nm); } catch (e) { bad = !of_same(x.k, of_cur(x.k), x.v); } if (bad) r.st = '执行失败'; else { r.st = '已执行'; r.un = cur; } } // 报了错但已经改成了的，算做了，留着能撤销
	push(o.done, r); return r;
}
function of_note(o, x, st) { o.ids[x.id] = time(); let r = { ...x, t: time(), st }; push(o.done, r); return r; }

/* ---- 官网存的那份 ---- */
function of_http(m, q) {
	let c = is_hosted() ? hub_conf(true) : null; if (!c?.URL || !c?.RKEY) return null;
	let r = sh(sprintf('curl -s -m 20 --connect-timeout 8 -X %s %s', m, shq(c.URL + '/off/' + c.RKEY + (q ?? '')))), o = null;
	try { o = json(r.out); } catch (e) {} return type(o) == 'object' && o.ok ? o : null;
}
// 打开封条：钥匙 = sha256('cmcp-off|手机编号.手机钥匙')，格式跟对话记录一样（cmcp-bkcrypt chopen）。刚换过钥匙的，换之前封的也认
function of_open(e) {
	let dev = '' + (e?.dev ?? ''), uid = '' + (e?.uid ?? ''), d = length(dev) == 8 && re_all(dev, /^[a-z0-9]+$/) ? devs_read()[dev] : null;
	if (type(d) != 'object' || !of_id(e?.id) || length(uid) != 12 || !re_all(uid, /^[a-z2-9]+$/) || d.uid != uid || type(e.d) != 'string' || length(e.d) > 4000) return null;
	for (let s in [d.s, d.ps]) {
		if (type(s) != 'string' || length(s) != 32) continue;
		let h = hash_str('cmcp-off|' + dev + '.' + s), z = null; if (length(h) != 64) return null;
		let t = tk_dir(); try { writefile(t + '/k', h + '\n' + h + '\n'); writefile(t + '/0.e', b64dec(e.d) ?? ''); sh(sprintf('%s chopen %s %s %s 2>/dev/null', TK_BKC, shq(t + '/k'), uid, shq(t))); z = json(readfile(t + '/0.t') ?? 'null'); } catch (x) {} sh('rm -rf ' + shq(t));
		let x = type(z) == 'object' && z.off == 1 && z.dev == dev && z.uid == uid && z.id == e.id ? of_clean(z) : null;
		if (x && (s == d.s || x.at <= +(d.rot ?? 0) + OF_SKEW)) return { ...x, dev, uid };
	}
	return null;
}

function of_push(uid, title, l) {
	try { sh(sprintf('CMCP_NOLOG=1 %s/cmcp-notify ok offline %s %s offline %s', SBIN, shq(title), shq(l), shq(uid ?? ''))); } catch (e) {}
}
// 离线多久：从说的那一刻到路由器回来（最早那件）
function of_gap(l) { let m = 0; for (let x in l) if ((x.gap ?? 0) > m) m = x.gap; return m; }
function of_mins(s) { let m = aic_int((s + 59) / 60); return m < 120 ? m + ' 分钟' : aic_int(m / 60) + ' 小时'; }

/* ---- 看门狗叫的：网稳定 1 分钟以后跑一次。回 { left } = 还有没有要再来的 ---- */
function of_run() {
	if (!of_lock(0)) return { left: 1 };
	let left = 0, did = [], hold = [], sd = DEV, sid = DEV_ID, err = null;
	try {
		let h = of_http('GET'), now = time(), o = of_read(), l = [], ack = [];
		if (of_off()) { if (h) for (let e in h.l) push(ack, '' + e.id); of_in_save([]); if (length(ack)) of_http('DELETE', '?id=' + join(',', filter(ack, of_id))); of_unlock(); unlink(OF_FLAG); return { left: 0, off: 1 }; }
		if (is_hosted()) {
			if (!h) { of_unlock(); return { left: 1, why: 'hub' }; }
			// 刚通电、时间还没对好：等下一分钟
			let d = +(h.now ?? 0) / 1000 - now; if (d > OF_SKEW || d < -OF_SKEW) { of_unlock(); return { left: 1, why: 'clock' }; }
			fam_fetch(true); let v = fam_read(); if (!v || v.age > 60) { of_unlock(); return { left: 1, why: 'fam' }; } // 权限要按最新的名单查
			for (let e in slice(type(h.l) == 'array' ? h.l : [], 0, OF_ALL)) {
				if (!of_id(e?.id)) continue;
				if (o.ids[e.id]) { push(ack, e.id); continue; } // 做过的，官网又给了一遍
				let x = of_open(e); if (!x) { push(ack, e.id); continue; } // 封条不对：不做，也不记编号（不然塞一堆假的能把真做过的编号挤掉）
				push(l, x);
			}
		}
		for (let x in of_in()) if (!o.ids[x.id] && !length(filter(l, (y) => y.id == x.id))) push(l, x);
		for (let i = 0; i < length(l); i++) l[i].no = i; // 同一秒说的，按存的先后
		l = sort(l, (a, b) => (a.at - b.at) || (a.no - b.no));
		let mine = {}, stuck = {}, rest = [];
		for (let x in l) {
			if (o.ids[x.id]) continue; // 同一批里重复的
			if (x.at > now + OF_SKEW) { left = 1; push(rest, x); continue; } // 说的时间还没到：路由器的时间没对好
			let who = (x.uid ?? '') + '|' + (x.uid ? '' : x.dev), why = of_who(x.dev, x.uid) ?? of_may(x); x.gap = now - x.at;
			if (!why) { let n = of_node(x); if (n == 0) why = '节点不存在'; else if (n == null) { if (now - x.at < OF_AUTO) { left = 1; push(rest, x); stuck[x.k] = 2; continue; } } }
			if (why) { of_note(o, x, why); push(ack, x.id); continue; }
			if (stuck[x.k] == 2) { left = 1; push(rest, x); continue; }
			let cur = of_cur(x.k), base = mine[x.k]?.who == who ? mine[x.k].v : x.was, late = now - x.at > OF_AUTO, chg = cur == null || (!of_same(x.k, cur, base) && !of_same(x.k, cur, x.v));
			if (late || chg || stuck[x.k]) { stuck[x.k] = 1; x.why = chg ? 'chg' : 'late'; o.ids[x.id] = now; push(o.wait, x); push(hold, x); push(ack, x.id); continue; }
			let r = of_exec(o, x, cur); push(ack, x.id); if (r.st == '已执行') { mine[x.k] = { who, v: x.v }; push(did, r); }
		}
		of_write(o); of_in_save(filter(rest, (x) => length(filter(of_in(), (y) => y.id == x.id))));
		if (length(ack) && is_hosted()) of_http('DELETE', '?id=' + join(',', ack));
	} catch (e) { err = type(e) == 'object' ? e.message : '' + e; left = 1; }
	DEV = sd; DEV_ID = sid; ROLE = 'owner'; of_unlock(); if (!left) unlink(OF_FLAG);
	let us = {}, add = (l, i) => { for (let x in l) { let u = x.uid ?? ''; us[u] ??= [[], []]; push(us[u][i], x); } }; add(did, 0); add(hold, 1);
	for (let u, g in us) {
		if (length(g[0])) of_push(u, '已执行离线操作', join('\n', map(g[0], of_text)));
		if (length(g[1])) of_push(u, length(g[1]) + ' 项离线操作等待确认', '路由器离线 ' + of_mins(of_gap(g[1])));
	}
	return { left, did: length(did), hold: length(hold), ...(err != null ? { err } : {}) };
}

/* ---- 面板 ---- */
function of_mine(x) { return DEV?.uid ? x.uid == DEV.uid : !x.uid && x.dev == DEV_ID; }
function of_need() { if (!DEV || !DEV_ID) die('请先登录'); }
// 说的时候要知道「原来是什么」：面板连着的时候读一份留着。没写的就是没设过；节点面板自己有
P.off_state = function() {
	let on = !of_off(), st = {}, t = time(), ok = (m) => !own_only() || own_mine()[m];
	let pz = cmcp_readj('/etc/claude-mcp/pause.json', {}); for (let m in pz) if (ok(m) && +(pz[m]?.until ?? 0) > t) st['p:' + m] = aic_int(+pz[m].until);
	let rl = rl_read(); for (let m in rl) if (ok(m)) st['l:' + m] = of_cur('l:' + m);
	for (let e in bl_load()) if (e?.mac && ok(e.mac)) st['b:' + e.mac] = 1;
	let dn = CL.readj(CL.DN_PATH, {}); for (let m in dn) if (ok(m) && length(dn[m]?.name ?? '')) st['n:' + m] = dn[m].name;
	st.m = of_cur('m'); st.d = of_cur('d');
	let s = { uid: null }; try { s = P.push_id(); } catch (e) {}
	return { on, now: t, st, black: nk_on() || bl_custom_ready(), uid: s.uid, sig: s.sig ?? null, dev: DEV_ID };
};
// 面板开着等到路由器回来：直接交过来。del：说了又取消的，官网那份可能还没删掉
P.off_put = function(a) {
	of_need(); if (of_off()) die('功能暂不可用');
	if (!of_lock(12)) die('路由器繁忙 请稍后重试');
	let e = null, n = 0;
	try {
		let o = of_read(), l = of_in(), ch = false;
		for (let id in slice(type(a?.del) == 'array' ? a.del : [], 0, 20)) if (of_id(id)) { let y = filter([...l, ...o.wait], (x) => x.id == id)[0]; if (y && !of_mine(y)) continue; if (!o.ids[id] || y) { o.ids[id] = time(); o.wait = filter(o.wait, (x) => x.id != id); l = filter(l, (x) => x.id != id); ch = true; } }
		for (let z in slice(type(a?.l) == 'array' ? a.l : [], 0, OF_MAX)) {
			let x = of_clean(z); if (!x || o.ids[x.id] || length(filter(l, (y) => y.id == x.id)) || length(filter(l, of_mine)) >= OF_MAX || length(l) >= OF_ALL) continue;
			push(l, { ...x, dev: DEV_ID, uid: DEV?.uid ?? null }); n++;
		}
		if (ch) of_write(o); of_in_save(l); if (length(l)) of_flag();
	} catch (x) { e = x; }
	of_unlock(); if (e) die(type(e) == 'object' ? e.message : '' + e);
	return { ok: true, n };
};
P.off_list = function() {
	of_need(); let o = of_read(), v = (x) => ({ id: x.id, at: x.at, k: x.k, v: x.v, nm: x.nm, s: of_text(x), t: x.t ?? 0, st: x.st ?? null, un: x.st == '已执行' && x.un != null && !x.off, off: !!x.off, why: x.why ?? null }), w = filter(o.wait, of_mine);
	return { on: !of_off(), now: time(), wait: map(w, v), gap: of_gap(w), done: map(filter(o.done, of_mine), v), soon: map(filter(of_in(), of_mine), (x) => x.id) };
};
// 等确认的：yes 执行，不然删掉。用点的这台手机现在的权限再查一遍
P.off_go = function(a) {
	of_need(); if (!of_lock(12)) die('路由器繁忙 请稍后重试');
	let e = null; try {
		let o = of_read(), ids = type(a?.ids) == 'array' ? a.ids : [], l = filter(o.wait, (x) => of_mine(x) && index(ids, x.id) >= 0);
		o.wait = filter(o.wait, (x) => !length(filter(l, (y) => y.id == x.id))); of_write(o);
		if (a?.yes) for (let x in l) { let why = of_may(x); if (!why) { let n = of_node(x); why = n == 0 ? '节点不存在' : n == null ? '执行失败' : null; } if (why) of_note(o, x, why); else of_exec(o, x, of_cur(x.k)); }
		of_write(o);
	} catch (x) { e = x; }
	of_unlock(); if (e) die(type(e) == 'object' ? e.message : '' + e);
	return P.off_list();
};
// 撤销：24 小时内，后来没人再改过才放回去
P.off_undo = function(a) {
	of_need(); if (!of_lock(12)) die('路由器繁忙 请稍后重试');
	let e = null, r = []; try {
		let o = of_read(), ids = type(a?.ids) == 'array' ? a.ids : [], l = filter(o.done, (x) => of_mine(x) && index(ids, x.id) >= 0 && x.st == '已执行' && x.un != null && !x.off);
		for (let i = length(l) - 1; i >= 0; i--) { // 后做的先撤
			let x = l[i], t = of_split(x.k)[0], m = OF_PM[t], st = '已撤销';
			if (is_hosted() && !fam_allowed(m, null)) st = '无权限';
			else if (!of_same(x.k, of_cur(x.k), x.v)) st = '已被修改';
			else try { of_do(x.k, x.un, x.nm); x.off = 1; } catch (y) { st = '撤销失败'; }
			push(r, { id: x.id, st });
		}
		of_write(o);
	} catch (x) { e = x; }
	of_unlock(); if (e) die(type(e) == 'object' ? e.message : '' + e);
	return { ...P.off_list(), r };
};
