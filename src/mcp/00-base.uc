#!/usr/bin/ucode
// 路由器 AI 连接器（OpenWrt AI Panel） (MCP over HTTP, CGI)
// 运行在 OpenWrt 自带的 ucode + uhttpd 上，无需安装额外运行环境。
'use strict';

import { readfile, writefile, popen, stat, stdin, rename, mkdir, unlink, open as fs_open, rmdir } from 'fs';
import * as CL from 'cmcp.lib';

const VERSION = '2.2.0';
const CONF_PATH = getenv('CLAUDE_MCP_CONF') || '/etc/claude-mcp/config.json';
const ETC = replace(CONF_PATH, /\/[^\/]*$/, ''); // 一般是 /etc/claude-mcp（测试时可以换目录）
// 面板自带的小工具放在哪（测试时换成假的；CGI 环境变量只能由路由器自己设，网页请求改不了）
const SBIN = getenv('CMCP_SBIN') || '/usr/sbin';
const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
// 改设置前留的备份（/etc/claude-mcp/bak）：最多 40 份；加起来超过 4 MB（闪存剩不到 16 MB 时 1 MB）就从最旧的删，最新 5 份一定留着
const BAK_PRUNE = 'cd /etc/claude-mcp/bak 2>/dev/null && { ls -1t | sed -n "41,\\$p" | while read f; do rm -f "$f"; done; fr=$(df -k . 2>/dev/null | tail -n 1 | awk \'{print $(NF-2)}\'); cap=4096; [ "${fr:-99999}" -lt 16384 ] 2>/dev/null && cap=1024; n=0; t=0; ls -1t | while read f; do [ -f "$f" ] || continue; n=$((n+1)); t=$((t+($(wc -c < "$f")+1023)/1024)); [ $n -gt 5 ] && [ $t -gt $cap ] && rm -f "$f"; done; }';

/* ---------------- 基础工具 ---------------- */

// ucode 的正则 ^ $ 认每一行（「随便什么\n合格的」也对得上）：检查输入要整串都对上（11/29，-3）。返回跟 match() 一样
function re_all(s, re) { if (s == null) return null; s = '' + s; let m = match(s, re); return m && m[0] == s ? m : null; }
// MAC 地址正则不写 {17}（路由器正则遇到次数限制慢，列设备时每一行都要算）：先用 + 取出来，再按长度判断（11/29，-3）
// exact：后面跟着空白的（整段就是 MAC）要正好 17 个字；不然跟原来的 {17} 一样取前 17 个（MAC 在正则最后，整段匹配也跟着截短）
function mac17(m, i, exact) { if (!m) return null; let v = '' + (m[i] ?? ''); if (exact ? length(v) != 17 : length(v) < 17) return null; if (length(v) > 17) { m[0] = substr(m[0], 0, length(m[0]) - length(v) + 17); m[i] = substr(v, 0, 17); } return m; }
// 路由器的正则（musl）碰到 {1,80} 这种次数限制很慢：{1,80} 一次 14 毫秒、{1,253} 一次 71 毫秒（函数里的正则每调用一次重新编译一次），
// 次数超过 255 还直接报错（Invalid contents of {}）。用户 11/29「做」：次数限制改成 + 或 *，长度另外判断。
// 用法：re_n(字符串, 不带次数限制的正则, 最短, 最长)；返回值跟 match() 一样（null = 不符合）。最长写 null 就是不限
function re_n(s, re, lo, hi) {
	if (s == null) return null;
	s = '' + s;
	let n = length(s);
	if (n < lo || (hi != null && n > hi)) return null;
	return re_all(s, re);
}

function shq(s) {
	return "'" + replace('' + s, "'", "'\\''") + "'";
}

// 这次请求是谁（托管版按手机钥匙认）：在最前面声明，后面所有模块都能用；在 26-backup.uc 里赋值
let DEV_ID = null, DEV = null, ROLE = 'owner', PERMS = [], FAM_PV = 0, FAM_US = null; // FAM_US：上网统计给这个家人看哪些设备（6.1：{ m: own | all | pick, macs }） // FAM_PV：官网的权限版本（6.0 第 17 项，3 起有「查看和管理所有设备」）

