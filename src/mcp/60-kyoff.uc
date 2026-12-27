/* ---------------- 7.1.1 第 35 项 离线操作（用户 12/26 看过方案同意，docs/1226-三项方案.md）----------------
 * 路由器离线时对かぐや说的事，恢复后由路由器执行。只有这里执行，手机不执行
 *   每件事都写成「哪一项 k、改成什么 v、说的时候是什么 was」：
 *     p:MAC 暂停到几点（0 = 恢复） · l:MAC 限速 下载,上传（0,0 = 取消） · b:MAC 不走代理 1/0 · n:MAC 名字 · g:策略组 节点 · m 代理模式 · d 指示灯 1/0
 *   不在这张表里的一律不做，所以重启、改 Wi-Fi、执行命令这类从这里进不来
 * 从两条路来：官网存的一份（手机用自己的登录钥匙封好，官网打不开也造不出来）、面板开着时直接交来的（P.off_put，照常核对通行证）
 * 逐条核对，有一条不过就不做：① 封条对、是这台手机封的 ② 手机没被移除、账号现在还有权限 ③ 编号没做过、时间没过 ④ 在上面的表里、设备和节点还在 ⑤ 说了以后没人改过
 * 30 分钟内自动做；30 分钟到 24 小时、或者被改过的，放着等人点「执行」；超过 24 小时删掉
 * 做过的编号先写进闪存再做：做到一半断电，宁可没做也不会做两次，恢复后看一眼现在是什么，写清楚做成了没有
 * 12/27 安全复查改的看 docs/1227-会话交接-4.md，每一条在 cloud/test/test_cgi_offline.mjs「复」那一段都有测试 */
const OF_F = ETC + '/offline.json', OF_IN = getenv('CMCP_OFF_IN') || '/tmp/cmcp_off_in.json', OF_FLAG = getenv('CMCP_OFF_FLAG') || '/tmp/cmcp_off', OF_LOCK = OF_FLAG + '.lock', OF_TCH = getenv('CMCP_OFF_TCH') || '/tmp/cmcp_off_t.json';
const OF_AUTO = 1800, OF_DAY = 86400, OF_MAX = 10, OF_ALL = 40, OF_SKEW = 120, OF_IDS = 100, OF_KEEP = 20; // 每个人最多记 100 个编号、等确认的和做完的各 20 件：只会挤掉自己的
let OF_RUN = false; // 正在做离线操作
const OF_PM = { p: 'pause_set', l: 'rl_set', b: 'black_set', n: 'dev_rename', g: 'tools:switch_proxy', m: 'set_mode', d: 'svcsw_set' };
for (let m in ['off_state', 'off_put', 'off_list', 'off_go', 'off_undo']) push(FAM_GROUPS.view, m); // 谁都能叫，里面每一件再按各自的权限查
function of_id(s) { return type(s) == 'string' && length(s) == 16 && re_all(s, /^[a-z0-9]+$/); }
function of_int(v) { return type(v) == 'int' || (type(v) == 'double' && v == v && v > -1e15 && v < 1e15) ? aic_int(v) : null; } // 取整用 aic_int：int 在接口程序里是别的东西
function of_split(k) { let i = index('' + k, ':'); return i < 0 ? ['' + k, ''] : [substr(k, 0, i), substr(k, i + 1)]; }
function of_own(x) { return x?.uid ? x.uid : '@' + (x?.dev ?? ''); } // 是谁的：有账号按账号，没有按手机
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
function of_hm(t) { let a = localtime(aic_int(+t)), b = localtime(time()), hm = sprintf('%02d:%02d', a.hour, a.min); return a.mday == b.mday && a.mon == b.mon ? hm : sprintf('%d月%d日 %s', a.mon, a.mday, hm); }
// 几点说的（用户 12/27 14:4x：不写「路由器离线 52 分钟」，写「保存于 20:40」）；几件不是同一分钟说的写成一段
function of_when(l) { let a = null, b = null; for (let x in l) { if (a == null || x.at < a) a = x.at; if (b == null || x.at > b) b = x.at; } if (a == null) return ''; let p = of_hm(a), q = of_hm(b); return '保存于 ' + p + (p == q ? '' : '–' + q); }
function of_text(x) {
	let t = of_split(x.k)[0], n = '「' + (length(x.nm ?? '') ? x.nm : '设备') + '」', v = x.v;
	if (t == 'p') {
		if (!(+v > 0)) return '恢复' + n + '上网';
		if (+v - x.at > 9 * 366 * OF_DAY) return '暂停' + n + '上网';
		return '暂停' + n + '上网 到 ' + of_hm(v);
	}
	if (t == 'l') return (v == '0,0' ? '取消限速' : '限速') + n;
	if (t == 'b') return n + (v == 1 ? '不走代理' : '恢复走代理');
	if (t == 'n') return '重命名' + n + (length(v) ? ' ' + v : '');
	if (t == 'g') return '切换到 ' + v;
	if (t == 'm') return '切换到' + ({ rule: '规则', global: '全局', direct: '直连' })[v] + '模式';
	return v == 1 ? '开启指示灯' : '关闭指示灯';
}

