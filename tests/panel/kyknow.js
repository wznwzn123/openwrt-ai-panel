// かぐや 自己的资料库：找不找得准（考题 kyknow.txt），资料库里没有的不能硬答；天气、百科的说法认不认得。页面上的在 kyweb.js
const fs = require('fs'), path = require('path'), R = (f) => fs.readFileSync(path.join(__dirname, '../../src/panel', f), 'utf8');
const { kbFind, kbIndex, kbSure, KB_NEAR } = new Function(R('41-kgnlu.js') + R('42-kyknow.js').replace(/^KY_DO\..*$/gm, '') + ';return { kbFind, kbIndex, kbSure, KB_NEAR };')();
const items = JSON.parse(fs.readFileSync(process.env.KB_JSON || path.join(__dirname, '../../src/www/panel/kb.json'), 'utf8')).items, ix = kbIndex(items), ids = new Set(items.map((x) => x.id));
let n = 0, top1 = 0, top3 = 0, no = 0, noOk = 0, ans = 0, wrong = [], miss = [];
for (const L of fs.readFileSync(process.env.KB_TXT || path.join(__dirname, 'kyknow.txt'), 'utf8').split('\n')) {
	if (!L.trim() || L[0] === '#') continue; const [q, e] = L.split(' => ').map((x) => x.trim()), r = kbFind(q, ix), t = r[0] || { s: 0, x: {} };
	if (e === '-') { no++; if (!kbSure(r)) noOk++; else wrong.push(`${q}  资料库里没有，却答了 ${t.x.id} ${t.s.toFixed(2)}`); continue; }
	const w = e.split('|'); w.forEach((x) => { if (!ids.has(x)) throw new Error('考题里写的编号没有：' + x); }); n++;
	const a = w.includes(t.x.id), b = r.slice(0, 3).some((x) => w.includes(x.x.id) && x.s >= KB_NEAR); if (a) top1++; if (b) top3++; if (kbSure(r)) { ans++; if (!a) wrong.push(`${q}  要 ${e}  答了 ${t.x.id} ${t.s.toFixed(2)}`); }
	if (!b) miss.push(`${q}  要 ${e}  得 ${r.slice(0, 3).map((x) => x.x.id + ' ' + x.s.toFixed(2)).join('，')}`); else if (process.argv[2] === '-v' && !a) miss.push(`（在前三）${q}  要 ${e}  得 ${r.slice(0, 3).map((x) => x.x.id + ' ' + x.s.toFixed(2)).join('，')}`);
}
console.log(`${n} 句：第一条就对 ${top1}（${(top1 / n * 100).toFixed(1)}%），前三条里有 ${top3}（${(top3 / n * 100).toFixed(1)}%）；直接回答了 ${ans} 句`); console.log(`资料库里没有的 ${no} 句：没硬答 ${noOk}`); if (wrong.length) console.log('答错的：\n - ' + wrong.join('\n - ')); if (miss.length) console.log('没找到的：\n - ' + miss.join('\n - '));
// 正式门槛：教过的第一条对 95% 以上（上网知识 kynet.txt 90% 以上）、资料库里没有的不硬答；没教过的两批（-new.txt）只报分
if (!process.env.KB_TXT) {
	const sub = (f) => require('child_process').execFileSync(process.execPath, [__filename], { env: { ...process.env, KB_TXT: path.join(__dirname, f) } }).toString().split('\n').slice(0, 2), nt = sub('kynet.txt'), pc = +(/对 \d+（([\d.]+)%/.exec(nt[0]) || [])[1];
	nt.forEach((l) => console.log('上网知识：' + l)); const good = top1 / n >= 0.95 && noOk >= no - 1 && pc >= 90; console.log(good ? '通过' : '✗ 没过'); process.exitCode = good ? 0 : 1;
	sub('kyknow-new.txt').forEach((l) => console.log('没教过的：' + l)); sub('kynet-new.txt').forEach((l) => console.log('没教过的上网知识：' + l));
}
