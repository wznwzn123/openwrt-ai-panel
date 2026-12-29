// 路由器小工具共用的函数（/usr/share/ucode/cmcp/lib.uc，用 import * as L from 'cmcp.lib' 引入）
'use strict';
import { readfile, writefile, popen, rename, stat, mkdir } from 'fs';

// OpenWrt 22.03.0–22.03.2 自带的 ucode 没有 slice（12/23）
if (type(global.slice) != 'function') global.slice = function(a, s, e) {
	if (type(a) != 'array') return null;
	let n = length(a), o = [];
	s = +(s ?? 0); e = e == null ? n : +e;
	if (s < 0) s = s + n < 0 ? 0 : s + n;
	if (e < 0) e += n; else if (e > n) e = n;
	for (let i = s; i < e; i++) push(o, a[i]);
	return o;
};
const D = '/etc/claude-mcp';

// ucode 的正则 ^ $ 认每一行（「随便什么\n合格的」也对得上）：检查输入要整串都对上（11/29，-3）。返回跟 match() 一样
function re_all(s, re) { if (s == null) return null; s = '' + s; let m = match(s, re); return m && m[0] == s ? m : null; }
// MAC 地址正则不写 {17}（路由器正则遇到次数限制慢，列设备时每一行都要算）：先用 + 取出来，再按长度判断（11/29，-3）
// exact：后面跟着空白的（整段就是 MAC）要正好 17 个字；不然跟原来的 {17} 一样取前 17 个（MAC 在正则最后，整段匹配也跟着截短）
function mac17(m, i, exact) { if (!m) return null; let v = '' + (m[i] ?? ''); if (exact ? length(v) != 17 : length(v) < 17) return null; if (length(v) > 17) { m[0] = substr(m[0], 0, length(m[0]) - length(v) + 17); m[i] = substr(v, 0, 17); } return m; }
function shq(s) { return "'" + replace('' + s, "'", "'\\''") + "'"; }
// 很多系统的 BusyBox 出厂没有 nohup、timeout（官方 OpenWrt、ImmortalWrt、iStoreOS 都没编，装过带 coreutils 的插件才有；12/25 查出来），
// 18.06 那版的 timeout 写法还不一样。命令里用到时先试一下，用不了就换成下面这两个一样用法的
const SH_FB = {
	nohup: 'nohup true >/dev/null 2>&1 </dev/null || nohup() { trap "" HUP; exec "$@"; }; ', // 只能放后台用（后面带 &）：直接换成那个程序。多套一层的话，后台那层一直占着输出，popen 要等它做完才返回
	timeout: 'timeout 1 true >/dev/null 2>&1 </dev/null || timeout() { local s=$1 p w r; shift; { "$@" <&3 3<&- & p=$!; } 3<&0; ( trap "kill \\$c 2>/dev/null; exit" TERM; sleep $s & c=$!; wait $c; kill $p ) >/dev/null 2>&1 </dev/null & w=$!; wait $p 2>/dev/null; r=$?; kill $w 2>/dev/null; return $r; }; '
};
function sh_fb(cmd) { let o = ''; for (let k in SH_FB) if (index(cmd, k + ' ') >= 0) o += SH_FB[k]; return o; }
function sh(cmd) {
	let p = popen('export PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH; ' + sh_fb(cmd) + cmd + ' 2>/dev/null', 'r');
	if (!p) return '';
	let o = p.read('all') ?? '';
	p.close();
	return o;
}
function readj(f, def) { try { let s = readfile(f); return s ? json(s) : def; } catch (e) { return def; } }
// 先写临时文件再改名，断电也不会写坏
function writej(f, o) { writefile(f + '.tmp', sprintf('%J', o)); rename(f + '.tmp', f); }
function now() { return time(); }
function uci(k) { return trim(sh('uci -q get ' + shq(k))); }

// Clash 控制接口：OpenClash 或 Nikki（都是 mihomo 内核）。OpenClash 在跑或开着就用它，否则用 Nikki
function clash_ctl() {
	let oc = !!stat('/etc/init.d/openclash'), nk = !!stat('/etc/init.d/nikki');
	let ocOn = oc && (length(sh('pidof clash')) > 0 || uci('openclash.config.enable') == '1');
	let nkOn = nk && (length(sh('pidof mihomo')) > 0 || uci('nikki.config.enabled') == '1');
	if (nk && (nkOn && !ocOn || !oc)) {
		let l = uci('nikki.mixin.api_listen') || '[::]:9090', m = match(l, /:([0-9]+)$/);
		return { id: 'nikki', name: 'Nikki', port: m ? m[1] : '9090', secret: uci('nikki.mixin.api_secret') };
	}
	if (oc) return { id: 'openclash', name: 'OpenClash', port: uci('openclash.config.cn_port') || '9090', secret: uci('openclash.config.dashboard_password') };
	return null;
}
let _ctl = null;
function ctl() {
	if (!_ctl) _ctl = clash_ctl() ?? { id: '', port: '9090', secret: '' };
	return _ctl;
}
function enc(s) {
	return replace('' + s, /[^A-Za-z0-9._~-]/g, (c) => {
		let o = '';
		for (let i = 0; i < length(c); i++) o += sprintf('%%%02X', ord(c, i));
		return o;
	});
}
function api(method, path, body, tmo) {
	let c = ctl();
	let cmd = sprintf('curl -s -m %d -X %s -H %s', tmo ?? 8, method, shq('Authorization: Bearer ' + c.secret));
	if (body != null) cmd += " -H 'Content-Type: application/json' --data-binary " + shq(sprintf('%J', body));
	cmd += " -w '\\n%{http_code}' " + shq('http://127.0.0.1:' + c.port + path);
	let out = sh(cmd), i = rindex(out, '\n'), code = +substr(out, i + 1), txt = i >= 0 ? substr(out, 0, i) : '';
	let j = null;
	try { if (length(trim(txt))) j = json(txt); } catch (e) {}
	return { code, json: j };
}