/* ---- 记在闪存里的：做过和取消了的编号 ids[编号] = [几点, 谁的, 1 = 取消的]、等确认的、做完的（撤销用；st 是 null = 正在做） ---- */
function of_read() {
	let o = cmcp_readj(OF_F, {}), t = time(); if (type(o) != 'object') o = {};
	let r = { ids: {}, wait: [], done: [] };
	// 不按时间删：路由器刚通电时间不对，那时记的编号会被当成很久以前的
	for (let k in keys(o.ids ?? {})) if (of_id(k) && type(o.ids[k]) == 'array') r.ids[k] = [+(o.ids[k][0] ?? 0), '' + (o.ids[k][1] ?? ''), o.ids[k][2] ? 1 : 0];
	r.wait = filter(type(o.wait) == 'array' ? o.wait : [], (x) => of_clean(x) && t - x.at < OF_DAY);
	r.done = filter(type(o.done) == 'array' ? o.done : [], (x) => of_clean(x) && t - +(x.t ?? 0) < OF_DAY);
	return r;
}
function of_cap(l, n) { let c = {}, s = {}; for (let x in l) c[of_own(x)] = (c[of_own(x)] ?? 0) + 1; return filter(l, (x) => { let w = of_own(x); s[w] = (s[w] ?? 0) + 1; return s[w] > c[w] - n; }); } // 每个人只留最后 n 件。22.03 的 ucode 用 unshift 会把列表弄空，不能用
function of_write(o) {
	let c = {}, n = 0; for (let k in sort(keys(o.ids), (a, b) => o.ids[b][0] - o.ids[a][0])) { let w = o.ids[k][1]; c[w] = (c[w] ?? 0) + 1; n++; if (c[w] > OF_IDS || n > 8 * OF_IDS) delete o.ids[k]; }
	o.done = of_cap(o.done, OF_KEEP); o.wait = of_cap(o.wait, OF_KEEP);
	let s = sprintf('%J', o), old = readfile(OF_F); if (old == s || (old == null && !n && !length(o.done) && !length(o.wait))) return; // 没变就不写闪存
	if (writefile(OF_F + '.tmp', s) != length(s)) { unlink(OF_F + '.tmp'); die('保存失败 路由器闪存可能已满'); }
	rename(OF_F + '.tmp', OF_F); if (readfile(OF_F) != s) die('保存失败 路由器闪存可能已满');
}
function of_mark(o, x, cut) { o.ids[x.id] = [time(), of_own(x), cut ? 1 : 0]; }
function of_had(o, x) { let e = o.ids[x.id]; return !!e && e[1] == of_own(x); } // 别人记的同一个编号不算
function of_up() { return +(split(readfile('/proc/uptime') ?? '0', '.')[0]); }
function of_in() { let l = cmcp_readj(OF_IN, []); return filter(type(l) == 'array' ? l : [], (x) => of_clean(x) && time() - x.at < OF_DAY && of_up() - +(x.up ?? 0) < OF_DAY); } // up：收下时开机多久。路由器时间不对也不会一直排着
function of_in_save(l) { if (length(l)) { writefile(OF_IN + '.tmp', sprintf('%J', l)); sh('chmod 600 ' + shq(OF_IN + '.tmp')); rename(OF_IN + '.tmp', OF_IN); } else unlink(OF_IN); }
function of_flag() { if (!stat(OF_FLAG)) writefile(OF_FLAG, '' + of_up()); }
function of_lock(wait) {
	for (let i = 0; i <= wait; i++) {
		if (mkdir(OF_LOCK)) return true;
		let s = stat(OF_LOCK); if (s && time() - s.mtime > 300) { sh('rm -rf ' + shq(OF_LOCK)); continue; }
		if (i < wait) sh('sleep 1');
	}
	return false;
}
function of_beat() { sh('touch ' + shq(OF_LOCK)); } // 每做一件碰一下：件数多、代理插件回得慢时超过 5 分钟，别的进程不会当成卡死了进来再做一遍
function of_unlock() { sh('rmdir ' + shq(OF_LOCK) + ' 2>/dev/null'); }
function of_off() { return index(P.remote_flags().off, 'offline') >= 0; } // 官网远程数据里的总开关

