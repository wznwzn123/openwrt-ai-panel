/* ---------------- 6.7 第 13 项：开放 API ----------------
 * 给 Home Assistant、手机快捷指令、自己写的脚本用（方案 docs/1223-机器人方案.md，用户 12/25 20:5x 弹窗定）：
 *   · 地址 /cgi-bin/mcp/api/<命令>，密钥放请求头 Authorization: Bearer rp_编号_密钥。不收放在网址里的密钥（会留在各处的记录里）
 *   · 固定的命令名，不认自然话；不给 Wi-Fi 密码、宽带账号和公网 IP，不能执行命令、改网络设置、装软件
 *   · 每个程序一把密钥，路由器只存哈希；仅主账号能新建、要先验证身份；没有密钥时这个地址回 404，等于关着
 *   · 新密钥默认只能查看；能操作的那几条要单独允许；重启路由器、启动 / 停止 / 重启代理每次都推到手机点「允许」
 *   · 默认在家在外都能用，每把能改成仅在家；每分钟次数有限制，输错多了停一会儿；操作记下是哪把密钥做的
 * 这里只负责认密钥、查权限和整理结果，真正做事的是面板原来的接口（P.*），规则和报错都跟面板里一样。 */
const OA_F = ETC + '/api.json', OA_LOG = '/tmp/cmcp_api_log.json', OA_LOGF = ETC + '/api_log.json';
const OA_RATE = '/tmp/cmcp_api_rate.json', OA_FAIL = '/tmp/cmcp_api_fail.json', OA_SUBS = '/tmp/cmcp_api_subs.json';
const OA_ST = { '200': 'OK', '202': 'Accepted', '400': 'Bad Request', '401': 'Unauthorized', '403': 'Forbidden', '404': 'Not Found', '405': 'Method Not Allowed', '413': 'Payload Too Large', '429': 'Too Many Requests' };
const OA_MAX = 10, OA_PER_MIN = 120, OA_CTL_MIN = 20, OA_BAD = 10, OA_BAN = 900;
// k：read 查看 / ctl 操作 / ask 每次要在手机上允许。t：给人看的名字（面板、记录、推送用）
const OA_CMDS = {
	status: { k: 'read', t: '查看路由器状态' }, speed: { k: 'read', t: '查看网速' }, devices: { k: 'read', t: '查看设备列表' }, device: { k: 'read', t: '查看一台设备' },
	traffic: { k: 'read', t: '查看今日流量' }, outages: { k: 'read', t: '查看断网记录' }, proxy: { k: 'read', t: '查看代理状态' }, nodes: { k: 'read', t: '查看节点' },
	subs: { k: 'read', t: '查看订阅剩余流量' }, guest: { k: 'read', t: '查看访客 Wi-Fi' }, speedtest: { k: 'read', t: '查看测速结果' },
	pause: { k: 'ctl', t: '暂停上网' }, resume: { k: 'ctl', t: '恢复上网' }, limit: { k: 'ctl', t: '限速' }, bypass: { k: 'ctl', t: '设置不走代理' },
	node: { k: 'ctl', t: '切换节点' }, fastest: { k: 'ctl', t: '切换到最快的节点' }, mode: { k: 'ctl', t: '切换代理模式' }, sub_update: { k: 'ctl', t: '更新订阅' },
	guest_set: { k: 'ctl', t: '开关访客 Wi-Fi' }, led: { k: 'ctl', t: '开关指示灯' }, speedtest_run: { k: 'ctl', t: '开始测速' },
	proxy_start: { k: 'ask', t: '启动代理', d: '全家断网十几秒' }, proxy_stop: { k: 'ask', t: '停止代理', d: '全家断网十几秒 海外网站无法打开' },
	proxy_restart: { k: 'ask', t: '重启代理', d: '全家断网十几秒' }, reboot: { k: 'ask', t: '重启路由器', d: '全家断网 1–3 分钟' }
};
function oa_read() { let o = cmcp_readj(OA_F, {}); return type(o) == 'object' ? o : {}; }
function oa_write(o) { writefile(OA_F + '.tmp', sprintf('%J', o)); sh('chmod 600 ' + shq(OA_F + '.tmp') + ' && mv ' + shq(OA_F + '.tmp') + ' ' + shq(OA_F)); }
function oa_name(s) {
	let n = trim(replace('' + (s ?? ''), /[[:cntrl:]<>"'&\\]/g, ''));
	if (!length(n)) die('请输入名称');
	if (length(n) > 60) die('名称过长');
	return n;
}
// 请求从哪来：家里局域网的回它的地址；从隧道来的（uhttpd 看到的是 127.0.0.1）和外网的回 null
function oa_home() {
	let ra = lc(replace(getenv('REMOTE_ADDR') ?? '', /^::ffff:/, ''));
	return match(ra, /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|169\.254\.)/) || match(ra, /^(fe80|fd[0-9a-f][0-9a-f]|fc[0-9a-f][0-9a-f]):/) ? ra : null;
}
/* ---- 操作记录：哪把密钥、什么时候、做了什么。内存里随时写，闪存最多 5 分钟写一次（自动化可能每分钟都在操作） ---- */
function oa_log_read() { let l = cmcp_readj(stat(OA_LOG) ? OA_LOG : OA_LOGF, []); return type(l) == 'array' ? l : []; }
function oa_log(kid, name, msg, bad) {
	let l = oa_log_read();
	push(l, { t: time(), k: kid, n: name, m: substr(msg, 0, 160), ...(bad ? { bad: 1 } : {}) });
	l = slice(l, -100);
	cmcp_writej(OA_LOG, l);
	let st = stat(OA_LOGF);
	if (!st || time() - st.mtime >= 300) cmcp_writej(OA_LOGF, l);
}
/* ---- 次数 ---- */
function oa_rate(kid, ctl) {
	let r = cmcp_readj(OA_RATE, null), m = aic_int(time() / 60);
	if (type(r) != 'object' || r.m != m || type(r.n) != 'object') r = { m, n: {} };
	let c = r.n[kid] ?? [0, 0];
	c[0]++; if (ctl) c[1]++;
	r.n[kid] = c;
	writefile(OA_RATE, sprintf('%J', r));
	return c[0] <= OA_PER_MIN && (!ctl || c[1] <= OA_CTL_MIN);
}
/* ---- 设备：在不在线由 P.devices 判断（连着 Wi-Fi，或者邻居表还回应；好久没动静的顺便在后台 ping 一下，下次来查就准）---- */
function oa_devs() {
	let l = [];
	DEV_LITE = true;
	try { l = P.devices()?.devices ?? []; } catch (e) { DEV_LITE = false; die(type(e) == 'object' ? e.message : '' + e); }
	DEV_LITE = false;
	return l;
}
const OA_MAC = /^[0-9a-f][0-9a-f](:[0-9a-f][0-9a-f])+$/;
function oa_dev(a, l) {
	let w = trim('' + (a.device ?? a.name ?? '')), lw = lc(replace(w, /-/g, ':'));
	if (!length(w)) die('缺少 device 请填写设备名、MAC 或 IP');
	l ??= oa_devs();
	let mac = length(lw) == 17 && re_all(lw, OA_MAC) ? lw : null;
	let hit = filter(l, (d) => (mac ? d.mac == mac : re_all(w, /^\d+\.\d+\.\d+\.\d+$/) ? d.ip == w : lc(d.name ?? '') == lc(w)));
	// 同一台设备有两个地址时会列两行：按 MAC 合成一台，留在线的
	let by = {};
	for (let d in hit) { let k = d.mac ?? d.ip; if (!by[k] || (d.online && !by[k].online)) by[k] = d; }
	let ks = keys(by);
	if (length(ks) > 1) die('有 ' + length(ks) + ' 台设备都叫「' + w + '」 请改用 MAC 地址');
	if (!length(ks)) die('没有找到设备「' + w + '」 名称以面板「设备」页面显示的为准');
	return by[ks[0]];
}
function oa_dev_need(a) { let d = oa_dev(a); if (!d.mac) die('无法读取设备的 MAC 地址'); d.name ??= d.ip; return d; }
function oa_num(v, what) { if (v == null || v === '') return null; let n = +v; if (n != n || n < 0) die(what + ' 应为数字'); return n; }
function oa_bool(v, what) {
	let s = lc('' + (v ?? ''));
	if (s in ['true', '1', 'on', 'yes']) return true;
	if (s in ['false', '0', 'off', 'no']) return false;
	die(what + ' 应为 true 或 false');
}
function oa_mbps(k) { return aic_int((+k || 0) / 100) / 10.0; }
function oa_devout(d, x) {
	let p = d.mac ? x[0]?.[d.mac] : null, r = d.mac ? x[1]?.[d.mac] : null;
	return { name: d.name ?? d.ip, mac: d.mac ?? null, ip: d.ip ?? null, online: !!d.online, wifi: !!d.wifi, paused: !!p?.on, paused_until: p?.on && +p.until > 0 && +p.until < time() + 5 * 31536000 ? +p.until : null,
		limit_down: r ? oa_mbps(r.down) : 0, limit_up: r ? oa_mbps(r.up) : 0, bypass: !!(d.mac && x[2][d.mac]) };
}
function oa_devctx() {
	let pz = {}, rl = {}, bl = {};
	try { pz = P.pause_list()?.devs ?? {}; } catch (e) {}
	try { rl = rl_read(); } catch (e) {}
	try { for (let e in bl_load()) if (e.mac) bl[e.mac] = 1; } catch (e) {}
	return [pz, rl, bl];
}
/* ---- 代理 ---- */
function oa_px() {
	let j = px_detect(), e = null;
	for (let x in j.list ?? []) if (x.id == j.active) e = x;
	if (!e) for (let x in j.list ?? []) if (!e) e = x;
	return e;
}
function oa_px_need() { let e = oa_px(); if (!e) die('路由器未安装代理插件'); return e; }
function oa_groups() {
	let px = api('GET', '/proxies', null, 8)?.proxies ?? {}, g = CL.main_group(px, null);
	if (!g || !px[g]) die('没有可切换节点的策略组');
	return [px, g];
}
function oa_proxy() {
	let e = oa_px();
	if (!e) return { installed: false, name: null, running: false, mode: null, group: null, node: null, delay: null };
	let o = { installed: true, name: e.name, running: !!e.running, mode: null, group: null, node: null, delay: null };
	if (e.kind == 'clash') {
		if (o.running) try {
			o.mode = lc('' + (api('GET', '/configs', null, 4)?.mode ?? '')) || null;
			let gg = oa_groups(), px = gg[0], g = gg[1];
			o.group = g; o.node = px[g].now ?? null;
			o.delay = +last_delay(px[o.node] ?? {}) || null;
		} catch (x) {}
	} else try { let n = px_nodes(e.id); for (let x in n?.list ?? []) if (x.id == n.cur) o.node = x.name; } catch (x) {}
	return o;
}
function oa_nodes() {
	let e = oa_px_need();
	if (e.kind != 'clash') {
		let n = px_nodes(e.id);
		if (!n) die(e.name + ' 不支持在这里切换节点');
		return { group: null, groups: [], nodes: map(n.list, (x) => ({ name: x.name, delay: null, current: x.id == n.cur })) };
	}
	let gg = oa_groups(), px = gg[0], g = gg[1], gs = [];
	for (let n in px.GLOBAL?.all ?? keys(px)) if (n != 'GLOBAL' && px[n]?.type == 'Selector') push(gs, { name: n, now: px[n].now ?? null });
	return { group: g, groups: gs, nodes: map(px[g].all ?? [], (n) => ({ name: n, delay: +last_delay(px[n] ?? {}) || null, current: n == px[g].now })) };
}
function oa_node_set(a) {
	let e = oa_px_need(), want = trim('' + (a.node ?? ''));
	if (!length(want)) die('缺少 node 请填写节点名');
	if (e.kind == 'clash') {
		let gg = oa_groups(), px = gg[0], g = gg[1];
		if (length(a.group ?? '')) { g = '' + a.group; if (px[g]?.type != 'Selector') die('没有找到策略组「' + g + '」'); }
		if (index(px[g].all ?? [], want) < 0) die('没有找到节点「' + want + '」 名称需要与面板中完全一致');
		T.switch_proxy({ group: g, node: want });
	} else {
		let hit = filter(px_nodes(e.id)?.list ?? [], (x) => x.name == want);
		if (!length(hit)) die('没有找到节点「' + want + '」 名称需要与面板中完全一致');
		P.px_set({ id: e.id, node: hit[0].id });
	}
	nc_bump();
	return { node: want, msg: '已切换到「' + want + '」' };
}
// 最快的节点：测一遍主策略组，跳过「自动切换时不切换到这些节点」名单里的、策略组和直连
function oa_fastest() {
	let e = oa_px_need();
	if (e.kind != 'clash') die(e.name + ' 不支持自动选择节点');
	let gg = oa_groups(), px = gg[0], g = gg[1], sk = node_skip_get(), best = null;
	let r = api('GET', '/group/' + urlenc(g) + '/delay?timeout=4000&url=' + urlenc('https://www.gstatic.com/generate_204'), null, 30) ?? {};
	for (let n in px[g].all ?? []) {
		let d = +r[n] || 0;
		if (d <= 0 || GROUP_TYPES[px[n]?.type] || (px[n]?.type in ['Direct', 'Reject', 'RejectDrop', 'Pass', 'Compatible']) || index(sk, n) >= 0) continue;
		if (!best || d < best.d) best = { n, d };
	}
	if (!best) die('所有节点均无法连接');
	if (best.n == px[g].now) return { node: best.n, delay: best.d, changed: false, msg: '当前已是最快的节点「' + best.n + '」' };
	T.switch_proxy({ group: g, node: best.n });
	nc_bump();
	return { node: best.n, delay: best.d, changed: true, msg: '已切换到「' + best.n + '」' };
}
function oa_pxctl(op) {
	let e = oa_px_need();
	CUR_OP = 'quick';
	if (e.id == 'openclash') P.quick({ action: op });
	else P.px_ctl({ id: e.id, op: op == 'restart' ? op : op == 'stop' ? (match(e.id, /^passwall/) ? 'disable' : 'stop') : (e.kind == 'clash' || match(e.id, /^passwall/) ? 'enable' : 'start') });
	nc_bump();
	return e.name;
}
/* ---- 订阅剩余流量：要去问机场，1 小时最多问一次（智能家居会一直来查）；过了 1 小时先回上次的、后台再问 ---- */
function oa_subs_fetch() {
	let e = oa_px(), l = [], out = [];
	if (e?.id == 'openclash') { for (let s in uci_load('openclash') ?? []) if (s['.type'] == 'config_subscribe' && s.enabled != '0' && length(s.address ?? '')) push(l, [s.name || s['.name'], () => P.sub_info({ sid: s['.name'] })]); }
	else if (e && SX_NAME[e.id]) for (let s in sx_list(e.id)) push(l, [s.name, () => P.subx_info({ id: s.id })]);
	for (let x in slice(l, 0, 8)) {
		let i = null; try { i = x[1](); } catch (err) {}
		let ok = !!i?.ok && +i.total > 0, used = ok ? (+i.upload || 0) + (+i.download || 0) : null;
		push(out, { name: x[0], used, total: ok ? +i.total : null, left: ok ? max(0, +i.total - used) : null, expire: ok && +i.expire > 0 ? +i.expire : null });
	}
	let r = { at: time(), subs: out };
	cmcp_writej(OA_SUBS, r);
	return r;
}
function oa_subs() {
	let c = cmcp_readj(OA_SUBS, null);
	if (type(c) != 'object' || type(c.subs) != 'array') return oa_subs_fetch();
	if (time() - +c.at > 3600) swr_bg('oa_subs');
	return c;
}
function oa_when(t) { let d = localtime(t); return sprintf('%04d-%02d-%02d %02d:%02d', d.year, d.mon, d.mday, d.hour, d.min); }

/* ---- 每条命令做什么。返回的内容里没有 Wi-Fi 密码、宽带账号、公网 IP ---- */
const OA_RUN = {};
OA_RUN.status = () => {
	let o = P.overview(), s = o.system ?? {}, n = null, m = match(trim(readfile(ETC + '/version') ?? ''), /VER=([^\n]+)/);
	try { n = P.home_stats()?.devices?.online; } catch (e) {}
	return { name: wd_name(), model: s.model ?? null, system: s.firmware ?? null, panel: m ? m[1] : null, uptime: aic_int(s.uptime), cpu: s.cpu ?? null, temp: s.temp != null ? aic_int(+s.temp + 0.5) : null,
		mem_free: s.mem_avail || null, mem_total: s.mem_total || null, wan: o.wan ? !!o.wan.up : null, wan_uptime: o.wan?.up ? +o.wan.uptime || 0 : null, online: n,
		down: o.speed?.rx ?? null, up: o.speed?.tx ?? null, proxy: oa_proxy() };
};
OA_RUN.speed = () => {
	let l = P.live();
	if (l.rx == null) { sh('F=/tmp/cmcp_oa.$$; mkfifo $F && { read -t 1 x <> $F; rm -f $F; }'); l = P.live(); }
	return { down: l.rx, up: l.tx };
};
OA_RUN.devices = () => {
	let x = oa_devctx(), l = map(oa_devs(), (d) => oa_devout(d, x));
	return { online: length(filter(l, (d) => d.online)), devices: l };
};
OA_RUN.device = (a) => oa_devout(oa_dev(a), oa_devctx());
OA_RUN.traffic = () => {
	let h = P.home_stats()?.today ?? {}, tr = null, l = [];
	try { tr = P.traffic(); } catch (e) {}
	for (let k, v in (tr?.days?.[h.day ?? ''] ?? {})) if (type(v) == 'array') push(l, { name: k == 'other' ? '其他' : k == 'router' ? '路由器' : tr.names?.[k] ?? k, mac: length(k) == 17 ? k : null, down: (+v[1] || 0) + (+v[3] || 0), up: (+v[0] || 0) + (+v[2] || 0) });
	return { counting: !!h.counting, down: h.dl ?? 0, up: h.ul ?? 0, devices: slice(sort(l, (x, y) => y.down + y.up - x.down - x.up), 0, 50) };
};
OA_RUN.outages = () => {
	let t = time() - 7 * 86400, l = filter(P.wd({ limit: 300 })?.events ?? [], (e) => e.lvl == 'err' && +e.t > t && (e.kind in ['wan', 'net', 'dns', 'clash', 'boot']));
	return { days: 7, count: length(l), list: map(slice(l, 0, 50), (e) => ({ t: +e.t, time: oa_when(+e.t), kind: e.kind ?? null, msg: replace('' + (e.msg ?? ''), /[ ]?[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+[ ]?/g, '') })) };
};
OA_RUN.proxy = () => oa_proxy();
OA_RUN.nodes = () => oa_nodes();
OA_RUN.subs = () => { let c = oa_subs(); return { at: c.at, subs: c.subs }; };
OA_RUN.guest = () => { let g = gu_state(); return { can: !!g.can, on: !!g.on, ssid: g.ssid ?? null, until: g.on && g.until ? g.until : null, devices: g.devs ?? 0 }; };
OA_RUN.speedtest = () => {
	let r = P.speed_last(), f = (x) => (x ? { down: x.down, up: x.up ?? null, ping: x.ping ?? null, node: x.via ?? null, t: x.t, time: oa_when(x.t) } : null), st = stat('/tmp/cmcp_st');
	return { running: !!st && time() - st.mtime < 120, direct: r.direct ? { ...f(r.direct), node: null } : null, proxy: f(r.proxy) };
};
OA_RUN.pause = (a) => {
	let d = oa_dev_need(a), m = oa_num(a.minutes, 'minutes');
	if (m != null && (m < 1 || m > 43200)) die('minutes 应为 1 到 43200');
	P.pause_set({ mac: d.mac, name: d.name, ...(m ? { minutes: m } : { until: time() + 10 * 31536000 }) });
	return { device: d.name, until: m ? time() + aic_int(m * 60) : null, msg: '已暂停「' + d.name + '」上网' + (m ? ' ' + aic_int(m) + ' 分钟' : '') };
};
OA_RUN.resume = (a) => { let d = oa_dev_need(a); P.pause_set({ mac: d.mac, resume: true }); return { device: d.name, msg: '已恢复「' + d.name + '」上网' }; };
OA_RUN.limit = (a) => {
	let d = oa_dev_need(a), dn = oa_num(a.down, 'down'), up = oa_num(a.up, 'up');
	if (dn == null && up == null) die('缺少 down 或 up 单位 Mbps 0 为不限');
	P.rl_set({ mac: d.mac, name: d.name, down: aic_int((dn ?? 0) * 1000 + 0.5), up: aic_int((up ?? 0) * 1000 + 0.5) });
	return { device: d.name, down: dn ?? 0, up: up ?? 0, msg: dn || up ? '已限速「' + d.name + '」 下载 ' + (dn ? dn + ' Mbps' : '不限') + ' 上传 ' + (up ? up + ' Mbps' : '不限') : '已取消「' + d.name + '」的限速' };
};
OA_RUN.bypass = (a) => {
	let d = oa_dev_need(a), on = oa_bool(a.on ?? true, 'on'), r = P.black_set({ mac: d.mac, ip: d.ip, name: d.name, on });
	if (r?.need_setup) return { device: d.name, on, live: false, msg: '已保存 需要在面板「设备」页面开启一次「不走代理」后生效' };
	return { device: d.name, on, live: true, msg: on ? '「' + d.name + '」不走代理' : '「' + d.name + '」已恢复走代理' };
};
OA_RUN.node = (a) => oa_node_set(a);
OA_RUN.fastest = () => oa_fastest();
OA_RUN.mode = (a) => {
	let e = oa_px_need(), m = lc('' + (a.mode ?? ''));
	if (e.kind != 'clash') die(e.name + ' 不支持切换模式');
	if (!(m in ['rule', 'global', 'direct'])) die('mode 应为 rule、global 或 direct');
	P.set_mode({ mode: m }); nc_bump();
	return { mode: m, msg: '已切换到' + ({ rule: '规则模式', global: '全局模式', direct: '直连模式' })[m] };
};
OA_RUN.sub_update = () => { let e = oa_px_need(); if (e.id == 'openclash') P.sub_update({}); else P.subx_update(); unlink(OA_SUBS); return { msg: '订阅正在更新' }; };
OA_RUN.guest_set = (a) => {
	if (!oa_bool(a.on, 'on')) { P.guest_set({ on: false }); return { on: false, msg: '访客 Wi-Fi 已关闭' }; }
	let h = oa_num(a.hours, 'hours') ?? 2, g = P.guest_set({ on: true, hours: h });
	return { on: true, ssid: g?.ssid ?? null, until: g?.until || null, msg: '访客 Wi-Fi 已开启' + (h ? ' ' + aic_int(h) + ' 小时' : '') };
};
OA_RUN.led = (a) => { let on = oa_bool(a.on, 'on'); if (!led_get().n) die('路由器没有可控制的指示灯'); P.svcsw_set({ led: { on } }); return { on, msg: on ? '指示灯已开启' : '指示灯已关闭' }; };
OA_RUN.speedtest_run = (a) => {
	let k = a.kind == 'direct' || !oa_px()?.running ? 'direct' : 'proxy', st = stat('/tmp/cmcp_st'), l = P.speed_last();
	if (st && time() - st.mtime < 120) die('正在测速 请稍候');
	if (l[k] && time() - (+l[k].t || 0) < 300) die('5 分钟内仅可测速一次');
	unlink('/tmp/cmcp_swr.oa_st' + (k == 'direct' ? 'd' : 'p')); swr_bg(k == 'direct' ? 'oa_std' : 'oa_stp');
	return { kind: k, msg: '正在测速 约 20 秒后用 speedtest 查看结果' };
};
OA_RUN.proxy_start = () => ({ msg: oa_pxctl('start') + ' 正在启动' });
OA_RUN.proxy_stop = () => ({ msg: oa_pxctl('stop') + ' 正在停止' });
OA_RUN.proxy_restart = () => ({ msg: oa_pxctl('restart') + ' 正在重启' });
OA_RUN.reboot = () => { T.reboot_router({ confirm: true }); return { msg: '路由器正在重启' }; };
// 后台那一半（90-rpc.uc main 里 CMCP_CLI=bg 起的）
function oa_bg(k) { if (k == 'oa_subs') oa_subs_fetch(); else if (k == 'oa_std' || k == 'oa_stp') P.speedtest({ kind: k == 'oa_std' ? 'direct' : 'proxy' }); else return false; return true; }

/* ---- 每次要在手机上允许的：发一张确认卡（跟 AI 的请求用同一张单子），主账号点了「允许」马上执行 ---- */
function oa_ask(kid, key, cmd) {
	let o = ai_read(), c = OA_CMDS[cmd], now = time();
	for (let y in o.list) if (y.k == 'api' && y.kid == kid && y.name == 'api:' + cmd && y.st == 'wait') return [202, { ok: true, wait: true, msg: '正在等待手机上允许' }];
	if (length(filter(o.list, (y) => y.k == 'api' && y.kid == kid && y.st == 'wait')) >= 3 || length(filter(o.list, (y) => y.st == 'wait')) >= 10) return [429, { ok: false, error: '等待允许的请求过多 请先在面板中处理' }];
	// 刚在手机上拒绝过同一件事：10 分钟内不再推送（程序出错反复请求时不会一直弹）
	for (let y in o.list) if (y.k == 'api' && y.kid == kid && y.name == 'api:' + cmd && y.st == 'no' && now - +(y.ans ?? 0) < 600) return [403, { ok: false, error: '已在手机上拒绝 10 分钟后可再次请求' }];
	let id = rand_str(10);
	if (!id) die('路由器生成编号失败 请重试');
	let x = { id, name: 'api:' + cmd, title: c.t, detail: c.d, at: now, exp: now + AI_TTL, st: 'wait', src: 'api', k: 'api', kid, from: key.name };
	push(o.list, x); ai_write(o); ai_push(x);
	return [202, { ok: true, wait: true, msg: '已发送到手机 允许后执行 5 分钟内有效' }];
}
const OA_ANS0 = P.ai_answer;
P.ai_answer = function(a) {
	let x = ai_find(ai_read(), '' + (a?.id ?? ''));
	if (x?.k != 'api') return OA_ANS0(a);
	if (ROLE != 'owner') die('仅主账号可操作');
	let r = OA_ANS0({ id: x.id, ok: a.ok === true }), cmd = substr(x.name, 4), c = OA_CMDS[cmd];
	if (r.st != 'ok') { oa_log(x.kid, x.from, '拒绝了 ' + (c?.t ?? cmd)); return r; }
	// 只执行一次；密钥在这几分钟里删了、改成只能查看了就不做
	let o = ai_read(), y = ai_find(o, x.id), k = oa_read()[x.kid];
	if (y) { y.st = 'done'; y.done = time(); ai_write(o); }
	if (!k || !k.ctl || c?.k != 'ask') die('密钥已删除或改为仅查看 未执行');
	let out = null;
	CUR_BY = '开放 API 操作';
	try { out = OA_RUN[cmd]({}); } catch (e) { let m = type(e) == 'object' ? e.message : '' + e; oa_log(x.kid, k.name, c.t + ' 失败 ' + m, true); die(m); }
	oa_log(x.kid, k.name, c.t);
	return { ...r, st: 'done', msg: out?.msg ?? null };
};

/* ---- 认密钥 ---- */
// 回 { id, key } 或 [状态, 内容, 附加头]。编号不存在的不算哈希（不起进程），编号对、密钥错的才记次数：同一来源 10 次停 15 分钟
function oa_auth(bk) {
	let h = getenv('HTTP_AUTHORIZATION') ?? '', m = re_all(trim(h), /^[Bb]earer[ ]+([^ ]+)$/), s = m ? m[1] : type(bk) == 'string' ? bk : '';
	let NO = [401, { ok: false, error: '密钥无效' }, 'WWW-Authenticate: Bearer\r\n'];
	if (!length(s)) { NO[1].error = '缺少密钥 请在请求头 Authorization 中填写 Bearer 和密钥'; return NO; }
	let p = split(s, '_');
	if (length(p) != 3 || p[0] != 'rp' || !re_n(p[1], /^[a-z0-9]+$/, 8, 8) || !re_n(p[2], /^[a-z0-9]+$/, 32, 32)) return NO;
	let k = oa_read()[p[1]];
	if (type(k) != 'object') return NO;
	let src = (oa_home() ?? 'out') + '|' + p[1], f = cmcp_readj(OA_FAIL, {}), now = time(), x = null;
	if (type(f) != 'object') f = {};
	x = f[src];
	if (x && +x.until > now) return [429, { ok: false, error: '密钥错误次数过多 请 ' + aic_int((x.until - now + 59) / 60) + ' 分钟后重试' }, 'Retry-After: ' + (x.until - now) + '\r\n'];
	if (hash_str(p[1] + ':' + p[2]) != k.h) {
		for (let i in keys(f)) if (now - +f[i].t > 3600) delete f[i];
		x = f[src] && now - +f[src].t < 600 ? f[src] : { n: 0 };
		x.n++; x.t = now;
		if (x.n >= OA_BAD) {
			x.until = now + OA_BAN; x.n = 0;
			sh(sprintf('%s/cmcp-notify warn key %s %s key >/dev/null 2>&1 </dev/null &', SBIN, shq('开放 API 密钥连续输错'), shq('「' + k.name + '」 已暂停 15 分钟\n非本人操作时 请在「工具 → 开放 API」中删除')));
		}
		f[src] = x;
		writefile(OA_FAIL, sprintf('%J', f));
		return NO;
	}
	// 托管版换了主账号：以前的主账号建的密钥不再认
	let fv = is_hosted() ? fam_read() : null, ow = fv?.owner, kk = k.uid ? +(fv?.kick?.[k.uid] ?? 0) : 0;
	if (ow && k.uid && ow != k.uid) return [401, { ok: false, error: '密钥已失效 路由器已更换主账号' }];
	// 在官网点了「退出所有设备」：那之前建的密钥也不再认
	if (kk > 1000000000000) kk /= 1000;
	if (kk && (k.at ?? 0) <= kk) return [401, { ok: false, error: '密钥已失效 账号已退出所有设备' }];
	return { id: p[1], key: k };
}
function oa_dec(s) {
	let p = split(replace('' + s, /\+/g, ' '), '%'), o = p[0];
	for (let i = 1; i < length(p); i++) { let h = substr(p[i], 0, 2); o += re_all(h, /^[0-9A-Fa-f][0-9A-Fa-f]$/) ? chr(hex(h)) + substr(p[i], 2) : '%' + p[i]; }
	return o;
}
// 一次请求。回 [HTTP 状态, 内容, 附加头]
function oa_req(cmd, method, body) {
	let ks = oa_read();
	if (!length(keys(ks))) return [404, { error: 'not found' }];
	if (method != 'GET' && method != 'POST') return [405, { ok: false, error: '仅支持 GET 和 POST' }, 'Allow: GET, POST\r\n'];
	let a = {};
	for (let kv in split(getenv('QUERY_STRING') ?? '', '&')) { let i = index(kv, '='); if (i > 0) a[oa_dec(substr(kv, 0, i))] = oa_dec(substr(kv, i + 1)); }
	delete a.key;
	if (length(trim(body ?? ''))) {
		let b = null; try { b = json(body); } catch (e) {}
		if (type(b) != 'object') return [400, { ok: false, error: '请求内容应为 JSON' }];
		for (let k, v in b) if (type(v) in ['string', 'int', 'double', 'bool']) a[k] = v;
	}
	let au = oa_auth(a.key);
	if (type(au) == 'array') return au;
	delete a.key;
	let id = au.id, k = au.key, c = OA_CMDS[cmd];
	if (k.lan && !oa_home()) return [403, { ok: false, error: '密钥仅限在家使用' }];
	if (is_hosted()) { let s = cmcp_readj('/tmp/cmcp_svc.json', null); if (type(s) == 'object' && s.off) return [403, { ok: false, error: s.why == 'exp' ? '托管服务已到期 请在面板中续期' : '路由器的托管服务已停用' }]; }
	if (!oa_rate(id, c && c.k != 'read')) return [429, { ok: false, error: '请求过于频繁 请 1 分钟后重试' }, 'Retry-After: 60\r\n'];
	let sn = seen_read(), t = time();
	if (t - (sn['api:' + id] ?? 0) > 60) { sn['api:' + id] = t; writefile(SEEN_PATH, sprintf('%J', sn)); }
	if (!length(cmd)) return [200, { ok: true, name: wd_name(), key: k.name, can: k.ctl ? 'control' : 'read', commands: map(filter(keys(OA_CMDS), (x) => k.ctl || OA_CMDS[x].k == 'read'), (x) => ({ name: x, about: OA_CMDS[x].t, confirm: OA_CMDS[x].k == 'ask' })) }];
	if (!c) return [404, { ok: false, error: '没有这个命令 ' + substr(replace(cmd, /[^A-Za-z0-9_\/-]/g, ''), 0, 40) }];
	if (c.k != 'read') {
		if (method != 'POST') return [405, { ok: false, error: '操作类命令需要使用 POST' }, 'Allow: POST\r\n'];
		if (!k.ctl) return [403, { ok: false, error: '密钥仅可查看 请在面板「工具 → 开放 API」中允许操作' }];
	}
	if (c.k == 'ask') { let r = oa_ask(id, k, cmd); if (r[0] == 202 && index(r[1].msg, '已发送') == 0) oa_log(id, k.name, '请求 ' + c.t); return r; }
	let r = null;
	try { r = OA_RUN[cmd](a); }
	catch (e) {
		let m = AIC_EM ? AIC_EM(e, 'api/' + cmd) : type(e) == 'object' ? e.message : '' + e;
		if (c.k == 'ctl') oa_log(id, k.name, c.t + ' 失败 ' + m, true);
		return [400, { ok: false, error: m }];
	}
	if (c.k == 'ctl') oa_log(id, k.name, r?.msg ?? c.t);
	return [200, { ok: true, ...r }];
}

/* ---- 面板：看、新建、改、删（FAM_GROUPS 里没有写，家人都不行；这里再查一遍） ---- */
function oa_owner() { if (ROLE != 'owner') die('仅主账号可管理开放 API'); }
function oa_out() {
	let ks = oa_read(), sn = seen_read(), l = [];
	for (let id in ks) { let k = ks[id]; push(l, { id, name: k.name, at: k.at, ctl: !!k.ctl, lan: !!k.lan, seen: sn['api:' + id] ?? null }); }
	return { keys: sort(l, (x, y) => (x.at ?? 0) - (y.at ?? 0)), max: OA_MAX, log: reverse(oa_log_read()), lan: lan_addr() ? replace(lan_addr().url, /\/panel\/$/, '/cgi-bin/mcp/api') : null,
		cmds: map(keys(OA_CMDS), (x) => ({ n: x, k: OA_CMDS[x].k, t: OA_CMDS[x].t })) };
}
P.api_get = function(a) { oa_owner(); return oa_out(); };
P.api_new = function(a) {
	oa_owner(); need_sudo(a, true);
	let ks = oa_read(), n = oa_name(a?.name);
	if (length(keys(ks)) >= OA_MAX) die('最多 ' + OA_MAX + ' 把密钥 请先删除不用的');
	for (let i in ks) if (ks[i].name == n) die('已有同名的密钥');
	let id = rand_str(8), s = rand_str(32);
	if (!id || !s) die('生成密钥失败 请重试');
	ks[id] = { h: hash_str(id + ':' + s), name: n, at: time(), uid: DEV?.uid ?? '', ctl: a?.ctl === true, lan: a?.lan === true };
	oa_write(ks);
	try { sh(sprintf('%s/cmcp-notify info key %s %s key >/dev/null 2>&1 </dev/null &', SBIN, shq('已新建开放 API 密钥「' + n + '」'), shq((a?.ctl === true ? '可以操作路由器' : '仅可查看') + '\n非本人操作时 请在「工具 → 开放 API」中删除'))); } catch (e) {}
	return { ...oa_out(), id, name: n, key: 'rp_' + id + '_' + s };
};
P.api_set = function(a) {
	oa_owner();
	let ks = oa_read(), k = ks['' + (a?.id ?? '')];
	if (!k) die('密钥不存在');
	// 放宽权限要先验证身份；收紧和改名不用
	if ((a?.ctl === true && !k.ctl) || (a?.lan === false && k.lan)) need_sudo(a, true);
	if (exists(a, 'name')) { let n = oa_name(a.name); for (let i in ks) if (i != a.id && ks[i].name == n) die('已有同名的密钥'); k.name = n; }
	if (type(a?.ctl) == 'bool') k.ctl = a.ctl;
	if (type(a?.lan) == 'bool') k.lan = a.lan;
	oa_write(ks);
	return oa_out();
};
P.api_del = function(a) {
	oa_owner();
	let ks = oa_read(), id = '' + (a?.id ?? '');
	if (!ks[id]) die('密钥不存在');
	delete ks[id];
	oa_write(ks);
	return oa_out();
};
// 「已登录的设备」里也列出来、能移除；「退出其他设备」一起删（跟桌面小组件一样）
const OA_LIST0 = P.device_list, OA_RM0 = P.device_remove;
P.device_list = function(a) {
	let r = OA_LIST0(a), ks = oa_read(), sn = seen_read();
	if (ROLE == 'owner') for (let id in ks) push(r.list, { id: 'a:' + id, name: '开放 API（' + ks[id].name + '）', at: ks[id].at, seen: sn['api:' + id] ?? null, kind: 'api' });
	return r;
};
P.device_remove = function(a) {
	let id = '' + (a?.id ?? '');
	if (re_n(id, /^a:[a-z0-9]+$/, 10, 10)) { need_sudo(a); P.api_del({ id: substr(id, 2) }); return { ok: true }; }
	let r = OA_RM0(a);
	if (a?.all_others && ROLE == 'owner' && length(keys(oa_read()))) oa_write({});
	return r;
};
// 后台「所有设备退出」（用户 12/27 00:02 说没有效果）：退出了的手机、它加的桌面小组件、建的开放 API 密钥马上清掉，「已登录的设备」里也就没有了。
// 以前要等那台手机下次打开面板才核对，小组件一直能用。lan = 退的是主账号：没有官网账号的手机（路由器密码、原版后台、应急登录码进来的）一起退
function fam_kick_run(lan) {
	if (!is_hosted()) return { ok: true, n: 0 };
	fam_fetch(true);
	let v = fam_read();
	if (!v || v.age > 30) return { ok: false };
	// 官网记的是毫秒；这几样按路由器自己的时间记（手机钥匙的 sat 是官网给的毫秒）
	let out = (uid, ms) => { let k = +(v.kick?.[uid] ?? 0); return k > 0 && ms <= k; };
	let d = devs_read(), n = 0;
	for (let id in keys(d)) if (type(d[id]) != 'object' || (d[id].uid ? out(d[id].uid, +(d[id].sat ?? 0)) : lan)) { delete d[id]; n++; }
	if (n) { devs_write(d); luci_key_new(); }
	let w = wd_read(), wn = 0;
	for (let id in keys(w)) if (w[id].uid ? out(w[id].uid, (+(w[id].at ?? 0)) * 1000) : lan) { delete w[id]; wn++; }
	if (wn) cmcp_writej(WD_F, w);
	let ks = oa_read(), an = 0;
	for (let id in keys(ks)) if (ks[id].uid ? out(ks[id].uid, (+(ks[id].at ?? 0)) * 1000) : lan) { delete ks[id]; an++; }
	if (an) oa_write(ks);
	return { ok: true, n: n + wn + an };
}
// 面板要不要定时问「有没有等允许的请求」：有能操作的密钥就要（纯面板版、AI 完全放开时原来不问）
function oa_ctl_on() { let ks = oa_read(); for (let i in ks) if (ks[i].ctl) return true; return false; }
const OA_ASKS0 = P.ai_asks;
P.ai_asks = function(a) { let r = OA_ASKS0(a); r.api = ROLE == 'owner' && oa_ctl_on(); return r; };
const OA_WHO0 = P.whoami;
P.whoami = function(a) { let r = OA_WHO0(a); r.api = ROLE == 'owner' && oa_ctl_on(); return r; };
