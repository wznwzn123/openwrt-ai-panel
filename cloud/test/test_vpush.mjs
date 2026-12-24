// #96 开发者给某一台托管版路由器推版本（用户 11/30 03:17 弹窗定：只推比现在新的或尝鲜版退回正式版、7 天没确认作废、能附一句说明）
// 官网：后台推、撤回、列表里的状态；路由器凭钥匙问、点装 / 不装；接口程序（真跑）：查更新时带上推送、装推的版本（假 cmcp-update）
// 在 cloud 目录里运行：UCODE="…" node test/test_vpush.mjs
import './nonet.mjs'; // 测试默认不许连外网（#113）
import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import { spawn } from 'child_process';
import { load, memStorage } from './load.mjs';
import { vpChoices, vcmp3, vpCan } from '../vpush.js';
const UC = process.env.UCODE;
const results = []; const ok = (n, c, note) => results.push([n, !!c, note]);
// ---- 纯函数 ----
ok('版本比大小', vcmp3('6.0.10', '6.0.9') === 1 && vcmp3('v6.0.2', '6.0.2') === 0 && vcmp3('5.9.9', '6.0.0') === -1);
let c = vpChoices('6.0.2', '6.0.3', '6.0.4');
ok('能推：比现在新的正式版、尝鲜版', c.stable && c.stable.ver === '6.0.3' && !c.stable.back && c.beta && c.beta.ver === '6.0.4', JSON.stringify(c));
c = vpChoices('6.0.4', '6.0.3', '6.0.4');
ok('在用尝鲜版：正式版算「退回正式版」，同一个尝鲜版不能推', c.stable && c.stable.back === true && !c.beta, JSON.stringify(c));
c = vpChoices('6.0.3', '6.0.3', '');
ok('已经是最新正式版、没有尝鲜版：什么都推不了', !c.stable && !c.beta, JSON.stringify(c));
c = vpChoices('6.0.5', '6.0.3', '6.0.4');
ok('尝鲜版比现在旧：不能推', !c.beta && c.stable && c.stable.back, JSON.stringify(c));

