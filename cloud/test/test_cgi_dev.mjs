// 6.0 第 84、87 项：设备换图标（跟名字分开存）、删离线设备（相关设置一起删、一键清除时有设置的跳过）
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_dev.mjs（在 cloud 目录里运行）
// 会写 /tmp/dhcp.leases 和 /etc/claude-mcp/{pause,blacklist}.json（测试机上用，跑完还原）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpdev-'));
fs.writeFileSync(D + '/config.json', JSON.stringify({ token: 'tok' + 'q'.repeat(30) }));
const BAK = {}, F = ['/tmp/dhcp.leases', '/etc/claude-mcp/pause.json', '/etc/claude-mcp/blacklist.json'];
for (const f of F) BAK[f] = fs.existsSync(f) ? fs.readFileSync(f) : null;
fs.mkdirSync('/etc/claude-mcp', { recursive: true });
const T = Math.floor(Date.now() / 1000) + 3600;
// 三台只在 DHCP 记录里、ARP 里没有的设备（都算离线）
fs.writeFileSync('/tmp/dhcp.leases', [`${T} aa:00:00:00:00:01 10.77.0.11 iPhone *`, `${T} aa:00:00:00:00:02 10.77.0.12 kid-pad *`, `${T} aa:00:00:00:00:03 10.77.0.13 old-pc *`, `${T} aa:00:00:00:00:04 10.77.0.14 tv *`].join('\n') + '\n');
fs.writeFileSync('/etc/claude-mcp/pause.json', JSON.stringify({ 'aa:00:00:00:00:02': { name: 'kid-pad', sched: [{ from: '22:00', to: '07:00' }] } }));
fs.writeFileSync('/etc/claude-mcp/blacklist.json', '[]');
const cgi = (method, params, env = {}) => new Promise((z) => {
	const msg = { jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' }, body = JSON.stringify(msg);
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, ...env, CLAUDE_MCP_CONF: D + '/config.json', PATH_INFO: '/tok' + 'q'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_SBIN: '/nonexistent' } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});
const devs = async () => ((await cgi('devices')).result || {}).devices || [];
const by = (l, m) => l.find((d) => d.mac === m);
const DN = () => JSON.parse(fs.readFileSync(D + '/devnames.json', 'utf8'));
try {
	// 12/03 晚：OpenClash 自己发的连接（来源是路由器的 WAN 地址）不能算成一台设备
	const CONNS = D + '/conns.json';
	fs.writeFileSync(CONNS, JSON.stringify({ connections: [['10.77.0.11', 'DIRECT'], ['192.168.5.16', 'Proxy'], ['192.168.5.16', 'DIRECT'], ['10.77.0.99', 'Proxy']].map(([ip, ch], i) => ({ id: 'c' + i, upload: 100, download: 1000, chains: [ch], metadata: { sourceIP: ip } })) }));
	const sl = ((await cgi('devices', {}, { CMCP_DEV_CONNS: CONNS, CMCP_SELF_IPS: '192.168.5.16,10.77.0.1,fe80::1' })).result || {}).devices || [];
	ok('路由器自己的地址（WAN 口）不算设备', !sl.some((d) => d.ip === '192.168.5.16'), JSON.stringify(sl.map((d) => d.ip)));
	ok('只在连接里出现的家里设备（固定 IP）照样列出来、算在线', sl.some((d) => d.ip === '10.77.0.99' && d.online && d.stats?.conns === 1), JSON.stringify(sl.find((d) => d.ip === '10.77.0.99')));
	ok('DHCP 里的设备带上连接统计', sl.some((d) => d.ip === '10.77.0.11' && d.online && d.stats?.conns === 1));
	let l = await devs();
	ok('读到 4 台离线设备', ['01', '02', '03', '04'].every((x) => by(l, 'aa:00:00:00:00:' + x) && !by(l, 'aa:00:00:00:00:' + x).online), JSON.stringify(l).slice(0, 300));
	// ---- 第 84 项：图标 ----
	let r = await cgi('dev_rename', { mac: 'aa:00:00:00:00:01', icon: 'phone' });
	ok('只换图标', r.result && r.result.icon === 'phone' && r.result.name === null, JSON.stringify(r));
	l = await devs();
	ok('列表里带上自己自定义图标；只换图标不算改了名字', by(l, 'aa:00:00:00:00:01').icon === 'phone' && by(l, 'aa:00:00:00:00:01').renamed === false && by(l, 'aa:00:00:00:00:01').name === 'iPhone');
	await cgi('dev_rename', { mac: 'aa:00:00:00:00:01', name: '妈妈的手机' });
	l = await devs();
	ok('只改名字时图标还在', by(l, 'aa:00:00:00:00:01').icon === 'phone' && by(l, 'aa:00:00:00:00:01').name === '妈妈的手机' && by(l, 'aa:00:00:00:00:01').renamed === true);
	r = await cgi('dev_rename', { mac: 'aa:00:00:00:00:01', icon: 'rocket' });
	ok('不认识的图标不让存', !!r.error && DN()['aa:00:00:00:00:01'].icon === 'phone', JSON.stringify(r));
	// 11/29（-3）：ucode 的正则 ^ $ 认每一行，以前「随便什么\n合格的 MAC」也能过检查；现在要整串对上（re_all）
	r = await cgi('dev_rename', { mac: 'x y\naa:00:00:00:00:02', name: '换行' });
	ok('MAC 前面带一行别的：不让存（整串要对上）', !!r.error && !(DN()['aa:00:00:00:00:02']?.name) && !Object.keys(DN()).some((k) => k.includes('\n')), JSON.stringify(r));
	r = await cgi('dev_rename', { mac: 'aa:00:00:00:00:02\nzz', name: '换行' });
	ok('MAC 后面带一行别的：不让存', !!r.error && !Object.keys(DN()).some((k) => k.includes('\n')), JSON.stringify(r));
	await cgi('dev_rename', { mac: 'aa:00:00:00:00:01', name: '' });
	ok('名字改回原名，图标照样留着', DN()['aa:00:00:00:00:01'].icon === 'phone' && !('name' in DN()['aa:00:00:00:00:01']));
	await cgi('dev_rename', { mac: 'aa:00:00:00:00:01', icon: '' });
	ok('图标也改为自动认，记录整条删掉', !('aa:00:00:00:00:01' in DN()));
	await cgi('dev_rename', { mac: 'aa:00:00:00:00:01' });
	ok('老面板只传 mac（没有 name）：当作改回原名，不出错', !('aa:00:00:00:00:01' in DN()));
	// 用照片当图标
	const IMG = 'data:image/webp;base64,' + 'A'.repeat(4000);
	r = await cgi('dev_rename', { mac: 'aa:00:00:00:00:03', img: IMG });
	ok('传照片：存成单独的文件，列表里只带版本号', r.result && r.result.img > 0 && fs.existsSync(D + '/devimg/aa0000000003.txt') && by(await devs(), 'aa:00:00:00:00:03').img === r.result.img, JSON.stringify(r).slice(0, 200));
	r = await cgi('dev_imgs', { macs: ['aa:00:00:00:00:03', 'aa:00:00:00:00:01', 'bad'] });
	ok('按 MAC 取照片，没照片的不返回', r.result && r.result.imgs['aa:00:00:00:00:03'] === IMG && Object.keys(r.result.imgs).length === 1);
	r = await cgi('dev_rename', { mac: 'aa:00:00:00:00:03', img: 'data:text/html;base64,PHNjcmlwdD4=' });
	ok('不是图片的不让存', !!r.error && fs.readFileSync(D + '/devimg/aa0000000003.txt', 'utf8') === IMG);
	r = await cgi('dev_rename', { mac: 'aa:00:00:00:00:03', img: 'data:image/jpeg;base64,' + 'A'.repeat(50000) });
	ok('太大的照片不让存', !!r.error);
	await cgi('dev_rename', { mac: 'aa:00:00:00:00:03', icon: 'pc' });
	ok('改选内置图标：照片删掉', !fs.existsSync(D + '/devimg/aa0000000003.txt') && DN()['aa:00:00:00:00:03'].icon === 'pc' && !DN()['aa:00:00:00:00:03'].img);
	await cgi('dev_rename', { mac: 'aa:00:00:00:00:03', icon: '' });
	await cgi('dev_rename', { mac: 'aa:00:00:00:00:03', img: IMG });
	// ---- 第 87 项：删离线设备 ----
	await cgi('dev_rename', { mac: 'aa:00:00:00:00:04', name: '客厅电视' });
	r = await cgi('dev_forget', { items: ['01', '02', '03', '04'].map((x) => ({ mac: 'aa:00:00:00:00:' + x })), only_plain: true });
	ok('一键清除：没设置的删掉，有暂停 / 定时断网、改过名字、设了照片的跳过', r.result && r.result.n === 1 && r.result.skip.set === 3, JSON.stringify(r));
	l = await devs();
	ok('删掉的设备不在列表里了', !by(l, 'aa:00:00:00:00:01') && by(l, 'aa:00:00:00:00:03') && by(l, 'aa:00:00:00:00:02') && by(l, 'aa:00:00:00:00:04'), l.map((d) => d.mac).join());
	ok('定时断网的设置没被动', !!JSON.parse(fs.readFileSync('/etc/claude-mcp/pause.json', 'utf8'))['aa:00:00:00:00:02']);
	r = await cgi('dev_forget', { items: [{ mac: 'aa:00:00:00:00:02' }, { mac: 'aa:00:00:00:00:03' }, { mac: 'aa:00:00:00:00:04' }] });
	ok('单独删：有设置的也删', r.result && r.result.n === 3, JSON.stringify(r));
	ok('它的照片一起删了', !fs.existsSync(D + '/devimg/aa0000000003.txt'));
	ok('它的定时断网一起删了', !JSON.parse(fs.readFileSync('/etc/claude-mcp/pause.json', 'utf8'))['aa:00:00:00:00:02']);
	ok('它改的名字一起删了', !('aa:00:00:00:00:04' in DN()));
	{ const x = await devs(); ok('列表里这 4 台都没了', !x.some((d) => /^aa:00:00:00:00:0/.test(d.mac || '')), JSON.stringify(x)); }
	r = await cgi('dev_forget', { items: [{ mac: 'aa:00:00:00:00:09' }] });
	ok('列表里没有的设备：不算删，不出错', r.result && r.result.n === 0, JSON.stringify(r));
	r = await cgi('dev_forget', { items: [] });
	ok('没传设备：报错', !!r.error);
	// 30 天前删的记录自动清掉
	const H = JSON.parse(fs.readFileSync(D + '/devhide.json', 'utf8'));
	H['aa:00:00:00:00:03'] = Math.floor(Date.now() / 1000) - 31 * 86400; fs.writeFileSync(D + '/devhide.json', JSON.stringify(H));
	l = await devs();
	ok('删过 30 天以上的记录清掉，设备（DHCP 里还有的话）重新出现', !!by(l, 'aa:00:00:00:00:03') && !('aa:00:00:00:00:03' in JSON.parse(fs.readFileSync(D + '/devhide.json', 'utf8'))));
	// 12/25 在不在线判断得更准：走了的手机邻居表里一直留着；连着 Wi-Fi 的一定在；连接统计里残留的不算
	const mc = (n) => 'aa:00:00:00:00:0' + n, NB = '/tmp/cmcp_nbping', nb0 = fs.existsSync(NB); fs.rmSync(NB, { force: true });
	fs.writeFileSync(D + '/arp', 'IP address HW type Flags HW address Mask Device\n' + [['11', 1, '0x0'], ['12', 2, '0x2'], ['13', 3, '0x2']].map(([i, n, f]) => `10.77.0.${i}     0x1         ${f}         ${mc(n)}     *        br-lan`).join('\n') + '\n');
	fs.writeFileSync(D + '/neigh', `10.77.0.11 dev br-lan  FAILED\n10.77.0.12 dev br-lan lladdr ${mc(2)} STALE\n10.77.0.13 dev br-lan lladdr ${mc(3)} STALE\n10.0.0.1 dev eth9 lladdr aa:00:00:00:00:99 STALE\n`);
	fs.mkdirSync(D + '/dbg/phy0/netdev:wlan0/stations/' + mc(3), { recursive: true }); fs.mkdirSync(D + '/dbg/phy0/netdev:wlan0/stations/' + mc(4), { recursive: true });
	fs.writeFileSync(D + '/conns.json', JSON.stringify({ connections: [{ id: '1', metadata: { sourceIP: '10.77.0.11' }, download: 5, upload: 5, chains: ['DIRECT'] }] }));
	fs.writeFileSync(D + '/fping', `#!/bin/sh\necho "$*" >> ${D}/ping.log\n`, { mode: 0o755 });
	fs.writeFileSync(D + '/devhide.json', '{}'); // 前面删过的又放回列表
	const E2 = { CMCP_ARP: D + '/arp', CMCP_NEIGH: D + '/neigh', CMCP_WIFI_DBG: D + '/dbg', CMCP_DEV_CONNS: D + '/conns.json', CMCP_SELF_IPS: '', CMCP_PING: D + '/fping' };
	l = ((await cgi('devices', {}, E2)).result || {}).devices || [];
	ok('走了的（问了不回）：连接统计里还有残留也算离线', by(l, mc(1))?.online === false, JSON.stringify(l));
	ok('连着 Wi-Fi、还没有 ARP 记录的：在线', by(l, mc(4))?.online === true && by(l, mc(4)).wifi === true, JSON.stringify(by(l, mc(4))));
	await new Promise((z) => setTimeout(z, 400));
	const pl = () => (fs.existsSync(D + '/ping.log') ? fs.readFileSync(D + '/ping.log', 'utf8').trim().split('\n') : []);
	ok('好久没动静又没连 Wi-Fi 的：先显示在线，后台 ping；连着 Wi-Fi 的不用 ping', by(l, mc(2))?.online === true && pl().includes('-c 1 -W 1 10.77.0.12') && !pl().some((x) => /10\.77\.0\.13/.test(x)), pl().join('|'));
	const n1 = pl().length; await cgi('devices', {}, E2); await cgi('home_stats', {}, E2); await new Promise((z) => setTimeout(z, 400)); ok('20 秒内不重复 ping', pl().length === n1, pl().join('|'));
	fs.rmSync(NB, { force: true }); if (nb0) fs.writeFileSync(NB, '');
} finally {
	for (const f of F) { if (BAK[f] == null) fs.rmSync(f, { force: true }); else fs.writeFileSync(f, BAK[f]); }
	fs.rmSync(D, { recursive: true, force: true });
}
let bad = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '（' + note + '）')); if (!c) bad++; }
console.log(`\n通过 ${results.length - bad}/${results.length}`);
process.exit(bad ? 1 : 0);
