// 路由器程序（src/mcp/*.uc 按文件名顺序拼成一个文件）的静态检查：
// 后面文件里才声明的变量 / 函数，不能在前面的文件里用（ucode 编译时认不出，运行到那一行才报「undeclared variable」）
// 5.2.2 的「网站访问」检测就是这样坏掉的：22-openclash.uc 用了 26-backup.uc 里才声明的 ROLE
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/mcp');
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const BUILTIN = new Set(['int', 'print', 'length', 'index', 'type', 'keys', 'values', 'push', 'pop', 'join', 'split', 'match', 'replace', 'json', 'sprintf', 'time', 'die', 'exists', 'filter', 'map', 'sort', 'substr', 'trim', 'ltrim', 'rtrim', 'lc', 'uc', 'min', 'max', 'require', 'include', 'render', 'call', 'signal', 'sleep', 'system', 'hex', 'chr', 'ord', 'reverse', 'slice', 'splice', 'unshift', 'shift', 'uniq', 'b64enc', 'b64dec', 'localtime', 'gmtime', 'timelocal', 'timegm', 'clock', 'iptoarr', 'arrtoip', 'wildcard', 'regexp', 'assert', 'warn', 'exit', 'getenv', 'proto', 'sourcepath', 'loadstring', 'loadfile', 'gc']);
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g, "''")
	.replace(/([(,=:!&|?]\s*)\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^\/\n\\[])+\/[gimsu]*/g, '$1/re/');