/* ---- 核对 ---- */
let OF_DEVS = null;
// 家里有没有这台（离线过的也算）；归不归他管前面查过了。不能用 P.devices：家人打开面板时它会把「正在开面板的那台」算到他名下，
// 这里没人在开面板，会把别人的设备算给他（12/27 复查）
function of_known(mac) {
	if (!OF_DEVS) { OF_DEVS = {}; for (let d in (OWN_DEVICES().devices ?? [])) if (d.mac) OF_DEVS[lc(d.mac)] = 1; for (let k in CL.readj(CL.DN_PATH, {}) ?? {}) OF_DEVS[k] = 1; }
	return !!OF_DEVS[mac];
}
// 换成那台手机的身份再查权限，跟它自己发请求一样；回 null = 能做
function of_who(dev, uid) {
	let d = devs_read()[dev];
	if (type(d) != 'object' || dev_lan_gone(d) || (d.uid ?? null) != (uid ?? null)) return '无权限';
	DEV_ID = dev; DEV = d;
	if (is_hosted() && fam_check()) return '无权限';
	return null;
}
function of_perm(x) { // 现在的这个人能不能动这一项；撤销也走这里
	let sp = of_split(x.k), t = sp[0], w = sp[1], m = OF_PM[t];
	if (!m || (is_hosted() && !fam_allowed(m, null)) || svc_gate({ method: 'panel/' + m }, null)) return '无权限';
	if (t == 'p' || t == 'l' || t == 'b' || t == 'n') { try { own_check(w); if (t == 'p') own_guard_pause(w); } catch (e) { return '无权限'; } }
	return null;
}
function of_may(x) {
	let why = of_perm(x), sp = of_split(x.k); if (why) return why;
	if (length(sp[1]) && sp[0] != 'g' && !of_known(sp[1])) return '设备不存在';
	if (sp[0] == 'p' && +x.v > 0 && +x.v <= time()) return '已过期';
	return time() - x.at >= OF_DAY ? '已过期' : null;
}
// 节点在不在：0 不在，1 在，null 代理插件还没起来（换模式也要它在跑，不然只改了设置，下次启动才变）
function of_node(x) {
	let sp = of_split(x.k), t = sp[0], w = sp[1]; if (t == 'm') return of_cur('m') == null ? null : 1; if (t != 'g') return 1;
	let g = null; try { g = api('GET', '/proxies', null, 8)?.proxies; } catch (e) {}
	if (type(g) != 'object') return null;
	return g[w]?.type == 'Selector' && index(g[w].all ?? [], x.v) >= 0 ? 1 : 0;
}
// 做一件；o 是闪存那份。编号和「正在做」先写进闪存、真的落盘了再做
function of_exec(o, x, cur) {
	let same = of_same(x.k, cur, x.v), r = { id: x.id, at: x.at, k: x.k, v: x.v, was: x.was, nm: x.nm, dev: x.dev, uid: x.uid, t: time(), st: null };
	if (!same) r.un = cur;
	of_mark(o, x); push(o.done, r); of_flag();
	try { of_write(o); } catch (e) { delete o.ids[x.id]; o.done = filter(o.done, (y) => y != r); die(type(e) == 'object' ? e.message : '' + e); } // 写不进去：没做，下次再来
	if (same) { r.st = '已执行'; return r; } // 本来就是这样：不用动，也没有可撤销的
	sh('sync'); let bad = false; try { of_do(x.k, x.v, x.nm); } catch (e) { bad = !of_same(x.k, of_cur(x.k), x.v); } // 报了错但已经改成了的，算做了，留着能撤销
	if (bad) { r.st = '执行失败'; delete r.un; } else r.st = '已执行';
	return r;
}
function of_note(o, x, st) { of_mark(o, x); let r = { ...x, t: time(), st }; push(o.done, r); return r; }
// 上次做到一半断电、被系统结束的：看现在是什么，写清楚做成了没有，不再做。读不到（代理插件还没起来）等下次，30 分钟还读不到算没做成。回 1 = 还有没查清的
function of_fix(o) {
	let left = 0;
	for (let x in o.done) {
		if (x.st != null) continue;
		let cur = null; try { cur = of_cur(x.k); } catch (e) {}
		if (cur == null && time() - +(x.t ?? 0) < OF_AUTO) { left = 1; continue; }
		if (of_same(x.k, cur, x.v)) x.st = '已执行'; else { x.st = '执行失败'; delete x.un; }
	}
	return left;
}