// 断开 Clash 里来自这些地址（ips 整个对上，pfx 开头对上）的连接，返回断了几个（12/05 内存保护：退回时腾内存）。
// 连接很多时整份 JSON 有几 MB，内存正紧张，不整份解析：grep 流式取出 id 和 sourceIP（id 在 metadata 前面），curl 一次删 100 个
function clash_kill(ips, pfx) {
	let c = ctl(), cu = getenv('CMCP_CURL') ?? 'curl', base = 'http://127.0.0.1:' + c.port + '/connections', h = shq('Authorization: Bearer ' + c.secret);
	let want = ' ' + join(' ', ips ?? []) + ' ', pf = join(' ', pfx ?? []);
	if (want == '  ' && !length(pf)) return 0;
	let f = '/tmp/cmcp_kill.' + time();
	sh(sprintf("%s -s -m 15 -H %s %s | grep -oE '\"id\":\"[0-9a-f-]+\"|\"sourceIP\":\"[^\"]*\"' | awk -F'\"' -v w=%s -v p=%s 'BEGIN{n=split(p,P,\" \")} $2==\"id\"{id=$4;next} $2==\"sourceIP\"{s=$4;k=index(w,\" \" s \" \")>0;for(i=1;i<=n&&!k;i++)if(index(s,P[i])==1)k=1;if(k&&id!=\"\")print id;id=\"\"}' > %s",
		cu, h, shq(base), shq(want), shq(pf), shq(f)));
	let n = +trim(sh('wc -l < ' + shq(f)));
	if (n > 0) sh(sprintf("sed 's#^#%s/#' %s | xargs -n 100 %s -s -m 20 -o /dev/null -X DELETE -H %s >/dev/null", base, shq(f), cu, h));
	sh('rm -f ' + shq(f));
	return n;
}
// 可用内存（MB）：/proc/meminfo 的 MemAvailable，读不到是 null（测试用 CMCP_MEMINFO 换文件）
function mem_mb() {
	let m = match(readfile(getenv('CMCP_MEMINFO') ?? '/proc/meminfo') ?? '', /MemAvailable:[ \t]+([0-9]+) kB/);
	return m ? int(+m[1] / 1024) : null;
}
// 发通知（记录 + 推送到手机）
function notify(lvl, kind, title, body, tag) {
	sh(sprintf('/usr/sbin/cmcp-notify %s %s %s %s %s', shq(lvl), shq(kind), shq(title), shq(body ?? ''), shq(tag ?? kind)));
}

/* 公告（4.0）：托管版问自己的开通中心，自建版问官网；自己搭的开通中心还没有公告接口时退回官网。
   存到 /tmp/cmcp_ann.json 给面板看（定时任务每 30 分钟取一次）；取不到时保留上次的，5 分钟后再试 */