// 很多系统的 BusyBox 出厂没有 nohup、timeout（官方 OpenWrt、ImmortalWrt、iStoreOS 都没编，装过带 coreutils 的插件才有；12/25 查出来），
// 18.06 那版的 timeout 写法还不一样。命令里用到时先试一下，用不了就换成下面这两个一样用法的
const SH_FB = {
	nohup: 'nohup true >/dev/null 2>&1 </dev/null || nohup() { trap "" HUP; exec "$@"; }; ', // 只能放后台用（后面带 &）：直接换成那个程序。多套一层的话，后台那层一直占着输出，popen 要等它做完才返回
	timeout: 'timeout 1 true >/dev/null 2>&1 </dev/null || timeout() { local s=$1 p w r; shift; { "$@" <&3 3<&- & p=$!; } 3<&0; ( trap "kill \\$c 2>/dev/null; exit" TERM; sleep $s & c=$!; wait $c; kill $p ) >/dev/null 2>&1 </dev/null & w=$!; wait $p 2>/dev/null; r=$?; kill $w 2>/dev/null; return $r; }; '
};
function sh_fb(cmd) { let o = ''; for (let k in SH_FB) if (index(cmd, k + ' ') >= 0) o += SH_FB[k]; return o; }
function sh(cmd) {
	let p = popen('export PATH=/usr/sbin:/usr/bin:/sbin:/bin:$PATH; ' + sh_fb(cmd) + cmd + ' 2>&1', 'r');
	if (!p)
		return { code: -1, out: '' };
	let out = p.read('all') ?? '';
	let code = p.close();
	return { code, out };
}

function trim_nl(s) {
	return rtrim(s ?? '', '\r\n');
}

function urlenc(s) {
	let o = '';
	s = '' + s;
	for (let i = 0; i < length(s); i++) {
		let c = ord(s, i);
		if ((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) ||
		    c == 45 || c == 46 || c == 95 || c == 126)
			o += chr(c);
		else
			o += sprintf('%%%02X', c);
	}
	return o;
}

function fmt_bytes(n) {
	n = +n || 0;
	if (n < 1024) return sprintf('%dB', n);
	if (n < 1048576) return sprintf('%.1fKB', n / 1024);
	if (n < 1073741824) return sprintf('%.1fMB', n / 1048576);
	return sprintf('%.2fGB', n / 1073741824);
}

function now_str() {
	let t = localtime();
	return sprintf('%04d%02d%02d-%02d%02d%02d', t.year, t.mon, t.mday, t.hour, t.min, t.sec);
}

// OpenClash 重启的通知要写清楚是谁、做什么引起的（用户 12/28 00:06「为什么通知他干了什么他不报出来？」）：真正去重启的地方叫一次 oc_mark()，
// 看门狗发现进程换了就来读（时间|写什么，只认停下前后一会儿的）。CUR_OP 是现在在跑的面板接口或 AI 工具，CUR_BY 是谁
let CUR_OP = null, CUR_BY = null;
const OC_OP = { quick: '重启', px_ctl: '重启', restart_openclash: '重启', service_control: '重启', run_command: '重启', run_mode: '切换运行模式', cfg_switch: '切换配置文件', file_save: '修改配置文件',
	oc_set: '修改插件设置', oc_sec: '修改插件设置', restore: '恢复备份', black_setup: '设置不走代理', split_restart: '保存分流', set_custom_rules: '修改自定义规则', restore_custom_rules: '还原自定义规则' };
function oc_mark(t) {
	t ??= (CUR_BY ?? '面板操作') + (OC_OP[CUR_OP] ? ' ' + OC_OP[CUR_OP] : match(CUR_OP ?? '', /^rl_/) ? ' 设置限速' : match(CUR_OP ?? '', /^gu/) ? ' 设置访客 Wi-Fi' : '');
	try { writefile(getenv('CMCP_OCWHY') || '/tmp/cmcp_ocwhy', time() + '|' + t); } catch (e) {}
}