const files = fs.readdirSync(dir).filter((f) => f.endsWith('.uc')).sort();
const decl = files.map((f) => {
	const s = strip(fs.readFileSync(path.join(dir, f), 'utf8')), names = new Set();
	for (const m of s.matchAll(/^(?:let|const)\s+([^;]+)/gm)) for (const p of m[1].split(',')) { const n = /^\s*([A-Za-z_$][\w$]*)\s*(=|$)/.exec(p); if (n) names.add(n[1]); }
	for (const m of s.matchAll(/^function\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
	return { f, s, names };
});
const bad = [];
decl.forEach((d, i) => {
	for (const n of d.names) {
		if (BUILTIN.has(n)) continue;
		for (let j = 0; j < i; j++) {
			if (decl[j].names.has(n)) continue;
			const e = n.replace(/\$/g, '\\$');
			// 用到：前面不是字母、点；后面不是字母，也不是「名字:」这种对象键
			const re = new RegExp('(?<![\\w$.])' + e + '(?![\\w$])(?!\\s*:(?!:))');
			const decl1 = new RegExp('^\\s*(let|const)\\s+([^;]*[,\\s])?' + e + '\\s*=');
			const hit = decl[j].s.split('\n').find((l) => re.test(l) && !decl1.test(l));
			if (hit) bad.push(`${n}（${d.f} 声明，${decl[j].f} 先用：${hit.trim().slice(0, 80)}）`);
		}
	}
});
ok('[路由器程序] 没有「先用后声明」的变量（会在运行时报 undeclared variable）', !bad.length, bad.join('；'));
// 反过来：顶层声明了跟内置函数同名的变量（比如 30-plugin-switch.uc 的 int = 参数说明），它后面的代码再调这个内置函数就会调错（6.0 第 15 项踩过）
const shadow = [];
decl.forEach((d, i) => {
	for (const n of d.names) {
		if (!BUILTIN.has(n)) continue;
		const at = d.s.split('\n').findIndex((l) => new RegExp('^(?:let|const)\\s+([^;]*[,\\s])?' + n + '\\s*=').test(l));
		const later = [d.s.split('\n').slice(at + 1).join('\n'), ...decl.slice(i + 1).map((x) => x.s)];
		const re = new RegExp('(?<![\\w$.])' + n + '\\s*\\((?![^)]*\\)\\s*=>)');
		// 同名变量自己的用法（int('说明')）算正常：只看传数字算式的
		for (const s of later) { const hit = s.split('\n').find((l) => re.test(l) && !new RegExp(n + "\\(''").test(l)); if (hit) shadow.push(`${n}（${d.f} 里改成了别的东西，后面还当内置函数用：${hit.trim().slice(0, 80)}）`); }
	}
});
ok('[路由器程序] 内置函数被同名变量盖住以后，后面没再当内置函数用', !shadow.length, shadow.join('；'));
// 11/29：路由器的正则（musl）次数限制超过 255 直接报错（44-xpage 的 {0,500} 让「路由器:端口」页面一运行到就报 Invalid contents of {}，测试机的正则没这个上限所以没发现）；
// 大的次数限制又特别慢（{1,80} 一次 14 毫秒、{1,253} 71 毫秒，函数里的正则每调用一次重新编译一次）：{m,n} 最多写到 15，更长的用 00-base.uc 的 re_n 另外判断长度
{
	const ucs = [...files.map((f) => path.join(dir, f)), path.join(dir, '../lib/lib.uc'),
		...fs.readdirSync(path.join(dir, '../bin')).map((f) => path.join(dir, '../bin', f)).filter((f) => /^#!\/usr\/bin\/ucode/.test(fs.readFileSync(f, 'utf8')))];
	const big = [];
	for (const f of ucs) {
		const src = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
		src.split('\n').forEach((l, i) => {
			if (/^\s*\/\//.test(l)) return;
			l = l.replace(/\s\/\/\s.*$/, '');
			for (const m of l.matchAll(/\{(\d+)(,(\d*))?\}/g)) {
				const lo = +m[1], hi = m[2] ? (m[3] === '' ? Infinity : +m[3]) : lo;
				if (lo > 255 || (hi !== Infinity && hi > 255) || (m[2] && (lo > 15 || (hi !== Infinity && hi > 15)))) big.push(`${path.basename(f)}:${i + 1} ${m[0]}`);
			}
		});
	}
	ok('[路由器程序] 正则次数限制：不超过 255、{m,n} 不超过 15（长的用 re_n）', !big.length, big.join('；'));
}
// 11/29（-3）：ucode 的正则 ^ $ 认每一行，输入检查改用 re_all（整串对上）。用到的地方一定要有它（没声明的函数编译不报错、运行到才报）
{
	const base = fs.readFileSync(path.join(dir, '00-base.uc'), 'utf8'), lib = fs.readFileSync(path.join(dir, '../lib/lib.uc'), 'utf8');
	const miss = [];
	for (const n of ['re_all', 're_n', 'mac17']) if (!new RegExp('^function ' + n + '\\(', 'm').test(base)) miss.push('00-base.uc 没有 ' + n);
	for (const n of ['re_all', 'mac17']) if (!new RegExp('^function ' + n + '\\(', 'm').test(lib) || !new RegExp('export \\{[^}]*\\b' + n + '\\b').test(lib)) miss.push('lib.uc 没有导出 ' + n);
	for (const f of fs.readdirSync(path.join(dir, '../bin'))) {
		const s = fs.readFileSync(path.join(dir, '../bin', f), 'utf8');
		if (!s.startsWith('#!/usr/bin/ucode')) continue;
		if (/(?<![\w.])re_all\(/.test(s) && !/^function re_all\(/m.test(s)) miss.push(f + ' 用了 re_all 没声明');
		if (/\bL\.(re_all|mac17)\(/.test(s) && !/import \* as L from 'cmcp\.lib'/.test(s)) miss.push(f + ' 用了 L.re_all / L.mac17 没引入共用库');
		if (/(?<![\w.])mac17\(/.test(s) && !/^function mac17\(/m.test(s)) miss.push(f + ' 用了 mac17 没声明');
	}
	// 两头锚定的检查（^…$）不能再直接用 match：ucode 默认按行，「随便什么\n合格的」也对得上
	const raw = [];
	for (const f of [...files.map((x) => path.join(dir, x)), path.join(dir, '../lib/lib.uc'), ...fs.readdirSync(path.join(dir, '../bin')).map((x) => path.join(dir, '../bin', x))]) {
		const src = fs.readFileSync(f, 'utf8');
		if (!src.startsWith('#!/usr/bin/ucode') && !f.endsWith('.uc')) continue;
		src.split('\n').forEach((l, i) => { if (!/^\s*\/\//.test(l) && /(?<![\w.])match\((?:[^,()]|\((?:[^()]|\([^()]*\))*\))*,\s*\/\^(?:\\.|\[(?:\\.|[^\]])*\]|[^\/\\\[])*\$\/[is]*\)/.test(l)) raw.push(path.basename(f) + ':' + (i + 1)); });
	}
	ok('[路由器程序] 输入检查用 re_all（整串对上），re_all 都有声明', !miss.length && !raw.length, [...miss, ...raw.slice(0, 20)].join('；'));
}
// 11/28：拼好的路由器程序和 src/bin 下的 ucode 小工具都要能编译（一处注释把后面的 } 吃掉了，上面两项检查都没发现，接口全挂）。要 UCODE 才查
if (process.env.UCODE) {
	const { spawnSync } = await import('child_process');
	const bins = fs.readdirSync(path.join(dir, '../bin')).filter((f) => /^#!\/usr\/bin\/ucode/.test(fs.readFileSync(path.join(dir, '../bin', f), 'utf8')));
	const bad = [];
	for (const f of [path.join(dir, '../www/cgi-bin/mcp'), ...bins.map((b) => path.join(dir, '../bin', b))]) {
		const r = spawnSync('sh', ['-c', process.env.UCODE + ' -c -o /dev/null ' + JSON.stringify(f)], { encoding: 'utf8' });
		if (r.status !== 0) bad.push(path.basename(f) + '：' + (r.stderr || r.stdout).split('\n').slice(0, 2).join(' '));
	}
	ok(`[路由器程序] 拼好的接口程序和 ${bins.length} 个 ucode 小工具都能编译`, !bad.length, bad.join('；'));
}
// OpenWrt 22.03 和 23.05.0–23.05.2 自带的 ucode（2022-12、2023-06）比测试用的旧：from、as 是保留字，变量叫这个名字整个程序都读不了（6.0.2–6.3.0 就这样，12/23 才发现）；
// 22.03 的 unshift 往空数组前面插没反应、一次插几个顺序是反的。用真的旧版跑全部测试：私有仓库 tools/1223/old-ucode.sh
{
	const bins = fs.readdirSync(path.join(dir, '../bin')).filter((f) => /^#!\/usr\/bin\/ucode/.test(fs.readFileSync(path.join(dir, '../bin', f), 'utf8'))).map((f) => path.join(dir, '../bin', f));
	const bad = [];
	for (const f of [...files.map((x) => path.join(dir, x)), path.join(dir, '../lib/lib.uc'), ...bins]) strip(fs.readFileSync(f, 'utf8')).split('\n').forEach((l, i) => {
		if (/^\s*import\b/.test(l)) return;
		if (/(?<![\w$.])(from|as)(?![\w$])(?!\s*:(?!:))/.test(l)) bad.push(`${path.basename(f)}:${i + 1} ${l.trim().slice(0, 70)}`);
		if (/(?<![\w$.])unshift\(/.test(l)) bad.push(`${path.basename(f)}:${i + 1} unshift`);
	});
	// 22.03.0–22.03.2 的正则不认 \\x01 这种写法（会当成普通字母，把名字里的字删掉）：用 [[:cntrl:]]
	for (const f of [...files.map((x) => path.join(dir, x)), path.join(dir, '../lib/lib.uc'), ...bins]) fs.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (!/^\s*(\/\/|\*|\/\*)/.test(l) && /\/[^\/]*\\x[0-9a-f]{2}[^\/]*\/[gis]*/.test(l.replace(/\/\/ .*$/, ''))) bad.push(`${path.basename(f)}:${i + 1} 正则里的 \\x`); });
	ok('[路由器程序] 没用旧版 ucode（OpenWrt 22.03、23.05.0–23.05.2）不认的写法：变量叫 from / as、unshift、正则里的 \\x01', !bad.length, bad.join('；'));
}
console.log(results.map(([n, c, note]) => (c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '（' + String(note).slice(0, 600) + '）')).join('\n'));
const pass = results.filter((x) => x[1]).length;
console.log(`\n通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