const ANN_HUB = 'https://yrlove520.com', ANN_CACHE = '/tmp/cmcp_ann.json';
function ann_hub() { let m = match(readfile(D + '/hub.conf') ?? '', /(^|\n)HUB=(https:\/\/[^\n]+)/); return m ? replace(trim(m[2]), /\/+$/, '') : ANN_HUB; }
// 匿名编号（5.0）：公告统计「多少台收到、多少台点开」用；随机生成存在路由器上，跟账号、密钥、IP 都没关系
function ann_rid() {
	let f = D + '/rid', r = trim(readfile(f) ?? '');
	if (re_all(r, /^[a-f0-9]{16}$/)) return r;
	let b = readfile('/dev/urandom', 8) ?? '';
	r = '';
	for (let i = 0; i < length(b); i++) r += sprintf('%02x', ord(b, i));
	if (length(r) != 16) r = substr(sprintf('%08x%08x', time(), int(time() * 7919) % 4294967291), 0, 16);
	writefile(f, r);
	return r;
}
let ANN_HOT = null; // 官网说这个版本最新的热补丁是第几个（6.0）
let ANN_HOTW = null; // 后台全部退回过的最小补丁号：装着它或更新的要马上问一次（分批推送和退回，用户 11/28）
function ann_get(url, tmo) {
	let j = null;
	// 6.0：带上面板版本和托管 / 自建，官网只给发给这台的公告
	// h：装到第几个修复补丁（后台能按补丁发，用户 11/28）
	let vf = readfile(D + '/version') ?? '', v = match(vf, /(^|\n)VER=([0-9a-z.]+)/)?.[2] ?? '', h = match(vf, /(^|\n)HOT=([0-9]+)/)?.[2] ?? '0', k = length(trim(readfile(D + '/hub.conf') ?? '')) ? 'h' : 's';
	try { j = json(sh(sprintf('curl -s -m %d %s', tmo ?? 12, shq(url + '/api/notices?r=' + ann_rid() + '&v=' + v + '&h=' + h + '&k=' + k)))); } catch (e) {}
	ANN_HOT = type(j) == 'object' && type(j.hot) == 'int' && j.hot >= 0 ? j.hot : null;
	ANN_HOTW = type(j) == 'object' && type(j.hotw) == 'int' && j.hotw > 0 ? j.hotw : null;
	return type(j) == 'object' && j.ok && type(j.list) == 'array' ? j.list : null;
}
function ann_fetch(tmo) {
	let h = ann_hub(), l = ann_get(h, tmo);
	if (l == null && h != ANN_HUB) l = ann_get(ANN_HUB, tmo);
	let old = readj(ANN_CACHE, null);
	if (l == null) {
		let c = { at: now() - 3300, list: type(old?.list) == 'array' ? old.list : [], fail: true };
		writej(ANN_CACHE, c);
		return c;
	}
	let out = [];
	for (let a in l) {
		if (type(a) != 'object' || !re_all('' + a.id, /^[a-z2-9]{10}$/) || type(a.title) != 'string' || !length(a.title)) continue;
		// 5.2：公告附件（图片、视频、文件），只认托管服务给的下载地址
		let fs = [];
		for (let f in (type(a.files) == 'array' ? slice(a.files, 0, 5) : [])) {
			if (type(f) != 'object' || !re_all('' + f.url, /^https:\/\/[a-z0-9.-]+\/api\/f\/[a-z2-9]{16}\/[^\s"'<>]*\?e=[0-9]+&s=[A-Za-z0-9_-]{32}$/)) continue;
			push(fs, { id: '' + f.id, name: substr('' + (f.name ?? '文件'), 0, 100), size: +f.size || 0, type: substr('' + (f.type ?? ''), 0, 60), k: index(['img', 'video', 'audio', 'file'], f.k) >= 0 ? f.k : 'file', url: f.url });
		}
		let it = { id: a.id, title: a.title, body: type(a.body) == 'string' ? a.body : '', level: a.level == 'important' || a.level == 'banner' ? a.level : 'normal', at: +a.at || 0, upd: +a.upd || +a.at || 0 };
		if (length(fs)) it.files = fs;
		push(out, it);
		if (length(out) >= 50) break; // 没过期的都要（用户 12/23）；官网最多存 50 条
	}
	let c = { at: now(), list: out, ...(ANN_HOT != null ? { hot: ANN_HOT } : {}), ...(ANN_HOTW != null ? { hotw: ANN_HOTW } : {}) };
	writej(ANN_CACHE, c);
	return c;
}
// 面板要看：缓存超过 1 小时（或没有，比如刚重启）就现取一次
function ann_list(tmo) {
	let c = readj(ANN_CACHE, null);
	if (type(c) != 'object' || type(c.list) != 'array' || now() - (+c.at || 0) > 3600) c = ann_fetch(tmo);
	return c;
}

/* ---------- 设备名字 ----------
 * 用户在面板里给设备改过名字的优先（按 MAC 记在 devnames.json）；
 * DHCP 报上来的名字有的被转成 %E5%B0%8F、\345\260\217、\xe5\xb0\x8f 这种，解回原来的字 */
const DN_PATH = replace(getenv('CLAUDE_MCP_CONF') || D + '/config.json', /\/[^\/]*$/, '') + '/devnames.json';
let DN = null;
function dev_aliases() { if (DN == null) { DN = readj(DN_PATH, {}); if (type(DN) != 'object') DN = {}; } return DN; }
function oct3(s) { let n = 0; for (let i = 0; i < length(s); i++) n = n * 8 + ord(s, i) - 48; return n; }
function name_clean(s) {
	if (type(s) != 'string' || !length(s) || s == '*') return null;
	if (match(s, /%[0-9A-Fa-f][0-9A-Fa-f]/)) s = replace(s, /%([0-9A-Fa-f][0-9A-Fa-f])/g, (m, h) => chr(hex(h)));
	if (match(s, /\\[0-7][0-7][0-7]/)) s = replace(s, /\\([0-7][0-7][0-7])/g, (m, o) => chr(oct3(o)));
	if (match(s, /\\x[0-9A-Fa-f][0-9A-Fa-f]/)) s = replace(s, /\\x([0-9A-Fa-f][0-9A-Fa-f])/g, (m, h) => chr(hex(h)));
	s = trim(replace(s, /[[:cntrl:]]/g, ''));
	return length(s) ? s : null;
}
// 显示用的名字：改过的 → 静态分配起的 → DHCP 报上来的（解码后）
function dev_label(mac, raw) {
	let a = dev_aliases()[lc(mac ?? '')];
	return (type(a) == 'object' && type(a.name) == 'string' && length(a.name)) ? a.name : name_clean(raw);
}

// 局域网设备：IP → { mac, name }
function lan_devices() {
	let byip = {}, names = {};
	// 静态分配里起的名字
	for (let l in split(sh("uci -q show dhcp | grep -E '\\.(mac|name)='"), '\n')) {
		let m = re_all(l, /^dhcp\.([^.]+)\.(mac|name)='?([^']*)'?$/);
		if (m) { names[m[1]] ??= {}; names[m[1]][m[2]] = m[3]; }
	}
	let st = {};
	for (let k in names) if (names[k].mac && names[k].name) for (let mm in split(lc(names[k].mac), ' ')) st[mm] = names[k].name;
	for (let l in split(readfile('/tmp/dhcp.leases') ?? '', '\n')) {
		let f = split(l, ' ');
		if (length(f) >= 4) byip[f[2]] = { mac: lc(f[1]), name: dev_label(f[1], st[lc(f[1])] ?? f[3]), lease: +f[0] };
	}
	for (let l in split(sh('ip -4 neigh show dev br-lan'), '\n')) {
		let m = match(l, /^([0-9.]+) lladdr ([0-9a-f:]+) (\S+)/);
		if (m && !byip[m[1]]) byip[m[1]] = { mac: m[2], name: dev_label(m[2], st[m[2]]), state: m[3] };
		else if (m) byip[m[1]].state = m[3];
	}
	return byip;
}

/* ---------- 「不走代理」（以前叫「拉黑名单」）规则集（OpenClash 的 file 规则集，改完刷新一下就生效，不用重启） ---------- */
const BL_RULESET = '/etc/openclash/rule_provider/cmcp_blacklist.yaml';
// 面板的主域名：子域名.主域名 → 主域名（托管版是官网域名，这样官网和面板一起）
function panel_domain() {
	let p = split(trim(readfile(D + '/hostname') ?? ''), '.');
	return length(p) > 2 ? join('.', slice(p, 1)) : join('.', p);
}
// 面板现在走直连还是走代理（cmcp-route 自动选）
function panel_direct() { return !!readj(D + '/panel_route.json', {})?.direct; }
// 隧道走不走代理插件：cmcp-tunbypass off 了就走（手动关「隧道直连」、直连连不上自动关、12/05 起「隧道自动选线路」测出走代理明显快）。
// 12/05 以前 off 了规则集里照样写着 cloudflared 直连，隧道进了 OpenClash 还是直连出去，说是「改回走代理」其实没走
function tun_proxy() { return !!stat(getenv('CMCP_TB_OFF') || D + '/tunbypass.off'); }
/* ---------- 访客 Wi-Fi 和 OpenClash（12/04 用户定）----------
 * OpenClash 不分网口劫持 DNS、转发 TCP，访客其实也经过它；代理从路由器本机发起连接，不受访客区隔离：
 * 访客用一个解析到家里地址的域名（或 127.0.0.1）就能借代理打开家里的设备和路由器后台。
 * 面板在自定义规则最前面加一个规则集 cmcp_guard（访客 → 家里的地址 → 拒绝），访客 Wi-Fi 开着才有内容；
 * 「走代理」开关关着（默认）时访客网段加进「不走代理」规则集（直连）。这两样都要自定义规则里有面板那一段（OCF_MARK），装那一段要重启一次 OpenClash。
 * mihomo v1.19.12（2025 年 7 月）起规则按需查 DNS：AND 里前一个子规则（访客网段）不中就不查；更早的内核会先查（只在访客 Wi-Fi 开着时，用户 12/04 定照样挡） */
const OCF_MARK = '# [cmcp-ocf]';
function oc_dir() { return getenv('CMCP_OC_DIR') || '/etc/openclash'; }
function oc_custom() { return oc_dir() + '/custom/openclash_custom_rules.list'; }
// 自定义规则里有面板这一段（不代表 OpenClash 已经按它重启过：那个看控制接口里有没有 cmcp_guard）
function ocf_ready() { return index(readfile(oc_custom()) ?? '', OCF_MARK) >= 0; }
const v4n = (ip) => { let m = re_all('' + ip, /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/); return m ? ((+m[1]) * 16777216 + (+m[2]) * 65536 + (+m[3]) * 256 + (+m[4])) : null; };
// 访客网段（a.b.c.0/24）：没建过访客网络是 null
function gu_net() {
	let a = getenv('CMCP_GNET') ?? uci('network.cmcpguest.ipaddr'), m = re_all(a, /^(\d+)\.(\d+)\.(\d+)\.\d+(\/\d+)?$/);
	if (!m || +m[1] > 255 || +m[2] > 255 || +m[3] > 255) return null;
	return m[1] + '.' + m[2] + '.' + m[3] + '.0/24';
}
// 访客 Wi-Fi 开着（有一个面板加的访客 Wi-Fi 没关）
function gu_on() {
	let e = getenv('CMCP_GON');
	if (e != null) return e == '1';
	let s = sh('uci -q show wireless'), on = false;
	for (let l in split(s, '\n')) {
		let m = re_all(l, /^wireless\.([A-Za-z0-9_]+)\.cmcp_guest='1'$/);
		if (m && index(s, 'wireless.' + m[1] + ".disabled='1'") < 0) on = true;
	}
	return on;
}
// 访客「走代理」开关（guest.json 的 proxy，默认关 = 直连）
function gu_proxy(etc) { let g = readj((etc ?? getenv('CMCP_GUEST_ETC') ?? D) + '/guest.json', {}); return type(g) == 'object' && g.proxy === true; }
// 访客不能去的地址：私网、本机、链路本地，加上路由器自己的公网 IPv4 和家里的 IPv6 前缀（访客没有 IPv6，代理开着 IPv6 时也挡）
const GUARD4 = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]];
function v4_in(ip, net, len) { let a = v4n(ip), b = v4n(net), s = 1; for (let i = 0; i < 32 - len; i++) s *= 2; return a != null && b != null && a - a % s == b - b % s; }
function guard_dst() {
	let v4 = map(GUARD4, (x) => x[0] + '/' + x[1]), v6 = ['::/128', '::1/128', 'fc00::/7', 'fe80::/10'], seen = {};
	let a4 = getenv('CMCP_GADDR4') ?? sh('ip -4 -o addr show'), r6 = getenv('CMCP_GROUTE6') ?? sh('ip -6 route show');
	for (let l in split(a4, '\n')) {
		let m = match(l, /inet ([0-9]+\.[0-9]+\.[0-9]+\.[0-9]+)\//);
		if (!m || seen[m[1]]) continue;
		seen[m[1]] = 1;
		let p = false;
		for (let x in GUARD4) if (v4_in(m[1], x[0], x[1])) p = true;
		if (!p && !v4_in(m[1], '198.18.0.0', 15)) push(v4, m[1] + '/32'); // 198.18 是 fake-ip 的网段
	}
	for (let l in split(r6, '\n')) {
		// 家里拿到的 IPv6 前缀（br-lan 上的 /64、整个下发的前缀、外网口的前缀）：只认 2000::/3 里、不比 /32 更大的
		let m = match(l, /^(unreachable )?([23][0-9a-f]{0,3}:[0-9a-f:]*\/(\d+)) /);
		if (m && +m[3] >= 32 && +m[3] <= 128 && !seen[m[2]]) { seen[m[2]] = 1; push(v6, m[2]); }
	}
	return { v4, v6 };
}
// 写 cmcp_guard 规则集；内容变了返回 true
function guard_write() {
	let f = oc_dir() + '/rule_provider/cmcp_guard.yaml', net = gu_net(), pl = [];
	if (net && gu_on()) {
		let d = guard_dst();
		for (let x in d.v4) push(pl, '  - AND,((SRC-IP-CIDR,' + net + '),(IP-CIDR,' + x + '))');
		for (let x in d.v6) push(pl, '  - AND,((SRC-IP-CIDR,' + net + '),(IP-CIDR6,' + x + '))');
	}
	let s = '# 由路由器面板「访客 Wi-Fi」自动生成，不要手动修改：访客打不开家里的设备、光猫和路由器\n' + (length(pl) ? 'payload:\n' + join('\n', pl) + '\n' : 'payload: []\n');
	if (readfile(f) == s) return false;
	mkdir(oc_dir()); mkdir(oc_dir() + '/rule_provider');
	writefile(f + '.tmp', s);
	rename(f + '.tmp', f);
	return true;
}
// 内容变了才写（看门狗每 30 秒会调，免得一直写闪存）；变了返回 true
function bl_ruleset_write() {
	let l = readj(D + '/blacklist.json', []), dom = panel_domain();
	if (type(l) != 'array') l = [];
	let lines = ['# 由路由器面板「不走代理」（以前叫「拉黑名单」）自动生成，不要手动修改', 'payload:'];
	// 路由器自己连 Cloudflare 的流量（隧道、云端报告）走直连：不受代理节点抽风影响
	if (!tun_proxy()) push(lines, '  - PROCESS-NAME,cloudflared', '  - DST-PORT,7844');
	push(lines, '  - AND,((DOMAIN,api.cloudflare.com),(PROCESS-NAME,curl))');
	if (dom) {
		push(lines, '  - AND,((DOMAIN-SUFFIX,' + dom + '),(PROCESS-NAME,curl))');
		// 手机打开面板：代理节点打不开、或者直连明显更快时，cmcp-route 会把面板改成直连
		if (panel_direct()) push(lines, '  - DOMAIN-SUFFIX,' + dom);
	}
	// 按 MAC 找设备现在的固定 IP（改了局域网网段，固定 IP 跟着搬了，这里跟着变；风险 8、43）
	let fix = {};
	try { for (let l2 in split(sh('uci -q show dhcp') ?? '', '\n')) { let m = re_all(l2, /^dhcp\.([^.]+)\.(mac|ip)='?([^']*)'?$/); if (m) { fix[m[1]] ??= {}; fix[m[1]][m[2]] = lc(m[3]); } } } catch (x) {}
	let m2ip = {};
	for (let k in fix) if (fix[k].ip && fix[k].mac) for (let mm in split(fix[k].mac, ' ')) m2ip[mm] = fix[k].ip;
	for (let e in l) { let ip = (e?.mac && m2ip[lc(e.mac)]) || e?.ip; if (ip) push(lines, sprintf('  - SRC-IP-CIDR,%s/32', ip)); }
	// 访客「走代理」关着（默认）：整个访客网段直连。要先有挡家里地址的那条（cmcp_guard 在自定义规则最前面），不然直连的访客能借路由器连家里
	let gn = gu_net();
	if (gn && ocf_ready() && gu_on() && !gu_proxy()) push(lines, '  - SRC-IP-CIDR,' + gn);
	let s = join('\n', lines) + '\n', f = oc_dir() + '/rule_provider/cmcp_blacklist.yaml';
	if (readfile(f) == s) return false;
	mkdir(oc_dir()); mkdir(oc_dir() + '/rule_provider');
	writefile(f + '.tmp', s);
	rename(f + '.tmp', f);
	return true;
}
// 路由器自己的小工具调用面板接口用的钥匙（只在路由器上，托管版不用输登录码）
function local_key() {
	let k = trim(readfile(D + '/local.key') ?? '');
	if (length(k) >= 32) return k;
	k = trim(sh("tr -dc 'a-z0-9' < /dev/urandom | head -c 40"));
	if (length(k) != 40) return '';
	writefile(D + '/local.key.tmp', k + '\n');
	sh('chmod 600 ' + shq(D + '/local.key.tmp'));
	rename(D + '/local.key.tmp', D + '/local.key');
	return k;
}

/* ---------- 节点自动切换：认出节点的地区、类型、倍率（6.0 第 92 项） ----------
 * 各家机场写法不一样：地区「香港 / 港 / HK / 🇭🇰 / Hong Kong」，类型「专线 / IPLC / IEPL / 中转 / 家宽」，倍率「3x / x3 / ×3 / 3倍 / 倍率:3」 */
const NREG = [['HK', /🇭🇰|香港|港|\bHK\b|HKG|Hong ?Kong/i], ['TW', /🇹🇼|台湾|台灣|\bTW\b|Taiwan|台北/i], ['MO', /🇲🇴|澳门|澳門|\bMO\b|Macao|Macau/i],
	['JP', /🇯🇵|日本|东京|東京|大阪|\bJP\b|Japan|Tokyo|Osaka/i], ['SG', /🇸🇬|新加坡|狮城|獅城|\bSG\b|Singapore/i], ['KR', /🇰🇷|韩国|韓國|首尔|\bKR\b|Korea|Seoul/i],
	['US', /🇺🇸|美国|美國|\bUS\b|\bUSA\b|United States|洛杉矶|圣何塞|硅谷|西雅图|纽约|芝加哥|达拉斯|Los ?Angeles|San ?Jose/i],
	['GB', /🇬🇧|英国|英國|伦敦|\bUK\b|\bGB\b|London/i], ['DE', /🇩🇪|德国|德國|法兰克福|\bDE\b|Germany|Frankfurt/i], ['FR', /🇫🇷|法国|法國|巴黎|\bFR\b|France|Paris/i],
	['NL', /🇳🇱|荷兰|荷蘭|阿姆斯特丹|\bNL\b|Netherlands/i], ['CA', /🇨🇦|加拿大|\bCA\b|Canada/i], ['AU', /🇦🇺|澳大利亚|澳洲|悉尼|\bAU\b|Australia/i],
	['RU', /🇷🇺|俄罗斯|俄羅斯|莫斯科|\bRU\b|Russia/i], ['IN', /🇮🇳|印度|孟买|\bIN\b|India/i], ['TR', /🇹🇷|土耳其|\bTR\b|Turkey|Türkiye/i],
	['MY', /🇲🇾|马来西亚|馬來西亞|吉隆坡|\bMY\b|Malaysia/i], ['TH', /🇹🇭|泰国|泰國|曼谷|\bTH\b|Thailand/i], ['VN', /🇻🇳|越南|\bVN\b|Vietnam/i],
	['PH', /🇵🇭|菲律宾|\bPH\b|Philippines/i], ['AE', /🇦🇪|迪拜|阿联酋|\bAE\b|Dubai/i], ['AR', /🇦🇷|阿根廷|\bAR\b|Argentina/i], ['BR', /🇧🇷|巴西|\bBR\b|Brazil/i]];
function node_meta0(n) {
	let reg = '?';
	// 订阅里的说明节点（剩余流量、到期时间、官网）不是真的节点，认不出地区（11/28 机场命名测试：「剩余流量：120.5 GB」被认成英国）
	if (match(n, /剩余流量|剩余：|套餐到期|到期时间|过期时间|下次重置|距离下次|官网|Traffic|Expire/i)) return { reg, kind: 'std', mult: 1, info: true };
	// 流量单位（GB、MB）不算地区
	let nr = replace(n, /[0-9.]+[ ]*[KMGT]B/g, '');
	for (let r in NREG) if (match(nr, r[1])) { reg = r[0]; break; }
	// 类型：专线（IPLC / IEPL / 专线）、中转、家宽；认不出算普通
	let kind = match(n, /IPLC|IEPL|专线|專線|内网专线|直连专线/i) ? 'line' : match(n, /中转|中轉|隧道|Relay|Transit|BGP/i) ? 'relay' : match(n, /家宽|家寬|家庭宽带|住宅|Residential|\bHome\b|原生/i) ? 'home' : 'std';
	// 倍率：3x、x3、×3、3倍、倍率3、[0.5X]；没写算 1（ucode 的正则不支持前瞻，多字节字符也不放进 [] 里）
	let m = match(n, /倍率[ ]*(:|：)?[ ]*([0-9]+(\.[0-9]+)?)/), v = m ? +m[2] : 0;
	if (!v) { m = match(n, /([0-9]+(\.[0-9]+)?)[ ]*(倍|x|X|×)([^A-Za-z0-9]|$)/); v = m ? +m[1] : 0; }
	if (!v) { m = match(n, /(^|[^A-Za-z0-9])(x|X|×)[ ]?([0-9]+(\.[0-9]+)?)([^0-9.]|$)/); v = m ? +m[3] : 0; }
	let mult = v > 0 && v < 100 ? v : 1;
	return { reg, kind, mult };
}
// 同一个程序里同一个名字只算一次（一次 2 毫秒左右，分流的「挂了换哪个」预告要对每个节点算好几遍；用户 11/29 报分流加载慢）。最多记 3000 个
let NM_C = {}, NM_N = 0;
function node_meta(n) {
	n = '' + (n ?? '');
	let hit = NM_C[n];
	if (hit) return hit;
	if (NM_N >= 3000) { NM_C = {}; NM_N = 0; }
	NM_N++;
	return (NM_C[n] = node_meta0(n));
}
const NKIND = { line: '专线', relay: '中转', home: '家宽', std: '普通' };
// 挑节点：同地区同类型同倍率 → 同地区同类型 → 同地区 → 其他地区；每一层里挑延迟最低的。cands: [{ n, d }]（d > 0 才算通）
function node_pick(cur, cands) {
	let c = node_meta(cur), best = [null, null, null, null];
	for (let x in cands) {
		if (!x || x.n == cur || !(+x.d > 0)) continue;
		let m = node_meta(x.n), tier = 3;
		if (c.reg != '?' && m.reg == c.reg) tier = m.kind == c.kind ? (m.mult == c.mult ? 0 : 1) : 2;
		if (!best[tier] || x.d < best[tier].d) best[tier] = { n: x.n, d: +x.d };
	}
	for (let i = 0; i < 4; i++) if (best[i]) return { ...best[i], tier: i, meta: c, why: [
		'同地区、同类型（' + NKIND[c.kind] + (c.mult != 1 ? '、' + c.mult + ' 倍' : '') + '）',
		'同地区、同类型（' + NKIND[c.kind] + '，倍率不同）',
		'同地区（没有同类型的能用）',
		'其他地区（' + (c.reg == '?' ? '认不出原来的地区' : '同地区的都连不上') + '）'][i] };
	return null;
}

// 主策略组（11/27 全面检查第 12 条：原来默认写死成「Zou」，别人的组名对不上，节点自动换、订阅提醒、分流的「代理」都悄悄不工作）：
// 设置里选过、而且还在的就用它；不然跟着兜底规则（MATCH）走，一路跟到选着节点的那个「手动选择」组；
// 兜底规则是直连、问不到规则时，按配置里的顺序找第一个选着节点的「手动选择」组。认出来的记 10 分钟（组没变的话）
const PGRP = ['Selector', 'URLTest', 'Fallback', 'LoadBalance', 'Relay', 'Smart'];
const MG_CACHE = '/tmp/cmcp_maingrp.json';
function main_group(px, want) {
	if (!px) px = api('GET', '/proxies', null, 8).json?.proxies;
	if (type(px) != 'object') return null;
	if (want && px[want]?.type == 'Selector') return want;
	let sels = sort(filter(keys(px), (n) => n != 'GLOBAL' && px[n]?.type == 'Selector')), sig = join('\n', sels);
	if (!length(sels)) return null;
	let c = readj(MG_CACHE, null);
	if (c && c.sig == sig && now() - c.at < 600 && px[c.g]?.type == 'Selector') return c.g;
	let isg = (n) => px[n] && (px[n].type in PGRP);
	let follow = (n) => { let last = null; for (let i = 0; i < 8 && px[n]?.type == 'Selector'; i++) { last = n; if (!isg(px[n].now)) break; n = px[n].now; } return last; };
	let g = null, rs = api('GET', '/rules', null, 8).json?.rules ?? [], lr = length(rs) ? rs[length(rs) - 1] : null;
	if (lc('' + (lr?.type ?? '')) == 'match') g = follow(lr.proxy);
	let order = px.GLOBAL?.all ?? sels;
	if (!g) for (let n in order) if (n != 'GLOBAL' && px[n]?.type == 'Selector' && px[px[n].now] && !isg(px[n].now) && !(px[px[n].now].type in ['Direct', 'Reject', 'RejectDrop', 'Pass'])) { g = n; break; }
	if (!g) for (let n in order) if (n != 'GLOBAL' && px[n]?.type == 'Selector') { g = n; break; }
	if (!g) g = sels[0];
	writej(MG_CACHE, { at: now(), sig, g });
	return g;
}

// ---------------- 6.0 第 16 项：上网计划（每台设备按星期设能上网的时段） ----------------
// 时段：[{ d: [1..7]（周一 = 1）, from: 'HH:MM', to: 'HH:MM' }]，to 不晚于 from 表示到第二天；最多 8 段。
// 一周里的第几分钟：周一 00:00 = 0，一周 10080 分钟。off：本地时间比 UTC 快多少分钟（date +%z）
const WEEK = 10080, WDAY = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
function hm_min(s) {
	let m = re_all('' + (s ?? ''), /^(\d{1,2}):(\d\d)$/);
	if (!m) return null;
	let h = +m[1], mi = +m[2];
	if (mi > 59 || h > 24 || (h == 24 && mi > 0)) return null;
	return h * 60 + mi;
}
function min_hm(x) { return sprintf('%02d:%02d', (x - x % 60) / 60, x % 60); }
function plan_norm(slots) {
	let out = [];
	for (let s in (type(slots) == 'array' ? slots : [])) {
		let a = hm_min(s?.from), b = hm_min(s?.to);
		if (a == null || b == null || a == b || a == 1440) continue;
		let d = [];
		for (let x in (type(s.d) == 'array' ? s.d : [])) { x = +x; if (x >= 1 && x <= 7 && index(d, x) < 0) push(d, x); }
		if (!length(d)) continue;
		push(out, { d: sort(d, (p, q) => p - q), from: min_hm(a), to: b == 1440 ? '24:00' : min_hm(b) });
		if (length(out) >= 8) break;
	}
	return out;
}
// 能上网的区间（合并过、按开始排好）：[[开始, 结束), …]
function plan_spans(slots) {
	let sp = [];
	for (let s in slots) {
		let a = hm_min(s.from), b = hm_min(s.to);
		if (a == null || b == null) continue;
		if (b <= a) b += 1440;
		for (let d in s.d) {
			let x = (d - 1) * 1440 + a, y = (d - 1) * 1440 + b;
			if (y <= WEEK) push(sp, [x, y]); else { push(sp, [x, WEEK]); push(sp, [0, y - WEEK]); }
		}
	}
	sp = sort(sp, (p, q) => p[0] - q[0]);
	let m = [];
	for (let x in sp) {
		let l = length(m) ? m[length(m) - 1] : null;
		if (l && x[0] <= l[1]) { if (x[1] > l[1]) l[1] = x[1]; }
		else push(m, [x[0], x[1]]);
	}
	return m;
}
// 不能上网的区间（一周里能上网区间以外的）
function plan_blocked(slots) {
	let out = [], at = 0;
	for (let x in plan_spans(slots)) { if (x[0] > at) push(out, [at, x[0]]); at = x[1]; }
	if (at < WEEK) push(out, [at, WEEK]);
	return out;
}
// 时间戳 → 本地一周里的第几分钟、这一分钟开始的时间戳
function plan_mow(t, off) {
	let l = t + off * 60, sec = l % 60, days = (l - l % 86400) / 86400;
	return { m: ((days + 3) % 7) * 1440 + (l % 86400 - sec) / 60, t0: t - sec };
}
function plan_ok_at(sp, m) { for (let x in sp) if (m >= x[0] && m < x[1]) return true; return false; }
// 现在能不能上网（只看计划）；能的话 at = 几点停，不能的话 at = 几点能上（都没有 = null）
function plan_now(slots, t, off) {
	let sp = plan_spans(slots), w = plan_mow(t, off);
	if (!length(sp)) return { ok: false, at: null };
	for (let x in sp) if (w.m >= x[0] && w.m < x[1]) {
		let end = x[1];
		// 跨过周日 24:00 接着能上
		if (end == WEEK && sp[0][0] == 0) end = WEEK + sp[0][1];
		if (end - w.m >= WEEK) return { ok: true, at: null };
		return { ok: true, at: w.t0 + (end - w.m) * 60 };
	}
	for (let x in sp) if (x[0] > w.m) return { ok: false, at: w.t0 + (x[0] - w.m) * 60 };
	return { ok: false, at: w.t0 + (sp[0][0] + WEEK - w.m) * 60 };
}
// 防火墙规则用的：不能上网的区间换成 UTC，按天拆开 → [{ day: 'Mon', start: 'HH:MM:SS', stop: 'HH:MM:SS' }]（stop 含这一秒）
function plan_rules(slots, off) {
	let sp = [], out = [];
	for (let b in plan_blocked(slots)) {
		let x = b[0] - off, y = b[1] - off;
		while (x < 0) { x += WEEK; y += WEEK; }
		while (x >= WEEK) { x -= WEEK; y -= WEEK; }
		if (y <= WEEK) push(sp, [x, y]); else { push(sp, [x, WEEK]); push(sp, [0, y - WEEK]); }
	}
	// 换成 UTC 以后首尾可能接上了：合并，规则少一点
	sp = sort(sp, (p, q) => p[0] - q[0]);
	let m = [];
	for (let x in sp) { let l = length(m) ? m[length(m) - 1] : null; if (l && x[0] <= l[1]) { if (x[1] > l[1]) l[1] = x[1]; } else push(m, [x[0], x[1]]); }
	for (let p in m) {
		let a = p[0];
		while (a < p[1]) {
			let day = (a - a % 1440) / 1440, e = (day + 1) * 1440;
			if (e > p[1]) e = p[1];
			push(out, { day: WDAY[day], start: min_hm(a % 1440) + ':00', stop: min_hm((e - 1) % 1440) + ':59' });
			a = e;
		}
	}
	return out;
}

// 第 42 项（用户 12/26）：给人看的版本。从 7.1.1 起补丁写成版本号最后一位（7.1.1 的第 1 个补丁 = 7.1.2），更早的照旧写 6.4.0 V4
// 跟 cloud/hotver.js 一样，改了要一起改（cloud/test/test_hotver.mjs 核对）
// 7.1.1 的前 3 个补丁打进了正式版安装包：装到第几个都写 7.1.1，第 4 个写 7.1.2
function hot_ver(base, n) {
	n = +n || 0;
	if (!(n > 0)) return '' + base;
	let s = map(split('' + base, '.'), (x) => +x || 0), a = s[0] ?? 0, b = s[1] ?? 0, c = s[2] ?? 0;
	if (a < 7 || (a == 7 && (b < 1 || (b == 1 && c < 1)))) return base + ' V' + n;
	let i = { '7.1.1': 3 }['' + base] ?? 0;
	return a + '.' + b + '.' + (c + (n > i ? n - i : 0));
}

export { OCF_MARK, oc_dir, oc_custom, ocf_ready, gu_net, gu_on, gu_proxy, guard_dst, guard_write, re_all, hot_ver, mac17, plan_norm, plan_spans, plan_blocked, plan_now, plan_rules, plan_mow, plan_ok_at, hm_min, node_meta, node_pick, main_group, D, DN_PATH, dev_aliases, name_clean, dev_label, shq, sh, readj, writej, now, uci, enc, api, clash_ctl, clash_kill, mem_mb, notify, lan_devices, panel_domain, panel_direct, tun_proxy, bl_ruleset_write, local_key, ann_hub, ann_fetch, ann_list, ann_rid, ANN_CACHE };
