// 上网统计（用户 11/30 18:16–19:0x）：路由器上的 cmcp-usage —— 打开 / 关掉时改 dnsmasq 的日志设置（起不来马上放回），
// 每分钟读 DNS 记录、连接跟踪、应用过滤、流量统计，算出每台设备今天访问了哪些网址、各用了几分钟、多少字节、每小时流量
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_usage.mjs
import './nonet.mjs';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawnSync } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const mk = (p) => fs.mkdtempSync(path.join(os.tmpdir(), p));
const T = mk('cmcpus-'), ETCD = mk('cmcpuse-');
const DB = T + '/uci.db', RS = T + '/rs.log';
// 假 uci：键值存在 uci.db；改动记在 uci.db.log
fs.writeFileSync(T + '/uci', `#!/bin/sh
DB=${DB}
while [ "$1" = -q ] || [ "$1" = -X ]; do shift; done
case "$1" in
get) awk -v k="$2=" 'index($0, k) == 1 { print substr($0, length(k) + 1); f = 1; exit } END { exit !f }' "$DB" ;;
set) k=\${2%%=*}; awk -v k="$k=" 'index($0, k) != 1' "$DB" > "$DB.t"; echo "$2" >> "$DB.t"; mv "$DB.t" "$DB"; echo "set $2" >> "$DB.log" ;;
delete) awk -v k="$2=" 'index($0, k) != 1' "$DB" > "$DB.t"; mv "$DB.t" "$DB"; echo "delete $2" >> "$DB.log" ;;
commit) echo "commit $2" >> "$DB.log" ;;
show) echo 'dhcp.cfg01411c=dnsmasq' ;;
esac
`, { mode: 0o755 });
const INITD = T + '/initd'; fs.writeFileSync(INITD, '[ -f /etc/dnsmasq.${cfg}.conf ] && CONFIGFILE=/etc/dnsmasq.${cfg}.conf\n');
const MAINC = ETCD + '/dnsmasq.conf';
const OKF = T + '/dnsok';
const env0 = (x = {}) => ({ ...process.env, CMCP_US_ETC: T + '/etc', CMCP_US_TMP: T + '/tmp', CMCP_US_ETCD: ETCD, CMCP_US_UCI: T + '/uci', CMCP_US_DNSRS: `echo rs >> ${RS}`, CMCP_US_DNSOK: `cat ${OKF} 2>/dev/null`,
	CMCP_US_MAINCONF: MAINC, CMCP_US_CONFS: '', CMCP_US_INITD: INITD, CMCP_US_CT: T + '/ct', CMCP_US_OAF: T + '/oaf', CMCP_US_NEIGH: T + '/neigh', CMCP_US_LEASES: T + '/leases',
	CMCP_US_TRAF: T + '/traf.json', CMCP_US_NOW: '2026-11-30 19 05', CMCP_US_PORT53: 'dnsmasq', CMCP_US_RUNNING: '', CMCP_US_NOCURL: '1', CMCP_US_CTL: 'OpenClash 19090 testtest', CMCP_US_AGH: `${T}/agh.yaml ${T}/aghw`, TZ: 'CST-8', CMCP_US_SPL: T + '/spl.json', CMCP_US_SPLDNSON: T + '/spl_dns.json', CMCP_US_SYSUP: T + '/sysupgrade.conf', ...x });
const run = (a, x) => { const r = spawnSync('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/bin/cmcp-usage')) + (a ? ' ' + a : '')], { env: env0(x), encoding: 'utf8' }); return { ...r, j: (() => { try { return JSON.parse(r.stdout); } catch (e) { return null; } })() }; };
const reset = (uci = '') => { fs.rmSync(T + '/etc', { recursive: true, force: true }); fs.rmSync(T + '/tmp', { recursive: true, force: true }); fs.mkdirSync(T + '/etc'); fs.mkdirSync(T + '/tmp'); fs.writeFileSync(DB, uci); fs.writeFileSync(DB + '.log', ''); fs.writeFileSync(RS, ''); fs.writeFileSync(OKF, '1\n'); for (const f of fs.readdirSync(ETCD)) fs.rmSync(ETCD + '/' + f); };
const ucilog = () => fs.readFileSync(DB + '.log', 'utf8'), rsn = () => fs.readFileSync(RS, 'utf8').split('\n').filter(Boolean).length;
const st = () => JSON.parse(fs.readFileSync(T + '/etc/usage.json', 'utf8'));
const out = () => { try { return JSON.parse(fs.readFileSync(T + '/tmp/cmcp_usage.json', 'utf8')); } catch (e) { return null; } };

/* ---------- 1. 能不能记 ---------- */
reset('dhcp.@dnsmasq[0].port=53\nopenclash.config.enable_redirect_dns=2\n');
ok('[检查] 普通路由器：能记', run('check', { CMCP_US_RUNNING: '' }).j?.dns === true);
ok('[检查] OpenClash 用防火墙转发 DNS：读内核日志，能记', run('check', { CMCP_US_RUNNING: 'openclash' }).j?.dns === true);
ok('[检查] Nikki：读内核日志，能记', run('check', { CMCP_US_RUNNING: 'nikki' }).j?.dns === true);
ok('[检查] SmartDNS 占着 53：照旧写原因', run('check', { CMCP_US_PORT53: 'smartdns' }).j?.why === 'smartdns 占用 53 端口 dnsmasq 无法记录查询');
ok('[检查] AdGuard Home 占着 53、找不到它的配置：写原因', run('check', { CMCP_US_PORT53: 'AdGuardHome' }).j?.why === 'AdGuard Home 占用 53 端口 dnsmasq 无法记录查询');
reset('dhcp.@dnsmasq[0].port=5353\n');
ok('[检查] dnsmasq 不在 53 端口：写原因', run('check').j?.why === 'dnsmasq 未使用 53 端口（端口 5353）');
reset(''); fs.writeFileSync(T + '/conf2', 'log-facility=/dev/null\n');
ok('[检查] 别的配置文件里写了不记、放不了副本：写原因', /conf2 里写了不记 DNS 查询/.test(run('check', { CMCP_US_CONFS: T + '/conf2' }).j?.why || ''));

