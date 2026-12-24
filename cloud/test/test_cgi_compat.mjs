// 6.0 第 56–60 项：兼容情况匿名上报 → 官网按问题归类、按型号统计 → 标「修好了」→ 路由器推送；尝鲜报名、挑选、更新；公开兼容性表
// 需要本机能跑 ucode：UCODE="ucode 命令（含 -L 参数）" node test/test_cgi_compat.mjs（在 cloud 目录里运行）
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
import { load, memStorage } from './load.mjs';
const UC = process.env.UCODE;
if (!UC) { console.log('跳过：没有设置 UCODE'); process.exit(0); }
const mod = await load();
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
const realFetch = globalThis.fetch, MAIL = [];
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url, u = new URL(url);
	if (u.hostname === 'localhost') return realFetch(input, init);
	if (u.hostname === 'api.resend.com') { MAIL.push(JSON.parse(init.body)); return new Response('{"id":"m"}'); }
	if (u.hostname === 'api.cloudflare.com') return new Response(JSON.stringify({ success: true, result: { id: 'x' + Math.random(), token: 't' } }));
	return new Response('{}');
};
const env = { BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const H = () => env.H.get('hub');
const server = http.createServer(async (req, res) => {
	const ch = []; for await (const c of req) ch.push(c);
	const r = await mod.default.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(ch) }), env);
	const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((z) => server.listen(8143, z));
const HUB = 'http://localhost:8143';
const api = async (p, body, hdr = {}) => { const r = await realFetch(HUB + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...hdr }, body: body ? JSON.stringify(body) : undefined }); return r.json(); };
const ADM = { authorization: 'Bearer admin-key-1234567890' };
const BIN = path.resolve('../src/bin/cmcp-compat');
// 一台假路由器：自己的设置目录
const mkRouter = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpcp-')); fs.writeFileSync(d + '/config.json', JSON.stringify({ token: 'tok' + 'q'.repeat(30) })); return d; };
// 跟有的固件一样没有 od、hexdump 的 PATH（用户 11/27 的路由器 busybox 没带 od，随机编号生成不了，尝鲜申请报不上去）
const NOOD = (() => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'nood-')); for (const dir of (process.env.PATH || '').split(':')) { try { for (const f of fs.readdirSync(dir)) if (!['od', 'hexdump', 'xxd'].includes(f) && !fs.existsSync(d + '/' + f)) fs.symlinkSync(dir + '/' + f, d + '/' + f); } catch (e) {} } return d; })();
let cpEnv = {};
const cp = (d, ...args) => new Promise((z) => {
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(BIN) + ' ' + args.map((a) => JSON.stringify(a)).join(' ')], { env: { ...process.env, CMCP_COMPAT_D: d, CMCP_COMPAT_HUB: HUB, no_proxy: 'localhost', ...cpEnv } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { let j = null; try { j = JSON.parse(out.trim().split('\n').pop()); } catch (e) {} z(j ?? { raw: out }); });
});
const cgi = (d, method, params) => new Promise((z) => {
	const msg = { jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel' }, body = JSON.stringify(msg);
	const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: d + '/config.json', PATH_INFO: '/tok' + 'q'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), CMCP_SBIN: path.dirname(BIN), no_proxy: 'localhost' } });
	let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
	p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
	p.stdin.end(body);
});

// ---- 上报 ----
const A = mkRouter();
const pr = await cp(A, 'probe');
ok('看这台路由器哪些功能能用：防火墙、软件包管理、暂停上网、验签、备份加密、远程访问……', pr && pr.caps && ['fw', 'pkg', 'pause', 'verify', 'crypt', 'rpcd', 'cfd'].every((k) => k in pr.caps), JSON.stringify(pr).slice(0, 200));
let r = await cp(A, 'send', 'now');
ok('上报成功', r && r.ok === true, JSON.stringify(r));
const id = fs.readFileSync(A + '/compat_id', 'utf8').trim();
ok('用路由器自己生成的随机编号（16 位）', /^[a-z2-9]{16}$/.test(id));
const rec = await H().ctx.storage.get('cp:' + id);
const body = JSON.parse(JSON.stringify(r.sent));
ok('报上去的只有版本、型号、平台、系统、内核、内存闪存大小、功能、运行环境和快慢（不带钥匙、网址、账号）', rec && !('token' in body) && !JSON.stringify(body).includes('q'.repeat(30)) && Object.keys(body).every((k) => ['id', 'ver', 'code', 'model', 'plat', 'sys', 'kernel', 'env', 'perf', 'mem', 'flash', 'caps', 'fails', 'beta'].includes(k)), Object.keys(body).join(','));
ok('官网不记 IP', !JSON.stringify(rec).includes('127.0.0.1') && !JSON.stringify(rec).includes('::1'));
// ---- 开不了的功能 ----
await cp(A, 'fail', 'update', '没有验签工具（usign / openssl），闪存剩 37 MB');
await cp(A, 'fail', 'update', '没有验签工具（usign / openssl），闪存剩 37 MB');
await cp(A, 'fail', 'tunnel', '下载 https://github.com/x/y?t=1 失败：连不上 192.168.1.1，设备 aa:bb:cc:dd:ee:ff 2001:db8::1，钥匙 abcdEFGH1234567890abcdEFGH12，a.b@qq.com');
{ const l = JSON.parse(fs.readFileSync(A + '/compat_fail.json', 'utf8')), w = (l.find((x) => x.f === 'tunnel') || {}).why || '';
  ok('原因里的网址、IP、MAC、钥匙、邮箱在路由器上就换掉了', /<网址>/.test(w) && /<IP>/.test(w) && /<MAC>/.test(w) && /<…>/.test(w) && /<邮箱>/.test(w) && !/github|192\.168|aa:bb|db8|abcdEFGH|qq\.com/.test(w), w);
  fs.writeFileSync(A + '/compat_fail.json', JSON.stringify(l.filter((x) => x.f !== 'tunnel'))); }
