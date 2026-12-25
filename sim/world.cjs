// 模拟一个家：先随机生成一台没毛病的路由器，再按要求放进毛病。只改「真实状态」，每样检查看到什么由 look.cjs 从状态算出来
const NOW = Math.floor(new Date(2026, 11, 25, 20, 0).getTime() / 1000);
const rng = (seed) => { let a = seed >>> 0; const f = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; f.i = (x, y) => x + Math.floor(f() * (y - x + 1)); f.p = (l) => l[Math.floor(f() * l.length)]; f.y = (p) => f() < p; return f; };
const REG = { 香港: '🇭🇰', 台湾: '🇹🇼', 日本: '🇯🇵', 新加坡: '🇸🇬', 美国: '🇺🇸', 韩国: '🇰🇷', 英国: '🇬🇧', 德国: '🇩🇪' }, BASE = { 香港: 55, 台湾: 70, 日本: 75, 新加坡: 95, 美国: 190, 韩国: 85, 英国: 260, 德国: 250 };
const PX = [['openclash', 'OpenClash', 'clash'], ['nikki', 'Nikki', 'clash'], ['passwall', 'PassWall', 'xray'], ['passwall2', 'PassWall 2', 'xray'], ['homeproxy', 'HomeProxy', 'sing'], ['ssrplus', 'SSR Plus+', 'xray']];
const FW = ['Kwrt 24.10', 'Kwrt 25.12', 'ImmortalWrt 24.10', 'ImmortalWrt 23.05', 'OpenWrt 24.10', 'OpenWrt 22.03', 'iStoreOS 24.10', 'iStoreOS 22.03'], MODEL = ['Xiaomi AX3000T', 'JDCloud RE-SS-01', 'Redmi AX6', 'FriendlyElec NanoPi R4S', 'x86_64', '360 T7', 'Cudy TR3000'];
const DEVN = [['我的手机', 'phone'], ['老婆的手机', 'phone'], ['儿子的手机', 'phone'], ['平板', 'tablet'], ['客厅电视', 'tv'], ['书房电脑', 'pc'], ['笔记本', 'laptop'], ['PS5', 'console'], ['摄像头', 'camera'], ['音箱', 'speaker'], ['打印机', 'printer'], ['扫地机器人', 'iot'], ['手表', 'watch'], ['投影仪', 'tv'], ['妈妈的手机', 'phone']];
const CN = /^(?:baidu|taobao|bili|wechat|douyin|jd|qq|weibo)$/, GAME = { pubg: '亚服', lol: '国服' };

