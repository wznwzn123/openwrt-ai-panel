// 热补丁（官网这边）：/api/router/hot?v= 找这个版本最新的 hot-版本-编号；/dl/h/标签/文件 只转发补丁的三个文件
import './nonet.mjs'; // 测试默认不许连外网（#113）
import { load, memStorage } from './load.mjs';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const GH = []; let limited = false, PKG = null, PKGN = 0;
// 补丁包（限流时说明从包里的 hot.json 读：用户 11/28 17:04）
{
	const fs = await import('fs'), os = await import('os'), path = await import('path'), { execSync } = await import('child_process');
	const d = fs.mkdtempSync(path.join(os.tmpdir(), 'hotpk-'));
	fs.mkdirSync(d + '/root/www', { recursive: true }); fs.writeFileSync(d + '/root/www/x', 'x');
	fs.writeFileSync(d + '/hot.json', JSON.stringify({ base: '6.0.2', n: 1, notes: '修好了小组件\n第二行' }));
	execSync('touch -d @' + (Math.floor(Date.now() / 1000) + 60) + ' hot.json && tar czf p.tgz ./root ./hot.json', { cwd: d }); // 包是分批上线以后打的
	PKG = fs.readFileSync(d + '/p.tgz'); fs.rmSync(d, { recursive: true, force: true });
}
let renamed = false, flaky = 0, down = false; // flaky：hot-6.0.0-6 的下载地址先出错几次；down：GitHub 下载地址全出错
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url; GH.push(url);
	// 仓库改名以后：旧名的网页和下载地址一律先 301 到新名（11/29：hub 以前把这个 301 也当成「有这个补丁」）
	if (renamed && /^https:\/\/github\.com\/wznwzn123\/openwrt-claude-panel\//.test(url)) return new Response(null, { status: 301, headers: { location: url.replace('/openwrt-claude-panel/', '/openwrt-ai-panel/') } });
	if (renamed && init.method === 'HEAD' && /openwrt-ai-panel\/releases\/download\/hot-6\.0\.4-1\/SHA256SUMS\.sig2$/.test(url)) return new Response(null, { status: 302, headers: { location: 'https://release-assets.githubusercontent.com/x' } });
	if (url.includes('api.github.com') && limited) return new Response('rate limited', { status: 403 });
	if (init.method === 'HEAD' && down) return new Response('busy', { status: 503 });
	if (init.method === 'HEAD' && flaky > 0 && /\/hot-6\.0\.0-6\/SHA256SUMS\.sig2$/.test(url)) { flaky--; return new Response('busy', { status: 503 }); }
	if (url.includes('api.github.com') && url.includes('/releases?')) return new Response(JSON.stringify([
		{ tag_name: 'v6.0.0', body: '正式版' }, { tag_name: 'hot-6.0.0-1', body: '修了订阅页\n细节' }, { tag_name: 'hot-6.0.0-3', body: '加了横幅公告\n…' },
		{ tag_name: 'hot-6.0.0-4', body: '草稿', draft: true }, { tag_name: 'hot-5.2.3-9', body: '老版本的' }]));
	if (url.includes('/releases/download/hot-6.0.0-3/hot.tar.gz')) return new Response('TGZ');
	if (url.includes('/releases/download/hot-6.0.2-1/hot.tar.gz') && PKG) { PKGN++; return new Response(PKG); }
	if (url.includes('/releases/download/hot-6.0.0-5/hot.tar.gz') && PKG) return new Response(PKG);
	if (init.method === 'HEAD' && /\/releases\/download\/hot-(6\.0\.0-[1-5]|6\.0\.2-1)\/SHA256SUMS\.sig2$/.test(url)) return new Response(null, { status: 302, headers: { location: 'https://objects.example/x' } });
	return new Response('nope', { status: 404 });
};
const env = { BASE_DOMAIN: 'panel.example', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'k'.repeat(20), VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const get = async (p) => { const r = await mod.default.fetch(new Request('https://panel.example' + p), env); return { st: r.status, t: await r.text() }; };
let r = await get('/api/router/hot?v=6.0.0'), j = JSON.parse(r.t);
ok('6.0.0 最新的补丁是第 3 个（草稿不算、别的版本不算），说明取第一行；顺着试到第 5 个', j.ok && j.n === 5 && j.tag === 'hot-6.0.0-5', r.t);
j = JSON.parse((await get('/api/router/hot?v=6.0.1')).t);
ok('没有补丁的版本：n = 0', j.ok && j.n === 0);
ok('版本号不对：拒绝', (await get('/api/router/hot?v=../x')).st === 400);
// 用户 11/27：紧急补丁不用等 6 小时——路由器每 30 分钟问公告时，官网顺便说这个版本最新的热补丁是第几个
j = JSON.parse((await get('/api/notices?v=6.0.0&k=h')).t);
ok('公告接口顺便带上这个版本最新的热补丁编号', j.ok && j.hot === 5, JSON.stringify(j));
j = JSON.parse((await get('/api/notices?v=5.3.1&k=h')).t);
ok('没有补丁的版本：hot = 0', j.ok && j.hot === 0, JSON.stringify(j));
j = JSON.parse((await get('/api/notices')).t);
ok('老版本不带版本号：不带 hot', j.ok && !('hot' in j), JSON.stringify(j));
r = await get('/dl/h/hot-6.0.0-3/hot.tar.gz');
ok('下载中转：补丁文件', r.st === 200 && r.t === 'TGZ');
ok('只转发补丁的三个文件', (await get('/dl/h/hot-6.0.0-3/install.sh')).st === 404 && (await get('/dl/h/v6.0.0/hot.tar.gz')).st === 404);
// 用户 11/27：刚发的补丁，列表还在缓存里（10 分钟）——顺着编号试下一个的下载地址，马上能查到
{
	const j4 = JSON.parse((await get('/api/router/hot?v=6.0.0')).t);
	ok('列表里最新是第 3 个，但第 4、5 个已经能下载：马上查到第 5 个', j4.ok && j4.n === 5 && j4.tag === 'hot-6.0.0-5', JSON.stringify(j4));
	const j5 = JSON.parse((await get('/api/router/hot?v=6.0.1')).t);
	ok('没有补丁的版本：试一下第 1 个没有，还是 0', j5.ok && j5.n === 0, JSON.stringify(j5));
}
// 11/27 线上：GitHub 接口被限流（403）时官网返回 502，路由器一直装不上补丁
limited = true; GH.length = 0;
j = JSON.parse((await get('/api/router/hot?v=6.0.0')).t);
ok('GitHub 接口限流：用上次存的列表，再顺着编号试下载地址，找到第 5 个', j.ok && j.n === 5 && j.tag === 'hot-6.0.0-5', JSON.stringify(j));
ok('限流时只从第 4 个往后试（存过的不再试）', !GH.some((u) => u.includes('hot-6.0.0-3/SHA256SUMS.sig2')) && GH.some((u) => u.includes('hot-6.0.0-6/')), GH.join(' '));
j = JSON.parse((await get('/api/router/hot?v=6.0.2&h=0&k=i:aaaaaaaaaaaaaaaa&f=1')).t);
ok('限流时存的列表里没有的版本：也能试出来（点了「检查更新」的直接拿到）', j.ok && j.n === 1 && j.tag === 'hot-6.0.2-1', JSON.stringify(j));
ok('限流时探测出来的补丁：说明从补丁包里读（第一行）', j.notes === '修好了小组件', JSON.stringify(j));
{ const n0 = PKGN; await get('/api/router/hot?v=6.0.2&h=0&k=i:aaaaaaaaaaaaaaaa&f=1'); ok('补丁包只下一次', n0 === 1 && PKGN === 1, n0 + ' ' + PKGN); }
{ const a = await mod.default.fetch(new Request('https://panel.example/api/admin/hot', { headers: { authorization: 'Bearer ' + 'k'.repeat(20) } }), env); const t = await a.text();
  ok('后台「补丁」页：限流时探测出来的补丁也有说明', a.status === 200 && t.includes('修好了小组件'), t.slice(0, 300));
  ok('后台「补丁」页：存的列表里没有的新版本（6.0.2）也列出来', JSON.parse(t).list.some((x) => x.base === '6.0.2' && x.n === 1 && x.notes === '修好了小组件'), t.slice(0, 300)); }
j = JSON.parse((await get('/api/router/hot?v=6.0.2')).t);
ok('刚发的补丁还在分批：老的 cmcp-hot（不带参数）先不给', j.ok && j.n === 0, JSON.stringify(j));
j = JSON.parse((await get('/api/router/hot?v=6.0.1')).t);
ok('限流时没有补丁的版本：n = 0', j.ok && j.n === 0, JSON.stringify(j));
j = JSON.parse((await get('/api/notices?v=6.0.0&k=h')).t);
ok('限流时公告接口也带对补丁编号', j.ok && j.hot === 5, JSON.stringify(j));
// 12/03 第 5 项：限流时顺着试下载地址，GitHub 偶尔出错（5xx），以前整个接口回 502
flaky = 1;
r = await get('/api/router/hot?v=6.0.0'); j = JSON.parse(r.t);
ok('限流时 GitHub 下载地址出错一次：再试一次，照常找到第 5 个', r.st === 200 && j.ok && j.n === 5 && flaky === 0, r.st + ' ' + r.t);
flaky = 5;
r = await get('/api/router/hot?v=6.0.0'); j = JSON.parse(r.t);
ok('限流时 GitHub 一直出错：用已经知道的（存的列表 + 已经试出来的），不回 502', r.st === 200 && j.ok && j.n === 5, r.st + ' ' + r.t);
flaky = 0; down = true;
r = await get('/api/router/hot?v=6.0.0'); j = JSON.parse(r.t);
ok('限流时下载地址全出错：用上次存的列表（第 3 个），不回 502', r.st === 200 && j.ok && j.n === 3, r.st + ' ' + r.t);
r = await get('/api/router/hot?v=6.0.7');
ok('这个版本一个补丁都不知道、又查不了：照旧回 502（不能说成没有补丁）', r.st === 502, r.st + ' ' + r.t);
down = false;
r = await get('/api/router/hot?v=6.0.0'); j = JSON.parse(r.t);
ok('GitHub 好了：出错时的结果没缓存，马上又找到第 5 个', j.ok && j.n === 5, r.t);
// 仓库改名以后（旧名一律 301 到新名）：跟着跳到新名再看，不能把 301 当成有补丁
renamed = true;
j = JSON.parse((await get('/api/router/hot?v=6.0.4&h=0&k=i:aaaaaaaaaaaaaaaa&f=1')).t);
ok('改名以后：旧地址 301 到新名，只认新名下真有的补丁（6.0.4 只有 V1，不会冒出一串不存在的）', j.ok && j.n === 1, JSON.stringify(j));
renamed = false;
let fail = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 300))); if (!c) fail++; }
console.log(`\n${results.length - fail}/${results.length} 通过`);
process.exit(fail ? 1 : 0);
