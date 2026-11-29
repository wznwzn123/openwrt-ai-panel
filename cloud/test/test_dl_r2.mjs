// #115 多线路下载（用户 11/29 弹窗：官网存一份 + GitHub）：官网第一次从 GitHub 拿到安装包、补丁、App、cloudflared 就在 R2 存一份，
// 以后直接从 R2 发（GitHub 挂了也能下）；「最新版」先换成确切版本再存（同一版本的安装包和校验文件是一对）；长度不对、太大的不存；
// 没开 R2 照旧只走 GitHub；每 6 小时清理：正式版留最新 3 个、补丁留最新 3 个基础版本的、cloudflared 留最新 2 个
import { load, memStorage } from './load.mjs';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
// 假的 R2（只做用到的几个方法）
const mkR2 = () => {
	const m = new Map();
	return {
		m,
		async get(k) { const v = m.get(k); return v ? { body: new Blob([v]).stream(), size: v.byteLength } : null; },
		async put(k, v) { const b = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(await new Response(v).arrayBuffer()); m.set(k, b); },
		async list({ prefix, cursor, limit }) { const ks = [...m.keys()].filter((k) => k.startsWith(prefix)).sort(), i = cursor ? +cursor : 0, sl = ks.slice(i, i + (limit || 1000)); return { objects: sl.map((key) => ({ key, size: m.get(key).byteLength, uploaded: new Date('2026-11-30T00:00:00Z') })), truncated: i + sl.length < ks.length, cursor: String(i + sl.length) }; },
		async delete(ks) { for (const k of [].concat(ks)) m.delete(k); },
	};
};
let ghDown = false, tag = 'v6.0.2', calls = [];
const BODY = (u) => new TextEncoder().encode('FILE:' + u.replace(/^.*\/releases\//, ''));
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url;
	calls.push(url);
	if (url.includes('api.github.com') && url.endsWith('/releases/latest')) return tag ? new Response(JSON.stringify({ tag_name: tag, published_at: '2026-11-29T00:00:00Z', body: '更新' })) : new Response('{"message":"rate"}', { status: 403 });
	if (url.startsWith('https://raw.githubusercontent.com/')) return new Response('nf', { status: 404 });
	if (ghDown) throw new Error('github down');
	if (/\/releases\/(download|latest\/download)\//.test(url)) {
		if (url.includes('/2025.8.8/')) return new Response('x', { headers: { 'content-length': String(200 * 1024 * 1024) } }); // 太大
		if (url.includes('/2025.9.9/')) return new Response('abc', { headers: { 'content-length': '10' } }); // 只给了一部分
		const b = BODY(url);
		return new Response(b, { headers: { 'content-length': String(b.byteLength) } });
	}
	return new Response('{}');
};
const mkEnv = (F) => {
	const env = { BASE_DOMAIN: 'panel.example', VAPID_PUB: '', VAPID_PRIV: '', ADMIN_KEY: 'admin-key-1234567890', GITHUB_REPO: 'wznwzn123/openwrt-ai-panel', ...(F ? { F } : {}) };
	const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
	env.W = ns(mod.Watch); env.H = ns(mod.Hub);
	return env;
};
const get = async (env, p, method = 'GET') => { const r = await mod.default.fetch(new Request('https://panel.example' + p, { method }), env); return { st: r.status, t: await r.text(), h: r.headers }; };
const ghHits = () => calls.filter((u) => u.startsWith('https://github.com/')).length;

const F = mkR2(), env = mkEnv(F);
// 最新版的安装包：按版本去拿、按版本存
calls = [];
let r = await get(env, '/dl/openwrt-claude-panel-hosted.tar.gz');
ok('最新版：先换成确切版本去 GitHub 拿（releases/download/v6.0.2/…）', r.st === 200 && r.t === 'FILE:download/v6.0.2/openwrt-claude-panel-hosted.tar.gz' && calls.some((u) => u.endsWith('/releases/download/v6.0.2/openwrt-claude-panel-hosted.tar.gz')), JSON.stringify([r.st, r.t, calls]));
ok('存了一份：r/v6.0.2/文件名', F.m.has('r/v6.0.2/openwrt-claude-panel-hosted.tar.gz'));
ok('长度、类型、文件名照样带上', r.h.get('content-length') === String(r.t.length) && r.h.get('content-type') === 'application/gzip' && /openwrt-claude-panel-hosted\.tar\.gz/.test(r.h.get('content-disposition') || ''));
await get(env, '/dl/SHA256SUMS'); await get(env, '/dl/SHA256SUMS.sig2');
// GitHub 挂了：照样从 R2 发
ghDown = true; calls = [];
r = await get(env, '/dl/openwrt-claude-panel-hosted.tar.gz');
const r2 = await get(env, '/dl/SHA256SUMS');
ok('GitHub 挂了：安装包和校验文件照样从官网存的那份发', r.st === 200 && r.t === 'FILE:download/v6.0.2/openwrt-claude-panel-hosted.tar.gz' && r2.st === 200 && r2.t === 'FILE:download/v6.0.2/SHA256SUMS' && ghHits() === 0, JSON.stringify([r.st, r2.st, calls]));
ok('从 R2 发的带长度', r.h.get('content-length') === String(r.t.length));
r = await get(env, '/dl/openwrt-claude-panel-ai-full.tar.gz');
ok('GitHub 挂了、官网也没存过的：照旧回「还没有发布这个安装包」', r.st === 404 && /还没有发布这个安装包/.test(r.t));
ghDown = false;
// 尝鲜版、补丁、App、cloudflared
r = await get(env, '/dl/t/v6.0.3/SHA256SUMS');
ok('尝鲜版：r/v6.0.3/', r.st === 200 && F.m.has('r/v6.0.3/SHA256SUMS'));
r = await get(env, '/dl/h/hot-6.0.2-4/hot.tar.gz');
ok('补丁：r/hot-6.0.2-4/', r.st === 200 && F.m.has('r/hot-6.0.2-4/hot.tar.gz'));
r = await get(env, '/app/router-panel.apk');
ok('App：按现在的版本存 r/v6.0.2/router-panel.apk，类型照旧', r.st === 200 && F.m.has('r/v6.0.2/router-panel.apk') && r.h.get('content-type') === 'application/vnd.android.package-archive', JSON.stringify([...F.m.keys()]));
r = await get(env, '/dl/cfd/2025.1.0/cloudflared-linux-arm64');
ok('cloudflared：r/cfd/2025.1.0/cloudflared-linux-arm64', r.st === 200 && F.m.has('r/cfd/2025.1.0/cloudflared-linux-arm64'));
ghDown = true;
ok('GitHub 挂了：补丁、App、cloudflared 都还能下', (await get(env, '/dl/h/hot-6.0.2-4/hot.tar.gz')).st === 200 && (await get(env, '/app/router-panel.apk')).st === 200 && (await get(env, '/dl/cfd/2025.1.0/cloudflared-linux-arm64')).st === 200);
ghDown = false;
// 长度不对、太大的不存
r = await get(env, '/dl/cfd/2025.9.9/cloudflared-linux-arm64');
ok('GitHub 只给了一部分（长度对不上）：照样转给路由器（它会校验），但不存', r.st === 200 && !F.m.has('r/cfd/2025.9.9/cloudflared-linux-arm64'));
r = await get(env, '/dl/cfd/2025.8.8/cloudflared-linux-arm64');
ok('超过 100 MB 的：照旧转发，不存', r.st === 200 && !F.m.has('r/cfd/2025.8.8/cloudflared-linux-arm64'));
// 问不到版本：照旧转发 latest、不存
tag = ''; const F2 = mkR2(), env2 = mkEnv(F2);
calls = [];
r = await get(env2, '/dl/SHA256SUMS');
ok('问不到最新版本：照旧转发 GitHub 的 latest，不存', r.st === 200 && r.t === 'FILE:latest/download/SHA256SUMS' && F2.m.size === 0, JSON.stringify([r.t, [...F2.m.keys()]]));
tag = 'v6.0.2';
// 没开 R2：照旧只走 GitHub
const env3 = mkEnv(null);
r = await get(env3, '/dl/openwrt-claude-panel-hosted.tar.gz');
ok('没开 R2：照旧从 GitHub 转发', r.st === 200 && r.t === 'FILE:download/v6.0.2/openwrt-claude-panel-hosted.tar.gz');
// 清理
const F4 = mkR2();
for (const v of ['6.0.0', '6.0.1', '6.0.2', '6.0.3', '5.3.1']) F4.m.set('r/v' + v + '/SHA256SUMS', new Uint8Array([1]));
for (const t of ['hot-6.0.0-9', 'hot-6.0.1-4', 'hot-6.0.2-3', 'hot-6.0.2-4', 'hot-6.0.3-0', 'hot-5.3.1-1']) F4.m.set('r/' + t + '/hot.tar.gz', new Uint8Array([1]));
for (const v of ['2024.12.2', '2025.1.0', '2025.2.1']) F4.m.set('r/cfd/' + v + '/cloudflared-linux-arm64', new Uint8Array([1]));
F4.m.set('u/abc/photo.jpg', new Uint8Array([1]));
F4.m.set('r/junk', new Uint8Array([1]));
const env4 = mkEnv(F4);
await mod.default.scheduled({}, env4);
const keys = [...F4.m.keys()].sort();
ok('清理：正式版留最新 3 个（6.0.3、6.0.2、6.0.1）', ['r/v6.0.3/SHA256SUMS', 'r/v6.0.2/SHA256SUMS', 'r/v6.0.1/SHA256SUMS'].every((k) => keys.includes(k)) && !keys.includes('r/v6.0.0/SHA256SUMS') && !keys.includes('r/v5.3.1/SHA256SUMS'), JSON.stringify(keys));
ok('清理：补丁留最新 3 个基础版本的（6.0.3、6.0.2 两个、6.0.1）', ['r/hot-6.0.3-0/hot.tar.gz', 'r/hot-6.0.2-3/hot.tar.gz', 'r/hot-6.0.2-4/hot.tar.gz', 'r/hot-6.0.1-4/hot.tar.gz'].every((k) => keys.includes(k)) && !keys.includes('r/hot-6.0.0-9/hot.tar.gz') && !keys.includes('r/hot-5.3.1-1/hot.tar.gz'), JSON.stringify(keys));
ok('清理：cloudflared 留最新 2 个', keys.includes('r/cfd/2025.2.1/cloudflared-linux-arm64') && keys.includes('r/cfd/2025.1.0/cloudflared-linux-arm64') && !keys.includes('r/cfd/2024.12.2/cloudflared-linux-arm64'), JSON.stringify(keys));
ok('清理：用户发的文件（u/）不碰，r/ 下认不出来的删掉', keys.includes('u/abc/photo.jpg') && !keys.includes('r/junk'), JSON.stringify(keys));
// 定时任务里每 6 小时最多清一次
const F5 = mkR2(); F5.m.set('r/junk', new Uint8Array([1])); const env5 = mkEnv(F5);
await mod.default.scheduled({}, env5);
ok('定时任务会清理', !F5.m.has('r/junk'));
F5.m.set('r/junk', new Uint8Array([1]));
await mod.default.scheduled({}, env5);
ok('6 小时内不再清第二次', F5.m.has('r/junk'));

// 后台「官网存的安装包」（用户 11/30「后台按钮要做」）：列出来、清掉某个标签；只有管理员
{
	const F6 = mkR2(), env6 = mkEnv(F6);
	for (const k of ['r/v6.0.2/SHA256SUMS', 'r/v6.0.2/openwrt-claude-panel-hosted.tar.gz', 'r/hot-6.0.2-4/hot.tar.gz', 'r/hot-6.0.2-10/hot.tar.gz', 'r/cfd/2025.1.0/cloudflared-linux-arm64', 'r/junk', 'u/x/photo.jpg']) F6.m.set(k, new Uint8Array(2048));
	const adm = async (p, b) => { const r = await mod.default.fetch(new Request('https://panel.example/api/admin/' + p, { method: b ? 'POST' : 'GET', headers: { authorization: 'Bearer admin-key-1234567890', 'content-type': 'application/json', origin: 'https://panel.example' }, body: b ? JSON.stringify(b) : undefined }), env6); return { st: r.status, j: await r.json() }; };
	let r = await adm('dlcache');
	const tags = (r.j.list || []).map((x) => x.tag);
	ok('后台列出官网存的：正式版、补丁（新的在前）、cloudflared；认不出来的和用户文件不列', JSON.stringify(tags) === JSON.stringify(['v6.0.2', 'hot-6.0.2-10', 'hot-6.0.2-4', 'cfd/2025.1.0']), JSON.stringify(tags));
	const v = (r.j.list || [])[0];
	ok('每个标签：几个文件、多大、什么时候存的', v && v.n === 2 && v.size === 4096 && v.at > 0, JSON.stringify(v));
	r = await adm('dlcache/clear', { tag: 'v6.0.2' });
	ok('清掉 v6.0.2：只删这个标签下的', r.st === 200 && r.j.n === 2 && !F6.m.has('r/v6.0.2/SHA256SUMS') && F6.m.has('r/hot-6.0.2-4/hot.tar.gz') && F6.m.has('u/x/photo.jpg'), JSON.stringify(r));
	r = await adm('dlcache/clear', { tag: '../u' });
	ok('标签不对：不删', r.st === 400 && F6.m.has('u/x/photo.jpg'));
	r = await adm('dlcache/clear', { tag: 'hot-6.0.2-1' });
	ok('清 hot-6.0.2-1 不会连带 hot-6.0.2-10', r.st === 200 && r.j.n === 0 && F6.m.has('r/hot-6.0.2-10/hot.tar.gz'));
	const nr = await mod.default.fetch(new Request('https://panel.example/api/admin/dlcache'), env6);
	ok('没登录后台：不给看', nr.status === 401 || nr.status === 403, String(nr.status));
	const r7 = await (async () => { const e7 = mkEnv(null); const x = await mod.default.fetch(new Request('https://panel.example/api/admin/dlcache', { headers: { authorization: 'Bearer admin-key-1234567890' } }), e7); return x.json(); })();
	ok('没开文件存储：告诉后台（不显示这一块）', r7.off === true, JSON.stringify(r7));
	// 清掉以后：再下载就重新从 GitHub 拿、重新存
	ghDown = false; tag = 'v6.0.2';
	await mod.default.fetch(new Request('https://panel.example/dl/SHA256SUMS'), env6);
	ok('清掉以后再下载：重新从 GitHub 拿、重新存', F6.m.has('r/v6.0.2/SHA256SUMS'));
}
let pass = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || !note ? '' : '  ← ' + String(note).slice(0, 300))); if (c) pass++; }
console.log((pass === results.length ? '通过 ' : '失败 ') + pass + '/' + results.length);
process.exit(pass === results.length ? 0 : 1);