function world(seed, o) {
	const r = rng(seed); o = o || {};
	const memT = r.p([128, 256, 256, 406, 512, 1024, 2048]), hour = o.hour != null ? o.hour : r.i(8, 23), line = r.p([100, 200, 300, 500, 1000]);
	const w = { seed, r, now: NOW + (hour - 20) * 3600, hour, open: false,
		sys: { model: r.p(MODEL), fw: r.p(FW), memT, memA: Math.max(r.i(32, 44), Math.round(memT * (0.16 + r() * 0.4))), cpu: r.i(3, 35), temp: r.i(40, 66), up: r.i(6, 60 * 24), flT: 0, flA: 0 },
		line: { down: line, up: Math.max(20, Math.round(line / r.p([5, 10, 20]))) }, real: 0.94, realUp: 0.94, tested: r.y(0.7),
		wan: { kind: r.p(['pppoe', 'pppoe', 'dhcp', 'dhcp', 'static']), up: true, net: true, gw: true, h: r.i(4, 400), port: line >= 1000 ? 1000 : r.p([1000, 1000, 2500]), mtu: 0, err: '', pub: r.y(0.3), jit: 0, peak: 0 },
		px: null, nodes: [], cur: '', sub: null, split: {}, block: {}, ipbad: {}, down: {}, cnbyp: r.y(0.5), udp: true, old: null,
		dns: { masq: 'ok', up: 'ok', old: false, by: 'router' },
		wifi: { g2: { on: true, ch: r.p([1, 6, 11]), busy: r.i(15, 50) }, g5: { on: true, ch: r.p([36, 44, 149, 157, 161]), busy: r.i(3, 25), dfs: 0 }, enc: r.p(['wpa2', 'wpa2', 'mix', 'mix']), same: r.y(0.6), off: false },
		lan: { size: 150, used: r.i(6, 40), two: false, conf: null, same: false }, fw: { pf: r.i(0, 4), upnp: r.y(0.4) },
		guest: { on: r.y(0.12), ago: null, lim: 0, px: r.y(0.3), n: 0 }, pkg: null, tun: { on: r.y(0.7), via: r.p(['直连', '代理']), at: r.p(['香港', '日本', '新加坡']), ms: r.i(60, 160) }, nss: false,
		devs: [], ev: [], log: {}, proc: ['clash', 57], me: { role: 'owner', perms: [] } };
	w.wan.mtu = w.wan.kind === 'pppoe' ? 1492 : 1500; w.sys.flT = r.p([16, 64, 128, 256, 1920]); w.sys.flA = Math.max(4, Math.round(w.sys.flT * (0.2 + r() * 0.6)));
	// 代理插件：一半以上是 OpenClash，一成没装
	const p = o.px === null || (o.px === undefined && r.y(0.1)) ? null : o.px ? PX.find((x) => x[0] === o.px) : r.p([PX[0], PX[0], PX[0], PX[0], PX[1], PX[2], PX[3], PX[4], PX[5]]);
	if (p) { w.px = { id: p[0], name: p[1], kind: p[2], run: true, mode: p[2] === 'clash' ? 'rule' : null, re: r.y(0.2) ? 1 : 0, min: r.i(60, 6000) }; w.proc = [p[2] === 'clash' ? 'clash' : p[2] === 'sing' ? 'sing-box' : 'xray', r.i(35, 110)]; } else w.proc = ['cloudflared', r.i(18, 32)];
	const regs = ['香港', '台湾', '日本', '新加坡', '美国'].concat(r.y(0.4) ? ['韩国'] : [], r.y(0.2) ? ['英国'] : [], r.y(0.15) ? ['德国'] : []);
	for (const g of regs) for (let i = 1, n = r.i(1, g === '香港' ? 6 : 3); i <= n; i++) w.nodes.push({ name: REG[g] + ' ' + g + ' ' + String(i).padStart(2, '0'), reg: g, ok: !r.y(0.12), ms: Math.round(BASE[g] * (0.8 + r() * 0.7)), loss: 0 });
	const good = w.nodes.filter((n) => n.ok && n.ms < 160); if (!good.length) { w.nodes[0].ok = true; good.push(w.nodes[0]); } w.cur = r.p(good).name;
	w.sub = { days: r.i(15, 300), left: 0.2 + r() * 0.7, total: r.p([100, 200, 300, 500]), fail: 0, was: w.nodes.length, h: r.i(1, 60) };
	const names = DEVN.slice(); for (let i = 0, n = r.i(4, 10); i < n; i++) { const d = names.splice(r.i(0, names.length - 1), 1)[0], wired = /^(?:pc|tv|printer)$/.test(d[1]) && r.y(0.5), g24 = /^(?:camera|iot|speaker|printer|watch)$/.test(d[1]); add(w, { name: d[0], kind: d[1], on: r.y(0.8), via: wired ? 'wire' : g24 ? '2.4g' : r.y(0.8) ? '5g' : '2.4g' }); }
	w.wan.h = Math.min(w.wan.h, w.sys.up); if (r.y(0.1)) w.open = true;
	if (r.y(0.3)) ev(w, r.i(26, 160), 'info', 'clash', (w.px || { name: 'OpenClash' }).name + ' 已重启（期间断网十几秒）'); if (r.y(0.25) && w.px) ev(w, r.i(3, 100), 'warn', 'node', '节点自动切换');
	if (r.y(0.3)) w.log.deauth = r.i(1, 6); if (r.y(0.2)) w.log.clash_dial = r.i(2, 30); if (r.y(0.1)) w.log.web_bad = r.i(1, 3);
	return w;
}
function add(w, d) { const r = w.r, i = w.devs.length + 1; const x = { id: 'aa:bb:cc:00:00:' + String(i).padStart(2, '0'), ip: '192.168.5.' + (100 + i), name: d.name, kind: d.kind, on: d.on !== false, via: d.via || '5g', sig: d.sig || (d.via === 'wire' ? 0 : -r.i(38, 63)), rx: 0, tx: 0, conns: r.i(3, 45), up: r.i(1, 300), pause: 0, plan: false, lim: 0, byp: false, oaf: [], ipst: 'ok', mac: false, isnew: false, vpn: false, ...d }; if (!x.on) x.conns = 0; w.devs.push(x); return x; }
const ev = (w, h, lvl, kind, msg, detail) => { w.ev.push({ t: Math.round(w.now - h * 3600), lvl, kind, msg, detail: detail || '', from: 0, to: 0 }); w.ev.sort((a, b) => b.t - a.t); };
const dev = (w, n, d) => { let x = w.devs.find((y) => y.name === n || y.id === n); if (!x) x = add(w, { name: n || '我的手机', kind: 'phone', ...d }); else Object.assign(x, d || {}); return x; };
const node = (w, n) => w.nodes.find((x) => x.name === (n || w.cur)), pick = (w, f) => { const l = w.nodes.filter(f || (() => true)); return l.length ? w.r.p(l) : null; };
const upTo = (w, h) => { w.sys.up = h; w.wan.h = Math.min(w.wan.h, h); if (w.px) w.px.min = Math.min(w.px.min, h * 60); };

