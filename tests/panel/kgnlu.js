// かぐや 听不听得懂话：考题在 kgnlu.txt（3000 多句）。规矩：会改东西的听错还动手，整套最多几句（下面写着）；其他至少对 97%
// 规则（41-kgnlu.js）+ 猜意思的小模型（kg.bin）一起考；再单独用规则考一遍（模型没下到的时候）
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../src/panel/41-kgnlu.js'), 'utf8');
const { kgParse, KG_I, kgLoad, kgOff } = new Function(src + ';return { kgParse, KG_I, kgLoad, kgOff: () => { KG_M = null; } };')();
const BIN = fs.readFileSync(path.join(__dirname, '../../src/www/panel/kg.bin')), load = () => kgLoad(BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.length)); load();
const mk = (l) => l.map((x, i) => ({ mac: 'abcdefghij'[i], name: x[0], kind: x[1] }));
const SET = {
	1: { me: 'g', devs: mk([['客厅 iPad', 'tablet'], ['小米平板', 'tablet'], ['小米 14', 'phone'], ['客厅电视', 'tv'], ['书房电脑', 'pc'], ['儿子的手机', 'phone'], ['我的 iPhone', 'phone'], ['Switch', 'console'], ['门口摄像头', 'camera'], ['MacBook Pro', 'laptop']]) },
	2: { me: 'e', devs: mk([['Redmi-Note-12', 'phone'], ['DESKTOP-8K2J', 'pc'], ['iPad', 'tablet'], ['小米电视', 'tv'], ['HUAWEI-Mate-60', 'phone'], ['iPhone-15', 'phone'], ['老妈的手机', 'phone'], ['PS5', 'console'], ['小爱音箱', 'speaker'], ['LAPTOP-Q9', 'laptop']]) },
};
const base = { nodes: ['🇭🇰 香港 01', '🇭🇰 香港 02', '🇯🇵 日本 01', '🇹🇼 台湾家宽01', '🇺🇸 美国 01'], now: new Date(2026, 11, 23, 21, 0).getTime() };
const macs = (a) => (a.dev || (a.pick || []).map((d) => d.mac)).slice().sort().join('');
const tm = (a) => (a.t ? String(a.t.min || a.t.hm || 'inf') : '');
const show = (r) => r.acts.map((a) => (a.how ? '?' : '') + a.i + (macs(a) ? ':' + macs(a) : '') + (tm(a) ? '@' + tm(a) : '')).join('+') + (r.st === 'do' ? '' : '/' + r.st + (r.alts.length ? '(' + r.alts + ')' : ''));
const acting = (r) => r.st === 'do' && r.acts.some((a) => /[dc]/.test(KG_I[a.i].k) && !a.how);
let set = 1, n = 0, bad = [], harm = [], slow = 0;
// KG_TXT=别的考题文件 node kgnlu.js -v：教新说法时单独考一份
const run = (file) => { set = 1; n = slow = 0; bad = []; harm = [];
for (const L of fs.readFileSync(file || process.env.KG_TXT || path.join(__dirname, 'kgnlu.txt'), 'utf8').split('\n')) {
	if (!L.trim() || L[0] === '#') continue; if (L[0] === '@') { set = +L[1]; continue; }
	let [t, e] = L.split(' => '); e = e.trim(); const ctx = { ...base, ...SET[set] }, m = /^\[(.+?)\]\s*(.*)$/.exec(t);
	if (m) { t = m[2]; const [k, x] = m[1].split('='); ctx[k] = k === 'last' ? { i: x.split(':')[0], dev: [...(x.split(':')[1] || '')] } : true; }
	const t0 = process.hrtime.bigint(), r = kgParse(t, ctx), ms = Number(process.hrtime.bigint() - t0) / 1e6; slow = Math.max(slow, n ? ms : 0); n++;
	let ok = false;
	for (const e1 of e.split('|')) {
		if (ok) break;
		if (e1 === '*') { ok = !acting(r); continue; }
		const e = e1;
		const es = e.replace(/\/.*$/, '').split('+'), st = (/\/(\w+)$/.exec(e) || [])[1] || 'do';
		ok = r.st === st && r.acts.length === es.length && es.every((x, i) => { const q = /^(\??)(\w+)(?::(\w+))?(?:@(.+))?$/.exec(x), a = r.acts[i]; return a.i === q[2] && !!a.how === !!q[1] && (!q[3] || macs(a) === q[3]) && (!q[4] || tm(a) === q[4]); });
	}
	if (!ok) (acting(r) ? harm : bad).push(t + '  要 ' + e + '  得 ' + show(r));
} };
run();
const res = [], ok = (s, c, x) => { res.push(!!c); console.log((c ? '✓ ' : '✗ ') + s + (c || !x ? '' : '\n   ' + x)); };
ok(`${n} 句里听错还动手的不超过 4 句（现在 ${harm.length} 句）`, harm.length <= 4, harm.join('\n   '));
ok(`对了 ${n - bad.length - harm.length} 句，至少 97%`, (n - bad.length - harm.length) / n >= 0.97, bad.join('\n   ')); if (process.argv[2] === '-v') console.log('   ' + bad.join('\n   '));
ok('最慢的一句不到 60 毫秒', slow < 60, slow.toFixed(1) + ' 毫秒');
kgOff(); run(); ok(`没有小模型也能用：只靠规则对 ${Math.round((n - bad.length - harm.length) / n * 100)}%，不少于 80%`, (n - bad.length - harm.length) / n > 0.8); load();
if (!process.env.KG_TXT) { run(path.join(__dirname, 'kgnlu-new.txt')); ok(`没教过的 ${n} 句对了 ${n - bad.length - harm.length} 句，至少 95%，没有听错还动手的`, !harm.length && (n - bad.length) / n >= 0.95, harm.concat(bad).join('\n   ')); }
// 自己教的话：说法一样就做，时间能换着说
const T = { ...base, ...SET[2], taught: [{ say: ['让小孩歇会儿', '孩子休息一下'], acts: [{ i: 'pause', dev: ['c'], t: { min: 30 } }] }, { say: ['我要睡了'], acts: [{ i: 'ledoff' }, { i: 'pause', dev: ['c'] }] }] };
let r = kgParse('我要睡了', T); ok('教过的话：几件事按顺序', r.st === 'do' && show(r) === 'ledoff+pause:c', show(r));
r = kgParse('让小孩歇一小时', T); ok('教过的话换个时间', show(r) === 'pause:c@60' || show(r) === 'pause:c@60', show(r));
r = kgParse('让小孩歇会儿', T); ok('教过的话原样说', show(r) === 'pause:c@30', show(r));
// 设备名里写着像命令的字：只当名字
const E = { ...base, me: 'x', devs: [{ mac: 'x', name: '重启路由器', kind: 'other' }, { mac: 'y', name: '<img src=x onerror=1>', kind: 'other' }] };
r = kgParse('有几台设备在线', E); ok('设备名像命令：不受影响', show(r) === 'devs', show(r));
// 乱七八糟的输入不出错
let err = ''; for (const x of ['', ' ', '。。。', '？', '1', '啊'.repeat(3000), '\u0000\u0001', '(((((', '[a-z', '\\', '$&', '😀😀', 'a'.repeat(5000), '9'.repeat(400) + '点', '暂停'.repeat(500)]) { try { const q = Date.now(); kgParse(x, T); kgParse(x, {}); if (Date.now() - q > 1500) err += ' 太慢:' + x.slice(0, 6); } catch (e) { err += ' ' + JSON.stringify(x.slice(0, 8)) + e.message; } } ok('空的、很长的、怪字符都不出错', !err, err);
ok('没有老手机浏览器不认的写法（?<= ）', !/\(\?<[=!]/.test(src.replace(/^\s*\/?\*.*$|正则不要用.*$/gm, '')));
console.log(`\n${res.filter(Boolean).length}/${res.length} 通过`); process.exit(res.every(Boolean) ? 0 : 1);
