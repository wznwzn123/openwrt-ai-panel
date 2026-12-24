
/* ---------------- 6.0 第 15 项：访客 Wi-Fi ----------------
 * 开 2 小时 / 1 天 / 7 天，到点自动关（看门狗每分钟跑 cmcp-guest tick）。每次打开换一个随机密码，面板出二维码。
 * 访客走单独的网络 cmcpguest（自己选一个跟现有网络不冲突的 192.168.x.0/24），防火墙单独一个区域：
 *   只能上外网，进不了家里网络和路由器后台（只放行 DHCP、DNS），访客之间也互相看不到（isolate）。
 *   DNS 直接给公共 DNS（223.5.5.5、119.29.29.29）：不经过路由器上的代理插件，访客默认直连（风险 11）。
 * 有家里 Wi-Fi 的频段都开（同名同密码），只有一个就开那一个（用户 11/25 定）。
 * 第一次打开要加网络、防火墙、DHCP 设置：用「90 秒确认」（cmcp-netguard），家里网络出问题会自动撤销。
 * 12/03 第 6b 项（用户 18:2x 定）：能选「一直开着」（不写 guest_until，看门狗不关，不提醒）；密码「每次打开换新」或「固定」
 *   （自己输，不能跟家里 Wi-Fi 一样，关了再开还是它）；整个访客网络共用一个限速上限（cmcp-ratelimit 按访客网段生成规则）。
 *   这些设置存 guest.json：{ fixed, key, limit: { down, up }（kbit/s）, at（上次打开的时间）, proxy }。
 * 12/04（用户定）：访客打不开光猫、上级路由器和它下面的设备（防火墙 cmcp_guest_lan，所有用户）；
 *   OpenClash 用户：访客「走代理」开关（默认关 = 访客直连）、访客借代理也打不开家里的地址（规则集 cmcp_guard），见 lib.uc 和 40-rl.uc 的 ocf_setup；
 *   其他代理插件显示「暂不支持该功能」。 */
const GU_UNTIL = ETC + '/guest_until', GU_CFG = ETC + '/guest.json', GU_NET = 'cmcpguest', GU_DNS = '6,223.5.5.5,119.29.29.29';
const GU_HOURS = [2, 24, 168];
// 访客不能去的私网（光猫、上级路由器和它下面的设备；家里网络本来就不转发）。访客只有 IPv4
const GU_PRIV = ['10.0.0.0/8', '172.16.0.0/12', '192.168.0.0/16', '100.64.0.0/10', '169.254.0.0/16'];
function gu_lan_has() { for (let s in (uci_load('firewall') ?? [])) if (s['.name'] == 'cmcp_guest_lan') return true; return false; }
// 加「访客 → 外网区的私网地址：拒绝」的 uci 命令
function gu_lan_cmds(U, cmds, wz) {
	let set = (k, v) => push(cmds, U + ' set ' + shq(k + '=' + v));
	set('firewall.cmcp_guest_lan', 'rule'); set('firewall.cmcp_guest_lan.name', 'Block-Guest-LAN'); set('firewall.cmcp_guest_lan.src', GU_NET);
	set('firewall.cmcp_guest_lan.dest', wz); set('firewall.cmcp_guest_lan.proto', 'all'); set('firewall.cmcp_guest_lan.family', 'ipv4'); set('firewall.cmcp_guest_lan.target', 'REJECT');
	push(cmds, '{ ' + U + ' -q delete firewall.cmcp_guest_lan.dest_ip || true; }');
	for (let x in GU_PRIV) push(cmds, U + ' add_list ' + shq('firewall.cmcp_guest_lan.dest_ip=' + x));
}

