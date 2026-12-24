// かぐや 听不听得懂「别」：叫她别做、问做了没、反悔、抱怨，一句都不许动手；看着像否定其实是叫她做的照样要做（12/24 重查第 9 项查出来的）
// 写法：话 => 期望。- 不动手 · pause:b 停第二台 · a|b 哪个都行 · ledoff+pause:d 两件。设备、节点跟 kgnlu.js 第一组一样
const fs = require('fs'), path = require('path'), R = process.env.KG_ROOT || path.join(__dirname, '../..');
const { kgParse, KG_I, kgLoad, kgOff } = new Function(fs.readFileSync(path.join(R, 'src/panel/41-kgnlu.js'), 'utf8') + ';return { kgParse, KG_I, kgLoad, kgOff: () => { KG_M = null; } };')();
const BIN = fs.readFileSync(path.join(R, 'src/www/panel/kg.bin')), load = () => kgLoad(BIN.buffer.slice(BIN.byteOffset, BIN.byteOffset + BIN.length)); load();
const ctx = { me: 'g', devs: [['客厅 iPad', 'tablet'], ['小米平板', 'tablet'], ['小米 14', 'phone'], ['客厅电视', 'tv'], ['书房电脑', 'pc'], ['儿子的手机', 'phone'], ['我的 iPhone', 'phone'], ['Switch', 'console'], ['门口摄像头', 'camera'], ['MacBook Pro', 'laptop']].map((x, i) => ({ mac: 'abcdefghij'[i], name: x[0], kind: x[1] })), nodes: ['🇭🇰 香港 01', '🇭🇰 香港 02', '🇯🇵 日本 01', '🇹🇼 台湾家宽01', '🇺🇸 美国 01'], nav: [['split', '分流'], ['dev', '设备'], ['wifi', 'Wi-Fi'], ['rules', '规则'], ['proxy', '节点'], ['notice', '通知'], ['term', '终端']], hid: [], now: new Date(2026, 11, 23, 21, 0).getTime() };
const macs = (a) => (a.dev || (a.pick || []).map((d) => d.mac)).slice().sort().join('');
const doing = (r) => (/^(?:do|pick|ask)$/.test(r.st) ? r.acts.filter((a) => /[dc]/.test(KG_I[a.i].k) && !a.how) : []);
const show = (r) => r.st + ' ' + r.acts.map((a) => (a.how ? '?' : '') + a.i + (macs(a) ? ':' + macs(a) : '')).join('+') + (r.alts && r.alts.length ? '(' + r.alts + ')' : '');
const DEV0 = ctx.devs;
function exam(file) {
	ctx.devs = DEV0;
	const G = {}, bad = [], harm = []; let g = '', n = 0, k = 0;
	for (const L of fs.readFileSync(file, 'utf8').split('\n')) {
		if (!L.trim() || L[0] === '#') continue; if (L[0] === '%') { ctx.devs = L.slice(1).trim().split(/\s+/).map((x, i) => ({ mac: 'abcdefghij'[i], name: x.split(':')[0].replace(/_/g, ' '), kind: x.split(':')[1] })); ctx.me = 'z'; continue; } if (L[0] === '@') { g = L.slice(1); G[g] = [0, 0]; continue; }
		const [t, e] = L.split(' => ').map((x) => x.trim()), r = kgParse(t, ctx), d = doing(r);
		const ok = e.split('|').some((x) => (x === '-' ? !d.length : x === '?' ? !d.length || r.st !== 'do' : (/^(?:do|pick)$/.test(r.st)) && x.split('+').length === d.length && x.split('+').every((y, i) => { const [a, m] = y.split(':'); return d[i].i === a && (!m || macs(d[i]) === m); })));
		n++; G[g][1]++; if (ok) { k++; G[g][0]++; } else (d.length && r.st === 'do' ? harm : bad).push(t + '  要 ' + e + '  得 ' + show(r));
	}
	return { n, k, G, bad, harm };
}
module.exports = { exam, kgOff, load };
if (require.main === module) {
	let fail = 0; const ok = (s, c, l) => { console.log((c ? '✓ ' : '✗ ') + s + (c ? '' : '\n   ' + (l || []).join('\n   '))); if (!c) fail++; };
	for (const f of process.argv[2] ? [process.argv[2]] : ['kgneg.txt', 'kgneg-new.txt', 'kgdev.txt', 'kgdev-new.txt']) for (const m of [1, 0]) {
		const p = path.isAbsolute(f) ? f : path.join(__dirname, f); if (!fs.existsSync(p)) continue; if (m) load(); else kgOff(); const r = exam(p), t = f + (m ? '' : '（没下到小模型）');
		console.log(`${t}：${r.k}/${r.n}　` + Object.entries(r.G).map(([a, b]) => a + ' ' + b.join('/')).join('，'));
		ok('没有听错还动手的：' + t, !r.harm.length, r.harm); const lo = f === 'kgdev-new.txt' ? 0.9 : m ? 0.95 : 0.85; ok('对 ' + lo * 100 + '% 以上：' + t, r.k / r.n >= lo, r.bad); }
	process.exit(fail ? 1 : 0);
}