/* ---- 谁动过哪一项、几点动的（只放内存）：改过又改回来的、又点了一次原来的，都算「说了以后有人改过」，离线说的就先问。离线操作自己做的不算 ---- */
function of_touch(k) {
	if (OF_RUN || !k) return;
	try { let m = cmcp_readj(OF_TCH, {}); if (type(m) != 'object') m = {}; m[k] = time(); let ks = keys(m); if (length(ks) > 200) for (let y in slice(sort(ks, (a, b) => m[a] - m[b]), 0, length(ks) - 200)) delete m[y]; cmcp_writej(OF_TCH, m); } catch (e) {}
}
{
	let mac = (t) => (a) => (a?.mac ? t + ':' + lc(trim('' + a.mac)) : null), wrap = (o, n, key) => { let f = o[n]; if (type(f) == 'function') o[n] = function(a) { let r = f(a); of_touch(key(a)); return r; }; };
	wrap(P, 'pause_set', mac('p')); wrap(P, 'rl_set', mac('l')); wrap(P, 'black_set', mac('b')); wrap(P, 'dev_rename', (a) => (a?.name != null ? mac('n')(a) : null));
	wrap(P, 'set_mode', (a) => 'm'); wrap(T, 'set_mode', (a) => 'm'); wrap(T, 'switch_proxy', (a) => 'g:' + a?.group); wrap(P, 'svcsw_set', (a) => (a?.led ? 'd' : null));
}

