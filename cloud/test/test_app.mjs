// 安卓 App 的检查更新和安装包下载（从 GitHub Release 转过来）
import { load, memStorage } from './load.mjs';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
let rel = null, gh = 0, apiDown = false, allDown = false; const dl = [], raw = [];
let flaky = 0;
let metaDown = 0, avTry = 0; // app-version.json 暂时拿不到（回 503、429）
globalThis.fetch = async (input, init) => {
	let url = typeof input === 'string' ? input : input.url;
	// #115：官网知道最新版本以后按版本去拿（releases/download/v1.2.0/…），内容跟 latest 一样；HEAD 探测（看有没有新补丁）照旧
	if (rel && (init?.method || 'GET') !== 'HEAD' && url.startsWith('https://github.com/wznwzn123/openwrt-ai-panel/releases/download/' + rel.tag_name + '/')) url = url.replace('/download/' + rel.tag_name + '/', '/latest/download/');
	if (url.includes('api.github.com/repos/wznwzn123/openwrt-ai-panel/releases/latest')) { gh++; if (apiDown) return new Response('{"message":"API rate limit exceeded"}', { status: 403 }); return rel ? new Response(JSON.stringify(rel)) : new Response('{}', { status: 404 }); }
	if (url === 'https://github.com/wznwzn123/openwrt-ai-panel/releases/latest') { if (allDown) throw new Error('down'); return rel ? new Response('', { status: 302, headers: { location: 'https://github.com/wznwzn123/openwrt-ai-panel/releases/tag/' + rel.tag_name } }) : new Response('nf', { status: 404 }); }
	if (url.startsWith('https://raw.githubusercontent.com/wznwzn123/openwrt-ai-panel/')) { raw.push(url); return rel ? new Response(rel.body) : new Response('nf', { status: 404 }); }
	if (url.startsWith('https://github.com/wznwzn123/openwrt-ai-panel/releases/download/')) return rel && rel.assets.some((a) => url.endsWith('/' + a.name)) ? new Response(null, { status: 302, headers: { location: 'https://objects.example/x' } }) : new Response('nf', { status: 404 });
	if (url.startsWith('https://github.com/wznwzn123/openwrt-ai-panel/releases/latest/download/openwrt-claude-panel-') || url.endsWith('/latest/download/SHA256SUMS') || url.endsWith('/latest/download/SHA256SUMS.sig') || url.endsWith('/latest/download/SHA256SUMS.sig2')) { dl.push(url); if (flaky > 0) { flaky--; return new Response('busy', { status: 502 }); } return rel ? new Response(new Uint8Array([31, 139, 8, 0]), { status: 200 }) : new Response('nf', { status: 404 }); }
	if (url === 'https://github.com/wznwzn123/openwrt-ai-panel/releases/latest/download/app-version.json') return metaDown ? (avTry++, new Response('busy', { status: metaDown })) : rel && rel.appver ? new Response(typeof rel.appver === 'string' ? rel.appver : JSON.stringify(rel.appver)) : new Response('Not Found', { status: 404 });
	if (url === 'https://github.com/wznwzn123/openwrt-ai-panel/releases/latest/download/router-panel.apk') return rel ? new Response(new Uint8Array([80, 75, 3, 4, 1, 2]), { status: 200 }) : new Response('nf', { status: 404 });
	return new Response('{}');
};
const env = { BASE_DOMAIN: 'panel.example', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const get = (p) => mod.default.fetch(new Request('https://panel.example' + p), env);
let r = await get('/api/app/version');
ok('还没发布 App：返回 404，带跨域头（App 首页能读）', r.status === 404 && r.headers.get('access-control-allow-origin') === '*');
ok('还没发布：下载也是 404', (await get('/app/router-panel.apk')).status === 404);
rel = { tag_name: 'v1.2.0', published_at: '2026-11-01T00:00:00Z', body: 'OpenWrt 路由器的手机控制面板。\n\n## 这个版本的更新\n\n- 新增安卓 App\n- 修复了一些问题\n\n## 下载哪个？\n表格', assets: [{ name: 'router-panel.apk' }, { name: 'x.tar.gz' }] };
r = await get('/api/app/version');
const j = await r.json();
ok('发布后：返回版本号（去掉 v）', r.status === 200 && j.version === '1.2.0', JSON.stringify(j));
ok('更新说明只取「这个版本的更新」那一节（列表符号换成 •）', j.notes === '• 新增安卓 App\n• 修复了一些问题', JSON.stringify(j.notes));
ok('安装包地址走自己的域名', j.apk === '/app/router-panel.apk');
ok('普通版本：不强制更新', j.force === false && j.min === '');
r = await get('/app/router-panel.apk');
const b = new Uint8Array(await r.arrayBuffer());
ok('下载安装包：内容原样转过来，类型是安卓安装包', r.status === 200 && b[0] === 80 && b[1] === 75 && r.headers.get('content-type') === 'application/vnd.android.package-archive' && /router-panel\.apk/.test(r.headers.get('content-disposition')));
rel.assets = [{ name: 'x.tar.gz' }];
ok('最新发布里没有 App 安装包：当作没发布', (await get('/api/app/version')).status === 404);
// 强制更新：发布说明里写【必须更新】，或者写「最低版本：x.y.z」
rel = { tag_name: 'v1.2.1', body: '## 这个版本的更新\n\n- 修复安全问题【必须更新】\n\n## 其他\n最低版本：1.2.0', assets: [{ name: 'router-panel.apk' }] };
let k = await (await get('/api/app/version')).json();
ok('发布说明写了【必须更新】：force=true', k.force === true, JSON.stringify(k));
ok('写了「最低版本：1.2.0」：min=1.2.0', k.min === '1.2.0', JSON.stringify(k));
rel.body = '## 这个版本的更新\n\n- 小修复\n\n最低版本: v1.1';
k = await (await get('/api/app/version')).json();
ok('「最低版本」半角冒号、带 v、两段也认', k.force === false && k.min === '1.1', JSON.stringify(k));
// 安装包也能从官网下载（转发 GitHub 最新发布）
for (const n of ['openwrt-claude-panel-hosted-ai.tar.gz', 'openwrt-claude-panel-hosted-noai.tar.gz', 'openwrt-claude-panel-noai-lite.tar.gz', 'openwrt-claude-panel-ai-full.tar.gz', 'SHA256SUMS', 'SHA256SUMS.sig', 'SHA256SUMS.sig2']) {
	const x = await get('/dl/' + n); const bb = new Uint8Array(await x.arrayBuffer());
	ok('官网下载安装包：' + n, x.status === 200 && (n.startsWith('SHA256SUMS') || (bb[0] === 31 && bb[1] === 139 && x.headers.get('content-type') === 'application/gzip')) && dl.some((u) => u.endsWith('/' + n)));
}
// GitHub 偶尔失败：官网最多试 3 次（11/29 以前是 2 次），路由器拿到的照样是对的；细节见 test_gh_retry.mjs
{ let n0 = dl.length; flaky = 1; const x = await get('/dl/SHA256SUMS.sig'); ok('GitHub 偶尔失败一次：官网自己再试一次，照样下得到', x.status === 200 && dl.length - n0 === 2 && flaky === 0, x.status + ' ' + (dl.length - n0));
  n0 = dl.length; flaky = 5; const y = await get('/dl/SHA256SUMS'); ok('GitHub 一直不行：一共试 3 次，然后告诉路由器没拿到（路由器会改从 GitHub 直接下）（11/29 从 2 次改成 3 次）', y.status === 404 && dl.length - n0 === 3, y.status + ' ' + (dl.length - n0)); flaky = 0; }
// 官网首页的截图：单独由 /img/名字-摘要.webp 发（不塞进页面里），浏览器长期缓存；乱写的名字 404
{ const home = await (await get('/')).text(), imgs = [...new Set(home.match(/\/img\/[a-z0-9_-]+-[0-9a-f]{10}\.webp/g) || [])];
  let good = imgs.length >= 7;
  for (const u of imgs) { const x = await get(u); const b = new Uint8Array(await x.arrayBuffer()); if (!(x.status === 200 && x.headers.get('content-type') === 'image/webp' && /immutable/.test(x.headers.get('cache-control')) && b[0] === 0x52 && b[8] === 0x57)) good = false; }
  ok('官网首页的截图单独发（webp、长期缓存），页面里不再塞图片内容', good && !/data:image\/webp;base64/.test(home) && home.length < 200000, imgs.length + ' 张，页面 ' + home.length + ' 字节');
  let bad404 = true; for (const u of ['/img/__proto__', '/img/toString', '/img/home.webp', '/img/home-0000000000.webp', '/img/../site.js']) if ((await get(u)).status !== 404) bad404 = false;
  ok('乱写的图片名字：404', bad404); }
for (const bad of ['../etc/passwd', 'router-panel.apk', 'openwrt-claude-panel-hosted-x.tar.gz', 'openwrt-claude-panel-ai-lite.tar.gz.exe', '%2e%2e%2fsecret'])
	ok('不认识的文件名不转发：' + bad, (await get('/dl/' + bad)).status === 404);
rel = { tag_name: 'v1.3.1', body: '## 这个版本的更新\n\n- **只用手机就能装**：见 [📱 手机教程](https://x/y.md)，运行 `cmcp-pair`', assets: [{ name: 'router-panel.apk' }] };
k = await (await get('/api/app/version')).json();
ok('更新说明去掉 Markdown 符号（App 弹窗是纯文字）', k.notes === '• 只用手机就能装：见 📱 手机教程，运行 cmcp-pair', JSON.stringify(k.notes));
// GitHub 接口被限流（Cloudflare 出口 IP 共用，每小时 60 次常被用光）：改从发布页跳转和原始文件读
rel = { tag_name: 'v1.3.2', body: '## 这个版本的更新\n\n- 修复登录码\n\n最低版本：1.3.0', assets: [{ name: 'router-panel.apk' }] };
apiDown = true;
r = await get('/api/app/version'); k = await r.json();
ok('GitHub 接口返回 403：从发布页拿到版本号、从原始文件拿到更新说明', r.status === 200 && k.version === '1.3.2' && k.notes.startsWith('• 修复登录码') && k.min === '1.3.0' && raw.some((u) => u.includes('/v1.3.2/tools/release-notes.md')), JSON.stringify(k));
rel = { tag_name: 'v1.3.3', body: '## 这个版本的更新\n\n- 只有安装包', assets: [{ name: 'x.tar.gz' }] };
ok('接口被限流、这个版本没有 App 安装包：当作没发布', (await get('/api/app/version')).status === 404);
allDown = true;
r = await get('/api/app/version'); k = await r.json();
ok('GitHub 完全连不上：用上一次查到的版本，照样有更新提示', r.status === 200 && k.version === '1.3.2', JSON.stringify(k));

/* ---------- App 自己的版本（app-version.json）：只有 App 真改了才提示 ---------- */
apiDown = false; allDown = false;
rel = { tag_name: 'v2.0.3', published_at: '2026-11-01T09:00:00Z', body: '## 这个版本的更新\n\n- 路由器那边的修复【必须更新】\n\n最低版本：2.0.0', assets: [{ name: 'router-panel.apk' }], appver: { version: '1.3.0', body: '## 这个版本的更新\n\n- App 首页间距\n\n## 下载哪个？\n表格', force: true } };
k = await (await get('/api/app/version')).json();
ok('[App 版本] 这次发布 App 没改：报 App 上次改动的版本 1.3.0，不是 2.0.3', k.version === '1.3.0', JSON.stringify(k));
ok('[App 版本] 更新说明用 App 那个版本的，不用路由器这次的', k.notes === '• App 首页间距', JSON.stringify(k.notes));
ok('[App 版本] 路由器发布说明里的【必须更新】/最低版本不影响 App', k.min === '' && !/路由器/.test(k.notes));
ok('[App 版本] App 改了的版本：必须更新', k.force === true);
rel.appver = { version: '2.1.0', body: '## 这个版本的更新\n\n- App 新功能', force: false };
k = await (await get('/api/app/version')).json();
ok('[App 版本] App 改了、发布时写了不强制：照着不强制', k.version === '2.1.0' && k.force === false, JSON.stringify(k));
rel.appver = '{"version":"<script>"}';
k = await (await get('/api/app/version')).json();
ok('[App 版本] app-version.json 内容不对：当作没有，照旧用发布的版本号', k.version === '2.0.3', JSON.stringify(k));
delete rel.appver;
k = await (await get('/api/app/version')).json();
ok('[App 版本] 老的发布没有 app-version.json：照旧用发布的版本号', k.version === '2.0.3' && k.force === true && k.min === '2.0.0', JSON.stringify(k));

/* 12/28 查到的：GitHub 暂时拿不到 app-version.json 时，以前当成老的发布去猜，比「最低版本」旧的 App 会被说成必须更新 */
{ const keep = rel; rel = { tag_name: 'v6.4.0', published_at: '2026-12-23T00:00:00Z', body: '最低版本：v6.4.0【强制更新】\n\nApp 最低版本：v6.0.2\n\n## 这个版本的更新\n\n- 路由器的', assets: [{ name: 'router-panel.apk' }], appver: { version: '6.4.0', body: 'App 最低版本：v6.0.2\n\n## 这个版本的更新\n\n- App 的', force: false } };
	const ask = async () => (await get('/api/app/version')).json(), H0 = env.H; env.H = ns(mod.Hub); metaDown = 503; avTry = 0; k = await ask(); ok('[App 版本] 拿不到版本文件、以前也没拿到过：不强制，App 最低版本照带', k.version === '6.4.0' && k.force === false && k.min === '6.0.2', JSON.stringify(k)); ok('[App 版本] 拿不到会多试几次', avTry === 3, avTry);
	metaDown = 0; k = await ask(); const good = JSON.stringify(k); ok('[App 版本] 拿得到：照文件里写的不强制', k.force === false && k.min === '6.0.2' && k.notes === '• App 的', good); metaDown = 429; k = await ask(); ok('[App 版本] 又拿不到：用上一次拿到的', JSON.stringify(k) === good, JSON.stringify(k));
	metaDown = 404; env.H = ns(mod.Hub); k = await ask(); ok('[App 版本] 6.0.0 起的发布，说没有这个文件也当没拿到：不强制、也不存', k.version === '6.4.0' && k.force === false && k.min === '6.0.2', JSON.stringify(k)); metaDown = 0; k = await ask(); ok('[App 版本] 接着拿到了：换成真的', JSON.stringify(k) === good, JSON.stringify(k));
	rel.appver.version = '6.3.0'; rel.appver.force = true; metaDown = 0; k = await ask(); ok('[App 版本] 恢复以后用新的，真写了强制照样强制', k.version === '6.3.0' && k.force === true, JSON.stringify(k)); metaDown = 0; env.H = H0; rel = keep; }

/* ---------- 路由器的版本：跟 App 的版本分开 ---------- */
rel = { tag_name: 'v2.0.4', published_at: '2026-11-07T00:00:00Z', body: '## 这个版本的更新\n\n- **隧道直连**\n\n## 下载哪个？', assets: [{ name: 'router-panel.apk' }, { name: 'x.tar.gz' }], appver: { version: '1.3.0', body: '## 这个版本的更新\n\n- App 首页', force: true } };
const getUA = (p, ua) => mod.default.fetch(new Request('https://panel.example' + p, { headers: { 'user-agent': ua } }), env);
k = await (await get('/api/router/version')).json();
ok('[路由器版本] /api/router/version：报最新发布的版本 2.0.4（不是 App 的 1.3.0）', k.version === '2.0.4' && k.notes === '• 隧道直连' && k.force === false, JSON.stringify(k));
k = await (await getUA('/api/app/version', 'curl/8.6.0')).json();
ok('[路由器版本] 老路由器（curl）问 /api/app/version：回答路由器的版本 2.0.4，能看到更新', k.version === '2.0.4', JSON.stringify(k));
k = await (await getUA('/api/app/version', 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36')).json();
ok('[路由器版本] App（安卓浏览器内核）问 /api/app/version：还是 App 的版本 1.3.0', k.version === '1.3.0', JSON.stringify(k));
rel.body = '## 这个版本的更新\n\n- 安全修复【必须更新】\n\n最低版本：2.0.2';
k = await (await get('/api/router/version')).json();
ok('[路由器版本] 发布说明写了【必须更新】/最低版本：路由器版本带上', k.force === true && k.min === '2.0.2', JSON.stringify(k));
// 5.2.3 的问题：沿用上一版的「最低版本：v2.0.3【必须更新】」→ 只表示比 2.0.3 旧的必须更新，这一版（2.0.4）本身不强制
rel.body = '## 这个版本的更新\n\n- 小修复\n\n最低版本：v2.0.3【必须更新】（安全更新）';
k = await (await get('/api/router/version')).json();
ok('[路由器版本] 「最低版本：更早的版本【必须更新】」：这一版不强制，比最低版本旧的照样要更新', k.force === false && k.min === '2.0.3', JSON.stringify(k));
rel.body = '## 这个版本的更新\n\n- 小修复\n\n最低版本：v2.0.4【必须更新】';
k = await (await get('/api/router/version')).json();
ok('[路由器版本] 「最低版本：就是这一版【必须更新】」：强制', k.force === true && k.min === '2.0.4', JSON.stringify(k));
rel.body = '## 这个版本的更新\n\n- 安全修复【必须更新】\n\n最低版本：v2.0.3【必须更新】';
k = await (await get('/api/router/version')).json();
ok('[路由器版本] 别处另外写了【必须更新】：照样强制', k.force === true, JSON.stringify(k));
ok('[路由器版本] 判断函数：v 前缀、全角半角冒号都认', mod.mustUpdate('最低版本: 1.2【必须更新】', 'v1.2') === true && mod.mustUpdate('最低版本：1.1【必须更新】', '1.2') === false && mod.mustUpdate('', '1.2') === false);
ok('[路由器版本] 新写法【强制更新】也认（用户 12/23）', mod.mustUpdate('最低版本：v1.2【强制更新】', 'v1.2') === true && mod.mustUpdate('最低版本：v1.1【强制更新】', '1.2') === false && mod.mustUpdate('- 安全修复【强制更新】', '1.2') === true && mod.mustUpdate('- 「必须更新」改叫「强制更新」', '1.2') === false);
allDown = true; apiDown = true;
k = await (await get('/api/router/version')).json();
ok('[路由器版本] GitHub 连不上：用上一次查到的', k.version === '2.0.4', JSON.stringify(k));
allDown = false; apiDown = false;

/* ---------- 单独发的 App（用户 12/01 22:2x：只发 App，不发路由器正式版）：预发布 app-v<版本>，app-latest/app.json 指着最新那个 ---------- */
{
	const fetch0 = globalThis.fetch; let ptr = null, aver = null; const apkGot = [];
	const B = 'https://github.com/wznwzn123/openwrt-ai-panel/releases/download/';
	globalThis.fetch = async (input, init) => {
		const url = typeof input === 'string' ? input : input.url;
		if (url === B + 'app-latest/app.json') return ptr ? new Response(typeof ptr === 'string' ? ptr : JSON.stringify(ptr)) : new Response('Not Found', { status: 404 });
		if (ptr && ptr.tag && url === B + ptr.tag + '/app-version.json') return aver ? new Response(JSON.stringify(aver)) : new Response('Not Found', { status: 404 });
		if (ptr && ptr.tag && url === B + ptr.tag + '/router-panel.apk') { apkGot.push(url); return new Response(new Uint8Array([80, 75, 9, 9]), { status: 200 }); }
		return fetch0(input, init);
	};
	rel = { tag_name: 'v2.0.6', published_at: '2026-11-10T00:00:00Z', body: '## 这个版本的更新\n\n- 路由器修复', assets: [{ name: 'router-panel.apk' }], appver: { version: '2.0.4', body: '## 这个版本的更新\n\n- 正式版里的 App', force: false } };
	ptr = { tag: 'app-v2.0.5', version: '2.0.5' }; aver = { version: '2.0.5', body: '## 这个版本的更新\n\n- 只发 App 的修复', force: false };
	k = await (await get('/api/app/version')).json();
	ok('[只发 App] 单独发的 App 比正式版里的新：报它的版本、它的说明、不强制', k.version === '2.0.5' && k.notes === '• 只发 App 的修复' && k.force === false && k.min === '', JSON.stringify(k));
	ok('[只发 App] 回答里不带发布标签', !('tag' in k), JSON.stringify(k));
	// 12/03 晚：正式版更新说明里的「App 最低版本」单独发 App 以后也要带着（比它旧的 App 强制，新的不强制）
	rel.body = '## 这个版本的更新\n\n- 路由器修复\n\n最低版本：v2.0.6【必须更新】\nApp 最低版本：v2.0.2'; rel.published_at = '2026-11-10T00:00:01Z';
	k = await (await get('/api/app/version')).json();
	ok('[只发 App] 正式版写了「App 最低版本」：单独发的 App 也带上 min（路由器的最低版本不算）', k.version === '2.0.5' && k.force === false && k.min === '2.0.2', JSON.stringify(k));
	ptr = null;
	k = await (await get('/api/app/version')).json();
	ok('[App 版本] 正式版里的 App（有 app-version.json）也带上 App 最低版本', k.version === '2.0.4' && k.min === '2.0.2', JSON.stringify(k));
	ptr = { tag: 'app-v2.0.5', version: '2.0.5' }; rel.body = '## 这个版本的更新\n\n- 路由器修复'; rel.published_at = '2026-11-10T00:00:02Z';
	r = await get('/app/router-panel.apk'); const bb = new Uint8Array(await r.arrayBuffer());
	ok('[只发 App] 下载安装包：拿单独发的那个', r.status === 200 && bb[2] === 9 && apkGot.some((u) => u.endsWith('/app-v2.0.5/router-panel.apk')), r.status + ' ' + bb.join(','));
	k = await (await get('/api/router/version')).json();
	ok('[只发 App] 路由器版本不受影响：还是 2.0.6', k.version === '2.0.6', JSON.stringify(k));
	rel.appver = { version: '2.0.7', body: '## 这个版本的更新\n\n- 正式版又改了 App', force: false }; rel.tag_name = 'v2.0.7';
	k = await (await get('/api/app/version')).json();
	ok('[只发 App] 后来正式版里的 App 更新：用正式版的', k.version === '2.0.7' && /正式版又改了/.test(k.notes), JSON.stringify(k));
	rel.appver = { version: '2.0.5', body: '## 这个版本的更新\n\n- 跟单独发的一样', force: false }; rel.tag_name = 'v2.0.8';
	k = await (await get('/api/app/version')).json();
	ok('[只发 App] 正式版里的 App 跟单独发的一样新：用单独发的（说明写的是 App 的）', k.version === '2.0.5' && k.notes === '• 只发 App 的修复', JSON.stringify(k));
	ptr = { tag: '../v9.9.9', version: '9.9.9' };
	k = await (await get('/api/app/version')).json();
	ok('[只发 App] 指针里的标签不对：不认', k.version === '2.0.5' && /跟单独发的一样/.test(k.notes), JSON.stringify(k));
	ptr = { tag: 'app-v3.0.0', version: '3.0.0' }; aver = { version: '3.0.1', body: 'x' };
	k = await (await get('/api/app/version')).json();
	ok('[只发 App] app-version.json 的版本跟标签对不上：不认', k.version === '2.0.5', JSON.stringify(k));
	ptr = 'not json';
	k = await (await get('/api/app/version')).json();
	ok('[只发 App] 指针文件坏了：照旧用正式版里的', k.version === '2.0.5' && /跟单独发的一样/.test(k.notes), JSON.stringify(k));
	{ const src = (await import('node:fs')).readFileSync(new URL('../hub.js', import.meta.url), 'utf8'), m = /export const DLC_TAG = \/(.+)\/;/.exec(src), re = m && new RegExp(m[1]);
	  ok('[只发 App] 后台「官网存的安装包」认 app-v 标签', !!re && re.test('app-v6.1.2') && !re.test('app-v6.1') && !re.test('app-latest') && re.test('v6.1.1'), m && m[1]); }
	globalThis.fetch = fetch0;
}
// 尝鲜版只认 v6.2.0 这种预发布：单独发的 App（app-v6.1.2）和指针 app-latest 比尝鲜版新，也不能把尝鲜版挤掉
{
	const { prereleaseRefresh } = await import('../compat.js');
	const fetch0 = globalThis.fetch, R = (t, pre) => ({ tag_name: t, prerelease: pre, draft: false, published_at: '2026-12-01T00:00:00Z' });
	let L = [R('app-latest', true), R('app-v6.1.2', true), R('hot-6.1.1-4', true), R('v6.2.0', true), R('v6.1.1', false)];
	globalThis.fetch = async (u) => (String(u).includes('/releases?') ? new Response(JSON.stringify(L)) : fetch0(u));
	const meta = {}, H = { setMeta: async (k, v) => { meta[k] = v; } };
	await prereleaseRefresh({}, H, 'wznwzn123/openwrt-ai-panel');
	ok('[只发 App] 尝鲜版照样认出 v6.2.0（不被 app-v、app-latest 挡住）', meta.prerel && meta.prerel.tag === 'v6.2.0', JSON.stringify(meta));
	L = [R('app-latest', true), R('app-v6.1.2', true), R('v6.1.1', false)];
	await prereleaseRefresh({}, H, 'wznwzn123/openwrt-ai-panel');
	ok('[只发 App] 只有单独发的 App 时：没有尝鲜版', meta.prerel === null, JSON.stringify(meta));
	globalThis.fetch = fetch0;
}
// 12/28：刚发的尝鲜版要马上认到；GitHub 接口被限流时用下载地址认
{
	const { prereleaseRefresh, prerelFresh } = await import('../compat.js'), { GO } = await import('../golive.js'), fetch0 = globalThis.fetch, V = 'v' + GO.ver, REPO = 'wznwzn123/openwrt-ai-panel';
	let api = 403, latest = 'v6.4.0', file = 200, n = 0; const meta = {}, H = { meta: async (k) => meta[k], setMeta: async (k, v) => { meta[k] = v; } };
	globalThis.fetch = async (u, o) => { u = String(u); if (u.includes('api.github.com')) { n++; return api === 200 ? new Response(JSON.stringify([{ tag_name: V, prerelease: true, draft: false, published_at: 'x' }, { tag_name: 'v6.4.0', prerelease: false, draft: false }])) : new Response('{}', { status: api }); }
		if (u.endsWith('/releases/latest')) return latest ? new Response(null, { status: 302, headers: { location: 'https://github.com/' + REPO + '/releases/tag/' + latest } }) : new Response('{}'); if (u.endsWith('/download/' + V + '/SHA256SUMS')) return new Response('x', { status: file }); return new Response('nf', { status: 404 }); };
	ok('[尝鲜版] 接口被限流：从下载地址认到', (await prereleaseRefresh({}, H, REPO)) === true && meta.prerel && meta.prerel.tag === V, JSON.stringify(meta)); latest = V; await prereleaseRefresh({}, H, REPO); ok('[尝鲜版] 转正式版以后：没有尝鲜版了', meta.prerel === null, JSON.stringify(meta));
	meta.prerel = { tag: 'v9.9.10', ver: '9.9.10' }; latest = ''; ok('[尝鲜版] 都连不上：不动以前的', (await prereleaseRefresh({}, H, REPO)) === false && meta.prerel.ver === '9.9.10'); latest = 'v6.4.0'; file = 503; ok('[尝鲜版] 文件暂时拿不到：不动以前的', (await prereleaseRefresh({}, H, REPO)) === false && meta.prerel.ver === '9.9.10'); file = 404; await prereleaseRefresh({}, H, REPO); ok('[尝鲜版] 文件没有：照不动，算查到了', meta.prerel.ver === '9.9.10');
	const now0 = Date.now; let now = 1e12; Date.now = () => now; n = 0; api = 200; delete meta.prerelAt; await prerelFresh({}, H, REPO); await prerelFresh({}, H, REPO); ok('[尝鲜版] 10 分钟里只查一次', n === 1 && meta.prerel.tag === V, n); now += 601e3; await prerelFresh({}, H, REPO); ok('[尝鲜版] 过了 10 分钟再查', n === 2, n);
	api = 403; latest = ''; now += 601e3; await prerelFresh({}, H, REPO); now += 30e3; await prerelFresh({}, H, REPO); ok('[尝鲜版] 没查到：1 分钟里不再查', n === 3, n); now += 31e3; await prerelFresh({}, H, REPO); ok('[尝鲜版] 没查到：1 分钟后再查', n === 4, n); Date.now = now0; globalThis.fetch = fetch0;
}

/* ---------- 电脑版（Windows，7.1.1）：说明书和安装包 ---------- */
{
	const fetch0 = globalThis.fetch, B = 'https://github.com/wznwzn123/openwrt-ai-panel/releases/', INFO = '{"version":"7.1.1","size":4500000,"sha256":"' + 'a'.repeat(64) + '","notes":"- x"}'; let doc = null, down = false, exe = false; const got = [];
	globalThis.fetch = async (i, init) => { const url = typeof i === 'string' ? i : i.url; got.push((init?.method || 'GET') + ' ' + url); if (down) throw new Error('down');
		if (url === B + 'latest/download/pc-version.json') return doc === null ? new Response('nf', { status: 404 }) : new Response(doc);
		if (url === B + 'latest') return new Response('', { status: 302, headers: { location: B + 'tag/v7.1.1' } });
		if (url === B + 'download/v7.1.1/OpenWrt-AI-Panel-Setup.exe' || url === B + 'latest/download/OpenWrt-AI-Panel-Setup.exe') return exe ? new Response(new Uint8Array([77, 90, 1])) : new Response('nf', { status: 404 });
		return url.includes('api.github.com') ? new Response('{}', { status: 403 }) : new Response('nf', { status: 404 }); };
	const env = { BASE_DOMAIN: 'panel.example', VAPID_PUB: '', VAPID_PRIV: '' }, ns = (C) => { const o = new Map(); return { idFromName: (n) => n, get(id) { if (!o.has(id)) o.set(id, new C({ storage: memStorage() }, env)); return o.get(id); } }; }; env.W = ns(mod.Watch); env.H = ns(mod.Hub);
	const g = (p, m = 'GET') => mod.default.fetch(new Request('https://panel.example' + p, { method: m }), env);
	ok('[电脑版] 还没发布：说明书和安装包都是 404', (await g('/api/pc/version')).status === 404 && (await g('/app/pc-setup.exe')).status === 404);
	doc = JSON.stringify({ info: INFO, sig: 'c2ln' }); exe = true; let r = await g('/api/pc/version'), j = await r.json();
	ok('[电脑版] 发布后：说明书原样转过来（一个字不改，程序自己核对签名）', r.status === 200 && j.info === INFO && j.sig === 'c2ln' && j.version === '7.1.1', JSON.stringify(j));
	r = await g('/app/pc-setup.exe'); const b = new Uint8Array(await r.arrayBuffer());
	ok('[电脑版] 安装包：内容、文件名对，按附件下载', r.status === 200 && b[0] === 77 && b[1] === 90 && r.headers.get('content-disposition') === 'attachment; filename="OpenWrt-AI-Panel-Setup.exe"' && r.headers.get('x-content-type-options') === 'nosniff');
	down = true; j = await (await g('/api/pc/version')).json(); ok('[电脑版] GitHub 连不上：用上一次查到的', j.info === INFO, JSON.stringify(j)); down = false;
	for (const bad of ['x', '[]', '{"info":"{}","sig":"x"}', '{"info":' + JSON.stringify(INFO) + '}', '{"info":"{\\"version\\":\\"7\\"}","sig":"x"}']) { doc = bad; j = await (await g('/api/pc/version')).json(); ok('[电脑版] 说明书坏了：不收，用上一次的 ' + bad.slice(0, 24), j.info === INFO, JSON.stringify(j)); }
	ok('[电脑版] 下载地址写死，不能指到别的文件', (await g('/app/pc-setup.exe?u=x', 'POST')).status !== 200 && !got.some((x) => !/openwrt-ai-panel/.test(x)), got.filter((x) => !/openwrt-ai-panel/.test(x)).join());
	globalThis.fetch = fetch0;
}

console.log(results.map((x) => (x[1] ? '✓ ' : '✗ ') + x[0] + (x[2] && !x[1] ? '（' + String(x[2]).slice(0, 300) + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((x) => x[1]).length}/${results.length}`);
process.exit(results.every((x) => x[1]) ? 0 : 1);
