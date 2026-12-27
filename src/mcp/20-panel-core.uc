const P = {};

/* CPU 使用率：读 /proc/stat，两次之间的空闲比例 */
function cpu_stat() {
	let m = match(readfile('/proc/stat') ?? '', /^cpu\s+(\d+) (\d+) (\d+) (\d+) (\d+) (\d+) (\d+) ?(\d*)/);
	if (!m) return null;
	let tot = 0;
	for (let i = 1; i <= 8; i++) tot += +(m[i] || 0);
	return { tot, idle: +m[4] + +m[5] };
}

/* OpenClash 正在做什么：启动日志最后一行（中文），日志没变就用缓存，不重复翻译 */
function oc_line() {
	// 启动/停止过程中看启动日志；平时（启动日志被 OpenClash 网页清空后）看插件日志最后一行
	let raw = trim(sh("{ grep . /tmp/openclash_start.log 2>/dev/null || tail -n 400 /tmp/openclash.log 2>/dev/null | grep -v '^time='; } | tail -n 1").out);
	if (!length(raw)) return null;
	let cf = '/tmp/cmcp_ocline.json', c = null;
	try { c = json(readfile(cf) ?? 'null'); } catch (e) {}
	if (c?.raw == raw) return c.line;
	let line = null;
	try { line = json(trim(sh('printf "%s\\n" ' + shq(raw) + ' | lua /etc/claude-mcp/oc_line.lua').out)); } catch (e) {}
	if (line) writefile(cf, sprintf('%J', { raw, line }));
	return line;
}