// 放毛病：PUT[原因](家, 选项)。选项 dev 哪台、site 哪个网站，没给就随机挑
const PUT = exports.PUT = {
	wan_down(w, o) { const h = o.h || w.r.p([0.1, 0.2, 0.5, 2, 5]); Object.assign(w.wan, { up: false, net: false, gw: false, h: 0, err: 'nocarrier' }); ev(w, h, 'err', 'wan', '宽带断开（WAN 口未连接）'); w.log.wan_link = w.r.i(1, 4); },
	wan_auth(w) { Object.assign(w.wan, { kind: 'pppoe', up: false, net: false, gw: true, h: 0, err: 'auth' }); ev(w, 0.6, 'err', 'wan', '宽带断开（WAN 口未连接）', '拨号被拒绝'); w.log.ppp_auth = w.r.i(5, 40); },
	wan_gw(w) { Object.assign(w.wan, { up: w.wan.kind !== 'pppoe', net: false, gw: false, err: 'gw' }); ev(w, 0.3, 'err', 'net', '无法连接上级路由器或光猫（网关 192.168.1.1 无响应）'); if (w.wan.kind === 'pppoe') w.log.ppp_to = w.r.i(6, 40); },
	wan_isp(w) { Object.assign(w.wan, { net: false, err: 'isp' }); ev(w, 0.4, 'err', 'net', '宽带已连接 但无法访问外网（上级路由器或运营商断网）'); },
	wan_flap(w) { const n = w.r.i(4, 9); for (let i = 0; i < n; i++) { const h = 0.5 + i * w.r.i(2, 3); ev(w, h, 'err', 'wan', '宽带断开（WAN 口未连接）'); ev(w, h - 0.05, 'ok', 'wan', '宽带已恢复（中断 3 分钟）'); } w.wan.h = 0.4; w.log.wan_link = n; },
	wan_slow(w) { w.real = 0.2 + w.r() * 0.2; w.tested = true; w.lastPct = w.real + 0.02; w.wan.jit = 10; },
	wan_100(w) { w.line.down = Math.max(300, w.line.down); w.wan.port = 100; w.real = 94 / w.line.down; w.tested = true; w.lastPct = w.real; w.log.wan_100 = 1; },
	wan_peak(w) { w.hour = w.r.i(20, 22); w.now = NOW + (w.hour - 20) * 3600; w.real = 0.2 + w.r() * 0.15; w.tested = true; w.lastPct = 0.92; w.lastH = 9; w.wan.peak = w.r.i(150, 420); w.wan.jit = 60; },
	wan_nopub(w) { w.wan.pub = false; w.fw.pf = Math.max(1, w.fw.pf); },
	wan_mtu(w) { w.wan.kind = 'pppoe'; w.wan.mtu = 1500; w.log.mtu = w.r.i(20, 200); },
	mem_low(w) { w.sys.memT = w.r.p([128, 256, 256, 406]); w.sys.memA = w.r.i(6, 18); w.sys.up = w.r.i(20 * 24, 90 * 24); w.proc = [w.proc[0], Math.round(w.sys.memT * (0.3 + w.r() * 0.15))]; ev(w, 0.8, 'warn', 'mem', '内存即将用完（剩余 ' + w.sys.memA + ' MB） 程序可能被系统结束'); },
	oom(w, o) { w.sys.memT = w.r.p([128, 256, 406]); w.sys.memA = w.r.i(28, 45); for (let i = 0, n = w.r.i(2, 4); i < n; i++) ev(w, 1 + i * 4, 'err', 'mem', '内存不足 系统结束了 ' + ((w.px || {}).name || 'OpenClash') + ' 内核（' + w.proc[0] + '）'); w.log.oom = w.r.i(2, 5); if (w.px) { w.px.re = w.r.i(3, 6); w.px.min = 55; } w.proc[1] = Math.round(w.sys.memT * 0.35); },
	conns(w, o) { const d = dev(w, o.dev || (pick2(w) || {}).name, { on: true }); d.conns = w.r.i(1800, 6200); w.sys.memA = Math.round(w.sys.memT * (0.06 + w.r() * 0.06)); w.sys.cpu = w.r.i(45, 80); w.log.ct_full = w.r.y(0.4) ? 3 : 0; if (!w.log.ct_full) delete w.log.ct_full; },
	cpu(w) { w.sys.cpu = w.r.i(92, 100); w.proc = [w.r.p(['transmission-da', 'dockerd', 'smbd', w.proc[0]]), w.r.i(60, 200)]; w.log.hung = 2; },
	hot(w) { w.sys.temp = w.r.i(93, 105); w.sys.cpu = w.r.i(40, 70); w.log.temp = w.r.i(2, 9); },
	crash(w) { const n = w.r.i(2, 5); for (let i = 0; i < n; i++) ev(w, 1.5 + i * 7, 'err', 'boot', '路由器意外重启：断电、拔了电源或系统死机（重启前没有正常关机）'); upTo(w, 1.5); if (w.r.y(0.3)) w.log.panic = 1; },
	flash(w) { w.sys.flA = 0; w.log.nospace = w.r.i(5, 60); },
	bw(w, o) { const d = dev(w, o.dev || (pick2(w) || {}).name, { on: true }), m = w.line.down * w.real / 8; d.rx = m * (0.9 + w.r() * 0.08); d.conns = w.r.i(40, 160); w.tested = true; },
	up(w, o) { const d = dev(w, o.dev || (pick2(w) || {}).name, { on: true }), m = w.line.up * w.realUp / 8; d.tx = m * (0.92 + w.r() * 0.06); d.conns = w.r.i(20, 90); w.tested = true; },
	px_none(w) { w.px = null; w.open = false; w.proc = ['cloudflared', 24]; },
	px_off(w) { need(w); w.px.run = false; w.px.min = 0; w.proc = ['cloudflared', 24]; if (w.r.y(0.6)) ev(w, w.r.i(1, 9), 'err', 'clash', w.px.name + ' 已开启但未运行（需要代理的网站无法打开）'); },
	px_crash(w, o) { need(w); w.px.re = w.r.i(6, 14); w.px.min = w.r.i(1, 6); w.px.run = o.run != null ? o.run : w.r.y(0.5); for (let i = 0; i < 6; i++) { ev(w, 0.2 + i, 'err', 'clash', w.px.name + ' 已开启但未运行（需要代理的网站无法打开）'); ev(w, 0.1 + i, 'ok', 'clash', w.px.name + ' 已恢复运行（停止 4 分钟）'); } w.log.clash_die = w.px.re; if (o.cfg) w.log.clash_cfg = 3; },
	px_busy(w) { need(w); w.px.min = 0; w.px.re = 1; w.px.busy = true; ev(w, 0.01, 'info', 'clash', w.px.name + ' 已重启（期间断网十几秒）'); },
	px_direct(w) { clash(w); w.px.mode = 'direct'; }, px_global(w) { clash(w); w.px.mode = 'global'; const n = node(w); n.ms = Math.max(n.ms, w.r.i(120, 260)); },
	node_dead(w) { need(w); node(w).ok = false; w.log.clash_dial = w.r.i(60, 400); if (!w.nodes.some((n) => n.ok)) w.nodes[w.nodes.length - 1].ok = true; if (w.nodes.filter((n) => n.ok).length < 2) w.nodes.slice(0, 3).forEach((n) => { if (n.name !== w.cur) n.ok = true; }); },
	node_slow(w, o) { need(w); node(w).ms = o.ms || w.r.i(420, 1900); }, node_loss(w) { need(w); node(w).loss = w.r.i(12, 45); w.log.clash_dial = w.r.i(30, 160); },
	node_all(w) { need(w); w.nodes.forEach((n) => { n.ok = false; }); ev(w, 0.7, 'err', 'node', '所有节点均无法连接'); w.log.clash_dial = w.r.i(200, 900); },
	sub_exp(w) { need(w); w.sub.days = -w.r.i(1, 9); w.nodes.forEach((n) => { n.ok = false; }); w.log.clash_dial = w.r.i(200, 900); if (w.r.y(0.5)) w.log.sub_404 = 3; },
	sub_used(w) { need(w); w.sub.left = 0; w.nodes.forEach((n) => { n.ok = false; }); w.log.clash_dial = w.r.i(200, 900); },
	sub_fail(w) { need(w); w.sub.fail = w.r.i(2, 9); w.sub.h = w.r.i(200, 900); w.nodes.forEach((n) => { if (w.r.y(0.7)) n.ok = false; }); node(w).ok = false; if (!w.nodes.some((n) => n.ok)) w.nodes[1 % w.nodes.length].ok = true; w.log.sub_to = w.sub.fail; },
	region(w, o) { need(w); const s = o.site || 'chatgpt', n = node(w), g = o.reg || '香港'; if (n.reg !== g) { const m = w.nodes.find((x) => x.reg === g); m.ok = true; m.ms = Math.min(m.ms, 130); m.loss = 0; w.cur = m.name; } w.block[s] = [g]; const y = w.nodes.find((x) => x.reg !== g); y.ok = true; },
	ipblock(w, o) { need(w); w.ipbad[o.site || 'google'] = [w.cur]; if (!w.nodes.some((x) => x.ok && x.name !== w.cur)) w.nodes.find((x) => x.name !== w.cur).ok = true; },
	sitedown(w, o) { w.down[o.site || 'github'] = 1; if (!CN.test(o.site || 'github')) need(w); },
	split(w, o) { need(w); const n = pick(w, (x) => x.name !== w.cur), s = o.site || 'youtube'; if (o.direct) { w.split[s] = 'DIRECT'; return; } n.ok = false; w.split[s] = n.name; },
	cnbyp(w, o) { need(w); w.cnbyp = true; w.split[o.site || 'bili'] = w.cur; w.bypHit = o.site || 'bili'; },
	oldconn(w, o) { need(w); w.old = { site: o.site || 'gemini', min: w.r.i(1, 8) }; ev(w, w.old.min / 60, 'info', 'node', '节点已切换'); },
	udp(w) { need(w); w.udp = false; },
	dns_dead(w, o) { if (o.past) { ev(w, 0.6, 'err', 'dns', 'DNS 解析失败 外网正常 dnsmasq 没有回应'); ev(w, 0.2, 'ok', 'dns', 'DNS 已恢复（中断 24 分钟）'); w.log.dns_max = 9; return; } w.dns.masq = 'dead'; ev(w, 0.8, 'err', 'dns', 'DNS 解析失败 外网正常 dnsmasq 没有回应'); w.log.dns_max = w.r.i(3, 60); }, dns_up(w) { w.dns.up = 'dead'; ev(w, 0.5, 'err', 'dns', 'DNS 解析失败 外网正常 上游 DNS 没有回应'); w.log.dns_to = w.r.i(40, 300); },
	dns_old(w, o) { w.dns.old = o.site || 'taobao'; }, dns_else(w) { w.dns.by = 'other'; w.dns.elseDead = true; },
	d_pause(w, o) { dev(w, o.dev, { on: true, pause: o.until || w.now + w.r.i(1, 9) * 1800 }); }, d_plan(w, o) { dev(w, o.dev, { on: true, plan: true }); }, d_limit(w, o) { dev(w, o.dev, { on: true, lim: o.lim || w.r.p([1, 1, 2, 3]) }); },
	d_byp(w, o) { need(w); dev(w, o.dev, { on: true, byp: true }); }, d_off(w, o) { dev(w, o.dev, { on: false, conns: 0 }); }, d_weak(w, o) { dev(w, o.dev, { on: true, via: o.via || '5g', sig: -w.r.i(78, 88) }); }, d_24(w, o) { dev(w, o.dev, { on: true, via: '2.4g', sig: -w.r.i(45, 60) }); w.wifi.g2.busy = w.r.i(55, 70); },
	d_oaf(w, o) { dev(w, o.dev, { on: true, oaf: [o.site || 'douyin'] }); }, d_ip(w, o) { dev(w, o.dev, { on: true, ipst: o.st || 'none', conns: 0 }); }, d_vpn(w, o) { dev(w, o.dev, { on: true, vpn: true, conns: 2 }); }, d_self(w, o) { dev(w, o.dev, { on: true, via: '5g', sig: -w.r.i(40, 58), selfbad: true }); },
	d_mac(w, o) { dev(w, o.dev || '未命名手机', { on: true, mac: true, isnew: true }); ev(w, 3, 'info', 'newdev', '「老婆的手机」换了一个地址连上来'); }, d_new(w, o) { dev(w, o.dev || '未命名设备', { on: true, isnew: true, kind: 'other' }); ev(w, 3, 'info', 'newdev', '新设备已连接', '未命名设备'); },
	w_off(w) { w.wifi.off = true; w.wifi.g2.on = w.wifi.g5.on = false; w.devs.forEach((d) => { if (d.via !== 'wire') { d.on = false; d.conns = 0; } }); }, w_chan(w) { w.wifi.g2.busy = w.r.i(80, 96); w.wifi.g5.busy = w.r.i(72, 92); }, w_dfs(w) { w.wifi.g5.ch = w.r.p([52, 60, 100, 116]); w.wifi.g5.dfs = w.r.i(3, 9); w.log.radar = w.wifi.g5.dfs; w.log.deauth = w.wifi.g5.dfs * 4; },
	w_enc(w, o) { w.wifi.enc = 'wpa3'; w.log.sae_bad = w.r.i(6, 40); if (o.dev) dev(w, o.dev, { on: false, conns: 0 }); }, w_iot(w, o) { w.wifi.g2.on = false; dev(w, o.dev || '插座', { on: false, kind: 'iot', conns: 0 }); },
	l_pool(w) { w.lan.size = w.r.p([20, 30, 50]); w.lan.used = w.lan.size; w.log.no_lease = w.r.i(8, 60); }, l_two(w) { w.lan.two = true; w.log.other_dhcp = w.r.i(3, 20); }, l_conf(w, o) { const d = dev(w, o.dev, { on: true, ipst: 'conf' }); w.lan.conf = d.name; w.log.dup_ip = w.r.i(5, 30); }, l_same(w) { w.lan.same = true; w.wan.kind = 'dhcp'; w.wan.net = false; w.wan.err = 'same'; },
	g_off(w) { w.guest.on = false; w.guest.ago = w.r.i(1, 9); ev(w, w.guest.ago, 'info', 'guest', '访客 Wi-Fi 已关闭'); }, g_lim(w) { w.guest.on = true; w.guest.lim = 1; w.guest.n = w.r.i(1, 4); }, g_px(w) { need(w); w.guest.on = true; w.guest.px = false; w.guest.n = 1; },
	nss(w, o) { w.nss = true; const d = dev(w, o.dev, { on: true, lim: 2 }); d.rx = 4; }, newpkg(w, o) { w.pkg = { n: o.pkg || w.r.p(['mwan3', 'turboacc', 'adguardhome', 'sqm-scripts']), h: w.r.i(1, 20) }; w.wan.jit = 40; w.log.fw_err = 3; w.pkgbad = true; },
	tun(w) { w.tun = { on: true, via: '直连', at: '美国', ms: w.r.i(320, 620) }; }, tunoff(w) { w.tun.on = true; ev(w, w.r.i(1, 8), 'err', 'tunnel', '隧道断开 隧道程序在运行 但连不上 Cloudflare（期间面板和 AI 无法连接路由器）'); ev(w, 0.8, 'ok', 'tunnel', '隧道已恢复 面板和 AI 可连接（中断 6 分钟）'); w.log.tun_un = 4; },
	px_upd(w) { need(w); w.px.re = 1; w.px.min = Math.round((w.hour - 6) * 60); for (let i = 0; i < 6; i++) ev(w, w.hour - 6 + i * 24, 'info', 'clash', w.px.name + ' 已重启（期间断网十几秒）', '订阅更新'); },
	side(w) { Object.assign(w.wan, { kind: 'side', up: true, net: true, gw: true }); for (let i = 0; i < 5; i++) ev(w, 1 + i * 4, 'err', 'wan', '宽带断开（WAN 口未连接）'); },
	ok() {}, unk() {},
};
const pick2 = (w) => { const l = w.devs.filter((d) => d.on && d.kind !== 'iot'); return l.length ? w.r.p(l) : null; };
function need(w) { w.open = false; if (w.px) return; const p = PX[0]; w.px = { id: p[0], name: p[1], kind: p[2], run: true, mode: 'rule', re: 0, min: 3000 }; w.proc = ['clash', 60]; }
function clash(w) { need(w); if (w.px.kind !== 'clash') Object.assign(w.px, { id: 'openclash', name: 'OpenClash', kind: 'clash', mode: 'rule' }); }
exports.make = (seed, faults, o) => { const w = world(seed, o); for (const f of faults || []) { const [k, x] = Array.isArray(f) ? f : [f, {}]; if (!PUT[k]) throw new Error('没有这种毛病：' + k); PUT[k](w, x || {}); } w.faults = (faults || []).map((f) => (Array.isArray(f) ? f[0] : f)); return w; };