function v4int(ip) {
	let m = re_all('' + ip, /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
	return m ? ((+m[1]) * 16777216 + (+m[2]) * 65536 + (+m[3]) * 256 + (+m[4])) : null;
}
function pow2(n) { let x = 1; for (let i = 0; i < n; i++) x *= 2; return x; }
function cidr_has(net, plen, ip) {
	let a = v4int(net), b = v4int(ip);
	if (a == null || b == null) return false;
	let size = pow2(32 - plen);
	return a - a % size == b - b % size; // 不用 int()：30-plugin-switch.uc 里有个同名的 int（工具参数说明）
}
function mask_len(nm) {
	let n = v4int(nm), pl = 0;
	if (n == null) return 24;
	for (let b = 31; b >= 0; b--) { let v = pow2(b); if (n >= v) { n -= v; pl++; } else break; }
	return pl;
}
// 重新加载（测试时只记下来）
function gu_reload(c) {
	let f = getenv('CMCP_NG_RUN');
	bg(f ? 'sleep 1; echo ' + shq(c) + ' >> ' + shq(f) : 'sleep 1; ' + c);
}
// 路由器上已经在用的地址段（network 配置 + 实际网卡上的）
function used_nets() {
	let out = [];
	for (let s in (uci_load('network') ?? [])) {
		if (s['.type'] != 'interface') continue;
		for (let a in as_list(s.ipaddr)) {
			let m = re_all(a, /^([0-9.]+)(\/(\d+))?$/);
			if (!m) continue;
			push(out, [m[1], m[3] ? +m[3] : s.netmask ? mask_len(s.netmask) : 24]);
		}
	}
	for (let l in split(sh('ip -4 -o addr show 2>/dev/null').out, '\n')) {
		let m = match(l, /inet ([0-9.]+)\/(\d+)/);
		if (m) push(out, [m[1], +m[2]]);
	}
	return out;
}
function gu_pick_net() {
	let used = used_nets();
	for (let c in ['192.168.33.1', '192.168.66.1', '192.168.88.1', '192.168.99.1', '192.168.123.1', '192.168.166.1', '10.233.66.1', '172.30.66.1']) {
		let bad = false;
		for (let u in used) if (cidr_has(u[0], u[1] < 24 ? u[1] : 24, c) || cidr_has(c, 24, u[0])) bad = true;
		if (!bad) return c;
	}
	return null;
}
function gu_secs() {
	let W = uci_load('wireless') ?? [], out = [];
	for (let s in W) if (s['.type'] == 'wifi-iface' && s.cmcp_guest == '1') push(out, s);
	return out;
}
function gu_wan_zone() {
	for (let s in (uci_load('firewall') ?? [])) if (s['.type'] == 'zone' && (s.name == 'wan' || index(as_list(s.network), 'wan') >= 0)) return s.name;
	return null;
}
// 能不能开、能开在哪些频段上；开不了说原因
function gu_can() {
	let ws = wifi_state();
	if (ws.none) return { why: '路由器没有无线', hw: true };
	if (!stat(wifi_bin())) return { why: '路由器没有 wifi 命令 无法修改无线设置', hw: true };
	if (!stat(ucdir() + '/firewall')) return { why: '路由器没有防火墙设置 无法隔离访客和家里的网络', hw: true };
	if (!stat(ucdir() + '/dhcp')) return { why: '路由器没有 DHCP 设置 访客无法获取地址', hw: true };
	if (!gu_wan_zone()) return { why: '防火墙中没有外网（wan）区域 访客无法上网', hw: true };
	let ok = [], drv = null;
	for (let x in ws.radios) {
		if (!x.main || x.r.disabled == '1') continue;
		let t = x.r.type ?? 'mac80211';
		if (t != 'mac80211') { drv = t; continue; }
		if (!re_all(x.id, /^[A-Za-z0-9_]+$/)) continue;
		push(ok, x);
	}
	if (!length(ok)) return drv ? { why: '这台路由器的无线驱动（' + drv + '）不支持在面板中添加访客 Wi-Fi', hw: true } : { why: '家里的 Wi-Fi 都已关闭 请先开启一个' };
	return { radios: ok };
}
function gu_until() { let u = +trim(readfile(GU_UNTIL) ?? '0'); return u > 0 ? u : 0; }
// 限速能不能用（跟 40-rl.uc 的 rl_caps 一样；那个文件在后面，这里调不到）
function gu_rl_caps() {
	let c = null;
	try { c = json(trim(sh(SBIN + '/cmcp-ratelimit caps').out)); } catch (e) {}
	return type(c) == 'object' ? c : { ok: false, why: '路由器的限速程序未安装 请先一键更新' };
}
// 限速规则加没加上（12/03 晚）：cmcp-ratelimit 加不上时留 /tmp/cmcp_rl.fail，面板显示「没生效」。40-rl.uc 也用这两个
const RL_FAIL = (getenv('CMCP_RL_TMP') || '/tmp') + '/cmcp_rl.fail';
function rl_bad() { let f = cmcp_readj(RL_FAIL, null); return type(f) == 'object' ? '' + (f.why ?? '未生效') : null; }
// 马上生成规则，加不上就报原因（设置已经存了：装好模块以后看门狗 30 秒内补上）。老的 cmcp-ratelimit 不返回 ok，照旧当成功
function rl_apply() {
	let r = null;
	try { r = json(trim(sh(SBIN + '/cmcp-ratelimit apply').out)); } catch (e) {}
	if (type(r) == 'object' && r.ok === false) compat_die('ratelimit', '限速失败 ' + r.why);
}
function gu_cfg() { let o = cmcp_readj(GU_CFG, {}); return type(o) == 'object' ? o : {}; }
// 固定密码（没设就是 null）；Wi-Fi 设置页改家里密码时也用它查重
function gu_fixed_key() { let c = gu_cfg(); return c.fixed && type(c.key) == 'string' && length(c.key) ? c.key : null; }
function gu_net_addr() {
	for (let s in (uci_load('network') ?? [])) if (s['.name'] == GU_NET) return s.ipaddr ?? null;
	return null;
}
// 设备列表标出访客（12/03 晚，用户定：名字旁边标「访客」）：在线的看连在哪个网卡上（br-cmcpguest），
// 离线的（没有网卡）看 IP 在不在访客网段。包在 21-devices.uc 的 P.devices 外面；35-own.uc 再包一层（家人只看自己的），black_state 调用时才找 P.devices，也带上
const GU_DEVICES = P.devices;
P.devices = function(a) {
	let r = GU_DEVICES(a), br = 'br-' + GU_NET, m = match('' + (gu_net_addr() ?? ''), /^(\d+\.\d+\.\d+)\./), pre = m ? m[1] + '.' : null;
	for (let d in (r?.devices ?? [])) if (d.iface ? d.iface == br : pre && index('' + d.ip, pre) == 0) d.guest = true;
	return r;
};
function gu_devs(addr) {
	let n = 0, m = match('' + addr, /^(\d+\.\d+\.\d+)\./);
	if (!m) return 0;
	for (let l in split(trim(readfile('/tmp/dhcp.leases') ?? ''), '\n')) {
		let f = split(l, ' ');
		if (length(f) >= 3 && index(f[2], m[1] + '.') == 0 && +f[0] > time()) n++;
	}
	return n;
}
// 代理插件：{ kind: none（没装）| other（不是 OpenClash，暂不支持访客走代理）| oc, name, run, ready（自定义规则里有面板那段）, live（Clash 里生效了）}
// 第一次设置「进 OpenClash」至少要的可用内存（MB）
const OCF_MEM = 60;
function gu_px() {
	let p = px_detect(true), a = p?.active ?? '', it = null;
	for (let x in (p?.list ?? [])) if (x.id == a) it = x;
	if (!a || !it) return { kind: 'none' };
	if (a != 'openclash') return { kind: 'other', name: it.name };
	let ready = CL.ocf_ready() && uci_get('openclash.config.enable_custom_clash_rules') == '1', live = false;
	if (ready && it.running) try { live = !!api('GET', '/providers/rules', null, 4)?.providers?.cmcp_guard; } catch (e) {}
	// 还没生效、可用内存不到 60 MB：不让设置（12/05 内存保护第 3 层，跟 cmcp-ratelimit 的 MEM_SETUP 一样）
	let mb = live ? null : CL.mem_mb();
	// off：「限速也管直连」关着（12/07）：不进 OpenClash，面板不再提示设置、不重启 OpenClash
	return { kind: 'oc', name: it.name, run: !!it.running, ready, live, low: mb != null && mb < OCF_MEM ? mb : null, off: !!stat(ETC + '/off.rlpx') };
}
// 访客 Wi-Fi 开关、「走代理」变了：OpenClash 里面板的两个规则集跟着改（不用重启）。没设置过的不跑
function gu_sync() { if (CL.ocf_ready() && stat(SBIN + '/cmcp-ratelimit')) bg(SBIN + '/cmcp-ratelimit sync >/dev/null 2>&1'); }
function gu_state() {
	let gs = gu_secs(), c = gu_can(), ws = wifi_state(), st = wifi_ifnames(), bands = [];
	let on = false;
	for (let g in gs) {
		if (g.disabled == '1') continue;
		on = true;
		let x = null;
		for (let y in (ws.radios ?? [])) if (y.id == g.device) x = y;
		let up = null;
		if (type(st[g.device]) == 'object') { up = false; for (let i in (st[g.device].interfaces ?? [])) if (i?.section == g['.name'] && i?.ifname) up = true; }
		push(bands, { id: g.device, name: x ? x.nm : g.device, up });
	}
	// 刚打开 40 秒内 Wi-Fi 还在启动，不算「没开起来」
	let cfg = gu_cfg(), lim = type(cfg.limit) == 'object' ? cfg.limit : {};
	if (time() - (+cfg.at || stat(GU_UNTIL)?.mtime || 0) < 40) for (let b in bands) if (b.up === false) b.up = null;
	let u = gu_until(), addr = gu_net_addr();
	if (on && u && u <= time()) on = false; // 到点了，看门狗马上会关
	return {
		can: !c.why, why: c.why ?? null, on, until: on ? u : 0, left: on && u ? u - time() : 0, forever: on && !u,
		ssid: length(gs) ? gs[0].ssid : null, key: on && length(gs) ? (gs[0].key ?? '') : gu_fixed_key(), fixed: !!gu_fixed_key(),
		limit: { down: +lim.down || 0, up: +lim.up || 0 }, limit_bad: +lim.down || +lim.up ? rl_bad() : null,
		bands: on ? bands : [], devs: on ? gu_devs(addr) : 0, net: addr, pending: ng_pending(),
		proxy: cfg.proxy === true, px: gu_px()
	};
}
P.guest_get = function(a) {
	let s = gu_state();
	if (a?.caps) s.caps = gu_rl_caps(); // 限速能不能用（面板打开限速设置时才要，省一次进程）
	return s;
};

// 新密码：去掉容易看错的 0 o 1 l i，分成三段好念
function gu_key() {
	let r = trim(sh("tr -dc 'abcdefghjkmnpqrstuvwxyz23456789' < /dev/urandom | head -c 12").out);
	if (length(r) != 12) die('路由器生成随机密码失败 请稍后重试');
	return substr(r, 0, 4) + '-' + substr(r, 4, 4) + '-' + substr(r, 8, 4);
}
// 默认名字：家里 Wi-Fi 的名字加「-Guest」，超过 32 字节就把前面截短（按整字截，不截半个中文）
function gu_ssid(base) {
	base = '' + (base ?? 'OpenWrt');
	while (length(base) > 26) {
		base = substr(base, 0, length(base) - 1);
		while (length(base) && (ord(base, length(base) - 1) & 0xc0) == 0x80) base = substr(base, 0, length(base) - 1);
		if (length(base) && ord(base, length(base) - 1) >= 0xc0) base = substr(base, 0, length(base) - 1);
	}
	return base + '-Guest';
}
function gu_off_cmds(U) {
	let cmds = [];
	for (let g in gu_secs()) if (g.disabled != '1') push(cmds, U + ' set ' + shq('wireless.' + g['.name'] + '.disabled=1'));
	return cmds;
}

// a：{ on: true, hours } 打开；{ on: false } 关掉；{ extend: hours } 延长
P.guest_set = function(a) {
	let U = conf().uci;
	if (a?.on === false) {
		let cmds = gu_off_cmds(U);
		unlink(GU_UNTIL);
		if (length(cmds)) {
			let r = sh(join(' && ', cmds) + ' && ' + U + ' commit wireless');
			if (r.code != 0) die('关闭失败 ' + trim_nl(r.out));
			gu_reload('wifi reload');
		}
		gu_sync();
		return gu_state();
	}
	// extend：一直开着的改成 h 小时后关；定时的往后延；0 = 改成一直开着
	if (exists(a ?? {}, 'extend')) {
		let h = +a.extend, s = gu_state();
		if (h != 0 && index(GU_HOURS, h) < 0) die('仅支持延长 2 小时、1 天、7 天或一直开启');
		if (!s.on) die('访客 Wi-Fi 已关闭 请重新开启');
		if (h == 0) { unlink(GU_UNTIL); return gu_state(); }
		let u = gu_until(), nu = (u > time() ? u : time()) + h * 3600;
		if (nu > time() + 7 * 86400) nu = time() + 7 * 86400;
		writefile(GU_UNTIL, '' + nu);
		return gu_state();
	}
	// hours：2 / 24 / 168，0 = 一直开着
	let h = a?.hours == null ? -1 : +a.hours;
	if (h != 0 && index(GU_HOURS, h) < 0) die('仅支持开启 2 小时、1 天、7 天或一直开启');
	let c = gu_can();
	if (c.why) { if (c.hw) compat_die('wifi', c.why); die(c.why); }
	ng_busy();
	let addr = gu_net_addr(), setup = !addr, cmds = [];
	let set = (k, v) => push(cmds, U + ' set ' + shq(k + '=' + v));
	if (setup) {
		addr = gu_pick_net();
		if (!addr) die('没有可用于访客网络的空闲地址段');
		let net = uci_load('network') ?? [], dsa = false;
		for (let s in net) if (s['.type'] == 'device' && s.type == 'bridge') dsa = true;
		if (!dsa) { let rel = match(readfile('/etc/openwrt_release') ?? '', /DISTRIB_RELEASE='?(\d+)\./); if (rel && +rel[1] >= 21) dsa = true; }
		if (dsa) {
			set('network.cmcp_guest_dev', 'device'); set('network.cmcp_guest_dev.name', 'br-' + GU_NET); set('network.cmcp_guest_dev.type', 'bridge'); set('network.cmcp_guest_dev.bridge_empty', '1');
		}
		set('network.' + GU_NET, 'interface'); set('network.' + GU_NET + '.proto', 'static');
		if (dsa) set('network.' + GU_NET + '.device', 'br-' + GU_NET); else set('network.' + GU_NET + '.type', 'bridge');
		set('network.' + GU_NET + '.ipaddr', addr); set('network.' + GU_NET + '.netmask', '255.255.255.0');
		set('firewall.cmcp_guest_zone', 'zone'); set('firewall.cmcp_guest_zone.name', GU_NET); set('firewall.cmcp_guest_zone.network', GU_NET);
		set('firewall.cmcp_guest_zone.input', 'REJECT'); set('firewall.cmcp_guest_zone.output', 'ACCEPT'); set('firewall.cmcp_guest_zone.forward', 'REJECT');
		set('firewall.cmcp_guest_fwd', 'forwarding'); set('firewall.cmcp_guest_fwd.src', GU_NET); set('firewall.cmcp_guest_fwd.dest', gu_wan_zone());
		set('firewall.cmcp_guest_dhcp', 'rule'); set('firewall.cmcp_guest_dhcp.name', 'Allow-Guest-DHCP'); set('firewall.cmcp_guest_dhcp.src', GU_NET);
		set('firewall.cmcp_guest_dhcp.proto', 'udp'); set('firewall.cmcp_guest_dhcp.dest_port', '67-68'); set('firewall.cmcp_guest_dhcp.target', 'ACCEPT');
		set('firewall.cmcp_guest_dns', 'rule'); set('firewall.cmcp_guest_dns.name', 'Allow-Guest-DNS'); set('firewall.cmcp_guest_dns.src', GU_NET);
		set('firewall.cmcp_guest_dns.proto', 'tcp udp'); set('firewall.cmcp_guest_dns.dest_port', '53'); set('firewall.cmcp_guest_dns.target', 'ACCEPT');
		gu_lan_cmds(U, cmds, gu_wan_zone());
		set('dhcp.' + GU_NET, 'dhcp'); set('dhcp.' + GU_NET + '.interface', GU_NET); set('dhcp.' + GU_NET + '.start', '100');
		set('dhcp.' + GU_NET + '.limit', '150'); set('dhcp.' + GU_NET + '.leasetime', '2h');
		// 真 uci 删不存在的选项退出码是 1（-q 也不打印）：新建的段里本来就没有，只是防原来有的重复。{ …|| true; } 包起来，免得把前后的失败也吞了
		// （12/03 用户路由器第一次打开就失败在这：「打开失败，没有改：」后面什么都没有。6.0 起所有路由器第一次打开访客 Wi-Fi 都会这样）
		push(cmds, '{ ' + U + ' -q delete ' + shq('dhcp.' + GU_NET + '.dhcp_option') + ' || true; }');
		push(cmds, U + ' add_list ' + shq('dhcp.' + GU_NET + '.dhcp_option=' + GU_DNS));
	}
	// 以前建的访客网络没有挡私网那条（12/04 起才有）：这次打开时补上，防火墙重新加载一次
	let lanfix = !setup && !gu_lan_has();
	if (lanfix) gu_lan_cmds(U, cmds, gu_wan_zone());
	let key = gu_fixed_key() ?? gu_key(), old = gu_secs(), ssid = length(old) ? old[0].ssid : gu_ssid(c.radios[0].main.ssid), want = {};
	for (let x in c.radios) {
		let sid = 'cmcp_guest_' + x.id;
		want[sid] = 1;
		set('wireless.' + sid, 'wifi-iface'); set('wireless.' + sid + '.device', x.id); set('wireless.' + sid + '.mode', 'ap');
		set('wireless.' + sid + '.network', GU_NET); set('wireless.' + sid + '.ssid', ssid); set('wireless.' + sid + '.encryption', 'psk2');
		set('wireless.' + sid + '.key', key); set('wireless.' + sid + '.isolate', '1'); set('wireless.' + sid + '.cmcp_guest', '1'); set('wireless.' + sid + '.disabled', '0');
	}
	// 家里 Wi-Fi 关掉了的频段：上面的访客也关掉
	for (let g in old) if (!want[g['.name']] && g.disabled != '1') set('wireless.' + g['.name'] + '.disabled', '1');
	let cfgs = setup ? ['network', 'firewall', 'dhcp', 'wireless'] : lanfix ? ['firewall', 'wireless'] : ['wireless'], tok = null;
	if (setup) {
		tok = rand_str(16);
		if (!tok) die('路由器生成随机数失败 请稍后重试');
		sh('rm -rf ' + shq(NG) + ' && mkdir -p ' + shq(NG + '/files'));
		for (let f in cfgs) sh('cp -f ' + shq(ucdir() + '/' + f) + ' ' + shq(NG + '/files/' + f));
		for (let f in cfgs) if (!stat(NG + '/files/' + f)) { sh('rm -rf ' + shq(NG)); die('备份原来的设置失败 未修改'); }
		writefile(NG + '/what', '访客 Wi-Fi');
		writefile(NG + '/reload', '/etc/init.d/network reload\n/etc/init.d/firewall reload\n/etc/init.d/dnsmasq reload\nwifi reload\n');
		writefile(NG + '/drop', GU_UNTIL + '\n');
		writefile(NG + '/until', '' + (time() + NG_WAIT + 15));
		writefile(NG + '/token', tok);
	}
	let r = sh(join(' && ', cmds) + ' && ' + join(' && ', map(cfgs, (f) => U + ' commit ' + f)));
	if (r.code != 0) {
		if (setup) { sh(join('; ', map(cfgs, (f) => U + ' revert ' + f + '; cp -f ' + shq(NG + '/files/' + f) + ' ' + shq(ucdir() + '/' + f))) + '; rm -rf ' + shq(NG)); }
		let why = trim_nl(r.out);
		die('开启失败 未修改' + (length(why) ? ' ' + why : ''));
	}
	if (h) writefile(GU_UNTIL, '' + (time() + h * 3600)); else unlink(GU_UNTIL);
	let cfg = gu_cfg(); cfg.at = time(); cmcp_writej(GU_CFG, cfg);
	// 设了限速：第一次打开要等防火墙重新加载完再生成（fw3 重新加载会冲掉规则；看门狗 30 秒内也会补）
	if (cfg.limit && stat(SBIN + '/cmcp-ratelimit')) bg((setup ? 'sleep 8; ' : '') + SBIN + '/cmcp-ratelimit apply >/dev/null 2>&1');
	if (setup) bg(sprintf('CMCP_NG=%s CMCP_UCI_DIR=%s CMCP_SBIN=%s CMCP_GUEST_ETC=%s %s/cmcp-netguard run %s', shq(NG), shq(ucdir()), shq(SBIN), shq(ETC), SBIN, tok));
	else gu_reload(lanfix ? '/etc/init.d/firewall reload; wifi reload' : 'wifi reload');
	gu_sync();
	let s = gu_state();
	s.token = tok; s.wait = tok ? NG_WAIT : 0;
	return s;
};

// 访客 Wi-Fi 的设置（12/03 第 6b 项）：
//   { key: '自己的密码' } 固定密码；{ key: null } 改回每次打开换新（开着的话马上换一个新的）
//   { limit: { down, up } } 整个访客网络的限速（kbit/s，0 = 不限）
P.guest_cfg = function(a) {
	let cfg = gu_cfg(), U = conf().uci;
	if (exists(a ?? {}, 'limit')) {
		let n = (v, what) => {
			v = +(v ?? 0);
			if (v != v || v < 0) die(what + '不对');
			if (v > 0 && v < 100) die(what + '最小 0.1 Mbps');
			if (v > 10000000) die(what + '最大 10000 Mbps');
			return +sprintf('%.0f', v);
		};
		let down = n(a.limit?.down, '下载上限'), up = n(a.limit?.up, '上传上限');
		if (down || up) {
			let c = gu_rl_caps();
			if (!c.ok) compat_die('ratelimit', c.why);
			cfg.limit = { down, up };
		} else delete cfg.limit;
		cmcp_writej(GU_CFG, cfg);
		// 看门狗只在有 ratelimit.json 时才每 30 秒检查一次规则在不在（防火墙重新加载会冲掉）：没有就建一个空的
		if (cfg.limit && !stat(ETC + '/ratelimit.json')) cmcp_writej(ETC + '/ratelimit.json', {});
		if (cfg.limit) rl_apply(); else sh(SBIN + '/cmcp-ratelimit apply >/dev/null 2>&1');
		return gu_state();
	}
	// 「走代理」（12/04）：只有 OpenClash，要先设置过（ocf_setup，重启一次 OpenClash）；改了马上生效（刷新规则集、断开访客现有的连接）
	if (exists(a ?? {}, 'proxy')) {
		let px = gu_px();
		if (px.kind != 'oc') die('暂不支持该功能');
		if (!px.live) die('需要先设置一次（重启 OpenClash）');
		if (a.proxy === true) cfg.proxy = true; else delete cfg.proxy;
		cmcp_writej(GU_CFG, cfg);
		sh(SBIN + '/cmcp-ratelimit sync >/dev/null 2>&1');
		let m = match('' + (gu_net_addr() ?? ''), /^(\d+\.\d+\.\d+)\./);
		if (m) try { for (let cn in (api('GET', '/connections', null, 5)?.connections ?? [])) if (index('' + cn.metadata?.sourceIP, m[1] + '.') == 0) try { api('DELETE', '/connections/' + cn.id, null, 3); } catch (e) {} } catch (e) {}
		return gu_state();
	}
	if (!exists(a ?? {}, 'key')) die('请指定修改的内容');
	let k = a.key == null || a.key === '' ? null : '' + a.key;
	if (k != null) {
		key_check(k);
		for (let s in (uci_load('wireless') ?? [])) if (s['.type'] == 'wifi-iface' && s.cmcp_guest != '1' && s.mode != 'sta' && s.key == k) die('不能与家里 Wi-Fi 的密码相同');
		cfg.fixed = true; cfg.key = k;
	} else { delete cfg.fixed; delete cfg.key; }
	let s = gu_state(), cmds = [];
	// 开着：马上换成新密码（固定的就用它，改回随机的换一个新的）；关着：下次打开时用
	if (s.on) {
		let nk = k ?? gu_key();
		for (let g in gu_secs()) push(cmds, U + ' set ' + shq('wireless.' + g['.name'] + '.key=' + nk));
	}
	cmcp_writej(GU_CFG, cfg);
	if (length(cmds)) {
		let r = sh(join(' && ', cmds) + ' && ' + U + ' commit wireless');
		if (r.code != 0) die('修改密码失败 ' + trim_nl(r.out));
		gu_reload('wifi reload');
	}
	return gu_state();
};
