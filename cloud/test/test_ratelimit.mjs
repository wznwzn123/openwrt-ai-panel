// 6.0 第 20 项：每台设备限速——cmcp-ratelimit 生成规则（nft：forward / input / output 共用一个命名限速，开着流量卸载时
// 被限速的设备在 fw4 forward 最前面放行已建立连接、不进卸载；iptables：hashlimit + 跳过 FLOWOFFLOAD），设备换 IP 跟着改，
// 绕过防火墙的加速提示限速不准；路由器接口 rl_get / rl_set（单位 kbit/s，范围、MAC 检查，能不能用说清楚）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_ratelimit.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn, spawnSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcprl-'));
const LIBD = D + '/lib', SB = D + '/sbin', TMP = D + '/tmp', ETC = D + '/etc', RUN = D + '/run.log', NEIGH = D + '/neigh', LEASES = D + '/leases', INC = D + '/inc/cmcp_rl.nft', SYS = D + '/sys', INITD = D + '/initd';
for (const d of [LIBD + '/cmcp', SB, TMP, ETC, SYS + '/module', INITD]) fs.mkdirSync(d, { recursive: true });
fs.copyFileSync(path.resolve('../src/lib/lib.uc'), LIBD + '/cmcp/lib.uc');
const ENV = { CMCP_RL_ETC: ETC, CMCP_RL_TMP: TMP, CMCP_RL_RUN: RUN, CMCP_RL_LEASES: LEASES, CMCP_RL_NEIGH: NEIGH, CMCP_RL_INC: INC, CMCP_RL_SYS: SYS, CMCP_RL_INITD: INITD };
const runUc = (args, env) => new Promise((z) => {
	const p = spawn('sh', ['-c', UC + ` -L '${LIBD}/*.uc' ` + JSON.stringify(path.resolve('../src/bin/cmcp-ratelimit')) + ' ' + args], { env: { ...process.env, ...ENV, ...env } });
	let out = ''; p.stdout.on('data', (x) => (out += x)); p.stderr.on('data', (x) => (out += x)); p.on('close', () => z(out));
});
const rl = (cmd, env = {}) => runUc(cmd, { CMCP_RL_MODE: 'nft', CMCP_RL_OFFLOAD: '1', ...env });
const runs = () => (fs.existsSync(RUN) ? fs.readFileSync(RUN, 'utf8') : '');
const clr = () => fs.rmSync(RUN, { force: true });
try {
	fs.writeFileSync(LEASES, '1900000000 aa:bb:cc:00:00:01 192.168.1.20 iPad *\n1900000000 aa:bb:cc:00:00:02 192.168.1.30 TV *\n');
	fs.writeFileSync(NEIGH, '192.168.1.20 dev br-lan lladdr aa:bb:cc:00:00:01 REACHABLE\n2408:8000::20 dev br-lan lladdr aa:bb:cc:00:00:01 STALE\nfe80::1 dev br-lan lladdr aa:bb:cc:00:00:01 STALE\n192.168.1.99 dev br-lan lladdr aa:bb:cc:00:00:09 FAILED\n');
	fs.writeFileSync(ETC + '/ratelimit.json', JSON.stringify({ 'aa:bb:cc:00:00:01': { down: 10000, up: 2000 }, 'aa:bb:cc:00:00:02': { down: 0, up: 0 } }));
	let c = JSON.parse(await rl('caps'));
	ok('能不能用：nft 能用，没有绕过防火墙的加速', c.ok && c.mode === 'nft' && !c.why && !c.warn, JSON.stringify(c));
	clr();
	let o = JSON.parse(await rl('apply'));
	const nf = fs.readFileSync(TMP + '/cmcp_rl.nft', 'utf8');
	ok('只限有上限的设备（都是 0 的不算）', o.n === 1);
	ok('nft：下载 10 Mbps = 1250 kbytes/s、上传 2 Mbps = 250 kbytes/s，命名限速', /limit d0 \{ rate over 1250 kbytes\/second burst 1250 kbytes \}/.test(nf) && /limit u0 \{ rate over 250 kbytes\/second/.test(nf), nf);
	ok('nft：IPv4、IPv6 都限，不限 fe80 和失效的邻居', /ip daddr 192\.168\.1\.20 limit name "d0" drop/.test(nf) && /ip6 daddr 2408:8000::20 limit name "d0" drop/.test(nf) && !/fe80/.test(nf) && !/192\.168\.1\.99/.test(nf));
	ok('nft：直连（forward）和走代理（input / output）都限，下载用同一个额度', /chain rl_fwd \{\n\t\ttype filter hook forward priority -5;[^}]*ip daddr 192\.168\.1\.20 limit name "d0" drop[^}]*ip saddr 192\.168\.1\.20 limit name "u0" drop/.test(nf) && /chain rl_out \{[^}]*ip daddr 192\.168\.1\.20 limit name "d0" drop/.test(nf) && /chain rl_in \{[^}]*ip saddr 192\.168\.1\.20 limit name "u0" drop/.test(nf), nf);
	ok('nft：先删旧表再装', /nft delete table inet cmcp_rl[\s\S]*nft -f/.test(runs()), runs());
	// 12/04：生成的文件真的 nft 能认（原来链名叫 fwd 是 nft 的关键字，整个文件语法错，fw4 上的限速一直没加上；只记命令的测法测不出来）
	if (spawnSync('sh', ['-c', 'command -v unshare && command -v nft']).status === 0) {
		const chk = spawnSync('unshare', ['-rn', 'sh', '-c', 'nft -f ' + JSON.stringify(TMP + '/cmcp_rl.nft') + ' && nft list table inet cmcp_rl'], { encoding: 'utf8' });
		ok('nft：真的 nft 能建这张表（转发、入站、出站三个钩子都在）', chk.status === 0 && /hook forward/.test(chk.stdout) && /hook input/.test(chk.stdout) && /hook output/.test(chk.stdout), chk.stderr);
	}
	const inc = fs.existsSync(INC) ? fs.readFileSync(INC, 'utf8') : '';
	ok('开着流量卸载：只让被限速的设备的已建立连接在 fw4 最前面放行（不进卸载），并重载 fw4', /ip daddr \{ 192\.168\.1\.20 \} ct state established,related accept/.test(inc) && /ip6 saddr \{ 2408:8000::20 \} ct state established,related accept/.test(inc) && !/192\.168\.1\.30/.test(inc) && /fw4 reload/.test(runs()), inc);
	clr();
	await rl('check');
	ok('没变化：check 什么都不做', runs() === '', runs());
	// 换 IP
	fs.writeFileSync(LEASES, '1900000000 aa:bb:cc:00:00:01 192.168.1.21 iPad *\n'); fs.writeFileSync(NEIGH, '');
	clr(); await rl('check');
	ok('设备换了 IP：check 重新生成，跟着新 IP', /192\.168\.1\.21/.test(fs.readFileSync(TMP + '/cmcp_rl.nft', 'utf8')) && /fw4 reload/.test(runs()) && /192\.168\.1\.21/.test(fs.readFileSync(INC, 'utf8')));
	// 没开流量卸载：不写 include
	clr(); await rl('apply', { CMCP_RL_OFFLOAD: '0' });
	ok('没开流量卸载：不用 fw4 那一条（删掉并重载）', !fs.existsSync(INC) && /fw4 reload/.test(runs()));
	// 全部取消
	fs.writeFileSync(ETC + '/ratelimit.json', '{}');
	clr(); await rl('check');
	ok('全部取消：删表、删 include', /nft delete table inet cmcp_rl/.test(runs()) && !/nft -f/.test(runs()) && !fs.existsSync(INC));
	// iptables
	fs.writeFileSync(ETC + '/ratelimit.json', JSON.stringify({ 'aa:bb:cc:00:00:01': { down: 8000, up: 0 } }));
	fs.writeFileSync(NEIGH, '2408:8000::21 dev br-lan lladdr aa:bb:cc:00:00:01 STALE\n');
	clr(); await rl('apply', { CMCP_RL_MODE: 'ipt' });
	const ip = runs();
	ok('iptables：hashlimit 限下载 1000kb/s（按目标 IP），没设上传就不限', /iptables -A CMCP_RL -d 192\.168\.1\.21 -m hashlimit --hashlimit-name cmcprl_d0 --hashlimit-mode dstip --hashlimit-above 1000kb\/s -j DROP/.test(ip) && !/-s 192\.168\.1\.21 -m hashlimit/.test(ip), ip);
	ok('iptables：IPv6 用 ip6tables', /ip6tables -A CMCP_RL -d 2408:8000::21 -m hashlimit/.test(ip) && !/iptables -A CMCP_RL -d 2408/.test(ip.replace(/ip6tables/g, 'X')));
	ok('iptables：已建立的连接放行（不进 FLOWOFFLOAD），FORWARD / INPUT / OUTPUT 第一条跳过来，先删旧的', /-A CMCP_RL -d 192\.168\.1\.21 -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT/.test(ip) && /iptables -I FORWARD 1 -j CMCP_RL/.test(ip) && /iptables -I OUTPUT 1 -j CMCP_RL/.test(ip) && /while iptables -D FORWARD -j CMCP_RL/.test(ip) && ip.indexOf('-D FORWARD') < ip.indexOf('-I FORWARD'));
	clr(); await rl('off', { CMCP_RL_MODE: 'ipt' });
	ok('iptables：off 把链删掉、不再跳过来', /iptables -F CMCP_RL/.test(runs()) && /iptables -X CMCP_RL/.test(runs()) && !/-I FORWARD/.test(runs()));
	// ---- 访客 Wi-Fi 共用限速（12/03 第 6b 项）----
	fs.writeFileSync(ETC + '/ratelimit.json', '{}');
	fs.writeFileSync(ETC + '/guest.json', JSON.stringify({ fixed: true, key: 'x', limit: { down: 20000, up: 4000 } }));
	clr(); o = JSON.parse(await rl('apply', { CMCP_RL_GNET: '' }));
	ok('访客网络还没建：不生成', o.guest === false && o.n === 0 && !/nft -f/.test(runs()), runs());
	clr(); o = JSON.parse(await rl('apply', { CMCP_RL_GNET: '192.168.66.1' }));
	let gf = fs.readFileSync(TMP + '/cmcp_rl.nft', 'utf8');
	ok('nft：访客整个网段共用一个下载 2500、上传 500 kbytes/s', o.guest === true && /limit gd \{ rate over 2500 kbytes\/second burst 2500 kbytes \}/.test(gf) && /limit gu \{ rate over 500 kbytes\/second/.test(gf), gf);
	ok('nft：直连（forward）和走代理（input / output）都算进同一个额度', /chain rl_fwd \{[^}]*ip daddr 192\.168\.66\.0\/24 limit name "gd" drop[^}]*ip saddr 192\.168\.66\.0\/24 limit name "gu" drop/.test(gf) && /chain rl_out \{[^}]*ip daddr 192\.168\.66\.0\/24 limit name "gd" drop/.test(gf) && /chain rl_in \{[^}]*ip saddr 192\.168\.66\.0\/24 limit name "gu" drop/.test(gf), gf);
	ok('nft：开着流量卸载时访客网段不进卸载', /ip daddr \{ 192\.168\.66\.0\/24 \} ct state established,related accept/.test(fs.readFileSync(INC, 'utf8')));
	fs.writeFileSync(LEASES, '1900000000 aa:bb:cc:00:00:01 192.168.66.120 phone *\n'); fs.writeFileSync(NEIGH, '');
	fs.writeFileSync(ETC + '/ratelimit.json', JSON.stringify({ 'aa:bb:cc:00:00:01': { down: 1000, up: 0 } }));
	clr(); await rl('apply', { CMCP_RL_GNET: '192.168.66.1' }); gf = fs.readFileSync(TMP + '/cmcp_rl.nft', 'utf8');
	ok('访客设备也单独限了：两个都在（取小的）', /limit d0 \{ rate over 125 kbytes/.test(gf) && /ip daddr 192\.168\.66\.120 limit name "d0" drop/.test(gf) && /limit name "gd"/.test(gf));
	clr(); await rl('check', { CMCP_RL_GNET: '192.168.66.1' });
	ok('没变化：check 不动', runs() === '', runs());
	fs.writeFileSync(ETC + '/ratelimit.json', '{}');
	clr(); await rl('apply', { CMCP_RL_MODE: 'ipt', CMCP_RL_GNET: '192.168.66.1' });
	const gi = runs();
	ok('iptables：访客网段不带 --hashlimit-mode（一个桶）', /iptables -A CMCP_RL -d 192\.168\.66\.0\/24 -m conntrack --ctdir REPLY -m hashlimit --hashlimit-name cmcprl_gd --hashlimit-above 2500kb\/s -j DROP/.test(gi) && /iptables -A CMCP_RL -s 192\.168\.66\.0\/24 -m conntrack --ctdir ORIGINAL -m hashlimit --hashlimit-name cmcprl_gu --hashlimit-above 500kb\/s -j DROP/.test(gi) && !/hashlimit-mode[^\n]*66\.0/.test(gi), gi);
	ok('iptables：访客已建立的连接放行（不进 FLOWOFFLOAD），三个钩子都跳过来；ip6tables 不加访客', /-A CMCP_RL -s 192\.168\.66\.0\/24 -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT/.test(gi) && /iptables -I INPUT 1 -j CMCP_RL/.test(gi) && !/ip6tables -A CMCP_RL -[ds] 192\.168/.test(gi) && /ip6tables -X CMCP_RL/.test(gi), gi);
	// 12/05 用户路由器实测：访客走 OpenClash（REDIRECT）时，路由器发给访客的包源地址是路由器的访客地址（也在访客网段里），
	// 访客发给路由器的包目标地址也是它，原来按网段配 -d / -s 两条都会算上 → 下载也吃上传的额度（测 9.91、实际只放行 5 Mbps）。
	// 改成按连接方向：访客收到的（REPLY）算下载、访客发出的（ORIGINAL）算上传。这里用真的 iptables 在 unshare -rn 里跑流量
	ok('iptables：访客下载只看收到的方向、上传只看发出的方向', /-A CMCP_RL -d 192\.168\.66\.0\/24 -m conntrack --ctdir REPLY -m hashlimit --hashlimit-name cmcprl_gd/.test(gi) && /-A CMCP_RL -s 192\.168\.66\.0\/24 -m conntrack --ctdir ORIGINAL -m hashlimit --hashlimit-name cmcprl_gu/.test(gi), gi);
	if (spawnSync('sh', ['-c', 'command -v unshare && command -v iptables && command -v python3 && unshare -rn iptables -m hashlimit -h >/dev/null 2>&1']).status === 0) {
		const PY = path.resolve('test/rl_guestdir.py');
		const live = async (lim, dir) => {
			fs.writeFileSync(ETC + '/guest.json', JSON.stringify({ limit: lim }));
			clr(); await rl('apply', { CMCP_RL_MODE: 'ipt', CMCP_RL_GNET: '127.0.0.1' });
			const cmds = runs().split('\n').filter((l) => /^(while )?iptables /.test(l)).join('\n');
			fs.writeFileSync(D + '/gd.sh', `python3 ${JSON.stringify(PY)} lo\n${cmds}\npython3 ${JSON.stringify(PY)} ${dir}\n`);
			const r = spawnSync('unshare', ['-rn', 'sh', D + '/gd.sh'], { encoding: 'utf8' });
			return { n: +((r.stdout || '').trim().split('\n').pop()), err: r.stderr };
		};
		let t = await live({ down: 100000, up: 16 }, 'down');
		ok('真 iptables：访客上传只有 16 kbit/s，经 OpenClash 的下载不被上传额度卡（200 个包都到）', t.n >= 190, JSON.stringify(t));
		t = await live({ down: 16, up: 100000 }, 'up');
		ok('真 iptables：访客下载只有 16 kbit/s，经 OpenClash 的上传不被下载额度卡（200 个包都到）', t.n >= 190, JSON.stringify(t));
		t = await live({ down: 16, up: 100000 }, 'down');
		ok('真 iptables：访客下载 16 kbit/s 照样限住（200 个包只到几个）', t.n >= 0 && t.n < 50, JSON.stringify(t));
		t = await live({ down: 100000, up: 16 }, 'up');
		ok('真 iptables：访客上传 16 kbit/s 照样限住', t.n >= 0 && t.n < 50, JSON.stringify(t));
	}
	fs.writeFileSync(ETC + '/guest.json', JSON.stringify({ limit: { down: 0, up: 0 } }));
	clr(); await rl('check', { CMCP_RL_GNET: '192.168.66.1' });
	ok('访客限速取消：规则删掉', /nft delete table inet cmcp_rl/.test(runs()) && !/nft -f/.test(runs()) && !fs.existsSync(INC), runs());
	fs.rmSync(ETC + '/guest.json');
	c = JSON.parse(await rl('caps', { CMCP_RL_MODE: 'ipt', CMCP_RL_HASHLIMIT: '0' }));
	ok('fw3 缺 hashlimit：说清楚，带包名 iptables-mod-hashlimit（它带着内核模块一起装；面板给「安装限速模块」）', !c.ok && c.pkg === 'iptables-mod-hashlimit' && /缺限速模块 iptables-mod-hashlimit/.test(c.why), JSON.stringify(c));
	c = JSON.parse(await rl('caps', { CMCP_RL_MODE: 'ipt', CMCP_RL_HASHLIMIT: '1' }));
	ok('fw3 有 hashlimit：能用，不带包名', c.ok && c.pkg === null);
	// 12/03 晚：内核有 hashlimit、iptables 缺扩展（用户路由器：iptables: Couldn't load match `hashlimit'，退出 2）
	const FI = D + '/fakeipt', HX = D + '/hl_ext', SIGF = TMP + '/cmcp_rl.sig', FAILF = TMP + '/cmcp_rl.fail';
	fs.writeFileSync(FI, `#!/bin/sh\nif [ "$1 $2" = "-m hashlimit" ] && [ -f ${HX} ]; then exit 0; fi\necho "iptables v1.8.10 (legacy): Couldn't load match hashlimit" >&2; exit 2\n`); fs.chmodSync(FI, 0o755);
	const E3 = { CMCP_RL_MODE: 'ipt', CMCP_RL_HLK: '1', CMCP_RL_IPT: FI };
	c = JSON.parse(await rl('caps', E3));
	ok('fw3 内核有 hashlimit、iptables 缺扩展：说缺 iptables-mod-hashlimit（原来说能用）', !c.ok && c.pkg === 'iptables-mod-hashlimit' && /缺限速模块 iptables-mod-hashlimit/.test(c.why), JSON.stringify(c));
	fs.writeFileSync(HX, '');
	c = JSON.parse(await rl('caps', E3));
	ok('fw3 内核和 iptables 扩展都有：能用', c.ok && c.pkg === null, JSON.stringify(c));
	c = JSON.parse(await rl('caps', { ...E3, CMCP_RL_HLK: '0' }));
	ok('fw3 只有 iptables 扩展、内核没有：也说缺模块', !c.ok && c.pkg === 'iptables-mod-hashlimit', JSON.stringify(c));
	// 加完核对：hashlimit 那几条没加上，不能假装限速了
	fs.rmSync(HX); fs.writeFileSync(ETC + '/ratelimit.json', '{}'); fs.writeFileSync(ETC + '/guest.json', JSON.stringify({ limit: { down: 10000, up: 5000 } }));
	for (const f of [SIGF, FAILF]) fs.rmSync(f, { force: true });
	const EG = { ...E3, CMCP_RL_GNET: '192.168.33.1' };
	clr(); let ar = JSON.parse(await rl('apply', { ...EG, CMCP_RL_HLGOT: '0' })), lg = runs();
	ok('加完核对：hashlimit 没加上，返回没生效和原因', ar.ok === false && /缺限速模块 iptables-mod-hashlimit/.test(ar.why), JSON.stringify(ar));
	ok('加不上：加了一半的放行规则撤掉（钩子删了、链删了），不留半截', lg.lastIndexOf('iptables -I OUTPUT 1 -j CMCP_RL') < lg.indexOf('while iptables -D $h -j CMCP_RL') && /iptables -X CMCP_RL/.test(lg.slice(lg.indexOf('while iptables -D $h'))), lg);
	ok('加不上：留失败记录（面板显示没生效），不写 sig', fs.existsSync(FAILF) && !fs.existsSync(SIGF) && /缺限速模块/.test(JSON.parse(fs.readFileSync(FAILF, 'utf8')).why));
	clr(); await rl('check', EG);
	ok('设置和模块都没变：看门狗不再每 30 秒白试', runs() === '', runs());
	fs.writeFileSync(HX, '');
	clr(); ar = JSON.parse(await rl('check', { ...EG, CMCP_RL_HLGOT: '2' }) || 'null'); lg = runs();
	ok('装好模块以后：看门狗自己补上规则，删掉失败记录', /iptables -A CMCP_RL -d 192\.168\.33\.0\/24 -m conntrack --ctdir REPLY -m hashlimit --hashlimit-name cmcprl_gd/.test(lg) && !fs.existsSync(FAILF) && fs.existsSync(SIGF), lg);
	// 升级：老版本写的 sig（没有 v2、没核对过）跟这次设置一样，看门狗也要重新生成、核对一次
	fs.rmSync(HX); fs.rmSync(FAILF, { force: true });
	// 12/05：fw3 有访客限速的 sig 是 v3（访客按连接方向分）；6.2.0 写的 v2 跟这次设置一样，热补丁后看门狗也要换掉旧规则
	const sig3 = fs.readFileSync(SIGF, 'utf8');
	ok('fw3 有访客限速：sig 是 v3', /^v3\|ipt\|/.test(sig3), sig3.slice(0, 40));
	fs.writeFileSync(SIGF, sig3.replace(/^v3\|/, 'v2|'));
	clr(); await rl('check', { ...EG, CMCP_RL_HLGOT: '2' });
	ok('热补丁后看门狗第一次检查：6.2.0 的 v2 sig 不算数，访客规则换成按方向分的', /--ctdir REPLY -m hashlimit --hashlimit-name cmcprl_gd/.test(runs()) && /^v3\|/.test(fs.readFileSync(SIGF, 'utf8')), runs().slice(0, 300));
	fs.writeFileSync(SIGF, fs.readFileSync(SIGF, 'utf8').replace(/^v3\|/, ''));
	clr(); await rl('check', { ...EG, CMCP_RL_HLGOT: '0' });
	ok('升级后看门狗第一次检查：老 sig 不算数，重新生成并核对（缺模块的老用户也显示没生效）', /iptables -A CMCP_RL/.test(runs()) && fs.existsSync(FAILF), runs().slice(0, 200));
	fs.rmSync(ETC + '/guest.json'); fs.rmSync(SIGF, { force: true }); fs.rmSync(FAILF, { force: true });
	// 加速（装了代理插件的照旧；没装的 12/05 用户定写「限不住速」：没有走代理的流量）
	const px = (on) => { if (on) { fs.writeFileSync(INITD + '/passwall', '#!/bin/sh\n'); fs.chmodSync(INITD + '/passwall', 0o755); } else fs.rmSync(INITD + '/passwall', { force: true }); };
	px(true);
	fs.mkdirSync(SYS + '/module/shortcut_fe');
	c = JSON.parse(await rl('caps'));
	ok('开着 Turbo ACC（shortcut-fe）：能设，说清楚直连限不住、关掉能限住', c.ok && /Turbo ACC/.test(c.warn) && /直连网站不能限速/.test(c.warn) && /关闭 Turbo ACC 后可限速/.test(c.warn), c.warn);
	px(false); c = JSON.parse(await rl('caps'));
	ok('没装代理插件、开着 Turbo ACC：限不住速，关掉能限住，不提走代理', c.ok && c.warn === '已开启「Turbo ACC（快速转发）」 无法限速 关闭 Turbo ACC 后可限速 转发会变慢', c.warn);
	fs.rmSync(SYS + '/module/shortcut_fe', { recursive: true });
	// 12/04：NSS 关了加速 Wi-Fi 转发只剩 1–2 Mbps（用户路由器实测），不能再建议关
	fs.mkdirSync(SYS + '/module/ecm', { recursive: true });
	px(true); c = JSON.parse(await rl('caps'));
	ok('开着 NSS 硬件加速：说直连限不住、走代理能限住，不建议关加速', c.ok && /NSS 硬件加速/.test(c.warn) && /直连网站不能限速/.test(c.warn) && /走代理的可以限速/.test(c.warn) && !/关闭/.test(c.warn), c.warn);
	px(false); c = JSON.parse(await rl('caps'));
	ok('没装代理插件、开着 NSS 硬件加速：只写限不住速（不提走代理、不建议关）', c.ok && c.warn === '已开启「NSS 硬件加速」 无法限速', c.warn);
	fs.writeFileSync(INITD + '/openclash', '#!/bin/sh\n');
	c = JSON.parse(await rl('caps'));
	ok('init.d 里的文件不能执行：不算装了', c.warn === '已开启「NSS 硬件加速」 无法限速', c.warn);
	fs.chmodSync(INITD + '/openclash', 0o755); c = JSON.parse(await rl('caps'));
	ok('装了 OpenClash（没在跑）：照旧说走代理的能限速', /走代理的可以限速/.test(c.warn || ''), c.warn);
	fs.rmSync(INITD + '/openclash');
	for (const id of ['nikki', 'passwall2', 'homeproxy', 'shadowsocksr']) {
		fs.writeFileSync(INITD + '/' + id, '#!/bin/sh\n'); fs.chmodSync(INITD + '/' + id, 0o755);
		c = JSON.parse(await rl('caps'));
		ok('装了 ' + id + '：照旧说走代理的能限速', /走代理的可以限速/.test(c.warn || ''), c.warn);
		fs.rmSync(INITD + '/' + id);
	}
	fs.rmSync(SYS + '/module/ecm', { recursive: true });
	fs.mkdirSync(SYS + '/module/mtkhnat', { recursive: true });
	px(true); c = JSON.parse(await rl('caps'));
	ok('开着硬件 NAT：说直连限不住、关掉能限住', c.ok && /硬件 NAT/.test(c.warn) && /关闭硬件 NAT 后可限速/.test(c.warn) && /走代理的可以限速/.test(c.warn), c.warn);
	px(false); c = JSON.parse(await rl('caps'));
	ok('没装代理插件、开着硬件 NAT：限不住速，关掉能限住', c.ok && c.warn === '已开启「硬件 NAT 加速」 无法限速 关闭硬件 NAT 后可限速 转发会变慢', c.warn);
	fs.rmSync(SYS + '/module/mtkhnat', { recursive: true });
	c = JSON.parse(await rl('caps', { CMCP_RL_MODE: 'none' }));
	ok('没有 nftables 也没有 iptables：说清楚', !c.ok && /没有 nftables 和 iptables/.test(c.why));
	// ---- 路由器接口 ----
	fs.writeFileSync(ETC + '/config.json', JSON.stringify({ token: 'tok' + 'q'.repeat(30) }));
	fs.writeFileSync(SB + '/cmcp-ratelimit', `#!/bin/sh\nexec env CMCP_RL_ETC=${ETC} CMCP_RL_TMP=${TMP} CMCP_RL_RUN=${RUN} CMCP_RL_LEASES=${LEASES} CMCP_RL_NEIGH=${NEIGH} CMCP_RL_INC=${INC} CMCP_RL_SYS=${SYS} CMCP_RL_INITD=${INITD} CMCP_RL_MODE=\${RLMODE:-nft} CMCP_RL_OFFLOAD=1 sh -c "${UC.replace(/"/g, '\\"')} -L '${LIBD}/*.uc' ${path.resolve('../src/bin/cmcp-ratelimit')} $*"\n`);
	fs.writeFileSync(SB + '/cmcp-compat', '#!/bin/sh\n');
	for (const f of ['cmcp-ratelimit', 'cmcp-compat']) fs.chmodSync(SB + '/' + f, 0o755);
	const cgi = (method, params, env = {}) => new Promise((z) => {
		const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'panel/' + method, params, client: 'panel' });
		const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, ...env, CLAUDE_MCP_CONF: ETC + '/config.json', CMCP_ETC: ETC, PATH_INFO: '/tok' + 'q'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_SBIN: SB } });
		let out = ''; p.stdout.on('data', (x) => (out += x)); p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
		p.stdin.end(body);
	});
	fs.writeFileSync(ETC + '/ratelimit.json', '{}'); fs.writeFileSync(LEASES, '1900000000 aa:bb:cc:00:00:02 192.168.1.30 TV *\n');
	let r = await cgi('rl_set', { mac: 'AA:BB:CC:00:00:02', down: 20000, up: 0, name: '客厅 TV' });
	ok('接口：设限速（MAC 统一小写），马上生成规则，返回设置和能不能用', r.result?.devs?.['aa:bb:cc:00:00:02']?.down === 20000 && r.result.devs['aa:bb:cc:00:00:02'].name === '客厅 TV' && r.result.caps?.ok, JSON.stringify(r).slice(0, 300));
	ok('接口：规则里有这台（下载 2500 kbytes/s）', /rate over 2500 kbytes\/second/.test(fs.readFileSync(TMP + '/cmcp_rl.nft', 'utf8')) && /ip daddr 192\.168\.1\.30 /.test(fs.readFileSync(TMP + '/cmcp_rl.nft', 'utf8')));
	const bad = [[{ mac: 'x', down: 1000 }, /无法读取设备的 MAC/], [{ mac: 'aa:bb:cc:00:00:02', down: 50 }, /最小 0\.1 Mbps/], [{ mac: 'aa:bb:cc:00:00:02', up: -1 }, /上传上限/], [{ mac: 'aa:bb:cc:00:00:02', down: 2e7 }, /最大 10000 Mbps/]];
	for (const [p, re] of bad) { r = await cgi('rl_set', p); ok('接口不让设：' + re.source, re.test(r.error?.message || ''), JSON.stringify(r).slice(0, 200)); }
	r = await cgi('rl_set', { mac: 'aa:bb:cc:00:00:02', down: 0, up: 0 });
	ok('接口：都设 0 = 取消限速', r.result && !r.result.devs['aa:bb:cc:00:00:02']);
	r = await cgi('rl_set', { mac: 'aa:bb:cc:00:00:02', down: 1000 }, { RLMODE: 'none' });
	ok('接口：用不了的固件说清楚原因（-32020）', /没有 nftables 和 iptables/.test(r.error?.message || '') && r.error.code === -32020, JSON.stringify(r).slice(0, 200));
	ok('接口：rl_get', !!(await cgi('rl_get', {})).result?.caps);
	// 12/03 晚：fw3 规则加不上，设备限速不能再说已限速；rl_get 带「没生效」
	fs.writeFileSync(HX, ''); fs.rmSync(FAILF, { force: true });
	r = await cgi('rl_set', { mac: 'aa:bb:cc:00:00:02', down: 1000 }, { RLMODE: 'ipt', CMCP_RL_HLK: '1', CMCP_RL_IPT: FI, CMCP_RL_HLGOT: '0' });
	ok('接口：设备限速规则没加上，报「限速没加上」和原因（-32020）', r.error?.code === -32020 && /限速失败 防火墙拒绝了限速规则/.test(r.error.message), JSON.stringify(r).slice(0, 200));
	r = await cgi('rl_get', {}, { RLMODE: 'ipt', CMCP_RL_HLK: '1', CMCP_RL_IPT: FI, CMCP_RL_TMP: TMP });
	ok('接口：rl_get 带「没生效」的原因', r.result?.bad === '防火墙拒绝了限速规则', JSON.stringify(r.result).slice(0, 200));
} finally {
	fs.rmSync(D, { recursive: true, force: true });
}
let pass = 0; for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c ? '' : '  ' + (note || '').slice(0, 600))); if (c) pass++; }
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