ok('同一个问题只记一条（记次数）', JSON.parse(fs.readFileSync(A + '/compat_fail.json', 'utf8')).length === 1 && JSON.parse(fs.readFileSync(A + '/compat_fail.json', 'utf8'))[0].n === 2);
r = await cp(A, 'send', 'now');
ok('报上去以后，路由器上的记录清掉', r.ok && JSON.parse(fs.readFileSync(A + '/compat_fail.json', 'utf8')).length === 0);
// 第二台：同样的问题，数字不一样
const B = mkRouter();
await cp(B, 'fail', 'update', '没有验签工具（usign / openssl），闪存剩 12 MB');
await cp(B, 'fail', 'pause', '没有 nft 也没有 ipset');
await cp(B, 'send', 'now');
let ad = await api('/api/admin/compat', null, ADM);
const g = ad.list.find((x) => x.f === 'update');
ok('后台：同一个问题（数字不同也算）合并成一条，影响 2 台，列出型号', g && g.n === 2 && g.models.reduce((s, m) => s + m.n, 0) === 2 && ad.list.filter((x) => x.f === 'update').length === 1, JSON.stringify(ad.list.map((x) => [x.f, x.n])));
ok('后台：一共 2 台路由器报过', ad.routers === 2);
ok('后台：只有型号、版本、功能和原因，没有编号', !JSON.stringify(ad.list).includes(id));
// 安装失败上报也一起归类
await api('/api/report', { kind: 'install', text: '安装失败（终端上报）\n面板版本：5.2.3（hosted-ai）\n错误：闪存只剩 37 MB，放不下远程访问要用的 cloudflared\n系统：ImmortalWrt 25.12（x）\n型号：Tenda BE12 Pro\n', email: 'x@y.com' });
await api('/api/report', { kind: 'install', text: '安装失败（终端上报）\n面板版本：5.2.3（hosted-ai）\n错误：闪存只剩 36 MB，放不下远程访问要用的 cloudflared\n系统：ImmortalWrt 25.12（x）\n型号：Tenda BE12 Pro\n', email: 'z@y.com' });
ad = await api('/api/admin/compat', null, ADM);
const gi = ad.list.find((x) => x.src === 'install');
ok('后台：终端里的安装失败上报一起归类（同一个错误合并，按型号算）', gi && gi.n === 2 && gi.models[0].model === 'Tenda BE12 Pro' && gi.models[0].n === 2, JSON.stringify(gi));
// ---- 修好了 ----
ok('标修好了：版本号要写对', (await api('/api/admin/compat/fix', { key: g.key, ver: 'abc' }, ADM)).error);
r = await api('/api/admin/compat/fix', { key: g.key, ver: '9.9.9', note: '没有验签工具时自动装' }, ADM);
ok('标「在 v9.9.9 修好了」', r.ok);
r = await cp(B, 'send', 'now');
ok('报过这个问题的路由器：下次上报时收到「修好了，在 v9.9.9」', r.fixed && r.fixed.some((x) => x.key === g.key && x.ver === '9.9.9' && x.title === '一键更新'), JSON.stringify(r.fixed));
const noted = JSON.parse(fs.readFileSync(B + '/compat_noted.json', 'utf8'));
ok('推送过一次就记下（不会每天推）：记成「问题@版本-补丁号」', noted.includes(g.key + '@9.9.9-0'), JSON.stringify(noted));
ok('没报过「暂停上网」问题的不会收到这条之外的', !(r.fixed || []).some((x) => x.f === 'pause'));
ok('后台：标了修好的排到后面，写着版本', (await api('/api/admin/compat', null, ADM)).list.find((x) => x.key === g.key).fixed.ver === '9.9.9');
// ---- 关掉上报 ----
fs.writeFileSync(A + '/compat_off', '1');
const before = (await H().ctx.storage.get('cp:' + id)).last;
r = await cp(A, 'send', 'now');
ok('关掉以后：不上报', r.off === true && (await H().ctx.storage.get('cp:' + id)).last === before);
const cpBefore = new Set([...(await H().ctx.storage.list({ prefix: 'cp:' })).keys()]);
// ---- 尝鲜（第 95 项：申请 → 后台同意；撤销后要重新申请；后台只看匿名信息） ----
env.RESEND_API_KEY = 're_test';
// 邮箱一律用官网账号的（用户 11/26 定）：自建版先在官网登录、把路由器的关联码关联到账号
fs.writeFileSync(A + '/beta_want', '1');
r = await cp(A, 'send', 'now');
ok('自建版没关联官网账号：官网说先登录', r.beta && r.beta.st === 'err' && /先登录官网账号/.test(r.beta.why), JSON.stringify(r.beta));
let w = await cp(A, 'who');
const lkA = fs.readFileSync(A + '/beta_lk', 'utf8').trim();
ok('申请框问邮箱：自建版没关联 → 要登录 带回关联码和官网地址', w.login === true && !w.mail && w.lk === lkA && /^[a-z2-9]{24}$/.test(lkA) && w.hub === HUB, JSON.stringify(w));
await H().ctx.storage.put('u:uidself1234', { uid: 'uidself1234', email: 'me@x.com', devs: [] });
let lr = await H().compatLink('uidself1234', 'short');
ok('关联码不对：不关联', lr.st === 400);
lr = await H().compatLink('uidself1234', lkA);
ok('官网登录后关联：回打码的邮箱', lr.ok && lr.mail === 'm*@x.com', JSON.stringify(lr));
w = await cp(A, 'who');
ok('关联后再问：邮箱打码 不用再登录 不再给关联码', w.mail === 'm*@x.com' && w.login === false && !w.lk, JSON.stringify(w));
let c = await cgi(A, 'beta_set', { want: true, note: '想试试', email: 'evil@y.com' });
ok('面板申请：不收自己填的邮箱', !fs.readFileSync(A + '/beta_want', 'utf8').includes('evil'), fs.readFileSync(A + '/beta_want', 'utf8'));
fs.writeFileSync(A + '/beta_want', JSON.stringify({ at: Math.floor(Date.now() / 1000), note: '闪存小，见 http://x.example/a 192.168.1.1' }));
r = await cp(A, 'send', 'now');
const sent = r.sent || {};
ok('申请尝鲜（就算关了兼容上报）：报型号这些（申请时说清楚了），带申请', r.ok && sent.beta === true && 'model' in sent && sent.app && sent.app.note, JSON.stringify(sent).slice(0, 200));
ok('留给面板看的那份不存关联码 回复里只有打码的邮箱', !JSON.stringify(sent).includes(lkA) && r.beta.mail === 'm*@x.com' && !JSON.stringify(r).includes('me@x.com'), JSON.stringify(r).slice(0, 300));
ok('等审核：路由器知道', r.beta && r.beta.st === 'wait' && r.beta.ok === false, JSON.stringify(r.beta));
let rec2 = await H().ctx.storage.get('cp:' + id);
ok('官网记着申请人匿名编号和官网账号（不存邮箱），留言里的网址和 IP 洗掉了', rec2.ap && /^[A-Z2-9]{8}$/.test(rec2.ap.pid) && rec2.ap.uid === 'uidself1234' && !rec2.ap.email && /<网址>/.test(rec2.ap.note) && /<IP>/.test(rec2.ap.note), JSON.stringify(rec2.ap));
ad = await api('/api/admin/compat', null, ADM);
let v = ad.volunteers.find((x) => x.id === id);
ok('后台：看得到申请（型号、系统、版本、内存、闪存、留言、匿名编号）', v && v.st === 'wait' && v.pid && v.model !== undefined && 'mem' in v && 'flash' in v && v.note && v.hosted === false, JSON.stringify(v).slice(0, 300));
ok('后台：看不到邮箱、官网账号、专属网址编号', !JSON.stringify(ad.volunteers).includes('uidself1234') && !JSON.stringify(ad.volunteers).includes('me@x.com') && !JSON.stringify(ad.volunteers).includes('"sub"') && !JSON.stringify(ad.volunteers).includes('"email"'));
r = await api('/api/admin/compat/beta', { id, act: 'rev' }, ADM);
ok('后台：等审核的也能撤销', r.ok === true);
r = await api('/api/admin/compat/beta', { id, act: 'ok' }, ADM);
ok('后台：撤销以后能直接同意', r.ok === true);
ok('同意：发邮件到申请人官网账号的邮箱', MAIL.some((m) => (Array.isArray(m.to) ? m.to : [m.to]).includes('me@x.com') && /尝鲜申请通过了/.test(m.subject)), JSON.stringify(MAIL.slice(-2)).slice(0, 300));
await H().setMeta('prerel', { tag: 'v9.9.10', ver: '9.9.10' });
r = await cp(A, 'send', 'now');
ok('通过了：路由器拿到尝鲜版的版本号', r.beta && r.beta.ok === true && r.beta.st === 'ok' && r.beta.tag === 'v9.9.10', JSON.stringify(r.beta));
c = await cgi(A, 'compat_info');
ok('面板：看得到上报关着、已通过、尝鲜版 v9.9.10', c.result && c.result.on === false && c.result.beta.want && c.result.beta.st === 'ok' && c.result.beta.ver === '9.9.10', JSON.stringify(c));
// ---- #109 尝鲜「调查问卷」：补丁带要点，尝鲜通过的回答；说不正常就暂停推送 ----
{
	const CK = [{ p: 'ow', t: '覆写设置里打开自定义规则' }, { p: 'mon', t: '首页点网速进实时监控' }];
	const verOld = fs.existsSync(A + '/version') ? fs.readFileSync(A + '/version', 'utf8') : null;
	fs.writeFileSync(A + '/version', 'VER=6.0.2\nCODE=self-ai\nHOT=4\n');
	fs.writeFileSync(A + '/hot_checks.json', JSON.stringify({ base: '6.0.2', n: 4, notes: '修了覆写设置', checks: [...CK, { p: 'bad page', t: 'x' }] }));
	await H().hotTick([{ base: '6.0.2', list: [] }]);
	const now = Date.now() + 5000;
	await H().hotTick([{ base: '6.0.2', list: [{ n: 4, tag: 'hot-6.0.2-4', notes: '修了覆写设置', at: now }] }]);
	let rec4 = await H()._hrGet('hr:6.0.2-4');
	ok('#109 准备：官网有这个补丁的推送记录、还在分批推', rec4 && ['beta', 'p10'].includes(rec4.stage), JSON.stringify(rec4 && rec4.stage));
	let h = await cgi(A, 'hot_checks');
	ok('#109 面板：尝鲜通过的看得到补丁要点（版本、补丁号、要点；格式不对的那条不给）', h.result && h.result.n === 4 && h.result.base === '6.0.2' && JSON.stringify(h.result.checks) === JSON.stringify(CK) && !h.result.done && !h.result.later, JSON.stringify(h));
	c = await cgi(A, 'compat_info');
	ok('#109 「帮助改进、尝鲜」里也带着要点', c.result && c.result.hc && c.result.hc.n === 4, JSON.stringify(c.result && c.result.hc));
	h = await cgi(A, 'hot_check_answer', { n: 4, res: [true] });
	ok('#109 回答条数不对：不收', h.error && !fs.existsSync(A + '/hot_checks_ans.json'), JSON.stringify(h));
	h = await cgi(A, 'hot_check_answer', { n: 4, res: [null, null] });
	ok('#109 一条都没选：不收', h.error && /至少选择一条「正常」或「不正常」/.test(h.error.message), JSON.stringify(h));
	h = await cgi(A, 'hot_check_answer', { n: 3, res: [true, true] });
	ok('#109 补丁已经换了（编号对不上）：不收', h.error && /补丁已更换/.test(h.error.message), JSON.stringify(h));
	h = await cgi(A, 'hot_check_answer', { n: 4, later: true });
	let h2 = await cgi(A, 'hot_checks');
	ok('#109 「以后再说」：记下来（面板不再自己弹，还能手动回答）', h.result && h.result.later && h2.result.later === true && h2.result.done === false, JSON.stringify(h2));
	r = await cp(A, 'hotchk');
	ok('#109 只点了「以后再说」：不报', r && r.skip === true, JSON.stringify(r));
	h = await cgi(A, 'hot_check_answer', { n: 4, res: [true, false], note: '打开就白屏 见 http://x.example/a 192.168.1.1' });
	h2 = await cgi(A, 'hot_checks');
	ok('#109 回答：记下来，面板不再问', h.result && h.result.ok && h.result.bad === 1 && h2.result.done === true && JSON.stringify(h2.result.res) === '[true,false]', JSON.stringify(h2));
	const nm0 = MAIL.length;
	r = await cp(A, 'hotchk');
	rec4 = await H()._hrGet('hr:6.0.2-4');
	const an = Object.values((rec4.chk || {}).ans || {})[0] || {};
	ok('#109 报给官网 有「不正常」→ 自动暂停分批推送，记录里写着哪条不正常', r.ok && r.paused === true && rec4.stage === 'paused' && /首页点网速进实时监控」不正常 自动暂停/.test(JSON.stringify(rec4.log)), JSON.stringify(r) + JSON.stringify(rec4.log));
	ok('#109 官网记下：每条正常不正常、型号（兼容记录里的）、那句话（网址、IP 洗掉）', an.res && an.res.length === 2 && an.res[0].ok === true && an.res[1].ok === false && an.model !== undefined && /<网址>/.test(an.note) && !an.note.includes('192.168.1.1'), JSON.stringify(an));
	ok('#109 官网不记编号原文和 IP', !JSON.stringify(rec4.chk).includes(id) && !JSON.stringify(rec4.chk).includes('127.0.0.1'));
	r = await cp(A, 'hotchk');
	ok('#109 报过了：不重复报', r && r.skip === true, JSON.stringify(r));
	const adm = await H().hotAdmin([{ base: '6.0.2', list: [{ n: 4, tag: 'hot-6.0.2-4', notes: '修了覆写设置', ck: CK.map((x) => x.t), at: now }] }]);
	const it = (adm.list || []).find((x) => x.n === 4) || {};
	ok('#109 后台「补丁」页：列出要点，每条几台正常几台不正常，不正常的写着型号和那句话', JSON.stringify(it.checks) === JSON.stringify(CK.map((x) => x.t)) && it.chk && it.chk.n === 1 && it.chk.pts.find((p) => p.t === CK[1].t).bad === 1 && it.chk.list[0].bad[0] === CK[1].t, JSON.stringify(it.chk));
	ok('#109 后台：已暂停', it.stage === 'paused');
	// 认不出的、没通过尝鲜的编号：不收（免得谁都能让推送停下来）
	r = await api('/api/router/hotchk', { id: 'zzzzzzzzzzzzzzzz', v: '6.0.2', n: 4, res: [{ t: 'x', ok: false }] });
	ok('#109 不是尝鲜通过的编号：官网不收', r.error && /只有尝鲜通过/.test(r.error), JSON.stringify(r));
	r = await api('/api/router/hotchk', { id, v: '6.0.2', n: 99, res: [{ t: 'x', ok: false }] });
	ok('#109 没有这个补丁：不收', r.error, JSON.stringify(r));
	// 换了补丁 / 一键更新到新版本：不再问上一个的要点
	fs.writeFileSync(A + '/version', 'VER=6.0.2\nCODE=self-ai\nHOT=5\n');
	h = await cgi(A, 'hot_checks');
	ok('#109 补丁号变了：不再问', h.result && h.result.none === true, JSON.stringify(h));
	fs.writeFileSync(A + '/version', 'VER=6.0.3\nCODE=self-ai\nHOT=4\n');
	h = await cgi(A, 'hot_checks');
	ok('#109 版本变了：不再问', h.result && h.result.none === true, JSON.stringify(h));
	if (verOld == null) fs.rmSync(A + '/version', { force: true }); else fs.writeFileSync(A + '/version', verOld);
	fs.rmSync(A + '/hot_checks.json', { force: true }); fs.rmSync(A + '/hot_checks_ans.json', { force: true });
	ok('#109 不发邮件（只推送和操作记录）', MAIL.length === nm0);
}
fs.writeFileSync('/tmp/cmcp_latest.json', JSON.stringify({ at: Math.floor(Date.now() / 1000), latest: '9.9.9', notes: '' }));
c = await cgi(A, 'update_check');
ok('一键更新：告诉面板有尝鲜版可以装', c.result && c.result.beta && c.result.beta.tag === 'v9.9.10', JSON.stringify(c));
// 同一个人的第二台（关联到同一个官网账号）：按人撤销两台都撤
const B2 = mkRouter();
fs.writeFileSync(B2 + '/beta_want', JSON.stringify({ at: Math.floor(Date.now() / 1000), note: '' }));
await cp(B2, 'who'); await H().compatLink('uidself1234', fs.readFileSync(B2 + '/beta_lk', 'utf8').trim());
r = await cp(B2, 'send', 'now');
const id2 = fs.readFileSync(B2 + '/compat_id', 'utf8').trim();
ad = await api('/api/admin/compat', null, ADM);
ok('同一个官网账号的两台：匿名编号一样，后台写着共 2 台', ad.volunteers.find((x) => x.id === id2).pid === ad.volunteers.find((x) => x.id === id).pid && ad.volunteers.find((x) => x.id === id).pidN === 2);
const nm = MAIL.length;
r = await api('/api/admin/compat/beta', { id, act: 'revp' }, ADM);
ok('按人撤销：两台都撤（等审核的也算）', r.ok && r.n === 2 && (await H().ctx.storage.get('cp:' + id)).ap.st === 'rev' && (await H().ctx.storage.get('cp:' + id2)).ap.st === 'rev', JSON.stringify(r));
ok('按人撤销：同一个人只发一封邮件', MAIL.length === nm + 1 && /撤销/.test(MAIL[MAIL.length - 1].subject));
r = await cp(A, 'send', 'now');
ok('撤销后：路由器知道被撤销了，拿不到尝鲜版', r.beta && r.beta.st === 'rev' && r.beta.ok === false && !r.beta.tag, JSON.stringify(r.beta));
c = await cgi(A, 'compat_info');
ok('面板：显示被撤销（按钮变回「申请」）', c.result && c.result.beta.st === 'rev' && c.result.beta.ok === false);
c = await cgi(A, 'update_check');
ok('撤销后：检查更新里没有尝鲜版', c.result && !c.result.beta, JSON.stringify(c.result && c.result.beta));
r = await cp(A, 'send', 'now');
ok('不重新申请：一直是撤销', r.beta && r.beta.st === 'rev');
await new Promise((z) => setTimeout(z, 1100));
fs.writeFileSync(A + '/beta_want', JSON.stringify({ at: Math.floor(Date.now() / 1000) + 1, note: '重试' }));
c = await cgi(A, 'compat_info');
ok('重新申请、还没报上去：面板显示正在提交', c.result && c.result.beta.st === 'sending', JSON.stringify(c.result && c.result.beta));
r = await cp(A, 'send', 'now');
ok('重新申请：又变成等审核', r.beta && r.beta.st === 'wait', JSON.stringify(r.beta));
r = await api('/api/admin/compat/beta', { id, act: 'no' }, ADM);
ok('后台：拒绝', r.ok && (await H().ctx.storage.get('cp:' + id)).ap.st === 'no');
r = await api('/api/admin/compat/beta', { id, act: 'no' }, ADM);
ok('后台：已经拒绝的不能再拒绝', !r.ok);
// 后台关掉尝鲜申请（用户 12/01 17:00）：新申请不收、面板里写「暂无开通申请渠道」；等审核的照常审核（弹窗定）
r = await api('/api/admin/compat/beta_open', { open: false }, ADM);
ok('后台：关掉尝鲜申请', r.ok && r.open === false && (await api('/api/admin/compat', null, ADM)).betaOpen === false, JSON.stringify(r));
ok('关着：公开接口告诉路由器', (await api('/api/compat/beta')).open === false);
w = await cp(A, 'who');
ok('关着：申请框问邮箱就说「暂无开通申请渠道」（老面板也看得到）', w.error === '暂无开通申请渠道', JSON.stringify(w));
await new Promise((z) => setTimeout(z, 1100));
fs.writeFileSync(A + '/beta_want', JSON.stringify({ at: Math.floor(Date.now() / 1000) + 1, note: '关着时申请' }));
await H().ctx.storage.delete('r:cpd:' + id); // 这台今天报了 8 次（官网每台每天限 8 次）
r = await cp(A, 'send', 'now');
ok('关着：拒绝过以后的新申请不收，告诉路由器关了', r.beta && r.beta.closed === true && r.beta.st === 'err' && r.beta.why === '暂无开通申请渠道' && (await H().ctx.storage.get('cp:' + id)).ap.st === 'no', JSON.stringify(r));
ok('关着：路由器把这次申请拿掉（以后再开不会自己交上去）', !fs.existsSync(A + '/beta_want'));
try { fs.unlinkSync('/tmp/cmcp_beta_open.json'); } catch (e) {}
process.env.CMCP_COMPAT_HUB = HUB;
c = await cgi(A, 'compat_info', { refresh: true });
ok('关着：面板打开尝鲜那一页知道关了', c.result && c.result.bopen === false && c.result.beta.st === 'none', JSON.stringify(c.result));
delete process.env.CMCP_COMPAT_HUB;
r = await api('/api/admin/compat/beta_open', { open: true }, ADM);
ok('后台：再打开', r.ok && r.open === true && (await api('/api/compat/beta')).open === true);
try { fs.unlinkSync('/tmp/cmcp_beta_open.json'); } catch (e) {}
// 托管版：用专属网址编号认出是哪个账号的（不用留邮箱），结果推送
const C3 = mkRouter();
await env.W.get('dev:hostabcd').setup({ sub: 'hostabcd', rkey: 'r'.repeat(32), tkey: 't'.repeat(32), probe: '' });
await H().ctx.storage.put('d:hostabcd', { sub: 'hostabcd', state: 'ok', owner: 'uidowner123' });
await H().ctx.storage.put('u:uidowner123', { uid: 'uidowner123', email: 'owner@x.com', devs: [] });
fs.writeFileSync(C3 + '/hub.conf', 'HUB=' + HUB + '\nSUB=hostabcd\n'); fs.writeFileSync(C3 + '/cloud.conf', 'URL=' + HUB + '/cloud\nRKEY=' + 'r'.repeat(32) + '\n');
fs.writeFileSync(C3 + '/beta_want', JSON.stringify({ at: Math.floor(Date.now() / 1000), note: '' }));
r = await cp(C3, 'send', 'now');

