// 12/04「访客和被限速设备进 OpenClash」：cmcp-ratelimit 在 OpenClash 的「绕过中国大陆」那条前面插一条跳转，
// 设了限速的访客网段、被限速的设备（按 MAC）国内网站也进 Clash（从路由器本机连出去，限速才管得到）。
// fw3（iptables + ipset）和 fw4（nft）都在 unshare -rn 的网络空间里用真的规则测：按用户路由器 12/04 只读看到的 OpenClash 规则搭，
// 再测名单变了只改 cmcp_ocm、OpenClash 重建链后补回、条件不满足全部撤掉、进了的设备 IPv6 挡外网、off 删干净；
// lib.uc 的两个规则集：cmcp_guard（访客打不开家里的地址）、不走代理里的访客直连。
// 需要本机能跑 ucode 和 unshare、ipset、iptables、nft：UCODE="ucode 命令（含 -L 参数）" node test/test_ocf.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync, execSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
// 自己放进一个新的网络空间里跑（规则不碰本机）
if (!process.env.CMCP_IN_NS) {
	const need = ['unshare', 'ipset', 'iptables', 'ip6tables', 'nft'].filter((b) => spawnSync('sh', ['-c', 'command -v ' + b]).status !== 0);
	if (need.length) { console.log('跳过：没有 ' + need.join('、')); process.exit(0); }
	const r = spawnSync('unshare', ['-rn', process.execPath, new URL(import.meta.url).pathname], { stdio: 'inherit', env: { ...process.env, CMCP_IN_NS: '1' } });
	process.exit(r.status ?? 1);
}
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpocf-'));
const LIBD = D + '/lib', TMP = D + '/tmp', ETC = D + '/etc', OC = D + '/openclash';
for (const d of [LIBD + '/cmcp', TMP, ETC, D + '/sys/module', OC + '/custom', OC + '/rule_provider']) fs.mkdirSync(d, { recursive: true });
fs.copyFileSync(path.resolve('../src/lib/lib.uc'), LIBD + '/cmcp/lib.uc');
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return (e.stdout || '') + (e.stderr || ''); } };
const LIVE = '{"run":true,"ready":true,"live":true,"mode":"rule"}';
const BASE = { CMCP_RL_ETC: ETC, CMCP_RL_TMP: TMP, CMCP_RL_LEASES: D + '/leases', CMCP_RL_NEIGH: D + '/neigh', CMCP_RL_INC: D + '/inc.nft', CMCP_RL_SYS: D + '/sys', CMCP_RL_HASHLIMIT: '1', CMCP_RL_OFFLOAD: '0', CMCP_OCF_CC: '1', CMCP_RL_MEMINFO: D + '/meminfo', CMCP_RL_INITD: D + '/initd' };
const mem = (mb) => fs.writeFileSync(D + '/meminfo', `MemTotal:         415968 kB\nMemFree:           23896 kB\nMemAvailable:   ${mb * 1024} kB\n`);
mem(200);
const CC = ' -m connlimit --connlimit-upto 200 --connlimit-mask 32 --connlimit-saddr';
const rl = (cmd, env = {}) => {
	const r = spawnSync('sh', ['-c', UC + ` -L '${LIBD}/*.uc' ` + JSON.stringify(path.resolve('../src/bin/cmcp-ratelimit')) + ' ' + cmd], { encoding: 'utf8', env: { ...process.env, ...BASE, CMCP_OCF_FAKE: LIVE, ...env } });
	return (r.stdout || '') + (r.stderr || '');
};
const st = () => { try { return JSON.parse(fs.readFileSync(TMP + '/cmcp_ocf.json', 'utf8')); } catch (e) { return null; } };
const MAC = 'aa:bb:cc:00:00:01', MAC2 = 'aa:bb:cc:00:00:02';
fs.writeFileSync(D + '/leases', `1900000000 ${MAC} 192.168.1.20 phone *\n`);
fs.writeFileSync(D + '/neigh', `192.168.1.20 dev br-lan lladdr ${MAC} REACHABLE\n2408:8000::20 dev br-lan lladdr ${MAC} STALE\n`);
const setLimits = (devs, guest) => {
	fs.writeFileSync(ETC + '/ratelimit.json', JSON.stringify(devs));
	if (guest) fs.writeFileSync(ETC + '/guest.json', JSON.stringify({ limit: guest })); else fs.rmSync(ETC + '/guest.json', { force: true });
};
// ---------- fw3：照用户路由器（12/04 只读）搭 OpenClash 的规则 ----------
const OC_NAT = ['-m set --match-set localnetwork dst -j RETURN', '-m conntrack --ctdir REPLY -j RETURN', '-d 198.18.0.0/16 -p tcp -j REDIRECT --to-ports 7892',
	'-m set --match-set china_ip_route dst -m set ! --match-set china_ip_route_pass dst -j RETURN', '-p tcp -j REDIRECT --to-ports 7892'];
const OC_MG = ['-i utun -j RETURN', '-m set --match-set localnetwork dst -j RETURN', '-m conntrack --ctdir REPLY -j RETURN', '-d 198.18.0.0/16 -p udp -j MARK --set-xmark 0x162/0xffffffff',
	'-m set --match-set china_ip_route dst -m set ! --match-set china_ip_route_pass dst -j RETURN', '-p udp -j openclash_upnp',
	'-p icmp -m icmp --icmp-type 8 -m comment --comment "OpenClash ICMP Mark" -j MARK --set-xmark 0x162/0xffffffff', '-p udp -j MARK --set-xmark 0x162/0xffffffff'];
