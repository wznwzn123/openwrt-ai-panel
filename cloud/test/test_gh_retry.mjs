// 官网从 GitHub 拿文件（安装包 /dl、一键更新、尝鲜 /dl/t、补丁 /dl/h、App、cloudflared）：GitHub 偶尔失败时最多试 3 次
// 用户 11/29 20:2x 弹窗「修：失败多试几次」：/dl/SHA256SUMS 碰到过连着两次失败回 404，新用户的安装命令就下不到
import { load, memStorage } from './load.mjs';
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
// plan[网址里的关键字] = 每一次怎么回：'500' / '404' / 'throw' / 'ok'；用完以后一直 ok
let plan = {}, calls = {}, inits = {}, urls = [];
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url; urls.push(url);
	const k = Object.keys(plan).find((x) => url.includes(x));
	if (!k) return new Response('nope', { status: 404 });
	calls[k] = (calls[k] || 0) + 1; inits[k] = init;
	const a = plan[k][calls[k] - 1] || 'ok';
	if (a === 'throw') throw new Error('network');
	if (a === '500') return new Response('err', { status: 500 });
	if (a === '404') return new Response('nf', { status: 404 });
	return new Response('BODY:' + k);
};
const env = { BASE_DOMAIN: 'panel.example', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'k'.repeat(20), VAPID_PUB: '', VAPID_PRIV: '', GITHUB_REPO: 'wznwzn123/openwrt-ai-panel' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const get = async (p) => { const t0 = Date.now(); const r = await mod.default.fetch(new Request('https://panel.example' + p), env); return { st: r.status, t: await r.text(), ms: Date.now() - t0 }; };
const reset = (p) => { plan = p; calls = {}; inits = {}; urls = []; };

reset({ 'latest/download/SHA256SUMS': ['500', 'throw'] });
let r = await get('/dl/SHA256SUMS');
ok('/dl：前两次失败（一次 500、一次网络出错），第 3 次拿到', r.st === 200 && r.t === 'BODY:latest/download/SHA256SUMS' && calls['latest/download/SHA256SUMS'] === 3, JSON.stringify([r.st, calls]));
ok('/dl：中间等了 0.4 + 1 秒左右', r.ms >= 1300 && r.ms < 5000, r.ms);
// #115：先问一次最新版本号（api.github.com，这里问不到 → 照旧用 latest），下载地址另算
const dlu = urls.filter((u) => !u.startsWith('https://api.github.com/'));
ok('/dl：三次问的都是新仓库名的最新发布', dlu.length === 3 && dlu.every((u) => u === 'https://github.com/wznwzn123/openwrt-ai-panel/releases/latest/download/SHA256SUMS'), JSON.stringify(urls));

reset({ 'openwrt-ai-panel/releases/latest/download/SHA256SUMS.sig2': [] });
r = await get('/dl/SHA256SUMS.sig2');
ok('/dl：第一次就成功只问 1 次，不多等', r.st === 200 && calls['openwrt-ai-panel/releases/latest/download/SHA256SUMS.sig2'] === 1 && r.ms < 300, JSON.stringify([calls, r.ms]));

reset({ 'latest/download/openwrt-claude-panel-ai-full.tar.gz': ['500', '500', '500'] });
r = await get('/dl/openwrt-claude-panel-ai-full.tar.gz');
ok('/dl：三次都失败才回「还没有发布这个安装包」，不多试', r.st === 404 && /还没有发布这个安装包/.test(r.t) && calls['latest/download/openwrt-claude-panel-ai-full.tar.gz'] === 3, JSON.stringify([r.st, calls]));

reset({ 'latest/download/openwrt-claude-panel-hosted.tar.gz': ['404', '404', '404'], 'latest/download/openwrt-claude-panel-hosted-ai.tar.gz': ['throw'] });
r = await get('/dl/openwrt-claude-panel-hosted.tar.gz');
ok('/dl：通用托管包没发布（旧版本）照旧换成 hosted-ai 包顶上，顶上的也会重试', r.st === 200 && r.t === 'BODY:latest/download/openwrt-claude-panel-hosted-ai.tar.gz' && calls['latest/download/openwrt-claude-panel-hosted.tar.gz'] === 3 && calls['latest/download/openwrt-claude-panel-hosted-ai.tar.gz'] === 2, JSON.stringify(calls));

reset({ 'releases/download/v6.0.2/SHA256SUMS': ['500'] });
r = await get('/dl/t/v6.0.2/SHA256SUMS');
ok('/dl/t（尝鲜）：失败一次再试拿到', r.st === 200 && calls['releases/download/v6.0.2/SHA256SUMS'] === 2, JSON.stringify(calls));

reset({ 'releases/download/hot-6.0.2-3/hot.tar.gz': ['throw', '500'] });
r = await get('/dl/h/hot-6.0.2-3/hot.tar.gz');
ok('/dl/h（补丁）：网络出错不再直接报错，第 3 次拿到', r.st === 200 && r.t === 'BODY:releases/download/hot-6.0.2-3/hot.tar.gz' && calls['releases/download/hot-6.0.2-3/hot.tar.gz'] === 3, JSON.stringify([r.st, r.t.slice(0, 40), calls]));
reset({ 'releases/download/hot-6.0.2-9/hot.tar.gz': ['404', '404', '404'] });
r = await get('/dl/h/hot-6.0.2-9/hot.tar.gz');
ok('/dl/h：真没有这个补丁，试 3 次回「还没有发布这个补丁」', r.st === 404 && /还没有发布这个补丁/.test(r.t) && calls['releases/download/hot-6.0.2-9/hot.tar.gz'] === 3, JSON.stringify([r.st, calls]));

reset({ 'latest/download/router-panel.apk': ['500', '500'] });
r = await get('/app/router-panel.apk');
ok('App 下载：以前只试 1 次，现在前两次失败第 3 次拿到', r.st === 200 && calls['latest/download/router-panel.apk'] === 3, JSON.stringify([r.st, calls]));

reset({ 'cloudflare/cloudflared/releases/download/2025.1.0/cloudflared-linux-arm64': ['throw'] });
r = await get('/dl/cfd/2025.1.0/cloudflared-linux-arm64');
ok('cloudflared：网络出错再试拿到，缓存设置照样带上', r.st === 200 && calls['cloudflare/cloudflared/releases/download/2025.1.0/cloudflared-linux-arm64'] === 2 && inits['cloudflare/cloudflared/releases/download/2025.1.0/cloudflared-linux-arm64'].cf && inits['cloudflare/cloudflared/releases/download/2025.1.0/cloudflared-linux-arm64'].cf.cacheEverything === true && inits['cloudflare/cloudflared/releases/download/2025.1.0/cloudflared-linux-arm64'].redirect === 'follow', JSON.stringify(calls));
reset({ 'cloudflared-linux-arm': ['500', '500', '500'] });
r = await get('/dl/cfd/2025.1.0/cloudflared-linux-arm');
ok('cloudflared：三次都失败回 502「下载 cloudflared 失败」', r.st === 502 && /下载 cloudflared 失败/.test(r.t), r.st);

ok('不认的文件名照旧直接 404，不去问 GitHub', (reset({ 'x': [] }), (await get('/dl/install.sh')).st === 404 && !Object.keys(calls).length));

let pass = 0;
for (const [n, c, note] of results) { console.log((c ? '✓ ' : '✗ ') + n + (c || note === undefined ? '' : '  ← ' + note)); if (c) pass++; }
console.log(`\n${pass}/${results.length} 通过`);
process.exit(pass === results.length ? 0 : 1);