/* ---------- 2. 打开：普通路由器 ---------- */
reset('');
let r = run('on');
ok('[打开] 成功、能记 DNS', r.j?.ok === true && r.j?.dns === true, r.stdout + r.stderr);
ok('[打开] 改了 logqueries=1、logfacility=内存盘文件，提交，重启一次 dnsmasq', /set dhcp\.@dnsmasq\[0\]\.logfacility=.*cmcp_dns\.log/.test(ucilog()) && /set dhcp\.@dnsmasq\[0\]\.logqueries=1/.test(ucilog()) && /commit dhcp/.test(ucilog()) && rsn() === 1, ucilog());
ok('[打开] 记下原来的设置（都没设）', st().on === true && st().orig.logqueries === '' && st().orig.logfacility === '' && st().own === true);
r = run('on');
ok('[打开] 已经开着再点：不再重启 dnsmasq', r.j?.ok === true && rsn() === 1);

/* ---------- 3. 每分钟统计 ---------- */
fs.writeFileSync(T + '/leases', '1999999999 aa:bb:cc:dd:ee:01 192.168.1.23 iPhone *\n1999999999 aa:bb:cc:dd:ee:02 192.168.1.24 * *\n');
fs.writeFileSync(T + '/neigh', '192.168.1.23 dev br-lan lladdr aa:bb:cc:dd:ee:01 REACHABLE\nfd00::23 dev br-lan lladdr aa:bb:cc:dd:ee:01 REACHABLE\n192.168.1.24 dev br-lan lladdr aa:bb:cc:dd:ee:02 STALE\n');
const DL = T + '/tmp/cmcp_dns.log';
fs.writeFileSync(DL, [
	'Nov 30 19:05:01 dnsmasq[1]: query[A] www.douyin.com from 192.168.1.23',
	'Nov 30 19:05:01 dnsmasq[1]: forwarded www.douyin.com to 127.0.0.1#7874',
	'Nov 30 19:05:01 dnsmasq[1]: reply www.douyin.com is <CNAME>',
	'Nov 30 19:05:01 dnsmasq[1]: reply www.douyin.com.w.cdngslb.com is 1.1.1.10',
	'Nov 30 19:05:01 dnsmasq[1]: reply www.douyin.com.w.cdngslb.com is 1.1.1.11',
	'Nov 30 19:05:02 dnsmasq[1]: query[AAAA] WWW.DOUYIN.COM. from fd00::23',
	'Nov 30 19:05:02 dnsmasq[1]: query[A] claude.ai from 192.168.1.23',
	'Nov 30 19:05:02 dnsmasq[1]: reply claude.ai is 198.18.0.5',
	'Nov 30 19:05:03 dnsmasq[1]: query[A] iphone.lan from 192.168.1.23',
	'Nov 30 19:05:03 dnsmasq[1]: query[A] nas from 192.168.1.23',
	'Nov 30 19:05:03 dnsmasq[1]: query[PTR] 1.1.168.192.in-addr.arpa from 192.168.1.23',
	'Nov 30 19:05:04 dnsmasq[1]: query[A] www.baidu.com from 127.0.0.1',
	'Nov 30 19:05:04 dnsmasq[1]: query[A] www.bilibili.com from 192.168.1.99',
	'Nov 30 19:05:05 dnsmasq[1]: query[A] weibo.com from 192.168.1.24',
	'',
].join('\n'));
const ct = (b1, b2, b3, b4, b5) => [
	`ipv4     2 tcp      6 7440 ESTABLISHED src=192.168.1.23 dst=1.1.1.10 sport=50001 dport=443 packets=10 bytes=${b1} src=1.1.1.10 dst=192.168.5.2 sport=443 dport=50001 packets=12 bytes=${b2} [ASSURED] mark=0 zone=0 use=2`,
	`ipv4     2 tcp      6 7440 ESTABLISHED src=192.168.1.23 dst=198.18.0.5 sport=50002 dport=443 packets=10 bytes=${b3} src=198.18.0.5 dst=192.168.1.23 sport=443 dport=50002 packets=12 bytes=100 [ASSURED] mark=0 zone=0 use=2`,
	`ipv4     2 tcp      6 7440 ESTABLISHED src=192.168.1.23 dst=8.8.4.4 sport=50003 dport=443 packets=10 bytes=${b4} src=8.8.4.4 dst=192.168.5.2 sport=443 dport=50003 packets=12 bytes=0 [ASSURED] mark=0 zone=0 use=2`,
	`ipv4     2 udp      17 30 src=192.168.1.23 dst=192.168.1.1 sport=5353 dport=53 packets=1 bytes=${b5} src=192.168.1.1 dst=192.168.1.23 sport=53 dport=5353 packets=1 bytes=90 mark=0 zone=0 use=2`,
	`ipv4     2 tcp      6 7440 ESTABLISHED src=192.168.1.23 dst=192.168.1.50 sport=50005 dport=445 packets=10 bytes=999999 src=192.168.1.50 dst=192.168.1.23 sport=445 dport=50005 packets=12 bytes=0 [ASSURED] mark=0 zone=0 use=2`,
	`ipv6     10 tcp      6 7440 ESTABLISHED src=fd00:0000:0000:0000:0000:0000:0000:0023 dst=2408:8000:0000:0000:0000:0000:0000:0001 sport=50006 dport=443 packets=1 bytes=3000 src=2408:8000:0000:0000:0000:0000:0000:0001 dst=fd00:0000:0000:0000:0000:0000:0000:0023 sport=443 dport=50006 packets=1 bytes=0 [ASSURED] mark=0 zone=0 use=2`,
].join('\n') + '\n';
fs.writeFileSync(T + '/ct', ct(5000, 20000, 3000, 2000, 60));
fs.writeFileSync(T + '/oaf', 'Host MAC SrcIP SrcPort DstIP DstPort Proto\nwww.xiaohongshu.com aa:bb:cc:dd:ee:01 fd00::23 50006 2408:8000::1 443 tcp\n');
fs.writeFileSync(T + '/traf.json', JSON.stringify({ today: { 'aa:bb:cc:dd:ee:01': [100, 200, 300, 400] } }));
r = run('');
let o = out(), d1 = o?.devs?.['aa:bb:cc:dd:ee:01'], d2 = o?.devs?.['aa:bb:cc:dd:ee:02'];
ok('[统计] 跑完没出错', r.status === 0 && o, r.stderr);
ok('[统计] 按 MAC 认设备：IPv4、IPv6 查的都算这台；不认识的地址、路由器自己查的不算', d1 && d2 && Object.keys(o.devs).length === 2 && !JSON.stringify(o).includes('bilibili') && !JSON.stringify(o).includes('baidu'));
ok('[统计] 网址小写、去掉末尾的点，查了几次（IPv4 + IPv6 两次）', d1.d['www.douyin.com'] && d1.d['www.douyin.com'][0] === 2, JSON.stringify(d1.d['www.douyin.com']));
ok('[统计] 家里设备名、.lan、反查不算', !d1.d['iphone.lan'] && !d1.d['nas'] && !Object.keys(d1.d).some((k) => k.includes('arpa')));
ok('[统计] CNAME 链上的地址算给最开始问的网址', o.ipd['1.1.1.10'] === 'www.douyin.com' && o.ipd['1.1.1.11'] === 'www.douyin.com');
ok('[统计] fake-ip（198.18）也对得上网址', o.ipd['198.18.0.5'] === 'claude.ai');
ok('[统计] 连接的字节（来回两个方向）算给网址', d1.d['www.douyin.com'][4] === 25000 && d1.d['claude.ai'][4] === 3100, JSON.stringify(d1.d));
ok('[统计] 用了几分钟：这一分钟算 1 分钟（查询 + 连接同一分钟只算一次）', d1.d['www.douyin.com'][3] === 1 && d1.d['claude.ai'][3] === 1);
ok('[统计] 对不上网址的地址单独记（面板按地址段认 App）', d1.x['8.8.4.4'] && d1.x['8.8.4.4'][4] === 2000);
ok('[统计] 应用过滤给的网址补上（IPv6 连接）', d1.d['www.xiaohongshu.com'] && d1.d['www.xiaohongshu.com'][4] === 3000 && !d1.x['2408:8000::1']);
ok('[统计] 家里局域网、DNS 本身的连接不算', !d1.x['192.168.1.50'] && !d1.x['192.168.1.1']);
ok('[统计] 设备在线分钟数', d1.act === 1 && d2.act === 1);
ok('[统计] 名字从 DHCP 记录来，没有名字的不写', d1.n === 'iPhone' && !d2.n);
ok('[统计] 读完清空自己的 DNS 记录文件', fs.readFileSync(DL, 'utf8') === '');
ok('[统计] 第一次看到流量统计的总数不算进某个小时（打开以前的）', !d1.h || !d1.h.some((x) => x > 0));
// 下一分钟
fs.writeFileSync(DL, 'Nov 30 19:06:01 dnsmasq[1]: query[A] www.douyin.com from 192.168.1.23\n');
fs.writeFileSync(T + '/ct', ct(5000, 20000, 3500, 2000, 60)); // 抖音那条没动静，Claude 那条只多了 500 字节
fs.writeFileSync(T + '/traf.json', JSON.stringify({ today: { 'aa:bb:cc:dd:ee:01': [100, 200, 300, 5400] } }));
run('', { CMCP_US_NOW: '2026-11-30 19 06' });
o = out(); d1 = o.devs['aa:bb:cc:dd:ee:01'];
ok('[统计] 第二分钟：又查了一次抖音 → 3 次、2 分钟', d1.d['www.douyin.com'][0] === 3 && d1.d['www.douyin.com'][3] === 2, JSON.stringify(d1.d['www.douyin.com']));
ok('[统计] 长连接这一分钟只多了不到 1 KB：不算用了一分钟、字节照样不加', d1.d['claude.ai'][3] === 1 && d1.d['claude.ai'][4] === 3100);
ok('[统计] 第一次、最后一次是一天里第几分钟', d1.d['www.douyin.com'][1] === 19 * 60 + 5 && d1.d['www.douyin.com'][2] === 19 * 60 + 6);
ok('[统计] 每小时流量：总数多了 5000 → 19 点 +5000', d1.h.length === 24 && d1.h[19] === 5000 && d1.b === 5000, JSON.stringify(d1.h));
// 再下一分钟：Claude 多了 4 KB
fs.writeFileSync(DL, '');
fs.writeFileSync(T + '/ct', ct(5000, 20000, 7600, 2000, 60));
run('', { CMCP_US_NOW: '2026-11-30 20 01' });
o = out(); d1 = o.devs['aa:bb:cc:dd:ee:01'];
ok('[统计] 长连接传了 4 KB：算一分钟、加上字节', d1.d['claude.ai'][3] === 2 && d1.d['claude.ai'][4] === 3100 + 4100);
// 连接断了又重新连（字节数变小）
fs.writeFileSync(T + '/ct', ct(5000, 20000, 2000, 2000, 60));
run('', { CMCP_US_NOW: '2026-11-30 20 02' });
o = out(); d1 = o.devs['aa:bb:cc:dd:ee:01'];
ok('[统计] 同一个连接字节变小（重新建的）：按新的算', d1.d['claude.ai'][4] === 7200 + 2100, d1.d['claude.ai'][4]);
// 跨天：重新算
fs.writeFileSync(DL, 'Dec 1 00:01:01 dnsmasq[1]: query[A] www.qq.com from 192.168.1.23\n');
run('', { CMCP_US_NOW: '2026-12-01 00 01' });
o = out(); d1 = o.devs['aa:bb:cc:dd:ee:01'];
ok('[统计] 跨天只留今天', o.day === '2026-12-01' && !d1.d['www.douyin.com'] && d1.d['www.qq.com']);