P.overview = function() {
	let o = { clash: { running: false }, system: {}, wan: null, speed: null };

	try {
		let v = api('GET', '/version', null, 4);
		o.clash.running = true;
		o.clash.version = v?.version;
		let c = api('GET', '/configs', null, 4);
		o.clash.mode = c?.mode;
		let cn = api('GET', '/connections', null, 4);
		o.clash.connections = length(cn?.connections ?? []);
		o.clash.download_total = cn?.downloadTotal ?? 0;
		o.clash.upload_total = cn?.uploadTotal ?? 0;
	} catch (e) {
		o.clash.error = '' + e;
	}
	// 装了哪些代理插件、正在用哪个（OpenClash 以外的插件也认）
	try { o.px = P.px(); } catch (e) {}
	o.clash.config = uci_get('openclash.config.config_path');
	o.clash.line = oc_line();
	// OpenClash 是否正在启动/停止（只查这一个进程，比查全部后台任务快）
	o.clash.busy = +trim(sh("ps w | grep '/etc/init.d/openclash' | grep -v grep | grep -c .").out) > 0;
	// 启动早就完成了：不再显示启动日志最后一句（「请等待服务器上线」之类），改成「运行正常 · 已运行多久」
	if (!o.clash.busy && o.clash.running) {
		let pid = trim(split(trim(sh('pidof clash').out), ' ')[0] ?? ''), st = length(pid) ? readfile('/proc/' + pid + '/stat') : null;
		let f = st ? split(trim(substr(st, index(st, ')') + 1)), ' ') : [];
		let age = length(f) > 19 ? +split(readfile('/proc/uptime') ?? '0', ' ')[0] - +f[19] / 100.0 : 0;
		if (age > 60) {
			let d = age / 86400 | 0, h = (age % 86400) / 3600 | 0, m = (age % 3600) / 60 | 0;
			o.clash.line = { t: null, lv: null, msg: '运行正常 · 内核已运行 ' + (d ? d + ' 天 ' + h + ' 小时' : h ? h + ' 小时 ' + m + ' 分' : m + ' 分钟') };
		}
	}
	o.clash.custom_rules = uci_get('openclash.config.enable_custom_clash_rules') == '1';

	let s = o.system;
	let cs0 = cpu_stat(), CF = '/tmp/cmcp_cpu.json', pc = null;
	try { pc = json(readfile(CF) ?? 'null'); } catch (e) {}
	s.model = trim(readfile('/tmp/sysinfo/model') ?? readfile('/proc/device-tree/model') ?? '');
	s.firmware = match(readfile('/etc/openwrt_release') ?? '', /DISTRIB_DESCRIPTION='([^']*)'/)?.[1];
	s.uptime = +split(readfile('/proc/uptime') ?? '0', ' ')[0];
	s.load = split(trim(readfile('/proc/loadavg') ?? ''), ' ')[0];
	let cpus = length(filter(split(readfile('/proc/cpuinfo') ?? '', '\n'), (l) => match(l, /^processor\s*:/)));
	s.cpus = cpus || 1;
	let mem = readfile('/proc/meminfo') ?? '';
	s.mem_total = +(match(mem, /MemTotal:\s+(\d+)/)?.[1] ?? 0) * 1024;
	s.mem_avail = +(match(mem, /MemAvailable:\s+(\d+)/)?.[1] ?? 0) * 1024;
	// 系统连接数（连接跟踪，跟实时监控的一样）：概览「连接」那格在没装插件、PassWall 这类、Clash 没运行时用（用户 11/29）
	let ct = trim(readfile('/proc/sys/net/netfilter/nf_conntrack_count') ?? '');
	if (re_all(ct, /^[0-9]+$/)) s.conn = +ct;
	let t = trim(sh("cat /sys/class/thermal/thermal_zone0/temp 2>/dev/null").out);
	if (re_all(t, /^[0-9]+$/)) s.temp = +t > 1000 ? +t / 1000 : +t;

	let w = null;
	try { w = json(sh('ubus call network.interface.wan status').out); } catch (e) {}
	let dev = null;
	if (type(w) == 'object') {
		o.wan = { up: !!w.up, proto: w.proto, ip: w['ipv4-address']?.[0]?.address, uptime: w.uptime ?? 0 };
		dev = w.l3_device ?? w.device;
	}
	if (!dev) dev = trim(sh("ip route show default | awk '{for(i=1;i<=NF;i++) if($i==\"dev\"){print $(i+1); exit}}'").out);
	if (length(dev ?? '')) {
		/* 用上一次的采样算网速，不用每次都等 1 秒；没有近期采样时只等 0.4 秒 */
		let up = () => +split(readfile('/proc/uptime') ?? '0', ' ')[0];
		let SF = '/tmp/cmcp_speed.json', prev = null;
		try { prev = json(readfile(SF) ?? 'null'); } catch (e) {}
		let b = read_ifbytes(dev), tb = up(), a = null, dt = 0;
		if (b && prev?.dev == dev && tb - prev.t >= 0.8 && tb - prev.t <= 20 && b.rx >= prev.rx && b.tx >= prev.tx) { a = prev; dt = tb - prev.t; }
		else if (b) {
			a = b; let ta = tb;
			sh('F=/tmp/cmcp_sp.$$; mkfifo $F && { read -t 0.4 x <> $F; rm -f $F; }');
			b = read_ifbytes(dev); tb = up(); dt = tb - ta;
		}
		if (a && b) {
			if (dt < 0.1) dt = 0.1;
			o.speed = { dev, rx: int((b.rx - a.rx) / dt + 0.5), tx: int((b.tx - a.tx) / dt + 0.5), rx_total: b.rx, tx_total: b.tx };
			writefile(SF, sprintf('%J', { dev, t: tb, rx: b.rx, tx: b.tx }));
		}
	}
	/* 有近期采样就跟它比（准），没有就跟这次请求开头比（中间等过 0.4 秒） */
	let cs1 = cpu_stat(), ut = +split(readfile('/proc/uptime') ?? '0', ' ')[0];
	if (cs1) {
		let a = (pc && ut - pc.t >= 0.5 && ut - pc.t <= 20 && cs1.tot > pc.tot) ? pc : cs0;
		if (a && cs1.tot - a.tot >= 10) s.cpu = int(1000 * (1 - (cs1.idle - a.idle) * 1.0 / (cs1.tot - a.tot)) + 0.5) / 10;
		writefile(CF, sprintf('%J', { t: ut, tot: cs1.tot, idle: cs1.idle }));
	}
	return o;
};