const ocBuild = (nat = OC_NAT, mg = OC_MG) => {
	sh('iptables -t nat -F openclash 2>/dev/null; iptables -t nat -N openclash 2>/dev/null; iptables -t mangle -F openclash 2>/dev/null; iptables -t mangle -N openclash 2>/dev/null; iptables -t mangle -N openclash_upnp 2>/dev/null');
	for (const r of nat) sh('iptables -t nat -A openclash ' + r);
	for (const r of mg) sh('iptables -t mangle -A openclash ' + r);
};
const S = (t, ch) => sh(`iptables -t ${t} -S ${ch} 2>&1`).split('\n').filter((l) => l.startsWith('-A ' + ch + ' ')).map((l) => l.slice(ch.length + 4));
const save = () => sh('iptables-save -t nat; iptables-save -t mangle; ip6tables-save -t filter').split('\n').filter((l) => !/^#|^:/.test(l)).join('\n');
try {
	sh('for s in localnetwork china_ip_route china_ip_route_pass; do ipset create $s hash:net; done; ipset add localnetwork 192.168.0.0/16; ipset add china_ip_route 1.0.1.0/24');
	sh('iptables -t nat -A PREROUTING -p tcp -j openclash 2>/dev/null; iptables -t mangle -A PREROUTING -j openclash 2>/dev/null');
	ocBuild(); sh('iptables -t nat -A PREROUTING -p tcp -j openclash; iptables -t mangle -A PREROUTING -j openclash');
	const E3 = { CMCP_RL_MODE: 'ipt', CMCP_RL_GNET: '192.168.66.1' };
	setLimits({ [MAC]: { down: 10000, up: 5000 } }, { down: 10000, up: 5000 });
	let o = JSON.parse(rl('apply', E3) || '{}');
	ok('fw3：apply 报进了 OpenClash', o.oc === true && st()?.on === true, JSON.stringify(o) + ' ' + JSON.stringify(st()));
	let nat = S('nat', 'openclash'), ci = nat.findIndex((l) => /china_ip_route dst/.test(l));
	ok('fw3 nat：china 那条前面正好一条跳到 cmcp_ocm，别的没动', ci > 0 && nat[ci - 1] === '-j cmcp_ocm' && nat.filter((l) => l === '-j cmcp_ocm').length === 1 && JSON.stringify(nat.filter((l) => l !== '-j cmcp_ocm')) === JSON.stringify(OC_NAT), nat.join('\n'));
	ok('fw3 nat：cmcp_ocf 是 china 后面那条（转给 Clash）', JSON.stringify(S('nat', 'cmcp_ocf')) === JSON.stringify(['-p tcp -j REDIRECT --to-ports 7892']), S('nat', 'cmcp_ocf').join('\n'));
	ok('fw3 nat：cmcp_ocm 是访客网段 + 被限速设备的 MAC，每个 IP 最多 200 个连接进（超出的照旧直连）', JSON.stringify(S('nat', 'cmcp_ocm').map((l) => l.toLowerCase())) === JSON.stringify(['-s 192.168.66.0/24' + CC + ' -j cmcp_ocf', '-m mac --mac-source aa:bb:cc:00:00:01' + CC + ' -j cmcp_ocf']), S('nat', 'cmcp_ocm').join('\n'));
	ok('fw3 mangle：cmcp_ocm 不数连接（每个包都过这里，数连接只在 nat 看新连接时做）', JSON.stringify(S('mangle', 'cmcp_ocm').map((l) => l.toLowerCase())) === JSON.stringify(['-s 192.168.66.0/24 -j cmcp_ocf', '-m mac --mac-source aa:bb:cc:00:00:01 -j cmcp_ocf']), S('mangle', 'cmcp_ocm').join('\n'));
	let mg = S('mangle', 'openclash'), mi = mg.findIndex((l) => /china_ip_route dst/.test(l));
	ok('fw3 mangle：china 前面一条跳转，cmcp_ocf 是后面三条原样（UPnP、ICMP 标记、UDP 标记）', mi > 0 && mg[mi - 1] === '-j cmcp_ocm' && JSON.stringify(S('mangle', 'cmcp_ocf')) === JSON.stringify(OC_MG.slice(5)), S('mangle', 'cmcp_ocf').join('\n'));
	ok('fw3：被限速设备的 IPv6 不上外网（只从 FORWARD 跳）', /-A FORWARD -j CMCP_RL6B/.test(sh('ip6tables -S FORWARD')) && /-A CMCP_RL6B -m mac --mac-source aa:bb:cc:00:00:01 -j REJECT --reject-with icmp6-adm-prohibited/i.test(sh('ip6tables -S CMCP_RL6B')) && !/CMCP_RL6B/.test(sh('ip6tables -S INPUT') + sh('ip6tables -S OUTPUT')), sh('ip6tables -S'));
	let before = save();
	rl('check', E3);
	ok('fw3：没变化时 check 什么都不改', save() === before);
	// OpenClash 重启：链被它清掉重建（我们的跳转没了）
	ocBuild();
	rl('check', E3);
	nat = S('nat', 'openclash'); ci = nat.findIndex((l) => /china_ip_route dst/.test(l));
	ok('fw3：OpenClash 重建了链，check 补回跳转（还是一条、在 china 前面）', nat[ci - 1] === '-j cmcp_ocm' && nat.filter((l) => l === '-j cmcp_ocm').length === 1 && S('mangle', 'openclash').filter((l) => l === '-j cmcp_ocm').length === 1, nat.join('\n'));
	// 防火墙没有数连接的模块：不数，照样进
	rl('check', { ...E3, CMCP_OCF_CC: '0' });
	ok('fw3：没有 connlimit 模块：cmcp_ocm 不数连接，照样进', JSON.stringify(S('nat', 'cmcp_ocm').map((l) => l.toLowerCase())) === JSON.stringify(['-s 192.168.66.0/24 -j cmcp_ocf', '-m mac --mac-source aa:bb:cc:00:00:01 -j cmcp_ocf']), S('nat', 'cmcp_ocm').join('\n'));
	rl('check', E3);
	// ---------- 内存保护第 2 层：可用内存不够自动退回（12/05 用户路由器内存用光死机）----------
	{
		const MF = TMP + '/cmcp_ocf_mem.json', NF = D + '/notify.log', KF = D + '/kill.log';
		fs.mkdirSync(D + '/sysnss/module/qca_nss_ecm', { recursive: true });
		fs.writeFileSync(D + '/curl', `#!/bin/sh\nfor a in "$@"; do [ "$a" = DELETE ] && del=1; done\nif [ "$del" = 1 ]; then for a in "$@"; do case "$a" in http*) echo "$a" >> ${KF};; esac; done; exit 0; fi\nprintf '%s' '{"connections":[{"id":"aa-1","metadata":{"network":"tcp","sourceIP":"192.168.1.20","uid":0}},{"id":"bb-2","metadata":{"sourceIP":"192.168.66.9"}},{"id":"cc-3","metadata":{"sourceIP":"192.168.1.200"}}]}'\n`);
		fs.chmodSync(D + '/curl', 0o755);
		const T0 = 1900000000, mid = (t) => Math.floor(t / 86400) * 86400 + 86400;
		const EM = (t) => ({ ...E3, CMCP_RL_NOW: String(t), CMCP_RL_NOTIFY: NF, CMCP_CURL: D + '/curl', TZ: 'UTC' });
		const notes = () => (fs.existsSync(NF) ? fs.readFileSync(NF, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
		const ms = () => JSON.parse(fs.readFileSync(MF, 'utf8'));
		const inOc = () => S('nat', 'openclash').includes('-j cmcp_ocm');
		mem(40); rl('check', EM(T0));
		ok('内存保护：第一次低于 50 MB 先记下，不退回', inOc() && ms().low === T0, JSON.stringify(ms()));
		rl('check', EM(T0 + 10));
		ok('内存保护：不到 25 秒（同一轮面板又调了一次）不退回', inOc());
		rl('check', EM(T0 + 30));
		let m = ms(), nt = notes();
		ok('内存保护：隔 30 秒还低于 50 MB：退回（跳转、IPv6 那条都撤），状态写 mem，1 小时后再试', !inOc() && !/CMCP_RL6B/.test(sh('ip6tables -S')) && st()?.why === 'mem' && m.until === T0 + 30 + 3600 && m.n === 1 && m.mb === 40, JSON.stringify(m) + JSON.stringify(st()));
		ok('内存保护：限速规则照旧在（走代理的照样限）', /cmcprl_d0/.test(sh('iptables -S CMCP_RL')));
		ok('内存保护：断开这台设备和访客在 Clash 里的连接，别的设备的不断', fs.existsSync(KF) && fs.readFileSync(KF, 'utf8').trim().split('\n').sort().join(',') === 'http://127.0.0.1:9090/connections/aa-1,http://127.0.0.1:9090/connections/bb-2', fs.existsSync(KF) ? fs.readFileSync(KF, 'utf8') : '没断');
		ok('内存保护：推送通知，写剩多少内存、断了几个、几点恢复', nt.length === 1 && nt[0].lvl === 'warn' && nt[0].title === '内存剩余 40 MB 暂时仅限制走代理的流量' && nt[0].body === '被限速的设备和访客不再经过 OpenClash 已断开 2 个连接\n18:47 后内存充足时自动恢复', JSON.stringify(nt));
		let cm = JSON.parse(rl('caps', { ...EM(T0 + 60), CMCP_RL_SYS: D + '/sysnss' }) || '{}');
		ok('内存保护：caps 带 oc.mem，提示写「内存不足 仅限制走代理的流量 几点重试」', cm.oc?.mem?.until === T0 + 3630 && cm.warn === '内存不足 仅限制走代理的流量 18:47 重试', JSON.stringify(cm));
		mem(90); rl('check', EM(T0 + 600));
		ok('内存保护：内存回来了、不到 1 小时：不进', !inOc() && st()?.why === 'mem');
		mem(60); rl('check', EM(T0 + 30 + 3601));
		ok('内存保护：到 1 小时、可用不到 65 MB：不进', !inOc());
		cm = JSON.parse(rl('caps', { ...EM(T0 + 30 + 3601), CMCP_RL_SYS: D + '/sysnss' }) || '{}');
		ok('内存保护：到点了还不够：提示写「内存充足后恢复」', cm.warn === '内存不足 仅限制走代理的流量 内存充足后恢复', cm.warn);
		mem(70); rl('check', EM(T0 + 30 + 3602));
		nt = notes();
		ok('内存保护：到点、可用 65 MB 以上（用户那台平时 70 MB）：又进了，记一条（info，不推送）', inOc() && st()?.on === true && !ms().until && nt.length === 2 && nt[1].lvl === 'info' && nt[1].title === '内存充足 限速设备已恢复经过 OpenClash', JSON.stringify(nt));
		cm = JSON.parse(rl('caps', { ...EM(T0 + 30 + 3602), CMCP_RL_SYS: D + '/sysnss' }) || '{}');
		ok('内存保护：恢复以后 caps 不再带 mem、不提示', cm.oc?.mem === null && cm.warn === null, JSON.stringify(cm));
		mem(40); rl('check', EM(T0 + 5000)); mem(60); rl('check', EM(T0 + 5030)); mem(40); rl('check', EM(T0 + 5060));
		ok('内存保护：中间回到 50 MB 以上就重新算', inOc() && ms().low === T0 + 5060, JSON.stringify(ms()));
		rl('check', EM(T0 + 5090));
		ok('内存保护：第 2 次退回', !inOc() && ms().n === 2);
		mem(90); rl('check', EM(T0 + 5090 + 3601));
		mem(40); rl('check', EM(T0 + 9000)); rl('check', EM(T0 + 9030));
		m = ms(); nt = notes();
		ok('内存保护：一天第 3 次：停到第二天 0 点，通知写「明天恢复」', !inOc() && m.n === 3 && m.until === mid(T0 + 9030) && /今天第 3 次 明天恢复$/.test(nt[nt.length - 1].body), JSON.stringify(m) + JSON.stringify(nt[nt.length - 1]));
		cm = JSON.parse(rl('caps', { ...EM(T0 + 9100), CMCP_RL_SYS: D + '/sysnss' }) || '{}');
		ok('内存保护：第 3 次以后提示写「明天重试」', cm.warn === '内存不足 仅限制走代理的流量 明天重试', cm.warn);
		mem(90); rl('check', EM(mid(T0 + 9030) - 60));
		ok('内存保护：还没到 0 点不进', !inOc());
		rl('check', EM(mid(T0 + 9030) + 5));
		ok('内存保护：第二天、内存够：又进了，次数从 0 算', inOc() && ms().n === 0 && !ms().until, JSON.stringify(ms()));
		const n0 = notes().length;
		setLimits({}, null); mem(40); rl('check', EM(mid(T0 + 9030) + 100)); rl('check', EM(mid(T0 + 9030) + 140));
		ok('内存保护：没有被限速的设备和访客：内存低也不退回、不发通知', notes().length === n0 && !ms().until && !ms().low, JSON.stringify(ms()));
		// ---- 12/07 用户弹窗定：按开始进 OpenClash 前的可用内存算（平时就只剩 55 MB 的路由器）----
		setLimits({ [MAC]: { down: 10000, up: 5000 } }, { down: 10000, up: 5000 }); fs.rmSync(MF, { force: true }); fs.rmSync(NF, { force: true });
		const T1 = mid(T0 + 9030) + 3600;
		mem(55); rl('check', EM(T1));
		ok('内存线：开始进的时候记下当时的可用内存（55 MB）', inOc() && ms().base === 55, JSON.stringify(ms()));
		mem(45); rl('check', EM(T1 + 30)); rl('check', EM(T1 + 60));
		ok('内存线：开始 55 MB，掉到 45（低于 50 但只少了 10）：不退回', inOc() && !ms().until, JSON.stringify(ms()));
		mem(39); rl('check', EM(T1 + 90)); rl('check', EM(T1 + 120));
		ok('内存线：掉到 39（比开始少 16、低于 40）：退回', !inOc() && ms().until === T1 + 120 + 3600 && ms().base === 55, JSON.stringify(ms()));
		mem(48); rl('check', EM(T1 + 120 + 3601));
		ok('内存线：1 小时后回到 48（不到开始时减 5 = 50）：不进', !inOc());
		mem(51); rl('check', EM(T1 + 120 + 3602));
		ok('内存线：回到 51（开始时减 5 以上，不用等 65）：又进了，base 照旧是 55', inOc() && !ms().until && ms().base === 55, JSON.stringify(ms()));
		setLimits({}, null); rl('check', EM(T1 + 5000));
		ok('内存线：没人要进了：base 清掉，下次进的时候重新记', ms().base === undefined, JSON.stringify(ms()));
		setLimits({ [MAC]: { down: 10000, up: 5000 } }, null); mem(42); rl('check', EM(T1 + 5030));
		ok('内存线：开始时只有 42 MB：退回线最低 35（看门狗 30 MB 会重启 OpenClash，要在它前面）', inOc() && ms().base === 42, JSON.stringify(ms()));
		mem(36); rl('check', EM(T1 + 5060)); rl('check', EM(T1 + 5090));
		ok('内存线：开始 42、掉到 36：还没到 35，不退回', inOc() && !ms().until);
		mem(34); rl('check', EM(T1 + 5120)); rl('check', EM(T1 + 5150));
		ok('内存线：掉到 34：退回', !inOc() && !!ms().until);
		mem(41); rl('check', EM(T1 + 5150 + 3601));
		ok('内存线：恢复线最低 40：41 MB 就又进了', inOc(), JSON.stringify(ms()));
		// ---- 12/07「限速也管直连」开关：关掉 = 不进、马上断开已经进去的连接；caps 提示改成「只限走代理的」；ocst 给特色功能那一行 ----
		setLimits({ [MAC]: { down: 10000, up: 5000 } }, { down: 10000, up: 5000 }); mem(200); fs.rmSync(MF, { force: true }); rl('check', EM(T1 + 9000));
		ok('开关：开着（默认）照常进', inOc());
		let os0 = JSON.parse(rl('ocst', EM(T1 + 9000)));
		ok('开关：ocst 写开着、1 台设备、访客、生效了、不用设置', os0.on === true && os0.n === 1 && os0.guest === true && os0.live === true && os0.need === false && os0.mem === null, JSON.stringify(os0));
		fs.rmSync(KF, { force: true }); fs.writeFileSync(ETC + '/off.rlpx', 'x 面板关闭\n');
		rl('check', EM(T1 + 9030));
		ok('开关：关掉：跳转、两条链、IPv6 那条都撤，状态写 off', !/cmcp_ocm/.test(sh('iptables-save -t nat') + sh('iptables-save -t mangle')) && !/CMCP_RL6B/.test(sh('ip6tables -S')) && st()?.on === false && st()?.why === 'off', JSON.stringify(st()));
		ok('开关：关掉时马上断开这台设备和访客在 Clash 里的连接', fs.existsSync(KF) && fs.readFileSync(KF, 'utf8').trim().split('\n').length === 2, fs.existsSync(KF) ? fs.readFileSync(KF, 'utf8') : '没断');
		ok('开关：限速规则照旧在（走代理的照样限）', /cmcprl_d0/.test(sh('iptables -S CMCP_RL')));
		fs.rmSync(KF, { force: true }); rl('check', EM(T1 + 9060));
		ok('开关：关着再核对：不再断连接', !fs.existsSync(KF));
		let cf = JSON.parse(rl('caps', { ...EM(T1 + 9060), CMCP_RL_SYS: D + '/sysnss' }));
		ok('开关：关着时 caps 带 oc.off，硬件加速的提示写「「限速也管直连」关着，只限走代理的」', cf.oc?.off === true && cf.warn === '「限速也管直连」关着，只限走代理的', JSON.stringify(cf));
		os0 = JSON.parse(rl('ocst', EM(T1 + 9060)));
		ok('开关：ocst 写关着', os0.on === false && os0.n === 1, JSON.stringify(os0));
		os0 = JSON.parse(rl('ocst', { ...EM(T1 + 9060), CMCP_OCF_FAKE: '{"run":true,"ready":false,"live":false,"mode":"rule"}' }));
		ok('开关：OpenClash 里那段没设置过：ocst 写 need（面板打开开关时先问再重启 OpenClash）', os0.need === true && os0.live === false, JSON.stringify(os0));
		mem(50); os0 = JSON.parse(rl('ocst', { ...EM(T1 + 9060), CMCP_OCF_FAKE: '{"run":true,"ready":false,"live":false,"mode":"rule"}' }));
		ok('开关：没设置过、内存不到 60 MB：ocst 写 low，不要 need', os0.need === false && os0.low === 50, JSON.stringify(os0));
		mem(200); fs.rmSync(ETC + '/off.rlpx'); rl('check', EM(T1 + 9090));
		ok('开关：再打开：又进了', inOc() && st()?.on === true);
		mem(200); fs.rmSync(MF, { force: true }); fs.rmSync(NF, { force: true });
		setLimits({ [MAC]: { down: 10000, up: 5000 } }, { down: 10000, up: 5000 });
		rl('check', E3);
	}
	// 名单变：取消访客限速、多一台设备
	setLimits({ [MAC]: { down: 10000 }, [MAC2]: { up: 2000 } }, null);
	rl('check', E3);
	ok('fw3：名单变了只改 cmcp_ocm（访客没限速就不进）', JSON.stringify(S('nat', 'cmcp_ocm').map((l) => l.toLowerCase())) === JSON.stringify(['-m mac --mac-source aa:bb:cc:00:00:01' + CC + ' -j cmcp_ocf', '-m mac --mac-source aa:bb:cc:00:00:02' + CC + ' -j cmcp_ocf']) && S('nat', 'openclash').filter((l) => l === '-j cmcp_ocm').length === 1, S('nat', 'cmcp_ocm').join('\n'));
	// 不满足条件：OpenClash 里面板那段没生效 / 全局模式 / 没在跑
	rl('check', { ...E3, CMCP_OCF_FAKE: '{"run":true,"ready":true,"live":false,"mode":"rule"}' });
	ok('fw3：面板那段没生效：全部撤掉（跳转、两条链、IPv6 那条）', !/cmcp_ocm/.test(sh('iptables-save -t nat') + sh('iptables-save -t mangle')) && !/CMCP_RL6B/.test(sh('ip6tables -S')) && st()?.on === false && st()?.why === 'setup', JSON.stringify(st()));
	rl('check', E3);
	ok('fw3：又生效了：补上', S('nat', 'openclash').includes('-j cmcp_ocm'));
	rl('check', { ...E3, CMCP_OCF_FAKE: '{"run":true,"ready":true,"live":true,"mode":"global"}' });
	ok('fw3：全局模式不进（国内网站会走代理）', !/cmcp_ocm/.test(sh('iptables-save -t nat')) && st()?.why === 'global');
	rl('check', E3);
	sh('iptables -t nat -F openclash; iptables -t mangle -F openclash');
	rl('check', { ...E3, CMCP_OCF_FAKE: '{"run":false}' });
	ok('fw3：OpenClash 停了：我们的链也删掉', !/cmcp_oc/.test(sh('iptables-save -t nat') + sh('iptables-save -t mangle')) && st()?.why === 'oc_off');
	// 不绕过中国大陆（没有 china 那条）：本来就全进，不插
	ocBuild(OC_NAT.filter((l) => !/china/.test(l)), OC_MG.filter((l) => !/china/.test(l)));
	rl('check', E3);
	ok('fw3：没开绕过中国大陆：不用插，也算进了', !/cmcp_ocm/.test(sh('iptables-save -t nat')) && st()?.on === true && st()?.all === true, JSON.stringify(st()));
	// 没有 OpenClash 的链（跟想的不一样）
	sh('iptables -t nat -D PREROUTING -p tcp -j openclash; iptables -t mangle -D PREROUTING -j openclash; iptables -t nat -F openclash; iptables -t mangle -F openclash; iptables -t nat -X openclash; iptables -t mangle -X openclash');
	rl('check', E3);
	ok('fw3：找不到 OpenClash 的链：不进，说清楚', st()?.on === false && st()?.why === 'nochain', JSON.stringify(st()) + sh('iptables-save -t nat; iptables-save -t mangle'));
	let c = JSON.parse(rl('caps', { ...E3, CMCP_RL_SYS: D + '/sysnss' }) || '{}');
	ok('caps：找不到链时照旧提示加速（直连限不住）', c.oc?.bad === '找不到 OpenClash 的防火墙规则' || c.oc?.bad === null, JSON.stringify(c));
	ocBuild(); sh('iptables -t nat -A PREROUTING -p tcp -j openclash; iptables -t mangle -A PREROUTING -j openclash');
	rl('check', E3);
	rl('off', E3);
	ok('fw3：off 删干净（跳转、链、IPv6、状态）', !/cmcp_oc|CMCP_RL/.test(sh('iptables-save') + sh('ip6tables-save')) && !fs.existsSync(TMP + '/cmcp_ocf.json'), sh('iptables-save -t nat'));
	ok('fw3：OpenClash 自己的规则一条没少', JSON.stringify(S('nat', 'openclash')) === JSON.stringify(OC_NAT) && JSON.stringify(S('mangle', 'openclash')) === JSON.stringify(OC_MG));

	// ---------- caps：加速提示什么时候不显示 ----------
	fs.mkdirSync(D + '/sysnss/module/qca_nss_ecm', { recursive: true });
	fs.rmSync(TMP + '/cmcp_ocf.json', { force: true });
	const cp = (fake) => JSON.parse(rl('caps', { ...E3, CMCP_RL_SYS: D + '/sysnss', CMCP_OCF_FAKE: fake }) || '{}');
	c = cp(LIVE);
	ok('caps：OpenClash 里面板那段生效了，NSS 也不用提示直连限不住', c.warn === null && c.oc?.live === true, JSON.stringify(c));
	c = cp('{"run":true,"ready":false,"live":false,"mode":"rule"}');
	ok('caps：还没设置：照旧提示，带上 oc.live=false 让面板问要不要设置', /直连网站不能限速/.test(c.warn || '') && c.oc?.run === true && c.oc.live === false, JSON.stringify(c));
	c = cp('{"run":true,"ready":true,"live":true,"mode":"global"}');
	ok('caps：全局模式照旧提示', /直连网站不能限速/.test(c.warn || '') && c.oc?.global === true);
	// 12/05：没装代理插件的写「限不住速」；OpenClash 在跑就算装了（不用再看 init.d）
	ok('caps：OpenClash 在跑、init.d 里没有也算装了（上面两条照旧提示走代理的能限速）', !fs.existsSync(D + '/initd/openclash'));
	c = cp('{"run":false}');
	ok('caps：没装代理插件（OpenClash 也没在跑）：限不住速，没有 oc', c.warn === '已开启「NSS 硬件加速」 无法限速' && c.oc === null, JSON.stringify(c));
	fs.mkdirSync(D + '/initd', { recursive: true }); fs.writeFileSync(D + '/initd/openclash', '#!/bin/sh\n'); fs.chmodSync(D + '/initd/openclash', 0o755);
	c = cp('{"run":false}');
	ok('caps：装了 OpenClash 没在跑：照旧提示，没有 oc', /直连网站不能限速 走代理的可以限速/.test(c.warn || '') && c.oc === null, JSON.stringify(c));
	fs.rmSync(D + '/initd/openclash');

	// ---------- fw4：照 OpenClash 的 init.d（fake-ip，nft）搭 ----------
	sh('iptables -t nat -F; iptables -t mangle -F; iptables -t nat -X; iptables -t mangle -X; ip6tables -F; ip6tables -X');
	const NFT_OC = ['ip daddr @localnetwork counter return', 'ct direction reply counter return', 'ip protocol tcp ip daddr { 198.18.0.0/16 } counter redirect to :7892',
		'ip daddr @china_ip_route ip daddr != @china_ip_route_pass counter return', 'ip protocol tcp counter redirect to :7892'];
	const NFT_MG = ['ip daddr @localnetwork counter return', 'ct direction reply counter return', 'meta l4proto { udp } ip daddr { 198.18.0.0/16 } mark set 0x162 tproxy ip to 127.0.0.1:7895 counter accept',
		'ip daddr @china_ip_route ip daddr != @china_ip_route_pass counter return', 'ip protocol udp counter jump openclash_upnp', 'meta l4proto { udp } mark set 0x162 tproxy ip to 127.0.0.1:7895 counter accept'];
	const nftBuild = () => {
		const f = D + '/fw4.nft';
		fs.writeFileSync(f, `add table inet fw4
add set inet fw4 localnetwork { type ipv4_addr; flags interval; elements = { 192.168.0.0/16 } }
add set inet fw4 china_ip_route { type ipv4_addr; flags interval; elements = { 1.0.1.0/24 } }
add set inet fw4 china_ip_route_pass { type ipv4_addr; flags interval; }
add chain inet fw4 dstnat { type nat hook prerouting priority dstnat; policy accept; }
add chain inet fw4 mangle_prerouting { type filter hook prerouting priority mangle; policy accept; }
add chain inet fw4 openclash
flush chain inet fw4 openclash
add chain inet fw4 openclash_mangle
flush chain inet fw4 openclash_mangle
add chain inet fw4 openclash_upnp
${NFT_OC.map((r) => 'add rule inet fw4 openclash ' + r).join('\n')}
${NFT_MG.map((r) => 'add rule inet fw4 openclash_mangle ' + r).join('\n')}
`);
		return sh('nft -f ' + f);
	};
	const nb = nftBuild();
	sh("nft add rule inet fw4 dstnat meta nfproto ipv4 ip protocol tcp counter jump openclash; nft add rule inet fw4 mangle_prerouting meta nfproto ipv4 ip protocol udp counter jump openclash_mangle");
	const NL = (ch) => sh('nft list chain inet fw4 ' + ch + ' 2>&1').split('\n').map((l) => l.trim().replace(/counter packets \d+ bytes \d+/, 'counter')).filter((l) => l && !/^(table|chain|type|\})/.test(l));
	ok('fw4：搭好了 OpenClash 的链', !nb.trim() && NL('openclash').length === 5, nb + NL('openclash').join('\n'));
	const OC0 = JSON.stringify(NL('openclash')), MG0 = JSON.stringify(NL('openclash_mangle')); // nft 打印出来的样子（{ 198.18.0.0/16 } 会打成没括号的）
	const E4 = { CMCP_RL_MODE: 'nft', CMCP_RL_GNET: '192.168.66.1' };
	setLimits({ [MAC]: { down: 10000, up: 5000 } }, { down: 10000 });
	o = JSON.parse(rl('apply', E4) || '{}');
	let oc4 = NL('openclash'), c4 = oc4.findIndex((l) => /@china_ip_route /.test(l));
	ok('fw4：apply 报进了，china 前面一条 jump cmcp_ocm', o.oc === true && c4 > 0 && oc4[c4 - 1] === 'jump cmcp_ocm' && oc4.filter((l) => l === 'jump cmcp_ocm').length === 1, JSON.stringify(o) + '\n' + oc4.join('\n') + '\n' + fs.readFileSync(TMP + '/cmcp_ocf.nft', 'utf8'));
	ok('fw4：cmcp_ocf 是 china 后面那条（redirect）', JSON.stringify(NL('cmcp_ocf')) === JSON.stringify(['ip protocol tcp counter redirect to :7892']), NL('cmcp_ocf').join('\n'));
	const NCC = ' add @cmcp_cc { ip saddr ct count over 200 } return';
	ok('fw4：cmcp_ocm 是访客网段 + 设备 MAC，每个 IP 超过 200 个连接的照旧直连', JSON.stringify(NL('cmcp_ocm')) === JSON.stringify(['ip saddr 192.168.66.0/24' + NCC, 'ip saddr 192.168.66.0/24 jump cmcp_ocf', 'ether saddr aa:bb:cc:00:00:01' + NCC, 'ether saddr aa:bb:cc:00:00:01 jump cmcp_ocf']) && /set cmcp_cc \{[^}]*type ipv4_addr[^}]*flags dynamic/.test(sh('nft list set inet fw4 cmcp_cc')), NL('cmcp_ocm').join('\n'));
	ok('fw4 mangle：cmcp_ocm_m 不数连接', JSON.stringify(NL('cmcp_ocm_m')) === JSON.stringify(['ip saddr 192.168.66.0/24 jump cmcp_ocf_m', 'ether saddr aa:bb:cc:00:00:01 jump cmcp_ocf_m']), NL('cmcp_ocm_m').join('\n'));
	let mg4 = NL('openclash_mangle'), m4 = mg4.findIndex((l) => /@china_ip_route /.test(l));
	ok('fw4 mangle：china 前面跳转，cmcp_ocf_m 是后面两条（UPnP、TPROXY）', mg4[m4 - 1] === 'jump cmcp_ocm_m' && NL('cmcp_ocf_m').length === 2 && /jump openclash_upnp/.test(NL('cmcp_ocf_m')[0]) && /tproxy ip to 127\.0\.0\.1:7895/.test(NL('cmcp_ocf_m')[1]), NL('cmcp_ocf_m').join('\n'));
	ok('fw4：被限速设备的 IPv6 不上外网（限速表的 forward 链）', /ether saddr aa:bb:cc:00:00:01 reject with icmpv6 (type )?admin-prohibited/.test(sh('nft list table inet cmcp_rl')), sh('nft list table inet cmcp_rl'));
	before = sh('nft list ruleset');
	rl('check', E4);
	ok('fw4：没变化时 check 什么都不改', sh('nft list ruleset') === before);
	nftBuild();
	rl('check', E4);
	oc4 = NL('openclash'); c4 = oc4.findIndex((l) => /@china_ip_route /.test(l));
	ok('fw4：OpenClash 重建了链（flush 掉跳转），check 补回', oc4[c4 - 1] === 'jump cmcp_ocm' && oc4.filter((l) => l === 'jump cmcp_ocm').length === 1 && NL('openclash_mangle').filter((l) => l === 'jump cmcp_ocm_m').length === 1, oc4.join('\n'));
	setLimits({ [MAC2]: { down: 1000 } }, null);
	rl('check', E4);
	ok('fw4：名单变了只改 cmcp_ocm', JSON.stringify(NL('cmcp_ocm')) === JSON.stringify(['ether saddr aa:bb:cc:00:00:02' + NCC, 'ether saddr aa:bb:cc:00:00:02 jump cmcp_ocf']), NL('cmcp_ocm').join('\n'));
	rl('check', { ...E4, CMCP_OCF_FAKE: '{"run":true,"ready":false,"live":false,"mode":"rule"}' });
	ok('fw4：不满足条件全部撤掉（连数连接的集合）', !/cmcp_oc|cmcp_cc/.test(sh('nft list table inet fw4')) && JSON.stringify(NL('openclash')) === OC0 && JSON.stringify(NL('openclash_mangle')) === MG0, sh('nft list table inet fw4') + fs.readFileSync(TMP + '/cmcp_ocf.nft', 'utf8'));
	setLimits({ [MAC]: { down: 10000 } }, null);
	rl('check', E4);
	rl('off', E4);
	ok('fw4：off 删干净（连数连接的集合），OpenClash 的规则一条没少', !/cmcp_oc|cmcp_cc/.test(sh('nft list ruleset')) && !/cmcp_rl/.test(sh('nft list tables')) && JSON.stringify(NL('openclash')) === OC0 && JSON.stringify(NL('openclash_mangle')) === MG0);
	// nft 不认复制过去的规则（各版本 OpenClash 写法不一样）：整个事务没生效，撤掉、说「暂不支持」，OpenClash 的不动
	fs.rmSync(TMP + '/cmcp_ocf.json', { force: true });
	o = JSON.parse(rl('apply', { ...E4, CMCP_OCF_NFTL_openclash: 'table inet fw4 {\n\tchain openclash {\n\t\tip daddr @china_ip_route counter packets 0 bytes 0 return # handle 900\n\t\tbogus thing counter packets 0 bytes 0 # handle 901\n\t}\n}\n' }) || '{}');
	ok('fw4：复制不上：不进，报「暂不支持」，OpenClash 的链没动', o.oc === false && o.oc_why === '这个版本的 OpenClash 暂不支持' && !/cmcp_oc/.test(sh('nft list table inet fw4')) && JSON.stringify(NL('openclash')) === OC0, JSON.stringify(o));
	rl('off', E4);

	// ---------- lib.uc：规则集 ----------
	const L = (code, env = {}) => spawnSync('sh', ['-c', UC + ` -L '${LIBD}/*.uc' -e ` + JSON.stringify("import * as L from 'cmcp.lib'; " + code)], { encoding: 'utf8', env: { ...process.env, CMCP_OC_DIR: OC, CMCP_GUEST_ETC: ETC, ...env } });
	const GE = { CMCP_GNET: '192.168.66.1', CMCP_GON: '1', CMCP_GADDR4: '2: wan    inet 61.140.1.2/24 brd x\n3: br-lan    inet 10.0.0.1/24\n4: utun    inet 198.18.0.1/16\n', CMCP_GROUTE6: 'default via fe80::1 dev wan\n2408:8000:1:2::/64 dev br-lan proto static\nunreachable 2408:8000:1::/48 dev lo proto static\n2000::/3 dev wan\nfd00::/64 dev br-lan\n' };
	let r = L('print(L.guard_write());', GE), g = fs.readFileSync(OC + '/rule_provider/cmcp_guard.yaml', 'utf8');
	ok('cmcp_guard：访客 → 私网、本机、链路本地 → 拒绝（AND，先看访客网段）', r.stdout === 'true' && ['0.0.0.0/8', '10.0.0.0/8', '100.64.0.0/10', '127.0.0.0/8', '169.254.0.0/16', '172.16.0.0/12', '192.168.0.0/16'].every((x) => g.includes(`  - AND,((SRC-IP-CIDR,192.168.66.0/24),(IP-CIDR,${x}))\n`)), r.stderr + g);
	ok('cmcp_guard：路由器自己的公网 IPv4 也挡；私网的、fake-ip 的不重复加', g.includes('(IP-CIDR,61.140.1.2/32))') && !g.includes('10.0.0.1/32') && !g.includes('198.18'));
	ok('cmcp_guard：IPv6 本机、ULA、链路本地，家里的前缀（/64、整个下发的 /48），不加 /3 这种大的', ['::1/128', 'fc00::/7', 'fe80::/10', '2408:8000:1:2::/64', '2408:8000:1::/48'].every((x) => g.includes(`(IP-CIDR6,${x}))`)) && !g.includes('2000::/3'), g);
	r = L('print(L.guard_write());', GE);
	ok('cmcp_guard：内容没变不再写（看门狗每 30 秒调，不磨闪存）', r.stdout === 'false');
	L('L.guard_write();', { ...GE, CMCP_GON: '0' });
	ok('cmcp_guard：访客 Wi-Fi 关着：空的（旧内核不用为它多查 DNS）', /payload: \[\]/.test(fs.readFileSync(OC + '/rule_provider/cmcp_guard.yaml', 'utf8')));
	// 不走代理规则集里的访客直连：要有面板那段（cmcp_guard 在最前面）、访客 Wi-Fi 开着、「走代理」关着
	const bl = () => fs.readFileSync(OC + '/rule_provider/cmcp_blacklist.yaml', 'utf8');
	L('L.bl_ruleset_write();', GE);
	ok('访客直连：自定义规则里还没有面板那段：不加（不然直连的访客能借路由器连家里）', !bl().includes('192.168.66.0/24'));
	fs.writeFileSync(OC + '/custom/openclash_custom_rules.list', 'rule-providers:\n  cmcp_guard: # [cmcp-ocf]\nrules:\n- RULE-SET,cmcp_guard,REJECT # [cmcp-ocf]\n');
	r = L('print(L.bl_ruleset_write());', GE);
	ok('访客直连：有了面板那段、走代理关着：整个访客网段直连', r.stdout === 'true' && bl().includes('  - SRC-IP-CIDR,192.168.66.0/24\n'), bl());
	r = L('print(L.bl_ruleset_write());', GE);
	ok('不走代理规则集：没变不再写', r.stdout === 'false');
	fs.writeFileSync(ETC + '/guest.json', JSON.stringify({ proxy: true }));
	L('L.bl_ruleset_write();', GE);
	ok('访客直连：「走代理」开着：不加（访客按你的规则走）', !bl().includes('192.168.66.0/24'));
	fs.rmSync(ETC + '/guest.json');
	L('L.bl_ruleset_write();', { ...GE, CMCP_GON: '0' });
	ok('访客直连：访客 Wi-Fi 关着：不加', !bl().includes('192.168.66.0/24'));
	// 看门狗的 check 维护规则集：内容变了刷新（记下 PUT），不用重启
	fs.writeFileSync(ETC + '/ratelimit.json', '{}');
	fs.writeFileSync(TMP + '/rl.run', '');
	rl('check', { ...GE, CMCP_RL_MODE: 'ipt', CMCP_RL_RUN: TMP + '/rl.run', CMCP_OC_DIR: OC, CMCP_GUEST_ETC: ETC });
	const pr = fs.readFileSync(TMP + '/rl.run', 'utf8');
	ok('check：访客 Wi-Fi 开了，两个规则集都刷新（不重启）', /PUT \/providers\/rules\/cmcp_guard/.test(pr) && /PUT \/providers\/rules\/cmcp_blacklist/.test(pr) && bl().includes('192.168.66.0/24'), pr);
	fs.writeFileSync(TMP + '/rl.run', '');
	rl('check', { ...GE, CMCP_RL_MODE: 'ipt', CMCP_RL_RUN: TMP + '/rl.run', CMCP_OC_DIR: OC, CMCP_GUEST_ETC: ETC });
	ok('check：没变不刷新', !/PUT/.test(fs.readFileSync(TMP + '/rl.run', 'utf8')));
} finally {
	sh('iptables -t nat -F; iptables -t mangle -F; nft flush ruleset');
	fs.rmSync(D, { recursive: true, force: true });
}
let pass = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n    ' + String(note).slice(0, 1500))); if (c) pass++; }
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