/* ---------- 4. 关掉 ---------- */
fs.writeFileSync(RS, '');
r = run('off');
ok('[关掉] 放回原来的设置（原来没设就删掉）、重启一次 dnsmasq', r.j?.ok === true && /delete dhcp\.@dnsmasq\[0\]\.logqueries/.test(ucilog()) && /delete dhcp\.@dnsmasq\[0\]\.logfacility/.test(ucilog()) && rsn() === 1, ucilog());
ok('[关掉] 删掉今天的记录和 DNS 记录文件', !out() && !fs.existsSync(DL) && st().on === false);
r = run('');
ok('[关掉] 关着时每分钟什么都不做', !out());

/* ---------- 5. 原来就记 DNS 到自己的文件：只读它、不改、不清空 ---------- */
reset('dhcp.@dnsmasq[0].logqueries=1\ndhcp.@dnsmasq[0].logfacility=' + T + '/my.log\n');
fs.writeFileSync(T + '/my.log', 'old line\nNov 30 19:05:01 dnsmasq[1]: query[A] old.example.com from 192.168.1.23\n');
r = run('on');
ok('[自己的日志文件] 打开不改 dnsmasq、不重启', r.j?.dns === true && !/set /.test(ucilog()) && rsn() === 0 && st().dlog === T + '/my.log' && !st().own, ucilog());
fs.appendFileSync(T + '/my.log', 'Nov 30 19:05:02 dnsmasq[1]: query[A] new.example.com from 192.168.1.23\n');
run('');
o = out();
ok('[自己的日志文件] 只读、不清空（第一次从头读）', o.devs['aa:bb:cc:dd:ee:01'].d['new.example.com'] && fs.readFileSync(T + '/my.log', 'utf8').includes('old line'));
fs.appendFileSync(T + '/my.log', 'Nov 30 19:06:02 dnsmasq[1]: query[A] new.example.com from 192.168.1.23\n');
run('', { CMCP_US_NOW: '2026-11-30 19 06' });
ok('[自己的日志文件] 下一分钟只读新写的', out().devs['aa:bb:cc:dd:ee:01'].d['new.example.com'][0] === 2);
r = run('off');
ok('[自己的日志文件] 关掉也不改它的设置', !/set |delete /.test(ucilog()) && rsn() === 0 && fs.existsSync(T + '/my.log'));

