/* ---------------- 6.0 第 20 项：每台设备限速 ----------------
 * 设置存 /etc/claude-mcp/ratelimit.json（按 MAC），规则由 cmcp-ratelimit 生成（fw4 / fw3 都行，见那个脚本）；看门狗每 30 秒跟着设备的 IP 更新。
 * 子账号只能限自己名下的设备（own_check）。
 * 12/04（用户定）：OpenClash 用户设限速时，被限速的设备、设了限速的访客「进 OpenClash」（国内网站也进，硬件加速下直连的也限得住），
 *   第一次要设置一次（ocf_setup，重启 OpenClash）；做法见 cmcp-ratelimit「进 OpenClash」一段。 */
const RL_F = ETC + '/ratelimit.json';
function rl_caps() {
	let c = null;
	try { c = json(trim(sh(SBIN + '/cmcp-ratelimit caps').out)); } catch (e) {}
	return type(c) == 'object' ? c : { ok: false, why: '路由器的限速程序未安装 请先一键更新' };
}
function rl_read() { let o = cmcp_readj(RL_F, {}); return type(o) == 'object' ? o : {}; }
P.rl_get = function() {
	let o = rl_read();
	if (own_only()) { let mine = own_mine(); for (let k in keys(o)) if (!mine[k]) delete o[k]; }
	return { devs: o, caps: rl_caps(), bad: length(o) ? rl_bad() : null };
};
/* ---------- 进 OpenClash 的设置（12/04 用户定）----------
 * 一次装好三样，然后重启一次 OpenClash：
 *   1. 自定义规则「优先匹配」里面板的一段：cmcp_guard → REJECT（最前面）、「不走代理」cmcp_blacklist → DIRECT（访客直连用它）
 *   2. 自定义防火墙脚本里一段：OpenClash 每次建好防火墙规则后调 cmcp-ratelimit oc，马上补上「进 OpenClash」（不用等看门狗）
 *   3. 两个规则集文件；ratelimit.json（看门狗按它每 30 秒核对）；ocf.json（设置过，AI 整份改了自定义规则要补回）
 * 访客网络建过、还没挡私网那条的，顺便补上（防火墙重新加载一次）。 */