/* ---- 官网存的那份 ---- */
function of_http(m, q) {
	let c = is_hosted() ? hub_conf(true) : null; if (!c?.URL || !c?.RKEY) return null;
	let r = sh(sprintf('curl -s -m 20 --connect-timeout 8 -X %s %s', m, shq(c.URL + '/off/' + c.RKEY + (q ?? '')))), o = null;
	try { o = json(r.out); } catch (e) {} return type(o) == 'object' && o.ok ? o : null;
}
// 打开封条：钥匙 = sha256('cmcp-off|手机编号.手机钥匙')，格式跟对话记录一样（cmcp-bkcrypt chopen）。刚换过钥匙的，换之前封的也认；
// 新钥匙一次都没用过的（su 是 0：换的那次正好断网，手机没收到），手机手上还是旧的，照样认，跟登录一样（26-pass.uc dev_renew）
function of_open(e) {
	let dev = '' + (e?.dev ?? ''), uid = '' + (e?.uid ?? ''), d = length(dev) == 8 && re_all(dev, /^[a-z0-9]+$/) ? devs_read()[dev] : null;
	if (type(d) != 'object' || !of_id(e?.id) || length(uid) != 12 || !re_all(uid, /^[a-z2-9]+$/) || d.uid != uid || type(e.d) != 'string' || length(e.d) > 4000) return null;
	for (let s in [d.s, d.ps]) {
		if (type(s) != 'string' || length(s) != 32) continue;
		let h = hash_str('cmcp-off|' + dev + '.' + s), z = null; if (length(h) != 64) return null;
		let t = tk_dir(), b = b64dec(e.d) ?? '', ok = writefile(t + '/k', h + '\n' + h + '\n') != null && writefile(t + '/0.e', b) == length(b) && sh(sprintf('%s chopen %s %s %s 2>/dev/null', TK_BKC, shq(t + '/k'), uid, shq(t))).code == 0;
		try { z = json(readfile(t + '/0.t') ?? 'null'); } catch (x) {} sh('rm -rf ' + shq(t)); if (!ok) die('无法解密'); // 内存满了、程序没跑起来：不是封条不对，下次再来，不能当成假的删掉
		let x = type(z) == 'object' && z.off == 1 && z.dev == dev && z.uid == uid && z.id == e.id ? of_clean(z) : null;
		if (x && (s == d.s || !d.su || x.at <= +(d.rot ?? 0) + OF_SKEW)) return { ...x, dev, uid, hub: 1 };
	}
	return null;
}

function of_push(uid, title, l) {
	try { sh(sprintf('CMCP_NOLOG=1 %s/cmcp-notify ok offline %s %s offline %s', SBIN, shq(title), shq(l), shq(uid ?? ''))); } catch (e) {}
}