/* ---------- 6. Kwrt：/etc/dnsmasq.conf 写了 log-facility=/dev/null → 放副本 ---------- */
reset('');
fs.writeFileSync(T + '/sysupgrade.conf', '## This file contains files and directories that should\n/etc/claude-mcp/\n');
fs.writeFileSync(MAINC, 'domain-needed\nlog-facility=/dev/null\nbogus-priv\n');
r = run('on', { CMCP_US_CONFS: '' });
const OV = ETCD + '/dnsmasq.cfg01411c.conf';
ok('[Kwrt] 放一份去掉那一行的副本，原文件不改，重启一次', r.j?.dns === true && fs.existsSync(OV) && /^# log-facility=\/dev\/null$/m.test(fs.readFileSync(OV, 'utf8')) && fs.readFileSync(MAINC, 'utf8').includes('\nlog-facility=/dev/null\n') && rsn() === 1, r.stdout);
ok('[Kwrt] 副本开头写明是上网统计放的', fs.readFileSync(OV, 'utf8').startsWith('# cmcp-usage 上网统计用的'));
// 原文件改了：下一分钟重抄、重启
fs.writeFileSync(RS, '');
const t0 = fs.statSync(MAINC).mtimeMs; fs.writeFileSync(MAINC, 'domain-needed\nlog-facility=/dev/null\nbogus-priv\nserver=114.114.114.114\n'); fs.utimesSync(MAINC, new Date(), new Date(t0 + 5000));
run('');
ok('[Kwrt] 原文件改了：副本重抄、重启 dnsmasq', fs.readFileSync(OV, 'utf8').includes('server=114.114.114.114') && rsn() === 1);
fs.writeFileSync(RS, '');
run('', { CMCP_US_NOW: '2026-11-30 19 06' });
ok('[Kwrt] 没改就不再重启', rsn() === 0);
const SU = () => (fs.existsSync(T + '/sysupgrade.conf') ? fs.readFileSync(T + '/sysupgrade.conf', 'utf8') : '');
ok('[Kwrt] 副本加进升级系统保留的名单（刷机保留设置后 dnsmasq 照样起得来）', SU().split('\n').includes(OV), SU());
// 副本没了（刷机没保留、被删）：下一分钟重抄、重启
fs.rmSync(OV); fs.writeFileSync(RS, '');
run('', { CMCP_US_NOW: '2026-11-30 19 07' });
ok('[Kwrt] 副本没了：马上重抄一份、重启 dnsmasq', fs.existsSync(OV) && /^# log-facility=\/dev\/null$/m.test(fs.readFileSync(OV, 'utf8')) && rsn() === 1);
r = run('off');
ok('[Kwrt] 关掉删副本', !fs.existsSync(OV) && fs.existsSync(MAINC));
ok('[Kwrt] 关掉从保留名单里拿掉，别的行不动', !SU().split('\n').includes(OV) && SU().includes('/etc/claude-mcp/'), SU());
fs.rmSync(MAINC);

/* ---------- 7. 打开后 dnsmasq 起不来：马上放回 ---------- */
reset(''); fs.writeFileSync(OKF, '');
r = run('on');
ok('[起不来] 报错、放回原样、状态是关着', r.j?.ok === false && /启动失败/.test(r.j?.error || '') && /delete dhcp\.@dnsmasq\[0\]\.logfacility/.test(ucilog()) && st().on === false, r.stdout);

// 本来就看不到 DNS（dnsmasq 挪到 5353、53 端口没人听，查不通）：放回以后照样打开，只是不记网站
reset('dhcp.@dnsmasq[0].port=5353\n'); fs.writeFileSync(OKF, '');
r = run('on');
ok('[起不来但本来就看不到] 放回原样、照样打开、写原因', r.j?.ok === true && r.j?.dns === false && /5353/.test(r.j?.why || '') && /delete dhcp\.@dnsmasq\[0\]\.logfacility/.test(ucilog()) && st().on === true && st().lg === false, r.stdout);
run('', { CMCP_US_NOW: '2026-11-30 19 10' });
ok('[起不来但本来就看不到] 5 分钟查一次不动它', st().lg === false && st().dns === false && rsn() === 2);
run('off');

/* ---------- 7b. 内存少的路由器：一次只读一部分连接（全面检查 12/01） ---------- */
{
	reset(''); run('on');
	const many = []; for (let i = 0; i < 2600; i++) many.push(`ipv4     2 tcp      6 7440 ESTABLISHED src=192.168.1.23 dst=8.${Math.floor(i / 250)}.${i % 250}.9 sport=${10000 + i} dport=443 packets=1 bytes=100 src=8.0.0.9 dst=192.168.5.2 sport=443 dport=${10000 + i} packets=1 bytes=0 [ASSURED] mark=0 zone=0 use=2`);
	fs.writeFileSync(T + '/ct', many.join('\n') + '\n');
	fs.writeFileSync(T + '/meminfo', 'MemTotal: 60000 kB\nMemAvailable: 12000 kB\n');
	run('', { CMCP_US_MEMINFO: T + '/meminfo', CMCP_US_NOW: '2026-11-30 19 06' });
	let n = Object.keys(JSON.parse(fs.readFileSync(T + '/tmp/cmcp_usage_ct.json', 'utf8'))).length;
	ok('[内存少] 可用 12 MB：最多读 2000 条连接', n === 2000, n);
	fs.writeFileSync(T + '/meminfo', 'MemTotal: 250000 kB\nMemAvailable: 120000 kB\n');
	run('', { CMCP_US_MEMINFO: T + '/meminfo', CMCP_US_NOW: '2026-11-30 19 07' });
	n = Object.keys(JSON.parse(fs.readFileSync(T + '/tmp/cmcp_usage_ct.json', 'utf8'))).length;
	ok('[内存够] 可用 117 MB：2600 条都读', n === 2600, n);
	run('off');
}

/* ---------- 8. 识别软件正在进行：不让开、关 ---------- */
reset('');
fs.writeFileSync(T + '/spl.json', JSON.stringify({ run: true, until: Math.floor(Date.now() / 1000) + 100 }));
r = run('on');
ok('[识别软件] 正在识别时不让打开', r.j?.ok === false && /识别软件正在进行/.test(r.j?.error || '') && !/set /.test(ucilog()));
fs.rmSync(T + '/spl.json');

/* ---------- 9. 看不到 DNS 的（SmartDNS 占着 53）：打开照样设好记录（用户 11/30 20:28 选「自动跟上」），写原因；每 5 分钟跟着代理插件变 ---------- */
reset('');
r = run('on', { CMCP_US_PORT53: 'smartdns' });
ok('[看不到 DNS] 打开成功、写原因', r.j?.ok === true && r.j?.dns === false && /smartdns/.test(r.j?.why || ''), r.stdout);
ok('[看不到 DNS] 照样把记录设好、只在这时重启一次 dnsmasq', /set dhcp\.@dnsmasq\[0\]\.logqueries=1/.test(ucilog()) && rsn() === 1 && st().lg === true && st().dns === false);
fs.writeFileSync(T + '/ct', ct(5000, 20000, 3000, 2000, 60));
fs.writeFileSync(T + '/oaf', '');
fs.writeFileSync(DL, 'Nov 30 19:06:01 dnsmasq[1]: query[A] www.zhihu.com from 192.168.1.23\n');
run('', { CMCP_US_PORT53: 'smartdns', CMCP_US_NOW: '2026-11-30 19 06' });
o = out();
ok('[看不到 DNS] 连接照样算（地址）、记录里带原因', o.dns === false && /smartdns/.test(o.why) && o.devs['aa:bb:cc:dd:ee:01'].x['8.8.4.4']);
ok('[看不到 DNS] 拦不全时漏过来的查询也记、读完清空', o.devs['aa:bb:cc:dd:ee:01'].d['www.zhihu.com'] && fs.readFileSync(DL, 'utf8') === '');
// SmartDNS 关了：不到 5 分钟的整数不查
const st0 = JSON.stringify(st());
run('', { CMCP_US_RUNNING: '', CMCP_US_NOW: '2026-11-30 19 07' });
ok('[跟上代理] 不是 5 的倍数分钟不查、不写 usage.json', JSON.stringify(st()) === st0 && out().dns === false);
run('', { CMCP_US_RUNNING: '', CMCP_US_NOW: '2026-11-30 19 10' });
ok('[跟上代理] SmartDNS 关了：5 分钟内接着记网站、原因去掉、不重启 dnsmasq', st().dns === true && st().why === null && out().dns === true && out().why === null && rsn() === 1);
// OpenClash 开了、用防火墙转发 DNS
fs.appendFileSync(DB, 'openclash.config.enable_redirect_dns=2\n');
run('', { CMCP_US_RUNNING: 'openclash', CMCP_US_NOW: '2026-11-30 19 15' });
ok('[跟上代理] OpenClash 开了防火墙转发 DNS：改读内核日志、不重启 dnsmasq、记录设置不动', st().dns === true && st().src === 'clash' && st().why === null && st().lg === true && rsn() === 1 && !/delete /.test(ucilog()));
fs.writeFileSync(DB, fs.readFileSync(DB, 'utf8').replace('enable_redirect_dns=2', 'enable_redirect_dns=1'));
run('', { CMCP_US_RUNNING: 'openclash', CMCP_US_NOW: '2026-11-30 19 20' });
ok('[跟上代理] OpenClash 换成 dnsmasq 转发：换回读 dnsmasq', st().dns === true && st().src === null && st().why === null);
r = run('off');
ok('[跟上代理] 关掉照样放回', r.j?.ok === true && /delete dhcp\.@dnsmasq\[0\]\.logqueries/.test(ucilog()) && rsn() === 2);
// 配置文件写死了不记（又放不了副本）：不设、不重启，每 5 分钟也不会变成能记
reset(''); fs.writeFileSync(T + '/conf2', 'log-facility=/dev/null\n');
r = run('on', { CMCP_US_CONFS: T + '/conf2' });
ok('[写死了不记] 打开成功、写原因、不改 dnsmasq', r.j?.ok === true && r.j?.dns === false && /conf2 里写了不记/.test(r.j?.why || '') && !/set /.test(ucilog()) && rsn() === 0 && st().lg === false);
run('', { CMCP_US_CONFS: T + '/conf2', CMCP_US_NOW: '2026-11-30 19 10' });
ok('[写死了不记] 5 分钟查一次也不会变成能记', st().dns === false && /conf2/.test(st().why || ''));
run('off', { CMCP_US_CONFS: T + '/conf2' });
// 老的 usage.json（这次以前打开的，没有 lg）：dns=true 当成设好了
reset('');
fs.writeFileSync(T + '/etc/usage.json', JSON.stringify({ on: true, at: 1, dns: true, why: null, dlog: DL, own: true, orig: { logqueries: '', logfacility: '' } }));
fs.writeFileSync(DL, 'Nov 30 19:05:01 dnsmasq[1]: query[A] www.qq.com from 192.168.1.23\n');
run('', { CMCP_US_PORT53: 'smartdns' });
ok('[老设置] 没有 lg 的照样读记录；被拦了改成写原因', out().devs['aa:bb:cc:dd:ee:01'].d['www.qq.com'] && st().lg === true && st().dns === false && /smartdns/.test(st().why || ''));
run('off');

/* ---------- 10. 第 38 项：Nikki、OpenClash 防火墙转发 DNS（读内核日志）。每行的样子照真的 mihomo 1.19.24 ---------- */
const CL = T + '/tmp/cmcp_usage_clash.log', P = (type, payload) => JSON.stringify({ type, payload }).replace(/>/g, '\\u003e');
const M1 = 'aa:bb:cc:dd:ee:01', M2 = 'aa:bb:cc:dd:ee:02';
const cx = (src, sp, dst, by, v6) => `ipv${v6 ? 6 : 4}     2 tcp      6 7440 ESTABLISHED src=${src} dst=${dst} sport=${sp} dport=443 packets=1 bytes=${by} src=${dst} dst=${src} sport=443 dport=${sp} packets=1 bytes=0 [ASSURED] mark=0 use=2`;
reset('dhcp.@dnsmasq[0].port=53\n'); fs.writeFileSync(T + '/oaf', ''); fs.writeFileSync(T + '/traf.json', '{}');
r = run('on', { CMCP_US_RUNNING: 'nikki' });
ok('[内核日志] 打开成功、能记、没有原因', r.j?.ok === true && r.j?.dns === true && r.j?.why == null && st().src === 'clash', r.stdout);
const NK = { CMCP_US_RUNNING: 'nikki' };
fs.writeFileSync(CL, [
	P('debug', '[DNS] resolve www.baidu.com A from udp://127.0.0.1:5300'),
	P('debug', '[DNS] www.baidu.com --> [110.242.68.3 110.242.68.4] A from udp://127.0.0.1:5300'),
	P('debug', '[DNS] cache hit v.qq.com --> [2408:8000::9] AAAA, expire at 2026-12-26 22:07:38'),
	P('info', '[TCP] 192.168.1.23:51001 --> www.google.com:443 match RuleSet(x) using 代理[香港 01]'),
	P('info', '[TCP] 192.168.1.23:51002(curl) --> www.google.com:443 match Match using DIRECT'),
	P('info', '[UDP] 192.168.1.24:51003 --> www.youtube.com:443 match Match using DIRECT'),
	P('info', '[TCP] [fd00::23]:51004 --> chatgpt.com:443 match Match using DIRECT'),
	P('info', '[TCP] 192.168.1.23:51005 --> 8.8.8.8:443 match Match using DIRECT'),
	P('info', '[UDP] 192.168.1.23:51006 --> dns.google:53 match Match using DIRECT'),
	P('info', '[TCP] 127.0.0.1:51007 --> api.example.com:443 match Match using DIRECT'),
	P('info', '[TCP] 192.168.1.23:51008 --> nas.lan:443 match Match using DIRECT'),
	P('debug', '[Rule] use default rules'), '{"type":"info","payl',
].join('\n'));
fs.writeFileSync(T + '/ct', [cx('192.168.1.23', 51001, '198.18.0.4', 5000), cx('192.168.1.23', 52000, '110.242.68.4', 7000), cx('fd00:0000:0000:0000:0000:0000:0000:0023', 52001, '2408:8000:0000:0000:0000:0000:0000:0009', 9000, 1), cx('192.168.1.23', 52002, '9.9.9.9', 3000)].join('\n') + '\n');
run('', { ...NK, CMCP_US_NOW: '2026-11-30 19 06' });
o = out(); d1 = o.devs[M1];
ok('[内核日志] 走代理的：哪台设备、几次、哪个网站', d1.d['www.google.com']?.[0] === 2 && o.devs[M2].d['www.youtube.com']?.[0] === 1 && d1.d['chatgpt.com']?.[0] === 1, JSON.stringify(d1.d));
ok('[内核日志] 走代理的流量按来源端口对上（目标是 fake-ip）', d1.d['www.google.com'][4] === 5000);
ok('[内核日志] 直连的用地址对上，IPv4 和 IPv6 都行', d1.d['www.baidu.com']?.[4] === 7000 && d1.d['v.qq.com']?.[4] === 9000, JSON.stringify(d1.d));
ok('[内核日志] 地址、DNS、本机、家里设备名不当网站，不认识的地址照旧记着', Object.keys(d1.d).sort().join() === 'chatgpt.com,v.qq.com,www.baidu.com,www.google.com' && !!d1.x['9.9.9.9'], JSON.stringify(Object.keys(d1.d)));
ok('[内核日志] 读完清空', fs.readFileSync(CL, 'utf8') === '');
fs.writeFileSync(T + '/ct', cx('192.168.1.23', 51001, '198.18.0.4', 95000) + '\n');
run('', { ...NK, CMCP_US_NOW: '2026-11-30 19 07' }); o = out(); d1 = o.devs[M1];
ok('[内核日志] 连着的那条后面几分钟还认得是哪个网站', d1.d['www.google.com'][4] === 95000 && d1.d['www.google.com'][3] === 2, JSON.stringify(d1.d['www.google.com']));
fs.writeFileSync(T + '/ct', ''); run('', { ...NK, CMCP_US_NOW: '2026-11-30 19 08' }); ok('[内核日志] 断了的不再记着', Object.keys(out().cl).length === 0);
// 内核连不上：连着 3 次才写出来，接上就去掉
for (const [m, w] of [[11, null], [12, null], [13, '无法读取 Nikki 的连接日志 稍后自动重试']]) { run('', { ...NK, CMCP_US_NOCURL: '', CMCP_US_CTL: 'Nikki 1 x', CMCP_US_NOW: '2026-11-30 19 ' + m }); await new Promise((k) => setTimeout(k, 400)); /* 等 curl 自己退出，真的是隔 1 分钟 */ ok('[内核日志] 连不上第 ' + (m - 10) + ' 次', (out().why ?? null) === w, out().why); }
run('', { ...NK, CMCP_US_NOW: '2026-11-30 19 14' }); ok('[内核日志] 接上了原因去掉', out().why == null && out().dns === true);
fs.writeFileSync(T + '/mem', 'MemAvailable: 30000 kB\n'); for (const m of [16, 17, 18]) run('', { ...NK, CMCP_US_NOCURL: '', CMCP_US_MEMINFO: T + '/mem', CMCP_US_NOW: '2026-11-30 19 ' + m });
ok('[内核日志] 内存不到 40 MB 不开 curl', !fs.existsSync(T + '/tmp/cmcp_usage_clash.pid') || !/curl/.test((() => { try { return fs.readFileSync('/proc/' + fs.readFileSync(T + '/tmp/cmcp_usage_clash.pid', 'utf8').trim() + '/cmdline', 'utf8'); } catch (e) { return ''; } })()));
run('off', NK); ok('[内核日志] 关掉以后文件都删了', !['clash.log', 'clash.pid', 'clash.cfg', '.json', '_ct.json'].some((x) => fs.existsSync(T + '/tmp/cmcp_usage' + (x[0] === '.' || x[0] === '_' ? x : '_' + x))));

/* ---------- 11. 第 38 项：AdGuard Home（读它的查询日志）。文件的样子照真的 AdGuard Home 0.107.69 ---------- */
const AY = (x = '') => `http:\n  address: 0.0.0.0:3000\nusers:\n  - name: admin\n    password: $2y$10$abc\ndns:\n  bind_hosts:\n    - 0.0.0.0\n  port: 53\n  anonymize_client_ip: false\n${x || 'querylog:\n  dir_path: ""\n  ignored: []\n  interval: 24h\n  size_memory: 1000\n  enabled: true\n  file_enabled: true\n'}statistics:\n  enabled: false\n`;
const ANS = (h, ip) => { const q = Buffer.concat([...h.split('.').map((x) => Buffer.concat([Buffer.from([x.length]), Buffer.from(x)])), Buffer.from([0])]), v6 = ip.length === 16; return Buffer.concat([Buffer.from([1, 2, 0x81, 0x80, 0, 1, 0, 1, 0, 0, 0, 0]), q, Buffer.from([0, v6 ? 28 : 1, 0, 1, 0xc0, 12, 0, v6 ? 28 : 1, 0, 1, 0, 0, 0, 60, 0, ip.length]), Buffer.from(ip)]).toString('base64'); };
const QL = (t, ip, h, a, qt = 'A') => JSON.stringify({ T: t, QH: h, QT: qt, QC: 'IN', CP: '', Upstream: '1.1.1.1:53', Answer: a ? ANS(h, a) : '', IP: ip, Result: {}, Elapsed: 5 });
const AG = { CMCP_US_PORT53: 'AdGuardHome', CMCP_US_RUNNING: 'agh' }, QF = T + '/aghw/data/querylog.json';
fs.mkdirSync(T + '/aghw/data', { recursive: true });
for (const [n, y, w] of [['关着日志', AY().replace(/(size_memory: 1000\n  enabled: )true/, '$1false'), 'AdGuard Home 的查询日志已关闭'], ['只留内存', AY().replace('file_enabled: true', 'file_enabled: false'), 'AdGuard Home 的查询日志已关闭'], ['匿名', AY().replace('client_ip: false', 'client_ip: true'), 'AdGuard Home 已开启匿名客户端 IP 无法识别设备'], ['老版本关着', AY('  querylog_enabled: false\n'), 'AdGuard Home 的查询日志已关闭']]) { reset(''); fs.writeFileSync(T + '/agh.yaml', y); const c = run('check', AG).j; ok('[AdGuard] ' + n + '：写原因', c?.dns === false && c?.why === w, JSON.stringify(c)); }
fs.writeFileSync(T + '/agh.yaml', AY().replace('size_memory: 1000', 'size_memory: 200'));
ok('[AdGuard] 能记，写多久更新一次', run('check', AG).j?.dns === true && run('check', AG).j?.note === '网站记录来自 AdGuard Home\n每 200 次查询更新一次');
reset('AdGuardHome.AdGuardHome.redirect=redirect\n'); ok('[AdGuard] 「重定向」接走的（53 端口上还是 dnsmasq）也认得', /AdGuard Home/.test(run('check', { CMCP_US_RUNNING: 'agh' }).j?.note || '') && run('check', {}).j?.note == null);
fs.writeFileSync(T + '/agh.yaml', AY()); reset('dhcp.@dnsmasq[0].port=5353\n');
fs.writeFileSync(QF, QL('2026-11-30T18:59:00.1+08:00', '192.168.1.23', 'before.example.com', [1, 1, 1, 1]) + '\n');
r = run('on', AG); ok('[AdGuard] 打开成功', r.j?.ok === true && r.j?.dns === true && st().src === 'agh' && st().path === QF, r.stdout);
{ const u = st(); u.at = Date.parse('2026-11-30T19:00:00+08:00') / 1000; fs.writeFileSync(T + '/etc/usage.json', JSON.stringify(u)); }
fs.writeFileSync(T + '/ct', cx('192.168.1.23', 53000, '20.20.20.20', 6000) + '\n' + cx('192.168.1.23', 53001, '30.30.30.30', 2000) + '\n');
run('', { ...AG, CMCP_US_NOW: '2026-11-30 19 06' }); d1 = out().devs[M1];
ok('[AdGuard] 日志还没写出来：先记地址；打开以前的不算', !!d1.x['20.20.20.20'] && !d1.d['before.example.com'], JSON.stringify(d1));
fs.appendFileSync(QF, [QL('2026-11-30T19:05:59.1+08:00', '192.168.1.23', 'www.bilibili.com', [20, 20, 20, 20]), QL('2026-11-30T11:06:30.2Z', '192.168.1.23', 'www.bilibili.com', [20, 20, 20, 20]), QL('2026-11-30T19:06:31.2+08:00', 'fd00::23', 'v6.example.com', [0x24, 8, 0x80, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 9], 'AAAA'), QL('2026-11-30T19:07:00+08:00', '192.168.1.24', 'Www.Zhihu.Com', null, 'HTTPS'), QL('2026-11-30T19:07:01+08:00', '127.0.0.1', 'router.example.com', [5, 5, 5, 5]), QL('2026-11-30T19:07:01+08:00', '192.168.1.23', '1.1.168.192.in-addr.arpa', null, 'PTR'), QL('2026-11-29T19:07:01+08:00', '192.168.1.23', 'yesterday.example.com', [6, 6, 6, 6]), '{"T":"2026-11-30T19:08:00+08:00","QH":"half.exam'].join('\n'));
fs.writeFileSync(T + '/ct', cx('192.168.1.23', 53000, '20.20.20.20', 16000) + '\n');
run('', { ...AG, CMCP_US_NOW: '2026-11-30 20 30' }); o = out(); d1 = o.devs[M1];
ok('[AdGuard] 写出来以后：网站、次数、几点都对（带时区和 Z 的都认）', d1.d['www.bilibili.com']?.[0] === 2 && d1.d['www.bilibili.com'][1] === 1145 && d1.d['www.bilibili.com'][2] === 1230, JSON.stringify(d1.d));
ok('[AdGuard] 前面没认出来的地址并过来了，流量不丢', !d1.x['20.20.20.20'] && d1.d['www.bilibili.com'][4] === 16000 && !!d1.x['30.30.30.30'], JSON.stringify(d1));
ok('[AdGuard] IPv6 设备、大写网址认得；本机、反查、昨天的、半行不算', !!d1.d['v6.example.com'] && o.devs[M2].d['www.zhihu.com']?.[0] === 1 && Object.keys(d1.d).length === 2, JSON.stringify([d1.d, o.devs[M2].d]));
ok('[AdGuard] IPv6 地址换成短写法', o.ipd['2408:8000::9'] === 'v6.example.com', JSON.stringify(o.ipd));
fs.appendFileSync(QF, 'ple.com","QT":"A","IP":"192.168.1.23","Answer":""}\n'); run('', { ...AG, CMCP_US_NOW: '2026-11-30 20 31' }); d1 = out().devs[M1];
ok('[AdGuard] 半行写完了接着读，读过的不重复算', d1.d['half.example.com']?.[0] === 1 && d1.d['www.bilibili.com'][0] === 2);
fs.writeFileSync(QF, QL('2026-11-30T20:31:30+08:00', '192.168.1.23', 'new.example.com', [7, 7, 7, 7]) + '\n'); run('', { ...AG, CMCP_US_NOW: '2026-11-30 20 32' }); ok('[AdGuard] 它换了新文件：从头读', out().devs[M1].d['new.example.com']?.[0] === 1);
ok('[AdGuard] 它的文件和配置没动过', fs.readFileSync(QF, 'utf8').split('\n').length === 2 && fs.readFileSync(T + '/agh.yaml', 'utf8') === AY());
// 后面还接着 OpenClash：走代理的马上就有
fs.writeFileSync(CL, P('info', '[TCP] 192.168.1.23:54000 --> x.com:443 match Match using DIRECT') + '\n'); run('', { ...AG, CMCP_US_RUNNING: 'agh openclash', CMCP_US_NOW: '2026-11-30 20 33' }); ok('[AdGuard] 后面接着 OpenClash 的，内核日志也读', out().devs[M1].d['x.com']?.[0] === 1);
run('off', AG);


/* ---------- 10. 打开到一半断电：下次看门狗放回 ---------- */
reset('dhcp.@dnsmasq[0].logfacility=/tmp/cmcp_dns.log\ndhcp.@dnsmasq[0].logqueries=1\n');
fs.writeFileSync(T + '/etc/usage.json', JSON.stringify({ on: false, pending: true, at: Math.floor(Date.now() / 1000) - 300, orig: { logqueries: '', logfacility: '' } }));
run('');
ok('[断电] 打开到一半：看门狗照记下的放回', /delete dhcp\.@dnsmasq\[0\]\.logfacility/.test(ucilog()) && st().on === false && !st().pending);
fs.writeFileSync(DB + '.log', '');
fs.writeFileSync(T + '/etc/usage.json', JSON.stringify({ on: false, pending: true, at: Math.floor(Date.now() / 1000) - 10, orig: { logqueries: '', logfacility: '' } }));
run('');
ok('[断电] 刚开始打开（1 分钟内）不动', ucilog() === '' && st().pending === true);

/* ---------- 11. 上限：一台设备最多 800 个网址 ---------- */
reset('');
run('on');
fs.writeFileSync(DL, Array.from({ length: 900 }, (_, i) => `Nov 30 19:05:01 dnsmasq[1]: query[A] s${i}.example.com from 192.168.1.23`).join('\n') + '\n');
fs.writeFileSync(T + '/ct', '');
run('');
ok('[上限] 一台设备最多记 800 个网址', Object.keys(out().devs['aa:bb:cc:dd:ee:01'].d).length === 800);

fs.rmSync(T, { recursive: true, force: true }); fs.rmSync(ETCD, { recursive: true, force: true });
console.log(results.map((x) => (x[1] ? '✓ ' : '✗ ') + x[0] + (x[2] !== undefined && !x[1] ? '（' + String(x[2]).slice(0, 400) + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((x) => x[1]).length}/${results.length}`);
process.exit(results.every((x) => x[1]) ? 0 : 1);