let CONF = null;
let MODE = 'token', NEED_DEV = false; // MODE：token（登录密钥地址）或 ai（AI 连接器地址）
function conf() {
	if (CONF)
		return CONF;
	let raw = readfile(CONF_PATH);
	CONF = (raw ? json(raw) : null) ?? {};
	CONF.uci = CONF.uci || 'uci';
	CONF.init_dir = CONF.init_dir || '/etc/init.d';
	CONF.custom_dir = CONF.custom_dir || '/etc/openclash/custom';
	CONF.openclash_log = CONF.openclash_log || '/tmp/openclash.log';
	return CONF;
}

function uci_get(key) {
	let r = sh(conf().uci + ' -q get ' + shq(key));
	return r.code == 0 ? trim_nl(r.out) : null;
}

/* ---------------- Clash / mihomo 控制接口 ---------------- */

let _ctlc = null;
function controller() {
	if (_ctlc) return _ctlc;
	let c = conf();
	let base = c.api_base, secret = c.api_secret;
	// OpenClash 或 Nikki（都是 mihomo 内核，接口一样）
	let k = (!base || secret == null) ? CL.clash_ctl() : null;
	if (!base) base = 'http://127.0.0.1:' + (k?.port ?? '9090');
	if (secret == null) secret = k?.secret ?? '';
	return (_ctlc = { base, secret });
}

// pre：解析成 JSON 之前先处理一下原文（比如去掉用不到的大块，省内存）
function api(method, path, body, timeout, pre) {
	let ctl = controller();
	let cmd = sprintf("curl -sS --noproxy '*' -m %d -X %s", timeout || 10, method);
	if (length(ctl.secret))
		cmd += ' -H ' + shq('Authorization: Bearer ' + ctl.secret);
	if (body != null)
		cmd += " -H 'Content-Type: application/json' --data-binary " + shq(sprintf('%J', body));
	cmd += " -w '\\n%{http_code}' " + shq(ctl.base + path);

	let r = sh(cmd);
	let out = r.out, pos = -1;
	for (let i = length(out) - 1; i >= 0; i--)
		if (ord(out, i) == 10) { pos = i; break; }

	let status = +(pos >= 0 ? substr(out, pos + 1) : out) || 0;
	let text = pos >= 0 ? substr(out, 0, pos) : '';

	if (r.code != 0 || status == 0)
		die(sprintf('无法连接 Clash 控制接口 %s 请确认 OpenClash 正在运行 %s', ctl.base, trim_nl(out)));

	let data = null;
	if (length(text) && pre) try { let t = pre(text); if (type(t) == 'string') text = t; } catch (e) {}
	if (length(text))
		try { data = json(text); } catch (e) { data = text; }

	if (status >= 400)
		die(sprintf('Clash 接口返回 %d %s', status,
			type(data) == 'object' ? (data.message ?? sprintf('%J', data)) : text));

	return data;
}

const GROUP_TYPES = { Selector: 1, URLTest: 1, Fallback: 1, LoadBalance: 1, Relay: 1, Smart: 1 };

function last_delay(p) {
	let h = p?.history;
	if (type(h) == 'array' && length(h))
		return h[length(h) - 1].delay;
	return null;
}

/* ---------------- 工具实现 ---------------- */


// 报错时要给手机的特殊错误码（比如 -32015 要输路由器密码、-32020 功能开不了），见 90-rpc。
// 放在最前面：26-backup.uc 等更早的文件里也会用到（ucode 要先声明后用）
let ERR_CODE = null;
// 6.0 第 57 项：功能开不了：记下来（下次上报时一起报），面板上的提示带「报告这个问题」按钮（错误码 -32020）
function compat_die(f, why) {
	try { sh(sprintf('CMCP_COMPAT_D=%s %s/cmcp-compat fail %s %s >/dev/null 2>&1', shq(ETC), SBIN, shq(f), shq(why))); } catch (e) {}
	ERR_CODE = -32020;
	die(why);
}