/* ---- 看门狗叫的：网稳定 1 分钟以后跑一次。回 { left } = 还有没有要再来的 ---- */
function of_run() {
	if (!of_lock(0)) return { left: 1 };
	let left = 0, did = [], hold = [], sd = DEV, sid = DEV_ID, err = null, why0 = (e) => (type(e) == 'object' ? e.message : '' + e);
	try {
		let h = of_http('GET'), now = time(), o = of_read(), l = [], ack = [], hub = is_hosted();
		if (of_off()) { if (h) for (let e in h.l) push(ack, '' + e.id); of_in_save([]); if (length(ack)) of_http('DELETE', '?id=' + join(',', filter(ack, of_id))); of_unlock(); unlink(OF_FLAG); return { left: 0, off: 1 }; }
		if (hub) {
			if (!h) { of_unlock(); return { left: 1, why: 'hub' }; }
			// 刚通电、时间还没对好：等下一分钟
			let d = +(h.now ?? 0) / 1000 - now; if (d > OF_SKEW || d < -OF_SKEW) { of_unlock(); return { left: 1, why: 'clock' }; }
			fam_fetch(true); let v = fam_read(); if (!v || v.age > 60) { of_unlock(); return { left: 1, why: 'fam' }; } // 权限要按最新的名单查
			for (let e in slice(type(h.l) == 'array' ? h.l : [], 0, OF_ALL)) {
				if (!of_id(e?.id)) continue;
				let x = null; try { x = of_open(e); } catch (z) { err = why0(z); left = 1; continue; }
				if (!x || of_had(o, x)) { push(ack, e.id); continue; } // 封条不对：不做，也不记编号；做过、取消了的，官网又给了一遍：不做
				push(l, x);
			}
		}
		for (let x in of_in()) if (!of_had(o, x) && !length(filter(l, (y) => y.id == x.id && of_own(y) == of_own(x)))) push(l, x);
		for (let i = 0; i < length(l); i++) l[i].no = i; // 同一秒说的，按存的先后
		l = sort(l, (a, b) => (a.at - b.at) || (a.no - b.no));
		let mine = {}, stuck = {}, rest = [], tch = cmcp_readj(OF_TCH, {}), one = (x) => {
			if (of_had(o, x)) return; // 同一批里重复的
			let who = of_own(x), ahead = x.at > now + OF_SKEW;
			if (ahead && (!hub || x.at <= now + 600)) { left = 1; push(rest, x); return; } // 说的时间还没到：自建版等路由器把时间对好；托管版时间对过了，差几分钟的等着，差得多的不排，下面当成要确认的
			if (ahead) x.at = now;
			let why = of_who(x.dev, x.uid) ?? of_may(x), cur = null, wait = x.hub && !!DEV?.lk; // 开了面板锁的手机：官网来的那份没输过锁，等他打开面板再确认
			if (!why) { let n = of_node(x); if (n == 0) why = '节点不存在'; else if (n == null && now - x.at < OF_AUTO) { left = 1; push(rest, x); stuck[x.k] = 2; return; } }
			if (why) { of_note(o, x, why); push(ack, x.id); return; }
			if (stuck[x.k] == 2) { left = 1; push(rest, x); return; }
			cur = of_cur(x.k); let base = mine[x.k]?.who == who ? mine[x.k].v : x.was, late = ahead || now - x.at > OF_AUTO;
			let chg = cur != null && !of_same(x.k, cur, x.v) && (!of_same(x.k, cur, base) || +(tch?.[x.k] ?? 0) > x.at + 5);
			if (wait || late || chg || cur == null || stuck[x.k]) { stuck[x.k] = 1; x.why = chg ? 'chg' : 'late'; of_mark(o, x); push(o.wait, x); push(hold, x); push(ack, x.id); return; }
			let r = of_exec(o, x, cur); push(ack, x.id); if (r.st == '已执行') { mine[x.k] = { who, v: x.v }; push(did, r); }
		};
		if (of_fix(o)) left = 1;
		OF_RUN = true; for (let x in l) { of_beat(); try { one(x); } catch (e) { err = why0(e); left = 1; push(rest, x); stuck[x.k] = 2; } } // 一件出错不耽误别的，下次再来
		of_write(o); of_in_save(filter(rest, (x) => length(filter(of_in(), (y) => y.id == x.id))));
		if (length(ack) && hub) of_http('DELETE', '?id=' + join(',', ack));
	} catch (e) { err = why0(e); left = 1; }
	OF_RUN = false; DEV = sd; DEV_ID = sid; ROLE = 'owner'; of_unlock(); if (!left) unlink(OF_FLAG); else of_flag();
	let us = {}, add = (l, i) => { for (let x in l) { let u = x.uid ?? ''; us[u] ??= [[], []]; push(us[u][i], x); } }; add(did, 0); add(hold, 1);
	for (let u, g in us) {
		if (length(g[0])) of_push(u, '已执行离线操作', join('\n', map(g[0], of_text)));
		if (length(g[1])) of_push(u, length(g[1]) + ' 项离线操作等待确认', of_when(g[1]));
	}
	return { left, did: length(did), hold: length(hold), ...(err != null ? { err } : {}) };
}

