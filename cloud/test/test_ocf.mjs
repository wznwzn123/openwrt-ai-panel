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
const BASE = { CMCP_RL_ETC: ETC, CMCP_RL_TMP: TMP, CMCP_RL_LEASES: D + '/leases', CMCP_RL_NEIGH: D + '/neigh', CMCP_RL_INC: D + '/inc.nft', CMCP_RL_SYS: D + '/sys', CMCP_RL_HASHLIMIT: '1', CMCP_RL_OFFLOAD: '0' };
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
	ok('fw3 nat：cmcp_ocm 是访客网段 + 被限速设备的 MAC', JSON.stringify(S('nat', 'cmcp_ocm').map((l) => l.toLowerCase())) === JSON.stringify(['-s 192.168.66.0/24 -j cmcp_ocf', '-m mac --mac-source aa:bb:cc:00:00:01 -j cmcp_ocf']), S('nat', 'cmcp_ocm').join('\n'));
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
	// 名单变：取消访客限速、多一台设备
	setLimits({ [MAC]: { down: 10000 }, [MAC2]: { up: 2000 } }, null);
	rl('check', E3);
	ok('fw3：名单变了只改 cmcp_ocm（访客没限速就不进）', JSON.stringify(S('nat', 'cmcp_ocm').map((l) => l.toLowerCase())) === JSON.stringify(['-m mac --mac-source aa:bb:cc:00:00:01 -j cmcp_ocf', '-m mac --mac-source aa:bb:cc:00:00:02 -j cmcp_ocf']) && S('nat', 'openclash').filter((l) => l === '-j cmcp_ocm').length === 1, S('nat', 'cmcp_ocm').join('\n'));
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
	c = cp('{"run":false}');
	ok('caps：没用 OpenClash：照旧提示，没有 oc', /直连网站不能限速/.test(c.warn || '') && c.oc === null);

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
	ok('fw4：cmcp_ocm 是访客网段 + 设备 MAC', JSON.stringify(NL('cmcp_ocm')) === JSON.stringify(['ip saddr 192.168.66.0/24 jump cmcp_ocf', 'ether saddr aa:bb:cc:00:00:01 jump cmcp_ocf']), NL('cmcp_ocm').join('\n'));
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
	ok('fw4：名单变了只改 cmcp_ocm', JSON.stringify(NL('cmcp_ocm')) === JSON.stringify(['ether saddr aa:bb:cc:00:00:02 jump cmcp_ocf']), NL('cmcp_ocm').join('\n'));
	rl('check', { ...E4, CMCP_OCF_FAKE: '{"run":true,"ready":false,"live":false,"mode":"rule"}' });
	ok('fw4：不满足条件全部撤掉', !/cmcp_oc/.test(sh('nft list table inet fw4')) && JSON.stringify(NL('openclash')) === OC0 && JSON.stringify(NL('openclash_mangle')) === MG0, sh('nft list table inet fw4') + fs.readFileSync(TMP + '/cmcp_ocf.nft', 'utf8'));
	setLimits({ [MAC]: { down: 10000 } }, null);
	rl('check', E4);
	rl('off', E4);
	ok('fw4：off 删干净，OpenClash 的规则一条没少', !/cmcp_oc/.test(sh('nft list ruleset')) && !/cmcp_rl/.test(sh('nft list tables')) && JSON.stringify(NL('openclash')) === OC0 && JSON.stringify(NL('openclash_mangle')) === MG0);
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
