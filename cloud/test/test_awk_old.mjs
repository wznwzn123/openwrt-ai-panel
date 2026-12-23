// 老版 BusyBox（1.33 及更早：OpenWrt 21.02、19.07、18.06）的 awk 把「变量 空格 左括号」当成调用函数，报「Call to undefined function」。
// 用户 12/23 19:35 转来的上报：install.sh 里 `s = s (s == "" ? …)`，v6.2.3 起老系统装了代理插件的装不上、更新不上。
// 查安装包里所有 awk 程序；给了 OLD_BUSYBOX（老版 busybox 的路径）再真的跑一遍那几句。用法：node test/test_awk_old.mjs
import fs from 'fs'; import path from 'path'; import { execFileSync, spawnSync } from 'child_process';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
let pass = 0, n = 0; const ok = (t, c, note) => { n++; if (c) pass++; else console.log('✗ ' + t + (note ? '：' + note : '')); };
const files = execFileSync('git', ['ls-files', 'install.sh', 'uninstall.sh', 'src'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && !/^src\/www|^src\/panel\/|\.(png|html|css|js)$/.test(f));
const KW = new Set('if while for in print printf return else exit do getline delete func function and not or substr index length split match sub gsub sprintf tolower toupper int system close'.split(' '));
export function scan(src) {
	const bad = [], re = /awk\b[^'\n|]*(\\?')/g; let m;
	while ((m = re.exec(src))) {
		const i = re.lastIndex, j = src.indexOf(m[1], i); if (j < 0) break;
		const t = src.slice(i, j).replace(/\\?"(?:[^"\\]|\\.)*?\\?"/g, '""');
		for (const h of t.matchAll(/(?<![\w$.])([A-Za-z_]\w*)[ \t]+\(/g)) if (!KW.has(h[1])) bad.push((src.slice(0, i).match(/\n/g) || []).length + 1 + ' 行 ' + h[0]);
		re.lastIndex = j + 1;
	}
	return bad;
}
ok('查得出老写法', scan(`x | awk 'NF { s = s (s == "" ? "" : "、") $0 } END { printf "%s", s }'`).length === 1);
ok('新写法不算', scan(`x | awk 'NF { s = (s == "" ? "" : s "、") $0 } END { printf "%s", s }'`).length === 0);
let c = 0; for (const f of files) { const s = fs.readFileSync(path.join(ROOT, f), 'utf8'); if (!s.includes('awk')) continue; c++; const b = scan(s); ok(f, !b.length, b.join('；')); }
ok('查了 10 个以上的文件', c > 10, c);
// 真的跑：把几个「、」连起来
const J = `NF { s = (s == "" ? "" : s "、") $0 } END { printf "%s", s }`;
for (const bb of (process.env.OLD_BUSYBOX || '').split(':').filter(Boolean)) { const r = spawnSync(bb, ['awk', J], { input: 'OpenClash\n\nSSR Plus+\n', encoding: 'utf8' }); ok('老版 awk 跑得过 ' + bb, r.status === 0 && r.stdout === 'OpenClash、SSR Plus+', r.stdout + r.stderr); }
for (const f of ['install.sh', 'src/bin/cmcp-files', 'src/bin/cmcp-hot', 'src/bin/cmcp-update']) ok(f + ' 用的是这一句', fs.readFileSync(path.join(ROOT, f), 'utf8').includes(J));
console.log(`通过 ${pass}/${n}`); process.exit(pass === n ? 0 : 1);