/* ---- 面板 ---- */
function of_mine(x) { return DEV?.uid ? x.uid == DEV.uid : !x.uid && x.dev == DEV_ID; }
function of_need() { if (!DEV || !DEV_ID) die('请先登录'); }
function of_me() { return of_own({ uid: DEV?.uid, dev: DEV_ID }); }
// 说的时候要知道「原来是什么」：面板连着的时候读一份留着。没写的就是没设过；节点面板自己有
P.off_state = function() {
	let on = !of_off(), st = {}, t = time(), ok = (m) => !own_only() || own_mine()[m];
	let pz = cmcp_readj('/etc/claude-mcp/pause.json', {}); for (let m in pz) if (ok(m) && +(pz[m]?.until ?? 0) > t) st['p:' + m] = aic_int(+pz[m].until);
	let rl = rl_read(); for (let m in rl) if (ok(m)) st['l:' + m] = of_cur('l:' + m);
	for (let e in bl_load()) if (e?.mac && ok(e.mac)) st['b:' + e.mac] = 1;
	let dn = CL.readj(CL.DN_PATH, {}); for (let m in dn) if (ok(m) && length(dn[m]?.name ?? '')) st['n:' + m] = dn[m].name;
	st.m = of_cur('m'); if (fam_allowed('svcsw_set', null)) st.d = of_cur('d'); // 指示灯平时只有主账号看得到
	let s = { uid: null }; try { s = P.push_id(); } catch (e) {}
	return { on, now: t, st, black: nk_on() || bl_custom_ready(), uid: s.uid, sig: s.sig ?? null, dev: DEV_ID };
};
// 面板开着等到路由器回来：直接交过来。del：说了又取消的，官网那份可能还没删掉
P.off_put = function(a) {
	of_need(); if (of_off()) die('功能暂不可用');
	if (!of_lock(12)) die('路由器繁忙 请稍后重试');
	let e = null, n = 0, late = [];
	try {
		let o = of_read(), l = of_in(), ch = false, me = { uid: DEV?.uid ?? null, dev: DEV_ID };
		for (let id in slice(type(a?.del) == 'array' ? a.del : [], 0, 20)) {
			if (!of_id(id)) continue;
			let y = filter([...l, ...o.wait], (x) => x.id == id)[0], had = o.ids[id]; if ((y && !of_mine(y)) || (had && had[1] != of_me())) continue;
			if (had && !y) { if (!had[2]) push(late, id); continue; } // 已经做完了（或者没做成）：取消不了，面板照实写
			of_mark(o, { ...me, id }, 1); o.wait = filter(o.wait, (x) => x.id != id); l = filter(l, (x) => x.id != id); ch = true;
		}
		for (let z in slice(type(a?.l) == 'array' ? a.l : [], 0, OF_MAX)) {
			let x = of_clean(z); if (!x || of_had(o, { ...me, id: x.id }) || length(filter(l, (y) => y.id == x.id)) || length(filter(l, of_mine)) >= OF_MAX || length(l) >= OF_ALL) continue;
			push(l, { ...x, ...me, up: of_up() }); n++;
		}
		if (ch) of_write(o); of_in_save(l); if (length(l)) of_flag();
	} catch (x) { e = x; }
	of_unlock(); if (e) die(type(e) == 'object' ? e.message : '' + e);
	return { ok: true, n, late };
};
P.off_list = function() {
	of_need(); let o = of_read(), v = (x) => ({ id: x.id, at: x.at, k: x.k, v: x.v, nm: x.nm, s: of_text(x), t: x.t ?? 0, st: x.st ?? null, un: x.st == '已执行' && x.un != null && !x.off, off: !!x.off, why: x.why ?? null }), w = filter(o.wait, of_mine);
	return { on: !of_off(), now: time(), wait: map(w, v), when: of_when(w), done: map(filter(o.done, (x) => of_mine(x) && x.st != null), v), soon: map(filter(of_in(), of_mine), (x) => x.id) };
};
// 等确认的：yes 执行，不然删掉。用点的这台手机现在的权限再查一遍
P.off_go = function(a) {
	of_need(); if (!of_lock(12)) die('路由器繁忙 请稍后重试');
	let e = null; try {
		let o = of_read(), ids = type(a?.ids) == 'array' ? a.ids : [], l = filter(o.wait, (x) => of_mine(x) && index(ids, x.id) >= 0);
		o.wait = filter(o.wait, (x) => !length(filter(l, (y) => y.id == x.id))); of_write(o);
		if (a?.yes) for (let x in l) { of_beat(); let why = of_may(x); if (!why) { let n = of_node(x); why = n == 0 ? '节点不存在' : n == null ? '执行失败' : null; } if (why) of_note(o, x, why); else of_exec(o, x, of_cur(x.k)); }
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
			of_beat(); let x = l[i], st = of_perm(x) ?? '已撤销'; // 权限、设备归谁都按现在的再查一遍
			if (st != '已撤销') {}
			else if (!of_same(x.k, of_cur(x.k), x.v)) st = '已被修改';
			else try { of_do(x.k, x.un, x.nm); x.off = 1; } catch (y) { st = '撤销失败'; }
			push(r, { id: x.id, st });
		}
		of_write(o);
	} catch (x) { e = x; }
	of_unlock(); if (e) die(type(e) == 'object' ? e.message : '' + e);
	return { ...P.off_list(), r };
};