const OCF_JSON = ETC + '/ocf.json';
const OCF_FW_BLOCK = ['# [cmcp-ocf] 路由器面板：访客和被限速的设备进 OpenClash（直连的也能限速），请勿修改', '[ -x /usr/sbin/cmcp-ratelimit ] && ( /usr/sbin/cmcp-ratelimit oc >/dev/null 2>&1 & ) # [cmcp-ocf]'];
// 自定义防火墙脚本：放在最后一个 exit 前面（默认内容最后是 exit 0）；已经有了返回 null
function ocf_fw_add(s) {
	if (s == null) s = '#!/bin/sh\n';
	if (index(s, CL.OCF_MARK) >= 0) return null;
	let ls = split(s, '\n'), at = -1;
	for (let i = length(ls) - 1; i >= 0; i--) if (re_all(trim(ls[i]), /^exit( 0)?$/)) { at = i; break; }
	if (at < 0) return replace(s, /\n*$/, '\n') + join('\n', OCF_FW_BLOCK) + '\n';
	return join('\n', [...slice(ls, 0, at), ...OCF_FW_BLOCK, ...slice(ls, at)]);
}
function ocf_write(p, s) { writefile(p + '.cmcp_tmp', s); rename(p + '.cmcp_tmp', p); }
// 装面板那两段（已经有了不动）。返回自定义规则改没改
function ocf_install() {
	let p = conf().custom_dir + '/openclash_custom_rules.list', s = readfile(p) ?? 'rules:\n', ch = false;
	if (!match(s, /(^|\n)rules:[ \t]*(\n|$)/)) die('自定义规则文件中没有「rules:」行 未修改');
	let t = ocf_block_add(s);
	if (t != null) { s = t; ch = true; }
	t = bl_block_add(s);
	if (t != null) { s = t; ch = true; }
	if (ch) {
		if (!getenv('CMCP_OC_DIR')) oc_backup_file('custom', p);
		sh('mkdir -p ' + shq(conf().custom_dir));
		ocf_write(p, s);
	}
	let f = conf().custom_dir + '/openclash_custom_firewall_rules.sh', fw = ocf_fw_add(readfile(f));
	if (fw != null) { ocf_write(f, fw); sh('chmod 755 ' + shq(f)); }
	if (uci_get('openclash.config.enable_custom_clash_rules') != '1') sh(conf().uci + ' set openclash.config.enable_custom_clash_rules=1 && ' + conf().uci + ' commit openclash');
	if (!stat(RL_F)) cmcp_writej(RL_F, {});
	cmcp_writej(OCF_JSON, { at: time() });
	CL.guard_write(); CL.bl_ruleset_write();
	return ch;
}
function ocf_setup0() {
	let px = gu_px();
	if (px.kind != 'oc') die('暂不支持该功能');
	if (px.low != null) die(sprintf('内存剩余 %d MB 至少需要 %d MB 才能设置', px.low, OCF_MEM));
	ocf_install();
	// 以前建的访客网络补上挡私网那条
	let fwr = false;
	if (gu_net_addr() && !gu_lan_has()) {
		let U = conf().uci, cmds = [];
		gu_lan_cmds(U, cmds, gu_wan_zone());
		if (sh(join(' && ', cmds) + ' && ' + U + ' commit firewall').code == 0) fwr = true;
	}
	let cmd = (fwr ? '/etc/init.d/firewall reload >/dev/null 2>&1; ' : '') + conf().init_dir + '/openclash restart >/dev/null 2>&1';
	let f = getenv('CMCP_NG_RUN');
	oc_mark();
	bg(f ? 'echo ' + shq(cmd) + ' >> ' + shq(f) : 'sleep 2; ' + cmd);
	return { restarting: true };
}
// a: { mac, down, up（kbit/s，0 = 不限）, name }
P.rl_set = function(a) {
	let mac = lc(trim('' + (a?.mac ?? '')));
	if (!re_all(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/)) die('无法读取设备的 MAC 地址 无法限速');
	own_check(mac);
	let n = (v, what) => {
		v = +(v ?? 0);
		if (v != v || v < 0) die(what + '不对');
		if (v > 0 && v < 100) die(what + '最小 0.1 Mbps');
		if (v > 10000000) die(what + '最大 10000 Mbps');
		return +sprintf('%.0f', v);
	};
	let down = n(a?.down, '下载上限'), up = n(a?.up, '上传上限'), o = rl_read();
	if (down || up) {
		let c = rl_caps();
		if (!c.ok) compat_die('ratelimit', c.why);
		o[mac] = { down, up, name: substr(replace('' + (a?.name ?? ''), /[[:cntrl:]<>"]/g, ''), 0, 40) || null };
	} else delete o[mac];
	cmcp_writej(RL_F, o);
	if (down || up) rl_apply(); else sh(SBIN + '/cmcp-ratelimit apply >/dev/null 2>&1');
	// 第一次在 OpenClash 上限速：同时设置「进 OpenClash」（会重启 OpenClash；只有主账号）
	let r = P.rl_get();
	// 内存不够设置（面板不会发 ocf，这里兜底）：限速照存，只是不设置
	if ((down || up) && a?.ocf && ROLE != 'sub') { try { r.setup = ocf_setup0(); } catch (e) { r.setup_why = '' + (e?.message ?? e); } }
	return r;
};

P.ocf_setup = function() { return { ok: true, ...ocf_setup0() }; };
// AI 整份改了自定义规则、还原了备份：面板这一段没了就补回去（设置过才补）
push(RULES_KEEP, (p) => {
	if (!stat(OCF_JSON)) return null;
	let t = ocf_block_add(readfile(p));
	if (t == null) return null;
	ocf_write(p, t);
	let f = conf().custom_dir + '/openclash_custom_firewall_rules.sh', fw = ocf_fw_add(readfile(f));
	if (fw != null) { ocf_write(f, fw); sh('chmod 755 ' + shq(f)); }
	return '访客 Wi-Fi';
});