const id3 = fs.readFileSync(C3 + '/compat_id', 'utf8').trim(), rec3 = await H().ctx.storage.get('cp:' + id3);
ok('托管版申请：不用邮箱，官网凭专属网址编号认人', r.beta && r.beta.st === 'wait' && rec3.ap.hosted === true && rec3.ap.sub === 'hostabcd' && !rec3.ap.email && /^[A-Z2-9]{8}$/.test(rec3.ap.pid), JSON.stringify(rec3.ap));
// 关着时等审核的照常：再报一次还是等审核，后台照样能处理（用户 12/01 弹窗「留着照常审核」）
await api('/api/admin/compat/beta_open', { open: false }, ADM);
r = await cp(C3, 'send', 'now');
ok('关着：已经在等审核的照常等审核', r.beta && r.beta.st === 'wait' && !r.beta.closed && (await H().ctx.storage.get('cp:' + id3)).ap.st === 'wait' && fs.existsSync(C3 + '/beta_want'), JSON.stringify(r.beta));
await api('/api/admin/compat/beta_open', { open: true }, ADM);
w = await cp(C3, 'who');
ok('托管版申请框：邮箱是主账号的（打码） 不用登录', w.mail === 'ow***@x.com' && w.login === false && w.hosted === true && !w.lk, JSON.stringify(w));
ok('托管版：路由器钥匙不留在面板看的那份里', !JSON.stringify(r.sent).includes('r'.repeat(32)));
fs.writeFileSync(C3 + '/cloud.conf', 'URL=' + HUB + '/cloud\nRKEY=' + 'x'.repeat(32) + '\n'); fs.unlinkSync(C3 + '/compat_id');
r = await cp(C3, 'send', 'now');
ok('托管版钥匙不对：认不出，不算申请', r.beta && r.beta.st === 'err', JSON.stringify(r.beta));
await api('/api/admin/compat/beta', { id: id3, act: 'ok' }, ADM);
const nl = (await env.W.get('dev:hostabcd').ctx.storage.get('nlog')) || [];
ok('托管版通过：推送到手机（通知里记着）', nl.some((x) => /尝鲜申请通过了/.test(x.title)), JSON.stringify(nl).slice(0, 200));
ok('托管版通过：也发邮件到主账号的邮箱', MAIL.some((m) => (Array.isArray(m.to) ? m.to : [m.to]).includes('owner@x.com') && /尝鲜申请通过了/.test(m.subject)));
for (const d of [B2, C3]) fs.rmSync(d, { recursive: true, force: true });
for (const k of [id2, id3]) await H().ctx.storage.delete('cp:' + k);
{ const l = await H().ctx.storage.list({ prefix: 'cp:' }); for (const [k] of l) if (!cpBefore.has(k) && k !== 'cp:' + id) await H().ctx.storage.delete(k); }
// 这台路由器这一段报了很多次：清掉每天的上报次数（真的路由器一天只报一次）
for (const [k] of await H().ctx.storage.list({ prefix: 'r:cp' })) await H().ctx.storage.delete(k);
c = await cgi(A, 'compat_set', { on: true });
ok('面板：打开上报', c.result && c.result.on === true && !fs.existsSync(A + '/compat_off'));
c = await cgi(A, 'beta_set', { want: false });
ok('面板：退出尝鲜', c.result && c.result.beta.want === false && c.result.beta.st === 'none' && !fs.existsSync(A + '/beta_want'));
// 6.0 第 86 项：强制更新夜里自动装（默认开；关掉写 autoupd_off；重新打开时把失败次数也清掉，让它重新试）
c = await cgi(A, 'update_check');
ok('检查更新：告诉面板「强制更新自动安装」默认开', c.result && c.result.auto === true, JSON.stringify(c.result));
c = await cgi(A, 'autoupd_set', { on: false });
ok('面板：关掉自动装（写 autoupd_off）', c.result && c.result.auto === false && fs.existsSync(A + '/autoupd_off'), JSON.stringify(c));
c = await cgi(A, 'update_check');
ok('检查更新：关掉以后 auto 是 false', c.result && c.result.auto === false, JSON.stringify(c.result));
fs.writeFileSync(A + '/autoupd_fail', '9.9.9 3\n');
c = await cgi(A, 'autoupd_set', { on: true });
// 6.0 第 85 项：新版本弹过记在路由器上（notices.seen 的 upd）；第一次建这个文件时记下 since（新装的只弹 7 天内的重要公告）
{
	const NS = A + '/notices.seen', had = fs.existsSync(NS) ? fs.readFileSync(NS, 'utf8') : null;
	if (fs.existsSync(NS)) fs.unlinkSync(NS);
	const t0 = Date.now();
	let u = await cgi(A, 'update_check');
	const s0 = fs.existsSync(NS) ? JSON.parse(fs.readFileSync(NS, 'utf8')) : null;
	ok('第一次：建 notices.seen 时带上 since（开始记的时间）', s0 && s0.since >= t0 - 5000 && s0.since <= Date.now() + 5000 && s0.t === s0.since && Array.isArray(s0.pop), JSON.stringify(s0));
	ok('检查更新：还没弹过任何版本（seen 是空的）', u.result && u.result.seen === '', JSON.stringify(u.result && u.result.seen));
	let w = await cgi(A, 'notices_seen', { upd: '9.9.9' });
	const s1 = JSON.parse(fs.readFileSync(NS, 'utf8'));
	ok('记下弹过的版本（upd），不改「看到哪儿了」', w.result && w.result.ok && s1.upd === '9.9.9' && s1.t === s0.t && s1.since === s0.since, JSON.stringify(s1));
	u = await cgi(A, 'update_check');
	ok('检查更新：告诉面板这个版本弹过了', u.result && u.result.seen === '9.9.9', JSON.stringify(u.result && u.result.seen));
	w = await cgi(A, 'notices_seen', { upd: '9.9.9; rm -rf /' });
	ok('版本号无效：拒绝，不写', !!w.error && JSON.parse(fs.readFileSync(NS, 'utf8')).upd === '9.9.9', JSON.stringify(w));
	// 6.0 第 93 项：老版本弹过的重要公告升级后算「知道了」（只在第一次补一次，之后新弹的不算）
	{ const o = JSON.parse(fs.readFileSync(NS, 'utf8')); delete o.ack; o.pop = ['bcdefghijk']; fs.writeFileSync(NS, JSON.stringify(o)); }
	await cgi(A, 'notices');
	await cgi(A, 'notices_seen', { pop: 'cdefghijkm' });
	{ const n0 = await cgi(A, 'notices'); ok('升级上来：以前弹过的算知道了；之后新弹的不算', n0.result && n0.result.seen.ack.join() === 'bcdefghijk' && n0.result.seen.pop.includes('cdefghijkm'), JSON.stringify(n0.result && n0.result.seen)); }
	// 6.0 第 93 项：重要公告点了「知道了」
	w = await cgi(A, 'notices_seen', { ack: 'abcdefghij' });
	let n = await cgi(A, 'notices');
	ok('重要公告点「知道了」：记下来（ack），通知里带回来', w.result && w.result.ok && n.result && n.result.seen.ack.includes('abcdefghij'), JSON.stringify(n.result && n.result.seen));
	w = await cgi(A, 'notices_seen', { ack: '../etc/x' });
	ok('公告编号无效：拒绝', !!w.error);
	if (had != null) fs.writeFileSync(NS, had); else fs.unlinkSync(NS);
}
ok('面板：重新打开（删掉 autoupd_off 和失败次数）', c.result && c.result.auto === true && !fs.existsSync(A + '/autoupd_off') && !fs.existsSync(A + '/autoupd_fail'), JSON.stringify(c));
await new Promise((z) => setTimeout(z, 1500));
r = await cp(A, 'send', 'now');
ok('退出后：官网那边也不再算尝鲜用户', !(await H().ctx.storage.get('cp:' + id)).beta && !(await H().ctx.storage.get('cp:' + id)).betaOk);
// ---- 公开的兼容性表 ----
const t = await api('/api/compat/table');
ok('官网公开兼容性表：按型号、按系统汇总，只有数量和能不能用', t.ok && t.routers === 2 && t.models.length >= 1 && t.systems.length >= 1 && !JSON.stringify(t).includes(id), JSON.stringify(t).slice(0, 200));
ok('兼容性表里有「开不了」算进去（暂停上网）', t.models.some((m) => m.feats.pause && m.feats.pause.n > m.feats.pause.ok));
// ---- 防乱报 ----
await api('/api/compat', { id: 'cbcdefghijkmnpqr', ver: '6.0.0', fails: [{ f: 'tunnel', why: '连不上 10.0.0.8，https://x.com/a，钥匙 qwertyuiopasdfghjklzxcvbnm12' }] });
{ const w = ((await H().ctx.storage.get('cp:cbcdefghijkmnpqr')).fails[0] || {}).why || '';
  ok('官网再洗一遍：老版本或改过的路由器报上来的 IP、网址、钥匙也不存', !/10\.0\.0\.8|x\.com|qwertyuiop/.test(w) && /<IP>/.test(w), w); }
{ const keys = [...(await H().ctx.storage.list({ prefix: '' })).keys()];
  ok('限次也不存 IP（只存摘要）', !keys.some((k) => /127\.0\.0\.1|::1|cpi:[0-9.:]+$/.test(k)), keys.filter((k) => /cpi/.test(k)).join(',')); }
