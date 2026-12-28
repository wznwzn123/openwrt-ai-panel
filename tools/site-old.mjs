// 做 cloud/site-old.js：零点以前给访客看的上一版官网（说明在 cloud/golive.js）
// 用法：node tools/site-old.mjs <线上官网那版的代码目录>   先运行 node tools/build-site.mjs；只存跟这一版不一样的页面、截图和常见问题
//       node tools/site-old.mjs                            清成空的（不定时了）
import fs from 'fs';
import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
const old = process.argv[2], out = new URL('../cloud/site-old.js', import.meta.url), T = fs.mkdtempSync(path.join(os.tmpdir(), 'siteold-'));
const load = (f, n) => { const t = path.join(T, n + '.mjs'); fs.copyFileSync(f, t); return import(pathToFileURL(t).href); };
const o = { NEW: [], P: {}, CSP: {}, KIT: {}, IMG: {}, FAQ: null };
if (old) {
	const nw = (f) => new URL('../cloud/' + f, import.meta.url), od = (f) => path.join(old, 'cloud', f);
	const [A, B] = [await load(od('site.js'), 'a'), await load(nw('site.js'), 'b')];
	for (const k of Object.keys(A.CSP_SCRIPTS)) if (k !== 'ADMIN' && A[k] !== B[k]) { o.P[k] = A[k]; o.CSP[k] = A.CSP_SCRIPTS[k]; }
	o.NEW = Object.keys(B.CSP_SCRIPTS).filter((k) => !A.CSP_SCRIPTS[k]); // 上一版没有的页面：零点以前当没有
	for (const [f, x] of Object.entries(A.KIT_FILES)) if (!B.KIT_FILES[f] || B.KIT_FILES[f].h !== x.h) o.KIT[f] = x;
	for (const [f, x] of Object.entries(A.IMG_FILES)) if (!B.IMG_FILES[f] && Object.values(o.P).some((h) => h.includes('/img/' + f))) o.IMG[f] = x;
	const [fa, fb, ea, eb] = [await load(od('faq-default.js'), 'c'), await load(nw('faq-default.js'), 'd'), await load(od('faq-en.js'), 'e'), await load(nw('faq-en.js'), 'f')];
	const J = JSON.stringify, by = new Map(fb.FAQ_DEFAULT.map((x) => [x.id, J(x)]));
	if (J(fa.FAQ_CATS) !== J(fb.FAQ_CATS)) throw new Error('常见问题的分类变了，这个脚本没管');
	o.FAQ = { ids: fa.FAQ_DEFAULT.map((x) => x.id), zh: {}, en: {} };
	for (const x of fa.FAQ_DEFAULT) { if (by.get(x.id) !== J(x)) o.FAQ.zh[x.id] = x; if (J(ea.FAQ_EN[x.id]) !== J(eb.FAQ_EN[x.id])) o.FAQ.en[x.id] = ea.FAQ_EN[x.id] || null; }
}
fs.writeFileSync(out, '// 自动生成，不要直接改：node tools/site-old.mjs <线上官网那版的代码目录>，说明在 cloud/golive.js\nexport const OLD = ' + JSON.stringify(o) + ';\n');
fs.rmSync(T, { recursive: true });
console.log('site-old.js', fs.statSync(out).size, 'bytes', '页面', Object.keys(o.P).length, '新页面', o.NEW.join() || '无', '截图', Object.keys(o.IMG).length, '常见问题', o.FAQ ? Object.keys(o.FAQ.zh).length + ' 条中文 ' + Object.keys(o.FAQ.en).length + ' 条英文不一样' : '无');