P.groups = function() {
	let px = api('GET', '/proxies')?.proxies ?? {};
	let names = px.GLOBAL?.all ?? keys(px);
	let out = [];
	for (let n in names) {
		let g = px[n];
		if (!g || !GROUP_TYPES[g.type] || n == 'GLOBAL') continue;
		let nodes = [];
		for (let m in (g.all ?? [])) {
			let p = px[m] ?? {};
			push(nodes, { name: m, type: p.type ?? '', delay: last_delay(p), group: !!GROUP_TYPES[p.type] });
		}
		push(out, { name: n, type: g.type, now: g.now, nodes });
	}
	return { groups: out };
};

// 静态分配里起的名字：MAC → 名字
function static_names() {
	let cur = {}, out = {};
	for (let l in split(sh("uci -q show dhcp | grep -E '\\.(mac|name)='").out, '\n')) {
		let m = re_all(l, /^dhcp\.([^.]+)\.(mac|name)='?([^']*)'?$/);
		if (!m) continue;
		cur[m[1]] ??= {}; cur[m[1]][m[2]] = m[3];
	}
	for (let s in cur) if (cur[s].mac && cur[s].name) for (let mm in split(lc(cur[s].mac), ' ')) out[mm] = cur[s].name;
	return out;
}
function lease_map() {
	let names = {}, st = static_names();
	for (let l in split(trim(readfile('/tmp/dhcp.leases') ?? ''), '\n')) {
		let p = split(l, ' ');
		if (length(p) >= 4) names[p[2]] = { mac: lc(p[1]), name: CL.dev_label(p[1], st[lc(p[1])] ?? p[3]), orig: CL.name_clean(st[lc(p[1])] ?? p[3]) };
	}
	// 有的新固件（odhcpd 分配 IPv4）没有 /tmp/dhcp.leases：从 ubus 读
	if (!length(names)) try {
		let j = json(sh('ubus call dhcp ipv4leases 2>/dev/null').out || '{}');
		for (let dv, x in j?.device ?? {}) for (let e in x?.leases ?? []) {
			let mac = lc(replace(e.mac ?? '', /^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i, '$1:$2:$3:$4:$5:$6'));
			if (e.address && re_all(mac, /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/)) names[e.address] = { mac, name: CL.dev_label(mac, st[mac] ?? e.hostname), orig: CL.name_clean(st[mac] ?? e.hostname) };
		}
	} catch (e) {}
	return names;
}

/* ---------- 首页：实时网速（只读 /proc/net/dev，很轻）、今日流量、在线设备 ----------
 * 多久刷新一次由路由器自己判断（用户 12/27 定）：接口程序编好了、至少 2 个核心、当时不忙，三样都满足回 fast，面板每秒问一次，其他 2 秒。
 * 没编好的一次要 0.6 秒多，每秒问会占掉大半个核心。编没编好看这次跑的是不是 .ucb（刚换了程序还没编好的那一会儿也认得出来）。
 * 测试用环境变量：CMCP_MON_ROOT（/proc 前面加的目录，跟 39-mon.uc 一样） */