ok('编号无效：不收', (await api('/api/compat', { id: 'x' })).error);
let lim = 0; for (let i = 0; i < 10; i++) { const x = await api('/api/compat', { id: 'abcdefghijkmnpqr', ver: '1.0.0' }); if (x.error) lim++; }
ok('同一个编号一天最多报 8 次', lim === 2, String(lim));
const big = await api('/api/compat', { id: 'bbcdefghijkmnpqr', model: 'x'.repeat(5000), fails: Array.from({ length: 50 }, (_, i) => ({ f: 'hack', why: '原因' + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)) })) });
const br = await H().ctx.storage.get('cp:bbcdefghijkmnpqr');
ok('乱填的：太长的截断，功能名不认识的算「其他」，一次最多 10 条', big.ok && br.model.length === 80 && br.fails.length === 10 && br.fails.every((x) => x.f === 'other'));
// 没有 od 的固件 编号照样能生成，上报照样成功（尝鲜申请靠它）
{
	cpEnv = { PATH: NOOD }; const N = mkRouter();
	const rn = await cp(N, 'send', 'now'); cpEnv = {};
	const nid = fs.existsSync(N + '/compat_id') ? fs.readFileSync(N + '/compat_id', 'utf8').trim() : '';
	ok('没有 od、hexdump 的固件 随机编号照样生成，上报成功', rn && rn.ok === true && /^[a-z2-9]{16}$/.test(nid), JSON.stringify(rn).slice(0, 200));
	ok('两台路由器的编号不一样', nid && nid !== id);
}
// ---- #112 程序出错（接口程序交给 cmcp-compat 记成 bug）----
{
	const B = mkRouter(), WHY = 'file_read：Reference error: access to undeclared variable oc_file_sum';
	await cp(B, 'fail', 'bug', WHY);
	const fl = JSON.parse(fs.readFileSync(B + '/compat_fail.json', 'utf8'));
	ok('#112 cmcp-compat 认 bug：不算成「其他」', fl[0].f === 'bug' && fl[0].why === WHY, JSON.stringify(fl));
	const r = await cp(B, 'send', 'now');
	ok('#112 报上去带着 bug', r.ok && r.sent.fails.some((x) => x.f === 'bug' && x.why === WHY), JSON.stringify(r.sent && r.sent.fails));
	const L = (await api('/api/admin/compat', null, ADM)), g = L.list.find((x) => x.why === WHY);
	ok('#112 后台：一类「程序出错」，带型号和版本', g && g.f === 'bug' && g.title === '程序出错' && g.models.length === 1 && g.vers.length === 1 && L.feats.bug === '程序出错', JSON.stringify(g));
	const t2 = await api('/api/compat/table');
	ok('#112 官网公开兼容性表不显示程序出错', !JSON.stringify(t2).includes('oc_file_sum') && !JSON.stringify(t2).includes('程序出错'));
	ok('#112 标修好跟别的一样能标', (await api('/api/admin/compat/fix', { key: g.key, ver: '6.0.2 V5' }, ADM)).ok);
	await api('/api/admin/compat/fix', { key: g.key, ver: null }, ADM);
}
// ---- #107 运行环境、#108 接口快慢（用户 11/30「都要」）----
{
	const B = mkRouter(), RT = B + '/root', RUN = B + '/run', REQ = B + '/req.log';
	fs.mkdirSync(RT + '/usr/lib', { recursive: true }); fs.mkdirSync(RUN);
	for (const n of ['libucode.so.20230711', 'libucode.so.20240627', 'libucode.so']) fs.writeFileSync(RT + '/usr/lib/' + n, '');
	fs.writeFileSync(RUN + '/cmcp_mcp.abc123.ucb', '');
	const now = Math.floor(Date.now() / 1000);
	fs.writeFileSync(REQ, [`${now - 50} panel/whoami 120 ok`, `${now - 40} panel/whoami 80 ok`, `${now - 30} panel/devices 900 ok`, `${now - 20} panel/split_get 2400 ok`, `${now - 10} panel/overview 50 ok`, `${now - 5} panel/devices 300 ERR`].join('\n') + '\n');
	cpEnv = { CMCP_COMPAT_ROOT: RT, CMCP_COMPAT_RUN: RUN, CMCP_COMPAT_REQ: REQ, CMCP_COMPAT_UCV: 'ucode - 2026.01.16~a1b2c3-r1' };
	let r = await cp(B, 'send', 'now');
	const e = r.sent && r.sent.env, pf = r.sent && r.sent.perf;
	ok('#107 报 ucode 版本、libucode 编号（最新的那个）、预编译开着', e && e.ucv === '2026.01.16~a1b2c3-r1' && e.lib === '20240627' && e.pc === 'on', JSON.stringify(e));
	ok('#107 缺的命令只报名字（测试机上没有的那几个）', e && Array.isArray(e.miss) && e.miss.every((x) => /^[a-z0-9-]+$/.test(x)), JSON.stringify(e && e.miss));
	ok('#108 只算打开面板、设备页、分流页，出错的不算：次数、平均、最慢', pf && pf.whoami.n === 2 && pf.whoami.avg === 100 && pf.whoami.max === 120 && pf.devices.n === 1 && pf.devices.avg === 900 && pf.split.max === 2400 && !pf.overview, JSON.stringify(pf));
	r = await cp(B, 'send', 'now');
	ok('#108 报完以后只算新的（上次报过的不再报）', r.sent && Object.keys(r.sent.perf || {}).length === 0, JSON.stringify(r.sent && r.sent.perf));
	fs.writeFileSync(B + '/pc_off', '');
	r = await cp(B, 'send', 'now');
	ok('#107 关了预编译报 off', r.sent && r.sent.env.pc === 'off');
	cpEnv = {};
	const id = fs.readFileSync(B + '/compat_id', 'utf8').trim(), rec = await H().ctx.storage.get('cp:' + id);
	ok('#107 #108 官网存下运行环境，快慢没新的时留着上次的', rec.env && rec.env.lib === '20240627' && rec.perf && rec.perf.split.avg === 2400, JSON.stringify([rec.env, rec.perf]));
	const ad = await api('/api/admin/compat', null, ADM);
	ok('#107 后台按取值分组：libucode、预编译、ucode 版本', ad.env && ad.env.lib.some((x) => x.v === '20240627') && ad.env.pc.some((x) => x.v === 'off') && ad.env.ucv.some((x) => x.v === '2026.01.16~a1b2c3-r1'), JSON.stringify(ad.env).slice(0, 300));
	ok('#108 后台按型号看快慢（测试里别的路由器读的是测试机自己的请求记录，型号都是「没认出型号」：看最慢的那个）', ad.perf && ad.perf.split && ad.perf.split.some((x) => x.max === 2400 && x.routers >= 1 && x.avg > 0), JSON.stringify(ad.perf));
	// 乱报的：认不出来的丢掉
	await api('/api/compat', { id: 'dbcdefghijkmnpqr', ver: '6.0.2', env: { ucv: 'x; rm -rf /', lib: '123', pc: 'maybe', miss: ['ok-cmd', '../x', 'a'.repeat(30)] }, perf: { whoami: { n: 1, avg: 50, max: 10 }, evil: { n: 1, avg: 1, max: 1 }, devices: { n: 2, avg: 30, max: 40 } } });
	const bad = await H().ctx.storage.get('cp:dbcdefghijkmnpqr');
	ok('#107 #108 乱报的：认不出来的丢掉（版本号、编号、开关、命令名、不认识的请求、最慢比平均还小的）', bad.env.ucv === '' && bad.env.lib === '' && bad.env.pc === '' && JSON.stringify(bad.env.miss) === '["ok-cmd"]' && JSON.stringify(Object.keys(bad.perf)) === '["devices"]', JSON.stringify([bad.env, bad.perf]));
}
// ---- #111 修好了又报（用户 11/29 定：路由器记下出问题时的版本和补丁号）----
{
	const mk = (ver, hot) => { const d = mkRouter(); fs.writeFileSync(d + '/version', 'VER=' + ver + '\nCODE=x\nHOT=' + hot + '\n'); return d; };
	const setv = (d, ver, hot) => fs.writeFileSync(d + '/version', 'VER=' + ver + '\nCODE=x\nHOT=' + hot + '\n');
	const WHY = '补丁测试问题：缺 nice 命令';
	const P = mk('9.9.9', 2);
	await cp(P, 'fail', 'pause', WHY);
	const fl = JSON.parse(fs.readFileSync(P + '/compat_fail.json', 'utf8'));
	ok('#111 记下出问题时的版本和补丁号', fl[0].v === '9.9.9' && fl[0].h === 2, JSON.stringify(fl));
	setv(P, '9.9.9', 3); // 出问题以后才升级到 V3，第二天才报上去
	let r = await cp(P, 'send', 'now');
	ok('#111 上报带着出问题时的版本（不是上报时的）', r.sent.fails[0].v === '9.9.9' && r.sent.fails[0].h === 2, JSON.stringify(r.sent.fails));
	let L1 = (await api('/api/admin/compat', null, ADM)).list, g1 = L1.find((x) => x.why === WHY);
	ok('#111 后台面板版本写出问题时的：v9.9.9 V2', g1 && g1.vers.includes('9.9.9 V2'), JSON.stringify(g1 && g1.vers));
	ok('#111 标修好：补丁号写法 6.0.2-4 / v6.0.2 V4 都认', (await api('/api/admin/compat/fix', { key: g1.key, ver: 'v9.9.9 V3' }, ADM)).ok);
	let fx = (await H().ctx.storage.get('cpfix'))[g1.key];
	ok('#111 存成版本 + 补丁号', fx.ver === '9.9.9' && fx.hot === 3 && !fx.re, JSON.stringify(fx));
	// 另一台 V2 上出的问题、V2 上报：比修好的旧，不算又报
	const N0 = mk('9.9.9', 2);
	await cp(N0, 'fail', 'pause', WHY);
	r = await cp(N0, 'send', 'now');
	fx = (await H().ctx.storage.get('cpfix'))[g1.key];
	ok('#111 修好的版本以前出的问题：不改回', !fx.re, JSON.stringify(fx));
	ok('#111 补丁修好的：只是每天自动上报的不告诉（用户 11/29：补丁不通知 自己上报过的才通知）', !(r.fixed || []).some((x) => x.key === g1.key) && (!fs.existsSync(N0 + '/compat_noted.json') || !JSON.parse(fs.readFileSync(N0 + '/compat_noted.json', 'utf8')).some((x) => x.startsWith(g1.key))), JSON.stringify(r.fixed));
	// 申请了尝鲜的（自建版：官网登录后关联）：告诉它「装上补丁 V3 就好」
	const Q = mk('9.9.9', 2);
	await H().ctx.storage.put('u:u111test', { email: 'q111@x.com' });
	await cp(Q, 'who');
	await H().compatLink('u111test', fs.readFileSync(Q + '/beta_lk', 'utf8').trim());
	fs.writeFileSync(Q + '/beta_want', JSON.stringify({ at: Math.floor(Date.now() / 1000), note: '' }));
	await cp(Q, 'fail', 'pause', WHY);
	r = await cp(Q, 'send', 'now');
	ok('#111 申请了尝鲜的：收到修好在补丁 V3', r.beta && r.beta.st === 'wait' && r.fixed && r.fixed.some((x) => x.key === g1.key && x.ver === '9.9.9' && x.hot === 3), JSON.stringify([r.beta, r.fixed]));
	let nq = JSON.parse(fs.readFileSync(Q + '/compat_noted.json', 'utf8'));
	ok('#111 版本一样补丁号更新也推送（记成 @9.9.9-3）', nq.includes(g1.key + '@9.9.9-3'), JSON.stringify(nq));
	r = await cp(Q, 'send', 'now');
	ok('#111 第二次上报不再推', JSON.parse(fs.readFileSync(Q + '/compat_noted.json', 'utf8')).filter((x) => x.startsWith(g1.key)).length === 1);
	// 没带版本的老路由器（-4 以前的 cmcp-compat）：不触发改回
	const O = mk('9.9.10', 0);
	fs.writeFileSync(O + '/compat_fail.json', JSON.stringify([{ f: 'pause', why: WHY, at: 1, last: 1, n: 1 }]));
	r = await cp(O, 'send', 'now');
	ok('#111 没带版本的老路由器：不改回', !(await H().ctx.storage.get('cpfix'))[g1.key].re && !('v' in r.sent.fails[0]), JSON.stringify(r.sent.fails));
	// V3 上还出这个问题 → 自动改回没修好
	const E = mk('9.9.9', 3);
	await cp(E, 'fail', 'pause', WHY);
	r = await cp(E, 'send', 'now');
	fx = (await H().ctx.storage.get('cpfix'))[g1.key];
	ok('#111 修好的版本上又报：自动改回（记几台、在哪个版本）', fx.re && fx.re.n === 1 && fx.re.v === '9.9.9' && fx.re.h === 3, JSON.stringify(fx));
	ok('#111 又报的路由器：不再告诉它修好了', !(r.fixed || []).some((x) => x.key === g1.key), JSON.stringify(r.fixed));
	r = await cp(E, 'send', 'now');
	ok('#111 同一台再报不重复算', (await H().ctx.storage.get('cpfix'))[g1.key].re.n === 1);
	const Q2 = mk('9.9.9', 2); await cp(Q2, 'fail', 'pause', WHY); r = await cp(Q2, 'send', 'now');
	ok('#111 改回以后别的路由器也收不到「修好了」', !(r.fixed || []).some((x) => x.key === g1.key), JSON.stringify(r.fixed));
	L1 = (await api('/api/admin/compat', null, ADM)).list; g1 = L1.find((x) => x.why === WHY);
	ok('#111 后台：改回的排最前面 带着标过的版本和又报的台数', L1[0].key === g1.key && g1.fixed.re && g1.fixed.re.n === 1 && g1.fixed.ver === '9.9.9' && g1.fixed.hot === 3 && !('ids' in g1.fixed.re), JSON.stringify(g1.fixed));
	const al = (await H().ctx.storage.get('alog')) || [];
	ok('#111 改回记进操作记录（只记第一次）', al.filter((x) => x.op === 'compat-reopen' && x.target === g1.key).length === 1 && /v9\.9\.9 V3 标过修好/.test(al.find((x) => x.op === 'compat-reopen').detail), JSON.stringify(al.slice(0, 2)));
	ok('#111 再标修好：不能写原来的或更旧的版本', /写更新的版本/.test((await api('/api/admin/compat/fix', { key: g1.key, ver: '9.9.9-3' }, ADM)).error || ''));
	ok('#111 再标修好：版本号写错', /6\.0\.2 V4/.test((await api('/api/admin/compat/fix', { key: g1.key, ver: '9.9.9 X4' }, ADM)).error || ''));
	ok('#111 再标修好：写更新的补丁', (await api('/api/admin/compat/fix', { key: g1.key, ver: '9.9.9-4', note: '换了检测办法' }, ADM)).ok);
	fx = (await H().ctx.storage.get('cpfix'))[g1.key];
	ok('#111 再标以后：清掉又报、标 again', fx.hot === 4 && !fx.re && fx.again === true, JSON.stringify(fx));
	await cp(Q, 'fail', 'pause', WHY); r = await cp(Q, 'send', 'now');
	nq = JSON.parse(fs.readFileSync(Q + '/compat_noted.json', 'utf8'));
	ok('#111 again：推送过 V3 的路由器再推一次 V4', r.fixed.some((x) => x.key === g1.key && x.hot === 4 && x.again) && nq.includes(g1.key + '@9.9.9-4'), JSON.stringify(nq));
	ok('#111 安装失败的问题不能标到补丁', /补丁修不了/.test((await api('/api/admin/compat/fix', { key: 'iinstall-0123456789', ver: '9.9.9 V4' }, ADM)).error || ''));
	ok('#111 取消标记：连又报一起清掉', (await api('/api/admin/compat/fix', { key: g1.key, ver: null }, ADM)).ok && !(await H().ctx.storage.get('cpfix'))[g1.key]);
}
server.close();
console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[2] && !r[1] ? '（' + r[2] + '）' : '')).join('\n'));
console.log(`\n通过 ${results.filter((r) => r[1]).length}/${results.length}`);
process.exit(results.every((r) => r[1]) ? 0 : 1);