// 从状态算：打不打得开、多少毫秒
const load = (w) => { const f = (k, c) => Math.min(1.05, w.devs.reduce((n, d) => n + d[k], 0) * 8 / (c || 1)); return { rx: f('rx', w.line.down * w.real), tx: f('tx', w.line.up * w.realUp) }; };
const lag = (w) => { const l = load(w); return (l.rx > 0.85 ? 180 : 0) + (l.tx > 0.85 ? 320 : 0) + (w.wan.peak || 0) + (w.sys.cpu > 90 ? 120 : 0) + (w.sys.memA < 20 ? 90 : 0); };
function visit(w, s) { // 从路由器打开一个网站
	const r = rng((w.seed * 31 + s.length * 977 + s.charCodeAt(0) * 131) >>> 0), bad = (code) => ({ ok: false, code: code || 0, ms: null }), good = (ms) => ({ ok: true, code: 200, ms: Math.round(ms) });
	if (!w.wan.net || w.dns.masq === 'dead' || w.dns.up === 'dead') return bad(); if (w.dns.old === s) return bad(); if (w.down[s]) return bad(503); if (w.wan.mtu > 1492 && w.wan.kind === 'pppoe' && s === 'taobao') return bad();
	const cn = CN.test(s), px = w.px && w.px.run && !w.px.busy, rule = w.split[s], glob = px && w.px.mode === 'global';
	if (cn && !glob && (!rule || w.cnbyp)) return good(35 + r() * 110 + lag(w));
	if (!cn && w.open && !px) return good(70 + r() * 150 + lag(w));
	if (!px || (w.px.mode === 'direct')) return cn ? good(35 + r() * 110 + lag(w)) : w.open ? good(70 + r() * 150 + lag(w)) : bad();
	if (rule === 'DIRECT' && !cn) return w.open ? good(120) : bad();
	const n = rule ? node(w, rule) : node(w); if (!n || !n.ok) return bad(); if ((w.block[s] || []).includes(n.reg)) return bad(403); if ((w.ipbad[s] || []).includes(n.name)) return bad(429);
	return good(n.ms * 2.1 + 40 + r() * 60 + n.loss * 25 + lag(w));
}
// 这台路由器、这个账号做不做得了：做不了的在她挑之前就拿掉
const PERM = { best: 'node', tonode: 'node', conns: 'node', go_node: 'node', pause: 'parent', resume: 'parent', limit: 'parent', unlimit: 'parent', bypass: 'parent', unbypass: 'parent', rename: 'parent', go_plan: 'parent', rule: 'proxy', dns: 'proxy', sub: 'proxy', pxre: 'proxy', pxon: 'proxy', go_split: 'proxy', go_subs: 'proxy', go_px: 'proxy', guest: 'net', unguest: 'net', go_wan: 'net', go_lan: 'net', go_wifi: 'net', go_oaf: 'net', reboot: 'sys', speed: 'speed', ledoff: 'owner', go_store: 'owner', go_apps: 'owner', go_feat: 'owner', go_sched: 'owner', go_proc: 'sys' };
exports.can = (w, a) => { const p = w.px, cl = p && p.kind === 'clash';
	if (/^(?:best|tonode|conns|rule)$/.test(a) && !(cl && p.run)) return false; if (a === 'dns' && !(p && p.id === 'openclash')) return false; if (/^(?:pxre|pxon|sub|go_subs|go_split|go_px|go_node)$/.test(a) && !p) return false; if (a === 'pxon' && p.run) return false;
	return !PERM[a] || w.me.role !== 'sub' || (PERM[a] !== 'owner' && w.me.perms.includes(PERM[a])); };
Object.assign(exports, { NOW, rng, world, visit, load, lag, node, dev, ev, CN });