function live_fast() {
	if (index(readfile('/proc/self/cmdline') ?? '', '.ucb') < 0) return false;
	let R = getenv('CMCP_MON_ROOT') || '', n = length(split('\n' + (readfile(R + '/proc/cpuinfo') ?? ''), '\nprocessor')) - 1;
	return n >= 2 && +split(readfile(R + '/proc/loadavg') ?? '99', ' ')[0] < n * 0.7;
}
// rx、tx 是跟上一次请求相减的网速（旧面板、小组件、开放 API、かぐや用）；rb、tb 是累计字节、t 是开机到现在几秒，
// 面板拿这三个自己按最近 2 秒平均（硬件加速的计数一秒才更新一次，按 1 秒算会一高一低；两台手机同时开着也不互相影响）
P.live = function() {
	let SF = '/tmp/cmcp_speed.json', prev = null;
	try { prev = json(readfile(SF) ?? 'null'); } catch (e) {}
	let dev = prev?.dev;
	if (!dev) {
		let w = null;
		try { w = json(sh('ubus call network.interface.wan status').out); } catch (e) {}
		dev = w?.l3_device ?? w?.device ?? trim(sh("ip route show default | awk '{for(i=1;i<=NF;i++) if($i==\"dev\"){print $(i+1); exit}}'").out);
	}
	if (!length(dev ?? '')) return { dev: null, rx: null, tx: null };
	let b = read_ifbytes(dev), t = +split(readfile('/proc/uptime') ?? '0', ' ')[0];
	if (!b) { sh('rm -f ' + SF); return { dev, rx: null, tx: null }; }
	let dt = prev?.dev == dev ? t - prev.t : -1;
	// 两次请求挨得太近：直接给上一次算好的，不重新算（不准）
	let o = { dev, rx: null, tx: null, rb: b.rx, tb: b.tx, t, fast: live_fast() };
	if (dt >= 0 && dt < 0.5 && prev.rr != null) { o.rx = prev.rr; o.tx = prev.tr; return o; }
	if (dt >= 0.5 && dt <= 20 && b.rx >= prev.rx && b.tx >= prev.tx) { o.rx = int((b.rx - prev.rx) / dt + 0.5); o.tx = int((b.tx - prev.tx) / dt + 0.5); }
	writefile(SF, sprintf('%J', { dev, t, rx: b.rx, tx: b.tx, rr: o.rx, tr: o.tx }));
	return o;
};
// 连在 Wi-Fi 上的设备（MAC 地址）
// 12/05（用户定「查 Wi-Fi 设备提速」）：mac80211 的驱动在 debugfs 里每个连着的设备一个目录，直接列（约 1 毫秒）；
// 原来跑 iw 每个接口一遍要 0.1 秒多，首页统计每次都要等。没有 debugfs（闭源驱动、没挂载）照旧用 iw / iwinfo
function wifi_macs_fs() {
	let FS = require('fs'), base = getenv('CMCP_WIFI_DBG') ?? '/sys/kernel/debug/ieee80211', m = {}, n = 0;
	for (let ph in (FS.lsdir(base) ?? []))
		for (let nd in (FS.lsdir(base + '/' + ph) ?? [])) {
			if (index(nd, 'netdev:') != 0) continue;
			n++;
			for (let s in (FS.lsdir(base + '/' + ph + '/' + nd + '/stations') ?? [])) { s = lc(s); if (re_all(s, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/)) m[s] = 1; }
		}
	return n ? m : null;
}
function wifi_macs() {
	let fm = wifi_macs_fs();
	if (fm) return fm;
	let out = sh("for i in $(iw dev 2>/dev/null | awk '/Interface/{print $2}'); do iw dev $i station dump 2>/dev/null | awk '/^Station/{print $2}'; done").out;
	if (!length(trim(out)))
		out = sh("for i in $(iwinfo 2>/dev/null | awk '/ESSID/{print $1}'); do iwinfo $i assoclist 2>/dev/null | awk '/^[0-9A-Fa-f][0-9A-Fa-f]:/{print $1}'; done").out;
	let m = {};
	for (let l in split(out, '\n')) { l = lc(trim(l)); if (re_all(l, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/)) m[l] = 1; }
	return m;
}
// 邻居表里每个地址的状态（REACHABLE 刚回应过 / STALE 好久没动静 / FAILED 问了不回）
function nb_state() {
	let f = getenv('CMCP_NEIGH'), o = {}; // 测试用：假的邻居表
	for (let l in split((f ? readfile(f) : sh('ip -4 neigh show 2>/dev/null').out) ?? '', '\n')) {
		let m = re_all(trim(l), /^([0-9.]+) dev ([^ ]+) (.*[ ])?([A-Z]+)$/);
		if (m) o[m[1]] = { st: m[4], dev: m[2], mac: match(lc(m[3] ?? ''), /lladdr ([0-9a-f:]+)/)?.[1] };
	}
	return o;
}
// 手机走了以后，系统会把它一直留在邻居表里（设备少于 128 台时不清），设备页有时很久才变成离线（12/25 做开放 API 时查出来，用户定跟 6.7 一起改）。
// 来看设备时，没连着本机 Wi-Fi、又好久没动静的，顺便在后台 ping 一下：还在的会回应，走了的几秒后系统自己标成 FAILED。不等它，20 秒最多一次
const NB_PING = '/tmp/cmcp_nbping';
function nb_probe(ne, wm, wdev) {
	let st = stat(NB_PING), l = [];
	if (st && time() - st.mtime < 20) return;
	ne ??= nb_state();
	for (let ip, x in ne) if (x.st == 'STALE' && !wm?.[x.mac ?? ''] && !wdev?.[x.dev] && length(l) < 32) push(l, ip);
	if (!length(l)) return;
	writefile(NB_PING, '');
	sh('( for i in ' + join(' ', l) + '; do ' + (getenv('CMCP_PING') || 'ping') + ' -c 1 -W 1 $i & done; wait ) >/dev/null 2>&1 </dev/null &');
}
P.home_stats = function() {
	// 今日流量（cmcp-traffic 每分钟统计一次，按设备分开；要 OpenClash 或 Nikki 在运行才统计得到）
	let tr = null;
	try { tr = P.traffic(); } catch (e) {}
	let day = tr?.today, td = (day && tr.days?.[day]) ?? {}, dl = 0, ul = 0, list = [];
	for (let k in td) {
		let a = td[k];
		if (type(a) != 'array') continue;
		let u = (+a[0] || 0) + (+a[2] || 0), d = (+a[1] || 0) + (+a[3] || 0);
		ul += u; dl += d;
		push(list, { id: k, name: k == 'other' ? '其他' : k == 'router' ? '路由器自己' : (tr.names?.[k] ?? null), dl: d, ul: u });
	}
	list = sort(list, (x, y) => (y.dl + y.ul) - (x.dl + x.ul));
	let top = slice(filter(list, (x) => x.id != 'other' && x.dl + x.ul > 0), 0, 3);
	// 在线设备：局域网里有 ARP 记录的（去掉外网口），按 Wi-Fi 连接列表分出无线、有线
	let wdev = {};
	for (let w in ['wan', 'wan6']) try { let st = json(sh('ifstatus ' + w).out); if (st?.l3_device) wdev[st.l3_device] = 1; if (st?.device) wdev[st.device] = 1; } catch (e) {}
	let on = {};
	for (let l in split(readfile('/proc/net/arp') ?? '', '\n')) {
		let m = mac17(match(l, /^(\d+\.\d+\.\d+\.\d+)\s+\S+\s+(0x\S+)\s+([0-9a-fA-F:]+)\s+\S+\s+(\S+)/), 3, true);
		if (m && m[2] != '0x0' && m[3] != '00:00:00:00:00:00' && !wdev[m[4]]) on[lc(m[3])] = 1;
	}
	let wm = wifi_macs(), wifi = 0, all = {};
	nb_probe(null, wm, wdev);
	for (let mac in on) if (wm[mac]) wifi++;
	// Wi-Fi 上连着但还没有 ARP 记录的（刚连上、或者没要 IP），也算在线
	for (let mac in wm) if (!on[mac]) { on[mac] = 1; wifi++; }
	for (let mac in on) all[mac] = 1;
	let lm = lease_map();
	for (let ip in lm) if (lm[ip]?.mac) all[lm[ip].mac] = 1;
	let n = length(keys(on));
	return { today: { day, dl, ul, top, counting: !!tr?.at && time() - tr.at < 600, acct: tr?.acct ?? null }, devices: { online: n, wifi, wired: n - wifi, total: length(keys(all)) } };
};