ok('面板认不认推送卡片：6.0.2 装了 -5 以后、比 6.0.2 新、认不出版本的都认；6.0.2-h4、6.0.1 不认', vpCan('6.0.2', 5) && vpCan('6.0.3', 0) && vpCan('', 0) && !vpCan('6.0.2', 4) && !vpCan('6.0.1', 9));
const mod = await load();
const realFetch = globalThis.fetch;
let STABLE = 'v6.0.3';
globalThis.fetch = async (input, init = {}) => {
	const url = typeof input === 'string' ? input : input.url, u = new URL(url);
	if (u.hostname === 'localhost') return realFetch(input, init);
	if (u.hostname === 'api.github.com' && u.pathname.endsWith('/releases/latest')) return new Response(JSON.stringify({ tag_name: STABLE, body: '## ' + STABLE + '\n- 修了一些问题', assets: [], published_at: new Date().toISOString() }));
	if (u.hostname === 'api.github.com') return new Response('[]');
	if (u.hostname === 'api.resend.com') return new Response('{"id":"m"}');
	return new Response('{}');
};
const env = { BASE_DOMAIN: 'localhost', CF_API_TOKEN: 't', CF_ACCOUNT_ID: 'a', CF_ZONE_ID: 'z', ADMIN_KEY: 'admin-key-1234567890', MAX_DEVICES: '50', VAPID_PUB: '', VAPID_PRIV: '' };
const ns = (Cls) => { const objs = new Map(); return { idFromName: (n) => n, get(id) { if (!objs.has(id)) objs.set(id, new Cls({ storage: memStorage() }, env)); return objs.get(id); } }; };
env.W = ns(mod.Watch); env.H = ns(mod.Hub);
const H = () => env.H.get('hub');
const server = http.createServer(async (req, res) => {
	const ch = []; for await (const x of req) ch.push(x);
	const r = await mod.default.fetch(new Request('http://localhost' + req.url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(ch) }), env);
	const h = {}; r.headers.forEach((v, k) => { h[k] = v; }); res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((z) => server.listen(8231, z));
const HUB = 'http://localhost:8231';
const api = async (p, body, hdr = {}) => { const r = await realFetch(HUB + p, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', ...hdr }, body: body ? JSON.stringify(body) : undefined }); return r.json(); };
const ADM = { authorization: 'Bearer admin-key-1234567890' };
const SUB = 'vpab2345', RK = 'k'.repeat(32);
const W = () => env.W.get('dev:' + SUB);
const setVer = async (v) => { await W().ctx.storage.put('r', { last: Date.now(), rep: { ver: v, hot: 5 } }); };
try {
	await W().setup({ sub: SUB, rkey: RK, tkey: 't'.repeat(32), probe: '' });
	await H().ctx.storage.put('d:' + SUB, { sub: SUB, state: 'ok', owner: 'uidowner123', name: '客厅' });
	await H().ctx.storage.put('d:offab234', { sub: 'offab234', state: 'ok', off: true });
	await H().setMeta('prerel', { tag: 'v6.0.4', ver: '6.0.4' });
	await setVer('6.0.2');
	// ---- 后台推 ----
	let r = await api('/api/admin/vpush', { sub: SUB, ch: 'stable', note: '修了你反馈的覆写设置问题 http://x.example/a 192.168.1.1' + '很长'.repeat(40) }, ADM);
	let vp = await H().ctx.storage.get('vp:' + SUB);
	ok('推正式版：记下来（编号、版本、7 天后作废）', r.ok && vp && vp.st === 'wait' && vp.ver === '6.0.3' && vp.tag === 'v6.0.3' && /^[a-z2-9]{8}$/.test(vp.id) && Math.abs(vp.exp - vp.at - 7 * 864e5) < 1000, JSON.stringify(r));
	ok('那句话 60 字以内，网址、IP 洗掉', vp.note.length <= 60 && !/x\.example|192\.168/.test(vp.note) && /修了你反馈的覆写设置问题/.test(vp.note), vp.note);
	ok('后台操作记录里有', ((await H().ctx.storage.get('alog')) || []).some((x) => x.op === 'vpush' && x.target === SUB && /推 v6\.0\.3/.test(x.detail)));
	const nl = (await W().ctx.storage.get('nlog')) || [];
	ok('推送到这台的手机：开发者给这台推了 v6.0.3，点开面板问装不装', nl.some((x) => x.title === '开发者给这台推了 v6.0.3' && x.tag === 'vpush' && /ask=vpush/.test(x.url || '')), JSON.stringify(nl[0]));
	r = await api('/api/admin/vpush', { sub: SUB, ch: 'stable' });
	ok('不是管理员：推不了', !r.ok);
	r = await api('/api/admin/vpush', { sub: 'offab234', ch: 'stable' }, ADM);
	ok('停用的路由器：推不了', !r.ok && /停用/.test(r.error), JSON.stringify(r));
	r = await api('/api/admin/vpush', { sub: 'zzzzzzzz', ch: 'stable' }, ADM);
	ok('没有这台：推不了', !r.ok, JSON.stringify(r));
	r = await api('/api/admin/vpush', { sub: SUB, ch: 'evil' }, ADM);
	ok('只能选正式版或尝鲜版', !r.ok, JSON.stringify(r));
	let L = await api('/api/admin/devices', null, ADM);
	let d = L.list.find((x) => x.sub === SUB);
	ok('后台路由器列表：带着推送状态和尝鲜版号', d && d.vp && d.vp.st === 'wait' && d.vp.ver === '6.0.3' && L.beta === '6.0.4', JSON.stringify(d && d.vp));
	// ---- 路由器问（凭钥匙）----
	r = await api('/api/dev/vpush', { sub: SUB, rkey: 'x'.repeat(32), v: '6.0.2' });
	ok('钥匙不对：不给', r.error && !r.push, JSON.stringify(r));
	r = await api('/api/dev/vpush', { sub: SUB, rkey: RK, v: '6.0.2' });
	ok('钥匙对：给推送（不带后台的记录）', r.push && r.push.ver === '6.0.3' && r.push.id === vp.id && !('st' in r.push) && !('from' in r.push), JSON.stringify(r));
	r = await api('/api/dev/vpush', { sub: SUB, rkey: RK, v: '6.0.2', act: 'ok', id: 'aaaaaaaa' });
	ok('点装：编号对不上（开发者换了推送）就不认', r.error && /撤回或过期/.test(r.error), JSON.stringify(r));
	// 推尝鲜版：换掉上一个
	r = await api('/api/admin/vpush', { sub: SUB, ch: 'beta', note: '' }, ADM);
	const vp2 = await H().ctx.storage.get('vp:' + SUB);
	ok('再推（尝鲜版）：换掉上一个', r.ok && vp2.ver === '6.0.4' && vp2.ch === 'beta' && vp2.id !== vp.id, JSON.stringify(vp2));
	// 撤回
	r = await api('/api/admin/vpush/cancel', { sub: SUB }, ADM);
	r = await api('/api/dev/vpush', { sub: SUB, rkey: RK, v: '6.0.2' });
	ok('撤回：路由器问不到了', r.ok && r.push === null, JSON.stringify(r));
	r = await api('/api/admin/vpush/cancel', { sub: SUB }, ADM);
	ok('撤回过的不能再撤', !r.ok);
	// 已经是最新正式版：推不了正式版；在用尝鲜版：推正式版 = 退回
	await setVer('6.0.3');
	r = await api('/api/admin/vpush', { sub: SUB, ch: 'stable' }, ADM);
	ok('已经是最新正式版：推不了正式版', !r.ok && /只能推比它新的/.test(r.error), JSON.stringify(r));
	await setVer('6.0.4');
	r = await api('/api/admin/vpush', { sub: SUB, ch: 'beta' }, ADM);
	ok('已经是这个尝鲜版：推不了', !r.ok, JSON.stringify(r));
	r = await api('/api/admin/vpush', { sub: SUB, ch: 'stable' }, ADM);
	ok('在用尝鲜版：推正式版 = 退回正式版（操作记录写清楚）', r.ok && r.back === true && ((await H().ctx.storage.get('alog')) || []).some((x) => x.op === 'vpush' && /退回正式版 v6\.0\.3/.test(x.detail)), JSON.stringify(r));
	// 7 天没确认：作废
	vp = await H().ctx.storage.get('vp:' + SUB); vp.exp = Date.now() - 1000; await H().ctx.storage.put('vp:' + SUB, vp);
	L = await api('/api/admin/devices', null, ADM); d = L.list.find((x) => x.sub === SUB);
	ok('后台：过了 7 天显示「7 天没确认」', d.vp && d.vp.st === 'exp', JSON.stringify(d.vp));
	r = await api('/api/dev/vpush', { sub: SUB, rkey: RK, v: '6.0.4' });
	ok('过了 7 天：路由器问不到', r.ok && r.push === null && (await H().ctx.storage.get('vp:' + SUB)).st === 'exp', JSON.stringify(r));
	// 面板太旧（6.0.2-h4，没有推送卡片）：尝鲜版不推，正式版照样推（手机推送 + 平常的新版本提示）
	await W().ctx.storage.put('r', { last: Date.now(), rep: { ver: '6.0.2', hot: 4 } });
	r = await api('/api/admin/vpush', { sub: SUB, ch: 'beta' }, ADM);
	ok('面板太旧：尝鲜版不推（装不上），说清楚', !r.ok && /面板太旧（v6\.0\.2-h4）/.test(r.error), JSON.stringify(r));
	r = await api('/api/admin/vpush', { sub: SUB, ch: 'stable' }, ADM);
	ok('面板太旧：正式版照样推，告诉后台这台没有卡片', r.ok && r.card === false, JSON.stringify(r));
	// 一次推多台：推得了的推，推不了的列原因
	await H().ctx.storage.put('d:vpcd2345', { sub: 'vpcd2345', state: 'ok', owner: 'u2', name: '书房' });
	await env.W.get('dev:vpcd2345').ctx.storage.put('r', { last: Date.now(), rep: { ver: '6.0.3', hot: 0 } });
	r = await api('/api/admin/vpush/batch', { subs: [SUB, 'vpcd2345', 'offab234', 'bad!', SUB], ch: 'stable', note: '一起推' }, ADM);
	ok('一次推多台：v6.0.2 的推了，已经是 v6.0.3 的、停用的跳过（重复的、格式不对的不算）', r.ok && r.n === 1 && r.list[0].sub === SUB && r.skip.length === 2 && r.skip.some((x) => x.sub === 'vpcd2345' && /只能推比它新的/.test(x.why)) && r.skip.some((x) => x.sub === 'offab234' && /停用/.test(x.why)), JSON.stringify(r));
	ok('一次推多台：操作记录一条', ((await H().ctx.storage.get('alog')) || []).some((x) => x.op === 'vpush_batch' && /一次推 1 台 v6\.0\.3，跳过 2 台/.test(x.detail)));
	await env.W.get('dev:vpcd2345').ctx.storage.put('r', { last: Date.now(), rep: { ver: '6.0.4', hot: 0 } });
	r = await api('/api/admin/vpush/batch', { subs: ['vpcd2345'], ch: 'stable' }, ADM);
	ok('一次推多台：不顺带把在用尝鲜版的退回正式版', r.ok && r.n === 0 && /在用尝鲜版 v6\.0\.4，要退回正式版请单独推/.test(r.skip[0].why), JSON.stringify(r));
	r = await api('/api/admin/vpush/batch', { subs: [], ch: 'stable' }, ADM);
	ok('一次推多台：一台都没选不推', !r.ok, JSON.stringify(r));
	r = await api('/api/admin/vpush/batch', { subs: [SUB], ch: 'stable' });
	ok('一次推多台：不是管理员推不了', !r.ok);
	await H().setMeta('prerel', null);
	await setVer('6.0.2');
	r = await api('/api/admin/vpush', { sub: SUB, ch: 'beta' }, ADM);
	ok('没有尝鲜版：推不了尝鲜版', !r.ok && /没有尝鲜版/.test(r.error), JSON.stringify(r));
	await H().setMeta('prerel', { tag: 'v6.0.4', ver: '6.0.4' });

	// ---- 接口程序（真跑）----
	if (!UC) { ok('（跳过接口程序部分：没有设置 UCODE）', true); }
	else {
		const D = fs.mkdtempSync(path.join(os.tmpdir(), 'cmcpvp-')), UB = D + '/fake-update', UL = D + '/update.args', ST = D + '/update.json';
		fs.writeFileSync(D + '/config.json', JSON.stringify({ token: 'tok' + 'q'.repeat(30) }));
		fs.writeFileSync(D + '/hub.conf', 'HUB=' + HUB + '\nSUB=' + SUB + '\n');
		fs.writeFileSync(D + '/cloud.conf', 'URL=' + HUB + '/cloud\nRKEY=' + RK + '\n');
		fs.writeFileSync(D + '/version', 'VER=6.0.2\nCODE=hosted-ai\nHOT=5\n');
		fs.writeFileSync(UB, '#!/bin/sh\necho "$@" >> ' + UL + '\necho \'{"started":true}\'\n', { mode: 0o755 });
		fs.rmSync('/tmp/cmcp_vpush.json', { force: true }); fs.rmSync('/tmp/cmcp_latest.json', { force: true });
		// 托管版要设备钥匙：用路由器自己小工具的那把（local.钥匙，跟别的接口程序测试一样）
		const LKF = '/etc/claude-mcp/local.key', LK0 = fs.existsSync(LKF);
		if (!LK0) { fs.mkdirSync('/etc/claude-mcp', { recursive: true }); fs.writeFileSync(LKF, 'k'.repeat(40) + '\n'); }
		const LK = fs.readFileSync(LKF, 'utf8').trim();
		const cgi = (method, params) => new Promise((z) => {
			const msg = { jsonrpc: '2.0', id: 1, method: 'panel/' + method, params: params || {}, client: 'panel', dev: 'local.' + LK }, body = JSON.stringify(msg);
			const p = spawn('sh', ['-c', UC + ' ' + JSON.stringify(path.resolve('../src/www/cgi-bin/mcp'))], { env: { ...process.env, CLAUDE_MCP_CONF: D + '/config.json', CMCP_UPDATE_BIN: UB, CMCP_ST: ST, PATH_INFO: '/tok' + 'q'.repeat(30), REQUEST_METHOD: 'POST', CONTENT_LENGTH: String(Buffer.byteLength(body)), no_proxy: 'localhost' } });
			let out = ''; p.stdout.on('data', (x) => { out += x; }); p.stderr.on('data', (x) => { out += x; });
			p.on('close', () => { const i = out.indexOf('\r\n\r\n'); let j = null; try { j = JSON.parse(out.slice(i + 4)); } catch (e) {} z(j || { raw: out }); });
			p.stdin.end(body);
		});
		// 推一个新的（正式版 6.0.3，带一句话）
		r = await api('/api/admin/vpush', { sub: SUB, ch: 'stable', note: '修了你反馈的问题' }, ADM);
		const id1 = (await H().ctx.storage.get('vp:' + SUB)).id;
		let u = await cgi('update_check', { force: true });
		ok('查更新：带上开发者推的版本（版本、一句话、比现在新）', u.result && u.result.vpush && u.result.vpush.ver === '6.0.3' && u.result.vpush.id === id1 && u.result.vpush.note === '修了你反馈的问题' && u.result.vpush.up === true && u.result.cur === '6.0.2', JSON.stringify(u.result && u.result.vpush || u));
		const asks0 = (await W().ctx.storage.get('r')) && 0;
		u = await cgi('update_check', {});
		ok('不是点「检查更新」：用 10 分钟内问过的（不用再等官网）', u.result && u.result.vpush && u.result.vpush.id === id1 && JSON.parse(fs.readFileSync('/tmp/cmcp_vpush.json', 'utf8')).push.id === id1);
		r = await cgi('vpush_answer', { id: 'bad', ok: true });
		ok('点装：编号格式不对不认', r.error, JSON.stringify(r));
		r = await cgi('vpush_answer', { id: id1, ok: false });
		ok('点「不装」：告诉官网', r.result && r.result.ok && (await H().ctx.storage.get('vp:' + SUB)).st === 'no' && !fs.existsSync(UL), JSON.stringify(r));
		ok('后台操作记录：主人不装', ((await H().ctx.storage.get('alog')) || []).some((x) => x.op === 'vpush_no' && /主人不装 v6\.0\.3/.test(x.detail)));
		u = await cgi('update_check', { force: true });
		ok('不装以后：查更新不再带推送', u.result && !u.result.vpush, JSON.stringify(u.result && u.result.vpush));
		// 推尝鲜版，点装：装推的那个版本
		await api('/api/admin/vpush', { sub: SUB, ch: 'beta', note: '' }, ADM);
		const id2 = (await H().ctx.storage.get('vp:' + SUB)).id;
		u = await cgi('update_check', { force: true });
		ok('推尝鲜版：查更新带着（尝鲜版、比现在新）', u.result && u.result.vpush && u.result.vpush.ch === 'beta' && u.result.vpush.ver === '6.0.4', JSON.stringify(u.result && u.result.vpush));
		r = await cgi('vpush_answer', { id: id2, ok: true });
		ok('点装：告诉官网、开始装推的那个版本（cmcp-update start beta v6.0.4，照样验签）', r.result && r.result.started && fs.readFileSync(UL, 'utf8').trim() === 'start beta v6.0.4' && (await H().ctx.storage.get('vp:' + SUB)).st === 'ok', JSON.stringify(r) + (fs.existsSync(UL) ? fs.readFileSync(UL, 'utf8') : ''));
		ok('后台操作记录：主人点了装', ((await H().ctx.storage.get('alog')) || []).some((x) => x.op === 'vpush_ok' && /主人点了装 v6\.0\.4/.test(x.detail)));
		r = await cgi('vpush_answer', { id: id2, ok: true });
		ok('装没成（比如下载失败）可以再点一次装', r.result && r.result.started && fs.readFileSync(UL, 'utf8').trim().split('\n').length === 2, JSON.stringify(r));
		ok('点了装：路由器记下要跟一下（vpush_go.json）', JSON.parse(fs.readFileSync(D + '/vpush_go.json', 'utf8')).id === id2);
		// 还在下载：不报
		fs.writeFileSync(ST, JSON.stringify({ state: 'downloading', msg: '正在下载', t: Math.floor(Date.now() / 1000) }));
		await cgi('update_status');
		ok('还在装：不报', (await H().ctx.storage.get('vp:' + SUB)).st === 'ok' && fs.existsSync(D + '/vpush_go.json'));
		// 更新失败（看进度时）：报给官网原因
		fs.writeFileSync(ST, JSON.stringify({ state: 'failed', msg: '安装包下载不下来（官网和 GitHub 都试过）', t: Math.floor(Date.now() / 1000) }));
		await cgi('update_status');
		let vpf = await H().ctx.storage.get('vp:' + SUB);
		ok('装失败：看进度时就报给官网，后台写原因', vpf.st === 'fail' && vpf.why === '安装包下载不下来（官网和 GitHub 都试过）' && !fs.existsSync(D + '/vpush_go.json'), JSON.stringify(vpf));
		ok('装失败：操作记录、推给开发者', ((await H().ctx.storage.get('alog')) || []).some((x) => x.op === 'vpush_fail' && /v6\.0\.4 没装成：安装包下载不下来/.test(x.detail)));
		L = await api('/api/admin/devices', null, ADM); d = L.list.find((x) => x.sub === SUB);
		ok('后台列表：装失败和原因', d.vp && d.vp.st === 'fail' && /下载不下来/.test(d.vp.why), JSON.stringify(d.vp));
		u = await cgi('update_check', { force: true });
		ok('装失败以后：不再带推送（开发者可以再推）', u.result && !u.result.vpush);
		// 再推一次、点装、自检没过退回：也报（查更新时）
		await api('/api/admin/vpush', { sub: SUB, ch: 'beta', note: '' }, ADM);
		const id2b = (await H().ctx.storage.get('vp:' + SUB)).id;
		r = await cgi('vpush_answer', { id: id2b, ok: true });
		fs.writeFileSync(ST, JSON.stringify({ state: 'rolledback', msg: '', t: Math.floor(Date.now() / 1000) + 2 }));
		u = await cgi('update_check', { force: true });
		vpf = await H().ctx.storage.get('vp:' + SUB);
		ok('自检没过退回原来的版本：查更新时报上去', vpf.st === 'fail' && /自检未通过 已退回/.test(vpf.why), JSON.stringify(vpf));
		// 旧的失败记录（点装之前的）：不算
		await api('/api/admin/vpush', { sub: SUB, ch: 'beta', note: '' }, ADM);
		const id2c = (await H().ctx.storage.get('vp:' + SUB)).id;
		fs.writeFileSync(ST, JSON.stringify({ state: 'failed', msg: '很久以前的', t: Math.floor(Date.now() / 1000) - 3600 }));
		r = await cgi('vpush_answer', { id: id2c, ok: true });
		await cgi('update_status');
		ok('点装之前的失败记录：不算这次', (await H().ctx.storage.get('vp:' + SUB)).st === 'ok', (await H().ctx.storage.get('vp:' + SUB)).st);
		// 装好了：路由器带着新版本问，官网记「已装好」
		fs.writeFileSync(D + '/version', 'VER=6.0.4\nCODE=hosted-ai\nHOT=0\n');
		u = await cgi('update_check', { force: true });
		ok('装好以后：官网记「已装好」，查更新不再带推送', u.result && !u.result.vpush && (await H().ctx.storage.get('vp:' + SUB)).st === 'done', JSON.stringify((await H().ctx.storage.get('vp:' + SUB)).st));
		// 在用尝鲜版：推正式版 = 退回正式版（cmcp-update start stable）
		await setVer('6.0.4');
		await api('/api/admin/vpush', { sub: SUB, ch: 'stable', note: '' }, ADM);
		const id3 = (await H().ctx.storage.get('vp:' + SUB)).id;
		u = await cgi('update_check', { force: true });
		ok('在用尝鲜版：推正式版是「退回」（up = false）', u.result && u.result.vpush && u.result.vpush.up === false && u.result.vpush.ver === '6.0.3', JSON.stringify(u.result && u.result.vpush));
		fs.rmSync(UL, { force: true });
		r = await cgi('vpush_answer', { id: id3, ok: true });
		ok('点装：退回最新正式版（cmcp-update start stable，只从最新正式版下载）', r.result && r.result.started && fs.readFileSync(UL, 'utf8').trim() === 'start stable', JSON.stringify(r));
		// 官网说的版本比现在旧、又不是正式版（被人改过的回复）：路由器不认
		await H().ctx.storage.put('vp:' + SUB, { id: 'abcdefgh', ch: 'beta', ver: '6.0.1', tag: 'v6.0.1', note: '', at: Date.now(), exp: Date.now() + 864e5, st: 'wait' });
		u = await cgi('update_check', { force: true });
		ok('推的尝鲜版比现在旧：路由器不认（不显示、装不了）', u.result && !u.result.vpush, JSON.stringify(u.result && u.result.vpush));
		r = await cgi('vpush_answer', { id: 'abcdefgh', ok: true });
		ok('点装也装不了', r.error && /撤回或过期/.test(r.error.message), JSON.stringify(r));
		// 自建版（没有托管服务的设置）：不问
		fs.rmSync(D + '/hub.conf'); fs.rmSync('/tmp/cmcp_vpush.json', { force: true });
		fs.writeFileSync('/tmp/cmcp_latest.json', JSON.stringify({ at: Math.floor(Date.now() / 1000), latest: '6.0.3', notes: '' })); // 自建版问的是正式官网：用缓存，不连外网
		u = await cgi('update_check', {});
		ok('自建版：不问、不带推送', u.result && !('vpush' in u.result) && !fs.existsSync('/tmp/cmcp_vpush.json'), JSON.stringify(u).slice(0, 200));
		r = await cgi('vpush_answer', { id: 'abcdefgh', ok: true });
		ok('自建版点装：说没用托管服务', r.error && /托管服务/.test(r.error.message), JSON.stringify(r));
		fs.rmSync(D, { recursive: true, force: true }); fs.rmSync('/tmp/cmcp_vpush.json', { force: true }); fs.rmSync('/tmp/cmcp_latest.json', { force: true });
		if (!LK0) fs.rmSync(LKF, { force: true });
	}
} finally { server.close(); }
console.log(results.map((r) => (r[1] ? '✓ ' : '✗ ') + r[0] + (r[1] || !r[2] ? '' : '（' + String(r[2]).slice(0, 400) + '）')).join('\n'));
const bad = results.filter((r) => !r[1]).length;
console.log(`\n通过 ${results.length - bad}/${results.length}`);
process.exit(bad ? 1 : 0);
