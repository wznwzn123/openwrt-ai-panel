// 官网脚本和样式带版本号（用户 12/02 选）：页面里的 /k/文件 打包时加 ?v=内容摘要；对得上长期缓存，不带的每次问一下、没变回 304
import { load, memStorage } from './load.mjs';
import { KIT_FILES, HOME, HELP, APP, HELP_EN } from '../site.js';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
globalThis.fetch = async () => new Response('{}');
const env = { BASE_DOMAIN: 'example.com', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50' };
const ns = (Cls) => { const o = new Map(); return { idFromName: (n) => n, get(id) { if (!o.has(id)) o.set(id, new Cls({ storage: memStorage() }, env)); return o.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const req = (p, h = {}) => mod.default.fetch(new Request('https://example.com' + p, { headers: h }), env, { waitUntil() {} });
const h = KIT_FILES['mx.js'].h;
ok('每个文件都有 10 位摘要', Object.values(KIT_FILES).every((f) => /^[0-9a-f]{10}$/.test(f.h)));
for (const [n, html] of [['首页', HOME], ['常见问题', HELP], ['账号页', APP], ['英文常见问题', HELP_EN]]) {
	const refs = [...html.matchAll(/["'(]\/k\/([A-Za-z0-9_./-]+)(\?v=([0-9a-f]+))?["')]/g)];
	ok(n + '：页面里引用的 /k/ 文件都带对的版本号', refs.length && refs.every((m) => m[3] && KIT_FILES[m[1]] && KIT_FILES[m[1]].h === m[3]), refs.filter((m) => !m[3]).map((m) => m[1]).join(' '));
}
let r = await req('/k/mx.js?v=' + h);
ok('带对的版本号：长期缓存', r.status === 200 && /immutable/.test(r.headers.get('cache-control')) && (await r.text()).length > 1000, r.headers.get('cache-control'));
r = await req('/k/mx.js?v=0000000000');
ok('版本号对不上（旧页面）：照样给新的，但每次都问', r.status === 200 && r.headers.get('cache-control') === 'no-cache');
r = await req('/k/mx.js');
ok('不带版本号：每次问一下，带 etag', r.status === 200 && r.headers.get('cache-control') === 'no-cache' && r.headers.get('etag') === '"' + h + '"');
r = await req('/k/mx.js', { 'if-none-match': '"' + h + '"' });
ok('没变：回 304、不带内容', r.status === 304 && !(await r.text()));
r = await req('/k/mx.js', { 'if-none-match': '"0000000000"' });
ok('变了：回 200 和新内容', r.status === 200);
r = await req('/k/nope.js?v=' + h);
ok('没有的文件 404', r.status === 404);
let pass = 0; for (const [n, c, note] of results) { if (c) pass++; console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '\n   ' + note)); }
console.log(`通过 ${pass}/${results.length}`);
process.exit(pass === results.length ? 0 : 1);
