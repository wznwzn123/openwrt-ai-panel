// かぐや 听懂「改布局」：说的是哪张卡片、哪个菜单、怎么动。规矩跟 kgnlu.js 一样：听错还动手的一句都不能有
// 写法：话 => 期望。top:dev 卡片放最上面 · pin:split 菜单置顶 · hide:c.today / hide:n.speed · bef:px>dev · look:dark · - 不是在说布局
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../src/panel/41-kgnlu.js'), 'utf8');
const { kgParse, KG_I, kgLoad } = new Function(src + ';return { kgParse, KG_I, kgLoad };')();
const BIN = fs.readFileSync(path.join(__dirname, '../../src/www/panel/kg.bin')); kgLoad(BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.length));
const nav = Object.entries({ aic: 'AI 助手', home: '概览', conn: '连接', traf: '流量统计', usage: '上网统计', speed: '网速测试', wd: '断线记录', auto: '特色功能', slog: '系统日志', proc: '进程', mon: '实时监控', proxy: '节点', split: '分流', subs: '订阅', cfg: '配置文件', ow: '覆写设置', rules: '规则', black: '不走代理', set: '插件设置', log: 'OpenClash 日志', 'g:代理/OpenClash 原版': 'OpenClash 原版', dev: '设备', wifi: 'Wi-Fi', wan: '上网设置', 'k:admin/network/dns': 'DNS', pf: '端口转发', ndiag: '网络诊断', 'g:网络/防火墙': '防火墙', oaf: '应用过滤', 'g:服务/Docker': 'Docker', 'k:admin/services/upnp': 'UPnP', more: '系统操作', apps: '应用管理', store: '软件中心', term: '终端', files: '文件管理', cbk: '云端备份', wg: '加密通道', notice: '通知', chat: '实时联系开发者', myfb: '我的反馈' });
const base = { nav, hid: ['nc', 'speed'], me: 'g', devs: [['客厅电视', 'tv'], ['小米平板', 'tablet'], ['书房电脑', 'pc']].map((x, i) => ({ mac: 'abc'[i], name: x[0], kind: x[1] })), nodes: ['🇭🇰 香港 01'], now: new Date(2026, 11, 24, 21, 0).getTime() };
const show = (r) => (r.st !== 'do' || !r.acts.some((a) => /^(?:lay|look)$/.test(a.i)) ? '-' : r.acts.map((a) => (a.i === 'look' ? 'look:' + a.w : a.i !== 'lay' ? a.i : a.ops.map((o) => (o.op === 'reset' ? 'reset' + (o.w ? ':' + o.w : '') : /^(?:open|quick)$/.test(o.op) ? o.op : o.op + (o.at === 'bot' ? '.bot' : '') + ':' + (o.c || []).map((x) => 'c.' + x).concat((o.n || []).map((x) => 'n.' + x.replace(/^.*\//, ''))).join(',') + (o.to ? '>' + o.to : ''))).join(' '))).join(' '));
const bad = [], harm = []; let n = 0;
for (const f of ['kylay.txt', 'kylay-new.txt']) { const p = path.join(__dirname, f); if (!fs.existsSync(p)) continue; let k = 0, g = 0;
	for (const L of fs.readFileSync(p, 'utf8').split('\n')) { if (!L.trim() || L[0] === '#') continue; const [t, e] = L.split(' => ').map((x) => x.trim()), r = show(kgParse(t, base)); k++; n++; if (e.split('|').includes(r)) g++; else (r === '-' ? bad : harm).push(`${f} ${t}  要 ${e}  得 ${r}`); }
	console.log(`${f}：${g}/${k}`); }
let err = ''; for (const x of ['', '首页', '最上面', '隐藏', '置顶'.repeat(30), '在线设备'.repeat(14), '\uE000置顶', '把'.repeat(59), '放放放放放放首页']) { const t = Date.now(); try { kgParse(x, base); kgParse(x, {}); } catch (e) { err += x.slice(0, 8) + e.message; } if (Date.now() - t > 300) err += ' 慢:' + x.slice(0, 8); }
const res = [[`${n} 句里没有听错还动手的`, !harm.length, harm], ['都对', !bad.length, bad], ['怪输入不出错、不卡', !err, [err]]];
res.forEach(([s, c, l]) => console.log((c ? '✓ ' : '✗ ') + s + (c ? '' : '\n   ' + l.join('\n   ')))); console.log(`\n${res.filter((x) => x[1]).length}/${res.length} 通过`); process.exit(res.every((x) => x[1]) ? 0 : 1);
