// 路由器云端监测（Cloudflare Worker + Durable Object）
// - 路由器每分钟发心跳（带看门狗状态），平板（证人）每分钟发心跳
// - 省用量：一切正常、状态没变时，心跳最多每 3 分钟交给 Durable Object 一次（Durable Object 按「醒着的时间」计费，等对方回话也算）；
//   状态一变（宽带、DNS、隧道、OpenClash 出问题）马上交。隧道探测在收心跳时由外层 Worker 做；心跳断了才定时检查，断得越久查得越少
// - 根据「谁还在报告」判断离线原因，变化时记一条事件
// - 面板在路由器断线时也能从这里读到实时情况（路由 <你的面板域名>/cloud/*，在隧道之前就被 Cloudflare 接住）
import { DurableObject } from 'cloudflare:workers';
import { Hub, hubFetch, hubScheduled, safeEq, SUB_RE, hubObj, annVer } from './hub.js';
import { xGate, X_SUFFIX } from './xpage.js';
export { Hub };
export { dayKey, mustUpdate } from './hub.js';
export { totp, b32enc } from './v5.js'; // 测试用：两步验证的验证码算法

const BEAT_GAP = 170e3; // 一切正常时，心跳最多每 3 分钟（隔 170 秒以上）交给 Durable Object 一次
const STALE = 300e3; // 超过 5 分钟没收到交过来的心跳算失联（正常时最多隔 4 分钟交一次）
const PROBE_FAILS = 2; // 隧道连续 2 次探测失败才算断
const MAX_EV = 300;
// 心跳断了多久 → 隔多久定时检查一次（断得越久查得越少，路由器回来靠心跳马上恢复）
export const gapFor = (gone) => (gone < 15 * 60e3 ? 60e3 : gone < 3600e3 ? 180e3 : gone < 6 * 3600e3 ? 600e3 : 1800e3);
// 探测隧道：只看状态码，回包不读、马上释放（不让连接挂着）
export async function probeFetch(url, now) {
	try {
		const res = await fetch(url + '?cf=' + now, { headers: { 'cache-control': 'no-cache' }, signal: AbortSignal.timeout(8000) });
		try { await res.body?.cancel(); } catch (e) {}
		return res.status;
	} catch (e) { return 0; }
}

const LABEL = {
	ok: '一切正常',
	partial: '在线 有异常',
	tunnel: '隧道断开',
	noreport: '路由器报告中断',
	power: '路由器断电或死机',
	net: '家里断网',
	down: '路由器离线',
	wait: '等待数据',
};
const LVL = { ok: 'ok', partial: 'warn', tunnel: 'err', noreport: 'warn', power: 'err', net: 'err', down: 'err', wait: 'info' };
const NAMES = { wan: '宽带', net: '外网', dns: 'DNS', tun: '隧道', panel: '面板服务', clash: 'OpenClash' };

export const mins = (ms) => { const s = Math.round(ms / 1000); return s < 60 ? s + ' 秒' : s < 3600 ? Math.round(s / 60) + ' 分钟' : (s / 3600).toFixed(1).replace(/\.0$/, '') + ' 小时'; };

// 判断当前状态（纯函数，方便测试）
export function judge({ r, t, probe }, now) {
	const rFresh = !!(r && now - r.last < STALE);
	const tKnown = !!(t && t.first);
	const tFresh = !!(t && now - t.last < STALE);
	const tunDown = !!(probe && probe.fail >= PROBE_FAILS);
	const probeOk = !!(probe && probe.fail === 0 && probe.at);
	if (!r && !probe) return { state: 'wait', msg: '未收到路由器的报告' };
	if (rFresh && !tunDown) {
		const bad = Object.keys(NAMES).filter((k) => r.rep && r.rep[k] && r.rep[k] !== 'ok');
		if (bad.length) return { state: 'partial', msg: bad.map((k) => NAMES[k]).join('、') + ' 有问题' + (r.rep.tcause ? '（' + r.rep.tcause + '）' : ''), key: bad.join(',') };
		return { state: 'ok', msg: '路由器在线 一切正常' };
	}
	// 隧道断了：只有在隧道开始失败「之后」路由器还发过心跳，才说明路由器本身是好的；否则可能是刚断电，先等心跳过期再判断
	if (rFresh && tunDown && r.last < (probe.firstFail || 0) - 5000) return null;
	if (rFresh && tunDown) return { state: 'tunnel', msg: '路由器正常 隧道已断开（面板和 AI 暂时无法连接 看门狗会自动修复）' + (r.rep && r.rep.tcause ? ' 路由器报告 ' + r.rep.tcause : '') };
	// 路由器没心跳了
	if (!tunDown && probeOk) return { state: 'noreport', msg: '路由器可连接 但报告无法发送（可能是代理节点或 DNS 异常）' };
	if (!tunDown) return null; // 隧道只失败了 1 次，还没确定，保持原状态等下一次探测
	if (tKnown && tFresh) return { state: 'power', msg: '备用设备仍在上报 家里宽带正常 可能是路由器断电、死机或与上级路由器（光猫）之间的网线断开' };
	if (tKnown) return { state: 'net', msg: '路由器和备用设备均未上报 可能是宽带、光猫或上级路由器异常 也可能是家里停电' };
	return { state: 'down', msg: '可能是断电或家里断网（未设置备用设备 无法区分）' };
}

// ---------- 看门狗统计（用户 11/30 16:33「后台再加一个统计看门狗报告的各种类型问题，要详细」；16:36「还能点进去查看是哪个路由器报错」） ----------
// 每台路由器的问题拆成一条条 { k: 类型, t: 开始, e: 结束（0 = 现在还没好，-1 = 不知道什么时候好的）, d: 原因 }，官网后台再按类型汇总
// 官网按心跳判断的：断线类（tunnel / noreport / power / net / down）每次状态变化算一次，到下一次变化为止；
// 「在线 有异常」按每一项（宽带、外网、DNS、隧道、面板、代理插件）分开算，从出现到消失
// 路由器自己报的（/n/ 里看门狗那几类）：从 11/30 起存进 wdl（只存标题和 DNS 不通的原因，不存日志）；重启：心跳里开机时长变小了（rb）
export const WD_TAGS = ['dns', 'clash', 'mem', 'kernel', 'panel', 'watchdog'];
const WD_OKTAG = { dns: 'dns', clash: 'clash', panel: 'panel' }; // 有「恢复」那条的：算持续多久
const RLAB = { ...Object.fromEntries(Object.entries(LABEL).map(([k, v]) => [v, k])), '在线，但有问题': 'partial' }; // 6.7 以前记的写法也认
const RNAME = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [v, k]));
// 以前的事件没记 st / key：从文字里认
export function evState(e) {
	if (!e || e.kind !== 'cloud') return null;
	const msg = String(e.msg || ''), i = msg.indexOf('：');
	if (e.st) return { st: e.st, key: e.key || '', why: i > 0 ? msg.slice(i + 1) : '' };
	if (/^恢复正常/.test(msg)) return { st: 'ok', key: '', why: '' };
	const st = RLAB[i > 0 ? msg.slice(0, i) : msg];
	if (!st || st === 'ok' || st === 'wait') return null;
	let key = '';
	if (st === 'partial') { const m = msg.slice(i + 1).match(/^(.*?) 有问题/); key = m ? m[1].split('、').map((n) => RNAME[n]).filter(Boolean).join(',') : ''; }
	return { st, key, why: msg.slice(i + 1) };
}
export function wdItems({ ev, wdl, rb, s, rep }, now) {
	const out = [];
	// 官网判断的：按时间从早到晚
	const C = (ev || []).map((e) => { const x = evState(e); return x ? { ...x, t: e.t, from: e.from ? e.from * 1000 : e.t } : null; }).filter(Boolean).sort((a, b) => a.t - b.t);
	const curSt = (s && s.state) || '', curKey = (s && s.key) || '', curSince = (s && s.since) || now;
	const open = {};
	const close = (c, at) => { const o = open[c]; if (o) { out.push({ k: 'p_' + c, t: o.t, e: at, d: o.d }); delete open[c]; } };
	for (let i = 0; i < C.length; i++) {
		const x = C[i], nx = C[i + 1];
		const comps = x.st === 'partial' ? x.key.split(',').filter(Boolean) : [];
		for (const c of Object.keys(open)) if (!comps.includes(c)) close(c, x.t);
		for (const c of comps) if (!open[c]) open[c] = { t: x.t, d: x.why };
		if (x.st === 'ok' || x.st === 'partial') continue;
		// 最后一条：跟现在的状态一样就是还没好；不一样就到现在这个状态开始的时候
		const end = nx ? nx.t : curSt === x.st ? 0 : Math.max(curSince, x.t);
		out.push({ k: x.st, t: Math.min(x.from, x.t), e: end, d: x.why });
	}
	const curComps = curSt === 'partial' ? curKey.split(',') : [];
	for (const c of Object.keys(open)) { if (curComps.includes(c)) { out.push({ k: 'p_' + c, t: open[c].t, e: 0, d: open[c].d }); delete open[c]; } else close(c, Math.max(curSince, open[c].t)); }
	// 路由器自己报的
	const R = (wdl || []).slice().sort((a, b) => a.t - b.t), ro = {};
	for (const x of R) {
		const k = 'r_' + x.tag;
		if (x.lvl === 'ok') { const o = ro[x.tag]; if (o) { o.e = x.t; delete ro[x.tag]; } continue; }
		if (x.lvl !== 'err' && x.lvl !== 'warn') continue;
		if (ro[x.tag]) delete ro[x.tag]; // 上一次没等到「恢复」又报了：上一次不知道什么时候好的
		const it = { k, t: x.t, e: WD_OKTAG[x.tag] ? -1 : x.t, d: x.title, b: x.why || '' };
		out.push(it);
		if (WD_OKTAG[x.tag]) ro[x.tag] = it;
	}
	// 还开着的：心跳里这一项现在还不正常就算还没好
	for (const [tag, it] of Object.entries(ro)) if (rep && rep[tag] && rep[tag] !== 'ok') it.e = 0;
	for (const x of rb || []) out.push({ k: 'reboot', t: x.t, e: x.t, d: x.up ? '之前开机 ' + mins(x.up * 1000) : '' });
	return out;
}

// 根据新旧状态生成事件
export function step(db, now) {
	const prev = db.s || { state: 'wait', since: now };
	const j = judge(db, now) || { state: prev.state, key: prev.key, msg: prev.msg };
	const ev = [];
	const same = prev.state === j.state && (prev.key || '') === (j.key || '');
	let s = prev;
	if (!same) {
		// 断线类状态的起点：最后一次听到路由器的时间 / 隧道第一次探测失败的时间
		let since = now;
		if (['power', 'net', 'down', 'noreport'].includes(j.state) && db.r) since = db.r.last;
		if (j.state === 'tunnel' && db.probe && db.probe.firstFail) since = db.probe.firstFail;
		// 先判断断电、后来平板也断了：断网是从平板停的时候开始的
		if (j.state === 'net' && prev.state === 'power' && db.t) since = db.t.last;
		// 连续几种离线状态算同一次离线，记下整次离线的起点
		const OUT = ['tunnel', 'power', 'net', 'down'];
		const outStart = OUT.includes(j.state) ? (OUT.includes(prev.state) ? prev.outStart || prev.since : since) : null;
		s = { state: j.state, key: j.key || '', since, msg: j.msg, outStart };
		if (j.state === 'ok' && prev.state !== 'wait') {
			const os = prev.outStart && prev.outStart < prev.since ? prev.outStart : null;
			const txt = os ? `离线共 ${mins(now - os)} 最后状态「${LABEL[prev.state]}」${mins(now - prev.since)}` : `${LABEL[prev.state]}持续了 ${mins(now - prev.since)}`;
			ev.push({ t: now, lvl: 'ok', kind: 'cloud', st: 'ok', msg: `恢复正常（${txt}）`, detail: prev.msg || '', from: Math.round((os || prev.since) / 1000), to: Math.round(now / 1000) });
		} else if (j.state !== 'ok' && j.state !== 'wait') {
			ev.push({ t: now, lvl: LVL[j.state], kind: 'cloud', st: j.state, key: j.key || '', msg: LABEL[j.state] + '：' + j.msg, detail: '', from: Math.round(since / 1000), to: 0 });
		}
	} else if (s.msg !== j.msg) s = { ...s, msg: j.msg };
	// 平板（证人）自己的状态：只在路由器还在报告时记，避免全家断网时重复报
	const tFresh = !!(db.t && now - db.t.last < STALE);
	const tw = db.tw || 'none';
	let ntw = tw;
	if (db.t && db.t.first) {
		if (!tFresh && tw === 'ok' && (j.state === 'ok' || j.state === 'partial')) {
			ntw = 'down';
			ev.push({ t: now, lvl: 'warn', kind: 'tablet', msg: '备用设备停止上报 断线时无法区分断电和断网\n请检查它是否开机、是否连接其他网络（不是这台路由器）、MacroDroid 是否运行', detail: '', from: Math.round(db.t.last / 1000), to: 0 });
		} else if (tFresh && tw !== 'ok') {
			ntw = 'ok';
			ev.push({ t: now, lvl: 'ok', kind: 'tablet', msg: tw === 'none' ? '备用设备开始上报 断线时可区分断电和断网' : '备用设备恢复上报', detail: '', from: 0, to: 0 });
		}
	}
	return { s, tw: ntw, ev };
}

/* ---------- 手机推送（Web Push：VAPID 签名 + aes128gcm 加密，全用 WebCrypto） ---------- */
const te = new TextEncoder();
export const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const ub64u = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
async function hkdf(salt, ikm, info, len) {
	const k = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
	return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, len * 8));
}
// RFC 8291：用订阅里的公钥和 auth 加密推送内容
export async function encryptPush(sub, payload) {
	const uaPub = ub64u(sub.keys.p256dh), auth = ub64u(sub.keys.auth);
	const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
	const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
	const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
	const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
	const ikm = await hkdf(auth, ecdh, cat(te.encode('WebPush: info\0'), uaPub, asPub), 32);
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const cek = await hkdf(salt, ikm, te.encode('Content-Encoding: aes128gcm\0'), 16);
	const nonce = await hkdf(salt, ikm, te.encode('Content-Encoding: nonce\0'), 12);
	const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
	const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, cat(te.encode(payload), new Uint8Array([2]))));
	const rs = new Uint8Array([0, 0, 16, 0]); // 4096
	return cat(salt, rs, new Uint8Array([asPub.length]), asPub, ct);
}
// VAPID：证明推送是我们发的（ES256 签名的 JWT）
export async function vapidAuth(endpoint, env) {
	const aud = new URL(endpoint).origin;
	const jwk = JSON.parse(env.VAPID_PRIV);
	const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
	const h = b64u(te.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
	const c = b64u(te.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUB || 'mailto:admin@example.com' })));
	const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(h + '.' + c));
	return `vapid t=${h}.${c}.${b64u(sig)}, k=${env.VAPID_PUB}`;
}
export async function sendPush(sub, msg, env) {
	const body = await encryptPush(sub, JSON.stringify(msg));
	const res = await fetch(sub.endpoint, {
		method: 'POST',
		headers: { Authorization: await vapidAuth(sub.endpoint, env), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'high', ...(msg.tag ? { Topic: msg.tag.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'r' } : {}) },
		body,
	});
	return res.status;
}
// 微信推送（PushPlus）：不依赖浏览器，国内手机最稳
const fmtT = (t) => new Date(t + 8 * 3600e3).toISOString().slice(5, 19).replace('T', ' ').replace('-', '月').replace(' ', '日 ');
export async function sendWx(token, msg) {
	const esc = (x) => String(x || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
	const content = (msg.body ? esc(msg.body).replace(/\n/g, '<br>') + '<br><br>' : '') + '<span style="color:#888">' + fmtT(msg.t || Date.now()) + ' · 我的路由器</span>';
	const r = await fetch('https://www.pushplus.plus/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token, title: String(msg.title || '我的路由器').slice(0, 100), content, template: 'html' }) });
	let j = null;
	try { j = await r.json(); } catch (e) {}
	if (j && j.code === 200) return { ok: true };
	return { ok: false, err: (j && j.msg) || 'PushPlus 返回 ' + r.status, code: j ? j.code : r.status };
}
// 群机器人（6.3，用户反馈：能不能把通知发到钉钉群）：钉钉、企业微信、飞书的自定义机器人。
// 用户只粘一个网址，自己认是哪家；只认这几家的官方域名，网址按认出来的编号重新拼，不会替人访问别的地址。
// 钉钉、飞书可以设「加签」，算法两家不一样：钉钉拿密钥签「毫秒\n密钥」；飞书拿「秒\n密钥」当钥匙签空内容。
export const BOTS = { ding: '钉钉', wecom: '企业微信', feishu: '飞书' };
export function botParse(txt) {
	const t = String(txt || '').replace(/&amp;/g, '&').trim();
	let m;
	if ((m = /^https:\/\/(oapi\.dingtalk\.(?:com|io))\/robot\/send\?access_token=([A-Za-z0-9]{20,128})(?:&|$)/.exec(t))) return { k: 'ding', h: m[1], key: m[2] };
	if ((m = /^https:\/\/(qyapi\.weixin\.qq\.com)\/cgi-bin\/webhook\/send\?key=([A-Za-z0-9-]{20,64})(?:&|$)/.exec(t))) return { k: 'wecom', h: m[1], key: m[2] };
	if ((m = /^https:\/\/(open\.(?:feishu\.cn|larksuite\.com))\/open-apis\/bot\/v2\/hook\/([A-Za-z0-9_-]{8,80})\/?$/.exec(t))) return { k: 'feishu', h: m[1], key: m[2] };
	return null;
}
async function hmac64(key, data) {
	const k = await crypto.subtle.importKey('raw', te.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', k, te.encode(data)))));
}
export async function botReq(b, text, now) {
	if (b.k === 'ding') {
		const q = b.sec ? `&timestamp=${now}&sign=${encodeURIComponent(await hmac64(b.sec, now + '\n' + b.sec))}` : '';
		return { url: `https://${b.h}/robot/send?access_token=${b.key}${q}`, body: { msgtype: 'text', text: { content: text } } };
	}
	if (b.k === 'wecom') return { url: `https://${b.h}/cgi-bin/webhook/send?key=${b.key}`, body: { msgtype: 'text', text: { content: text } } };
	const ts = Math.floor(now / 1000);
	return { url: `https://${b.h}/open-apis/bot/v2/hook/${b.key}`, body: { ...(b.sec ? { timestamp: String(ts), sign: await hmac64(ts + '\n' + b.sec, '') } : {}), msg_type: 'text', content: { text } } };
}
// 各家的错误换成看得懂、知道怎么改的话
export function botErr(k, code, msg) {
	const m = String(msg || ''), n = BOTS[k];
	if (/keyword|key words/i.test(m) || (k === 'feishu' && code === 19024)) return '关键词不匹配 请在机器人的安全设置中添加关键词「路由器」';
	if (/whitelist|ip not allowed/i.test(m) || (k === 'feishu' && code === 19022)) return '机器人限制了 IP 请改用关键词「路由器」或加签';
	if (/sign|timestamp/i.test(m) || (k === 'feishu' && code === 19021)) return '加签密钥错误 请重新复制';
	if (/token|webhook url|invalid key|access token/i.test(m) || (k === 'ding' && code === 300001) || (k === 'wecom' && code === 93000) || (k === 'feishu' && code === 19001)) return '网址无效或机器人已删除';
	if (/too fast|too frequent|freq|limit/i.test(m) || (k === 'ding' && code === 130101) || (k === 'wecom' && code === 45009) || (k === 'feishu' && (code === 9499 || code === 11232))) return '发送过于频繁 ' + n + '暂时不收';
	return n + '返回 ' + (code ?? '') + (m ? '：' + m.replace(/https?:\/\/\S+/g, '').slice(0, 80) : '');
}
export async function sendBot(b, msg) {
	const now = Date.now();
	// 正文里固定带「路由器」三个字：钉钉、飞书选「关键词」时要对得上。企业微信一条最多 2048 字节
	const text = String(msg.title || '路由器通知').slice(0, 100) + (msg.body ? '\n' + String(msg.body).slice(0, 500) : '') + '\n' + fmtT(msg.t || now) + ' · 我的路由器';
	const q = await botReq(b, text, now);
	let r, j = null;
	try { r = await fetch(q.url, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify(q.body), redirect: 'manual', signal: AbortSignal.timeout(10000) }); } catch (e) { return { ok: false, err: '无法连接' + BOTS[b.k] }; }
	try { j = await r.json(); } catch (e) {}
	const code = j ? (j.errcode ?? j.code ?? j.StatusCode) : null;
	if (r.status === 200 && code === 0) return { ok: true };
	return { ok: false, err: botErr(b.k, code ?? r.status, j && (j.errmsg || j.msg)) };
}
// 云端事件 → 要不要推送、推什么
export function pushFor(e) {
	if (e.kind === 'cloud') {
		if (e.lvl === 'ok') return { title: '路由器恢复正常', body: e.msg.replace(/^恢复正常/, '').replace(/^（|）$/g, ''), tag: 'cloud', lvl: 'ok' };
		if (e.msg.startsWith('在线 有异常')) return null; // 具体问题由路由器自己推
		const i = e.msg.indexOf('：');
		return { title: '⚠️ ' + (i > 0 ? e.msg.slice(0, i) : '路由器异常'), body: i > 0 ? e.msg.slice(i + 1) : e.msg, tag: 'cloud', lvl: e.lvl };
	}
	if (e.kind === 'tablet' && e.lvl === 'warn') return { title: '备用设备停止上报', body: e.msg.replace(/^(平板|备用设备)停止(报告了：|上报\s*)/, ''), tag: 'tablet', lvl: 'warn' };
	return null;
}

const BK_CHUNK = 120 * 1024, BK_MAX = 10, BK_LIMIT = 20 * 1024 * 1024;
// 6.7 对话记录：一问一答一份，路由器加密过的；每个账号最多 200 句、1 MB、30 天
const OF_DAY = 864e5, OF_ONE = 10, OF_ALL = 40, OF_HOUR = 60; // 离线操作：存 24 小时，每人 10 项，一台路由器 40 项，每人一小时最多存 60 次
const CH_DAYS = 30, CH_MAX = 200, CH_SIZE = 1024 * 1024, CH_ONE = 64 * 1024, CH_UIDS = 14;
export class Watch extends DurableObject {
	// 托管模式：每台路由器一个 Watch，配置（钥匙、探测地址、是否封禁）由开通中心写进来
	async setup(c) { await this.ctx.storage.put('cfg', c); await this.ensureAlarm(); }
	async getCfg() { return (await this.ctx.storage.get('cfg')) || null; }
	// 给官网「我的路由器」看的在线状态（只读，不启动定时器）
	async brief() {
		const m = await this.ctx.storage.get(['r', 's', 'po', 'cfg']); const r = m.get('r'), s = m.get('s'), rep = (r && r.rep) || {};
		// 6.0 第 94 项：ed = 路由器报的版本（ai / local / noai），lan = 家里局域网的面板地址（本地版从官网打开要用）
		// 只认家里局域网的地址（10.x、172.16–31.x、192.168.x），官网「打开面板」不会被带到外面的网址
		const lan = /^(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):\d{2,5}$/.test(String(rep.lan || '')) ? rep.lan : '';
		// po：最后有人用手机面板的时间（毫秒，后台「打开面板 x 前」）；hot：装到第几个修复补丁
		const hot = Math.floor(+rep.hot) || 0;
		// px：装着的代理插件（6.0.1 V4 起报「编号:开着:在跑」，逗号隔开）；没报的是 null（老版本）
		const px = typeof rep.px === 'string' && /^[a-z0-9:,]{0,200}$/.test(rep.px) ? rep.px.split(',').filter(Boolean).map((x) => { const [id, en, run] = x.split(':'); return { id, en: en === '1', run: run === '1' }; }).slice(0, 8) : null;
		// 12/06 修复面板：fc = 面板程序文件被改过几个（null = 路由器这版还不会核对，官网不显示「修复面板」）；rp = 官网让修复的那次 { id, st: run|ok|fail }
		const fc = rep.fc != null && Number.isInteger(+rep.fc) && +rep.fc >= 0 && +rep.fc < 10000 ? +rep.fc : null;
		const rpm = /^([a-z2-9]{10}):(run|ok|fail)$/.exec(String(rep.rp || '')), rp = rpm ? { id: rpm[1], st: rpm[2] } : null;
		// 6.7 面板布局：ly = 哪几个账号改过（没报 = 这版还不会）；lyw = 官网让恢复默认、路由器还没做完的账号
		const ly = typeof rep.ly === 'string' && /^[a-z0-9,]{0,200}$/.test(rep.ly) ? rep.ly.split(',').filter(Boolean) : [], cf = m.get('cfg'), lyw = cf && cf.lyr && Date.now() - cf.lyr.at < 20 * 60e3 ? cf.lyr.uids : [];
		return { ly, lyw, fc, rp, last: (r && r.last) || 0, state: (s && s.state) || 'wait', ver: String(rep.ver || '').slice(0, 20), ed: ['ai', 'local', 'noai'].includes(rep.ed) ? rep.ed : '', lan, po: (+m.get('po') || 0) * 1000, hot: hot > 0 && hot < 10000 ? hot : 0, px };
	}
	// 6.0 第 94 项：切换版本。探测地址（本地版没有隧道，不探测）；官网发给路由器的「切换版本」指令（路由器下次心跳时带回去）
	async setProbe(url) { const c = await this.getCfg(); if (!c) return; c.probe = url || ''; await this.ctx.storage.put('cfg', c); if (!url) await this.ctx.storage.delete('probe'); }
	async setX(port) { const c = await this.getCfg(); if (!c) return; if (port) c.x = port; else delete c.x; await this.ctx.storage.put('cfg', c); }
	async setCmd(cmd) { const c = await this.getCfg(); if (!c) return; if (cmd) c.cmd = cmd; else delete c.cmd; await this.ctx.storage.put('cfg', c); }
	// 6.7 恢复默认布局：好几个人先后点的合成一次（换个编号），路由器做完报这个编号
	async addLay(id, uids) { const c = await this.getCfg(); if (!c) return; const now = Date.now(), old = c.lyr && now - c.lyr.at < 20 * 60e3 ? c.lyr.uids : []; c.lyr = { id, uids: [...new Set([...old, ...uids])].slice(0, 12), at: now }; await this.ctx.storage.put('cfg', c); }
	// 后台点了「所有设备退出」（用户 12/27）：心跳回复里带上 famc，路由器马上清掉退出了的手机，不等手机下次打开面板才核对。
	// lan = 退的是主账号：没有官网账号的手机（家里用路由器密码、应急登录码进来的）一起退。做完报编号（fmd）；7 天没上线作废（手机打开时照样会核对）
	async addKick(id, lan) { const c = await this.getCfg(); if (!c) return; const o = c.famc && Date.now() - c.famc.at < 7 * 86400e3 ? c.famc.lan : 0; c.famc = { id, lan: lan || o ? 1 : 0, at: Date.now() }; await this.ctx.storage.put('cfg', c); }
	// 后台把这台路由器固定在某个补丁（按台退回）：下一次心跳回复里带上 hotc，路由器马上问一次补丁（用户 11/28）
	async setHotc() { const c = await this.getCfg(); if (!c) return; c.hotc = Date.now(); await this.ctx.storage.put('cfg', c); }
	async setOff(off) { const c = await this.getCfg(); if (!c) return; c.off = !!off; await this.ctx.storage.put('cfg', c); }
	async wipe() { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); }
	async load() {
		const m = await this.ctx.storage.get(['r', 't', 's', 'probe', 'tw']);
		return { r: m.get('r'), t: m.get('t'), s: m.get('s'), probe: m.get('probe'), tw: m.get('tw') };
	}
	async ensureAlarm() {
		if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 5000);
	}
	// 推送到所有订阅了的手机；同一类通知 30 秒内只推一次；手机取消订阅了就删掉
	async push(msg) {
		// 面板「通知」里要能翻到：云端和托管服务发的通知都记一份（最近 100 条）；
		// 路由器自己发的（经 /n/）路由器上已经记了，测试通知也不记
		if (!msg.nolog) {
			const nl = (await this.ctx.storage.get('nlog')) || [];
			nl.unshift({ t: Date.now(), title: String(msg.title || '').slice(0, 120), body: String(msg.body || '').slice(0, 500), tag: String(msg.tag || '').slice(0, 40), lvl: msg.lvl || 'info', url: msg.url || '' });
			await this.ctx.storage.put('nlog', nl.slice(0, 100));
		}
		const subs = this.env.VAPID_PRIV ? (await this.ctx.storage.get('subs')) || [] : [];
		const wx = await this.ctx.storage.get('wx'), bot = await this.ctx.storage.get('bot');
		if (!subs.length && !(wx && wx.token) && !(bot && bot.key)) return 0;
		const last = (await this.ctx.storage.get('pushLast')) || {};
		const now = Date.now(), k = (msg.tag || '') + '|' + msg.title;
		if (!msg.force && last[k] && now - last[k] < 30e3) return 0;
		last[k] = now;
		for (const x in last) if (now - last[x] > 3600e3) delete last[x];
		await this.ctx.storage.put('pushLast', last);
		const keep = [];
		let sent = 0;
		// 6.0 第 16 项：指定了账号（msg.to）就只推给他的手机；他一台都没开通知就照常推给所有人
		const mine = msg.to ? subs.filter((s) => s.uid === msg.to) : [];
		for (const s of subs) {
			if (mine.length && !mine.includes(s)) { keep.push(s); continue; }
			let st = 0;
			// 每条推送带一个编号，手机收到后回报（这样能知道推送有没有真的到手机）
			const id = b64u(crypto.getRandomValues(new Uint8Array(6)));
			try { const { to: _to, ...m } = msg; st = await sendPush(s, { ...m, id, t: now, url: msg.url || './?p=wd' }, this.env); } catch (e) { st = -1; }
			if (st === 404 || st === 410) continue;
			if (st >= 200 && st < 300) { sent++; s.ok = now; s.err = null; s.last = { id, t: now, title: String(msg.title || '').slice(0, 60) }; } else s.err = st;
			keep.push(s);
		}
		if (subs.length) await this.ctx.storage.put('subs', keep);
		if (wx && wx.token) {
			let r;
			try { r = await sendWx(wx.token, { ...msg, t: now }); } catch (e) { r = { ok: false, err: '无法连接 PushPlus ' + e.message }; }
			// 再读一次，别覆盖掉同时发生的修改
			const cur = await this.ctx.storage.get('wx');
			if (cur && cur.token === wx.token) {
				if (r.ok) { sent++; cur.ok = now; cur.err = null; } else { cur.err = r.err; cur.errAt = now; }
				await this.ctx.storage.put('wx', cur);
			}
		}
		if (bot && bot.key && await this.botSend(bot, { ...msg, t: now })) sent++;
		return sent;
	}
	// 发一条到群里，记下上一条什么时候发的、为什么没发出去；发的时候换过机器人就不动新的那份
	async botSend(bot, msg) {
		const r = await sendBot(bot, msg).catch(() => ({ ok: false, err: '发送失败' })), cur = await this.ctx.storage.get('bot');
		if (cur && cur.key === bot.key) {
			if (r.ok) { cur.ok = Date.now(); cur.err = null; } else { cur.err = r.err; cur.errAt = Date.now(); }
			await this.ctx.storage.put('bot', cur);
		}
		return r.ok;
	}
	// 网址和加签密钥只存在这里，给面板的只有哪一家、网址最后 4 位
	async botInfo() {
		const b = await this.ctx.storage.get('bot');
		return b && b.key ? { on: true, k: b.k, name: BOTS[b.k], tail: b.key.slice(-4), sec: !!b.sec, ok: b.ok || 0, err: b.err || null, errAt: b.errAt || 0, at: b.at } : { on: false };
	}
	async botSet(b) {
		if (b) await this.ctx.storage.put('bot', { ...b, at: Date.now(), ok: Date.now() }); else await this.ctx.storage.delete('bot');
		return this.botInfo();
	}
	async botTest() {
		const b = await this.ctx.storage.get('bot');
		if (b && b.key) await this.botSend(b, { title: '测试通知 🔔', body: '路由器断电、断网或异常时发送到这个群', t: Date.now() });
		return this.botInfo();
	}
	async wxInfo() {
		const w = await this.ctx.storage.get('wx');
		return w && w.token ? { on: true, tail: w.token.slice(-4), ok: w.ok || 0, err: w.err || null, errAt: w.errAt || 0, at: w.at } : { on: false };
	}
	async wxSet(token) {
		if (!token) { await this.ctx.storage.delete('wx'); return this.wxInfo(); }
		await this.ctx.storage.put('wx', { token, at: Date.now() });
		return this.wxInfo();
	}
	async addEvents(ev) {
		if (!ev.length) return;
		// 断电/断网这些在「断线记录」里本来就有（events），通知记录里不重复记
		for (const e of ev) { const m = pushFor(e); if (m) await this.push({ ...m, nolog: true }); }
		const old = (await this.ctx.storage.get('ev')) || [];
		await this.ctx.storage.put('ev', [...ev.reverse(), ...old].slice(0, MAX_EV));
	}
	async evaluate(db, now) {
		const { s, tw, ev } = step(db, now);
		const put = {};
		if (JSON.stringify(s) !== JSON.stringify(db.s)) put.s = s;
		if (tw !== db.tw) put.tw = tw;
		if (Object.keys(put).length) await this.ctx.storage.put(put);
		await this.addEvents(ev);
		return s;
	}
	// 收心跳并核对钥匙（省掉单独读一次配置）：钥匙错误返回 'bad'，被封禁或不存在返回 'off'
	async beatIn(who, key, rep) {
		let want;
		if (this.env.BASE_DOMAIN) {
			const c = await this.getCfg();
			if (!c || c.off) return 'off';
			want = who === 'r' ? c.rkey : c.tkey;
		} else want = who === 'r' ? this.env.RKEY : this.env.TKEY;
		if (!safeEq(String(key || ''), String(want || ''))) return 'bad';
		return (await this.beat(who, rep)) || 'ok';
	}
	// 这台路由器的隧道探测地址：null = 被封禁或已删除（不再检查），'' = 没有可探测的地址
	async probeUrl() {
		if (this.env.BASE_DOMAIN) { const c = await this.getCfg(); if (!c || c.off) return null; return c.probe || ''; }
		return this.env.PROBE_URL || '';
	}
	async recordProbe(db, at, code) {
		const p = db.probe || { fail: 0 };
		db.probe = code === 200 ? { at, code, fail: 0 } : { at, code, fail: (p.fail || 0) + 1, firstFail: p.fail ? p.firstFail : at };
		await this.ctx.storage.put('probe', db.probe);
	}
	// 收心跳时的探测由外层 Worker 去做（省用量：Durable Object 等对方回话的时间也计费），做完把结果交回来
	async probeIn(at, code) {
		const now = Date.now();
		at = Math.min(now, Math.max(now - 60e3, +at || now));
		const db = await this.load();
		if (db.probe && db.probe.at > at) return; // 已经有更新的结果
		await this.recordProbe(db, at, +code || 0);
		db.s = await this.evaluate(db, now);
		await this.schedule(db, now);
	}
	// 下一次定时检查（省用量：只在需要的时候叫醒）
	// - 路由器还在发心跳（正常、或有小问题、或隧道断了）：只在「心跳断了」那一刻检查；恢复靠心跳本身马上报上来
	// - 隧道刚失败 1 次：1 分钟后再探一次确认
	// - 心跳断了：刚断的 15 分钟内每分钟检查（尽快判断是断电还是断网、发提醒），之后逐步放慢：1 小时内每 3 分钟、6 小时内每 10 分钟、再往后每 30 分钟；
	//   路由器一回来，第一次心跳就马上恢复正常节奏，不用等定时检查
	async schedule(db, now) {
		const last = (db.r && db.r.last) || 0;
		let at;
		if (db.probe && db.probe.fail > 0 && db.probe.fail < PROBE_FAILS) at = now + 60e3;
		else if (last && now - last < STALE) at = Math.max(now + 60e3, last + STALE + 5e3);
		else at = now + gapFor(now - (last || (db.s && db.s.since) || now));
		await this.ctx.storage.setAlarm(at);
	}
	async beat(who, rep) {
		const now = Date.now();
		const db = await this.load();
		if (who === 'r') {
			// 重启：开机时长变小了（看门狗统计用；最近 100 次）
			const pu = db.r && db.r.rep ? +db.r.rep.up : NaN, nu = rep ? +rep.up : NaN;
			if (pu > 0 && nu >= 0 && nu < pu) {
				const rb = (await this.ctx.storage.get('rb')) || [], at = now - nu * 1000;
				if (!rb[0] || Math.abs(rb[0].t - at) > 300e3) { rb.unshift({ t: at, up: pu }); await this.ctx.storage.put('rb', rb.slice(0, 100)); }
			}
			db.r = { last: now, rep: rep || (db.r && db.r.rep) || null };
			await this.ctx.storage.put('r', db.r);
			// 最后打开面板的时间：路由器重启后报 0，只往后记；不能比现在还晚（路由器时间不准时）
			// 6.0.1 V4 起路由器还报 pa（几秒前打开的）：用官网的钟算，路由器时钟快了慢了都对（用户 11/28 18:09：刚发完消息后台写「3 天前」）
			const pa = rep && rep.pa != null && rep.pa !== '' ? Math.floor(+rep.pa) : NaN;
			let po = Math.floor(+(rep && rep.po)) || 0;
			if (po > 1.6e9 && pa >= 0 && pa < 400 * 86400) po = Math.floor(now / 1000) - pa;
			if (po > 1.6e9 && po * 1000 <= now + 600e3) {
				const old = +(await this.ctx.storage.get('po')) || 0;
				if (po > old) {
					await this.ctx.storage.put('po', po);
					// 上线记录（用户 11/30 12:06「全部信息里面要有上线信息，是打开面板的时间」）：面板开着时每分钟刷新一次 po，
					// 隔了 30 分钟以上算新的一次；每次记 { a: 开始, b: 最后一次用（秒）}，留最近 100 次
					const h = (await this.ctx.storage.get('poh')) || [];
					// 6.1 每次记下用什么打开的（#125）：c = 'a6.1.0'（安卓 App 和版本）/ 'p7.1.1'（电脑版，7.1.1 起）/ 'b'（浏览器）；老路由器不报就没有
					const pc = typeof rep.pc === 'string' && /^([ap][0-9][0-9.]{0,11}|b)$/.test(rep.pc) ? rep.pc : '';
					if (h[0] && po - h[0].b < 1800) { h[0].b = po; if (pc) h[0].c = pc; } else h.unshift(pc ? { a: po, b: po, c: pc } : { a: po, b: po });
					await this.ctx.storage.put('poh', h.slice(0, 100));
				}
			}
		} else {
			db.t = { last: now, first: (db.t && db.t.first) || now };
			await this.ctx.storage.put('t', db.t);
		}
		// 隧道探测（正常时每 3 分钟左右一次，失败过就每次都探）：交给外层 Worker 去做，结果经 probeIn 交回来再判断
		let out;
		if (who === 'r' && (!db.probe || db.probe.fail > 0 || now - db.probe.at > BEAT_GAP - 20e3)) {
			const url = await this.probeUrl();
			if (url) out = { probe: url, at: now };
		}
		// 万一探测结果没交回来：1 分钟内照样有定时检查兜底（交回来时会重新排）
		if (out) { const a = await this.ctx.storage.getAlarm(); if (!a || a > now + 60e3) await this.ctx.storage.setAlarm(now + 60e3); }
		if (!out) {
			db.s = await this.evaluate(db, now);
			await this.schedule(db, now);
		}
		// 托管模式：每 6 小时告诉开通中心「这台还在用」（90 天没上线的会被回收）
		if (who === 'r' && this.env.BASE_DOMAIN && this.env.H) {
			const c = await this.getCfg();
			if (c && (!c.seenAt || now - c.seenAt > 6 * 3600e3)) {
				c.seenAt = now;
				await this.ctx.storage.put('cfg', c);
				try { await this.env.H.get(this.env.H.idFromName('hub')).seen(c.sub, now); } catch (e) {}
			}
			// 官网让路由器切换版本：每次心跳都带上，直到路由器报回结果（一天没执行就作废）
			// 修复面板：路由器报了这次的编号（开始做了 / 做完了）就不再带
			if (c && c.cmd && c.cmd.to === 'repair' && rep && typeof rep.rp === 'string' && rep.rp.startsWith(c.cmd.id + ':')) { delete c.cmd; await this.ctx.storage.put('cfg', c); }
			// 修复面板的指令 20 分钟没送到就作废（账号页这时写「没有执行」，路由器过后再上线也不会突然修复）
			if (c && c.cmd) { if (now - (c.cmd.at || 0) > (c.cmd.to === 'repair' ? 20 * 60e3 : 86400e3)) await this.setCmd(null); else out = { ...(out || {}), cmd: { id: c.cmd.id, to: c.cmd.to } }; }
			// 恢复默认布局：路由器报了这个编号（做完了）就不再带；20 分钟没送到作废
			if (c && c.lyr) { if ((rep && rep.lyd === c.lyr.id) || now - (c.lyr.at || 0) > 20 * 60e3) { delete c.lyr; await this.ctx.storage.put('cfg', c); } else out = { ...(out || {}), lyr: c.lyr.id + ':' + c.lyr.uids.join(',') }; }
			// 所有设备退出：路由器报了这个编号（清完了）就不再带
			if (c && c.famc) { if ((rep && rep.fmd === c.famc.id) || now - (c.famc.at || 0) > 7 * 86400e3) { delete c.famc; await this.ctx.storage.put('cfg', c); } else out = { ...(out || {}), famc: c.famc.id + ':' + c.famc.lan }; }
			// 7.1.1 离线操作：官网存着这台的，告诉它来拿（做完它自己删）
			if ((await this.ofL()).length) out = { ...(out || {}), off: 1 };
			// 按台退回补丁：只带一次（路由器没收到的话，6 小时一次的定时检查也会装）
			if (c && c.hotc) { delete c.hotc; await this.ctx.storage.put('cfg', c); out = { ...(out || {}), hotc: 1 }; }
		}
		return out;
	}
	async alarm() {
		const t0 = Date.now();
		try { await this.chAlarm(t0); } catch (e) {}
		const url = await this.probeUrl();
		if (url === null) { const at = await this.ctx.storage.get('chn'); if (at) await this.ctx.storage.setAlarm(Math.max(at, t0) + 60e3); return; } // 被封禁或已删除：不再检查（对话到期了还是要删）
		// 探测隧道要等网络，等的时候心跳和外层 Worker 交回的探测结果可能已经进来、改了状态：
		// 探测完重新读一次再判断，不拿等之前读的旧状态去比（用户 11/30 13:07 截图：离线回来「在线 有异常：DNS 有问题」记了两条）
		const code = url ? await probeFetch(url, t0) : 0;
		const now = Date.now(), db = await this.load();
		if (url && !(db.probe && db.probe.at > t0)) await this.recordProbe(db, t0, code);
		db.s = await this.evaluate(db, now);
		await this.schedule(db, now);
	}
	async status() {
		await this.ensureAlarm();
		const db = await this.load();
		return { now: Date.now(), s: db.s || { state: 'wait', since: Date.now(), msg: '未收到路由器的报告' }, label: LABEL, r: db.r || null, t: db.t || null, probe: db.probe || null, events: (await this.ctx.storage.get('ev')) || [] , notes: ((await this.ctx.storage.get('nlog')) || []).slice(0, 50) };
	}
	async clear() {
		await this.ctx.storage.put('ev', []);
	}
	// 后台「详细信息」（用户 11/30 12:01「要全部信息」）：心跳报的每一项、状态、事件、发给手机的通知、几台手机收推送、云端备份列表。
	// 钥匙（路由器钥匙、隧道钥匙）、备份内容、手机的推送地址不给
	async wdLog(tag, lvl, title, why) {
		const l = (await this.ctx.storage.get('wdl')) || [];
		// DNS 的原因只认看门狗写的那种（本机… · 53 端口…），别的（比如日志）不存
		const w = /^(本机|局域网|上游|53 端口)/.test(why) && !/[\/]|https?:/.test(why) ? why.slice(0, 200) : '';
		l.unshift({ t: Date.now(), tag, lvl, title: title.slice(0, 120), ...(w ? { why: w } : {}) });
		await this.ctx.storage.put('wdl', l.slice(0, 300));
	}
	async adminInfo() {
		const db = await this.load(), m = await this.ctx.storage.get(['ev', 'nlog', 'subs', 'bkl', 'po', 'poh', 'wdl', 'rb']);
		const rep = (db.r && db.r.rep) || {}, pick = {};
		for (const k of ['wan', 'net', 'dns', 'dnsw', 'tun', 'panel', 'clash', 'ready', 'up', 'mem', 'slab', 'tcause', 'ver', 'ed', 'lan', 'po', 'pa', 'hot', 'px']) if (k in rep) pick[k] = typeof rep[k] === 'string' ? rep[k].slice(0, 200) : rep[k];
		return {
			s: db.s || null, label: LABEL, last: (db.r && db.r.last) || 0, rep: pick, t: db.t || null, probe: db.probe || null,
			events: (m.get('ev') || []).slice(0, 50), notes: (m.get('nlog') || []).slice(0, 50).map((x) => ({ t: x.t, title: x.title, body: x.body, lvl: x.lvl })),
			phones: (m.get('subs') || []).length, po: (+m.get('po') || 0) * 1000, poh: (m.get('poh') || []).map((x) => ({ a: x.a * 1000, b: x.b * 1000, c: x.c || '' })),
			wdl: (m.get('wdl') || []).slice(0, 50), rb: (m.get('rb') || []).slice(0, 20),
			bk: (m.get('bkl') || []).map((b) => ({ at: b.at, size: b.size, kind: b.kind || '', name: String(b.name || '').slice(0, 60), enc: !!b.enc, files: Array.isArray(b.files) ? b.files.length : +b.files || 0 })),
		};
	}
	// 看门狗统计：这台在 since 以后的问题（还没好的不管多早开始都算）；cut = 事件记满了（只留最近 MAX_EV 条），这个时间以前的看不到
	async wdStats(since) {
		const now = Date.now(), db = await this.load(), m = await this.ctx.storage.get(['ev', 'wdl', 'rb']);
		const ev = m.get('ev') || [], rep = (db.r && db.r.rep) || {};
		const items = wdItems({ ev, wdl: m.get('wdl'), rb: m.get('rb'), s: db.s, rep }, now).filter((x) => x.e === 0 || (x.e > 0 ? x.e : x.t) >= since);
		return { items, ver: String(rep.ver || ''), hot: +rep.hot || 0, ed: String(rep.ed || ''), st: (db.s && db.s.state) || '', last: (db.r && db.r.last) || 0, cut: ev.length >= MAX_EV ? ev[ev.length - 1].t : 0 };
	}
	// 后台「打开方式」（6.1 #125）：这段时间里打开面板的每一次（开始、最后一次用、用什么打开的）
	async openStats(since) {
		const db = await this.load(), rep = (db.r && db.r.rep) || {}, h = (await this.ctx.storage.get('poh')) || [];
		return { h: h.filter((x) => x.b * 1000 >= since), ver: String(rep.ver || ''), hot: +rep.hot || 0 };
	}
	// 云端备份：每份切成 120KB 一块存（兼容旧式存储每个值 128KB 的上限），最多留 BK_MAX 份
	async bkList() { return (await this.ctx.storage.get('bkl')) || []; }
	async bkPut(meta, buf) {
		const id = Date.now().toString(36), u8 = new Uint8Array(buf), n = Math.ceil(u8.length / BK_CHUNK), put = {};
		for (let i = 0; i < n; i++) put['bk:' + id + ':' + i] = u8.slice(i * BK_CHUNK, (i + 1) * BK_CHUNK);
		const keys = Object.keys(put);
		for (let i = 0; i < keys.length; i += 16) await this.ctx.storage.put(Object.fromEntries(keys.slice(i, i + 16).map((k) => [k, put[k]])));
		let list = await this.bkList();
		list.unshift({ id, n, size: u8.length, at: Date.now(), name: meta.name, kind: meta.kind, files: meta.files, ...(meta.enc ? { enc: true } : {}) });
		const drop = list.slice(BK_MAX);
		list = list.slice(0, BK_MAX);
		await this.ctx.storage.put('bkl', list);
		for (const d of drop) await this.bkRm(d);
		return { id, size: u8.length, n, total: list.length };
	}
	async bkGet(id) {
		const m = (await this.bkList()).find((x) => x.id === id);
		if (!m) return null;
		const k = m.k || id, got = await this.ctx.storage.get([...Array(m.n)].map((_, i) => 'bk:' + k + ':' + i));
		const out = new Uint8Array(m.size);
		let off = 0;
		for (let i = 0; i < m.n; i++) { const c = got.get('bk:' + k + ':' + i); if (!c) return null; out.set(c, off); off += c.length; }
		return off === m.size ? { meta: m, buf: out.buffer } : null;
	}
	/* 6.7 对话记录（用户 12/24：加密存我们的服务器，刷新、换手机都还在）。只存密文，看得到的只有几点存的、几句、多大
	   cm:<账号> = { seq, cs, l: [[编号, 几点存的, 几句, 多大], …] }（旧的在前）；cs = 清空时到第几号，别的手机把这以前的也删；cb:<账号>:<编号> = 密文；chn = 最早到期的时间，定时清理用 */
	chQ(f) { const p = (this._chq || Promise.resolve()).then(f, f); this._chq = p.catch(() => {}); return p; } // 一件一件来：同时存的不会拿到同一个编号
	async chMeta(uid) { return (await this.ctx.storage.get('cm:' + uid)) || { seq: 0, cs: 0, l: [] }; }
	async chDrop(uid, l) { const k = l.map((x) => 'cb:' + uid + ':' + x[0]); for (let i = 0; i < k.length; i += 100) await this.ctx.storage.delete(k.slice(i, i + 100)); }
	chTrim(m, now) { // 太旧的、超过 200 句的、太大的：从最早的开始删，返回删掉的
		let n = m.l.reduce((a, x) => a + x[2], 0), z = m.l.reduce((a, x) => a + x[3], 0); const out = [];
		while (m.l.length && (m.l[0][1] < now - CH_DAYS * 864e5 || (m.l.length > 1 && (n > CH_MAX || z > CH_SIZE)))) { const x = m.l.shift(); n -= x[2]; z -= x[3]; out.push(x); }
		return out;
	}
	async chNext(at) { const o = await this.ctx.storage.get('chn'); if (!o || at < o) await this.ctx.storage.put('chn', at); }
	chPut(uid, n, buf) { return this.chQ(() => this._chPut(uid, n, buf)); }
	async _chPut(uid, n, buf) {
		const now = Date.now(), h = Math.floor(now / 3600e3); if (!this._ch || this._ch.h !== h) this._ch = { h, n: 0 }; if (++this._ch.n > 900) return { st: 429, error: '保存过于频繁' };
		const m = await this.chMeta(uid);
		if (!m.seq) { const all = await this.ctx.storage.list({ prefix: 'cm:' }); if (all.size >= CH_UIDS) { const k = [...all.entries()].sort((a, b) => ((a[1].l[a[1].l.length - 1] || [0, 0])[1]) - ((b[1].l[b[1].l.length - 1] || [0, 0])[1]))[0][0].slice(3); await this._chDel(k); } }
		const s = ++m.seq; m.l.push([s, now, n, buf.byteLength]);
		await this.ctx.storage.put('cb:' + uid + ':' + s, new Uint8Array(buf));
		const drop = this.chTrim(m, now); await this.ctx.storage.put('cm:' + uid, m); await this.chDrop(uid, drop); await this.chNext(m.l[0][1] + CH_DAYS * 864e5);
		return { st: 200, ok: true, s, cs: m.cs, first: m.l[0][0] };
	}
	// after：这个编号以后的（同步用，旧的在前）；before：这个编号以前最近的几份（往上翻、新手机第一次）
	async chGet(uid, { after, before, max }) {
		const m = await this.chMeta(uid), now = Date.now(), live = m.l.filter((x) => x[1] >= now - CH_DAYS * 864e5);
		let l = before != null ? live.filter((x) => x[0] < before).slice(-max) : live.filter((x) => x[0] > after).slice(0, max), z = 0;
		const cut = []; for (const x of before != null ? l.slice().reverse() : l) { z += x[3]; if (cut.length && z > 256 * 1024) break; cut.push(x); } // 一次最多 256 KB
		l = cut.sort((a, b) => a[0] - b[0]);
		const got = l.length ? await this.ctx.storage.get(l.map((x) => 'cb:' + uid + ':' + x[0])) : new Map(), b64 = (u) => { let t = ''; for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(t); };
		return { st: 200, ok: true, cs: m.cs, first: live.length ? live[0][0] : 0, last: m.seq, l: l.map((x) => ({ s: x[0], at: x[1], d: got.get('cb:' + uid + ':' + x[0]) })).filter((x) => x.d).map((x) => ({ ...x, d: b64(new Uint8Array(x.d)) })) };
	}
	// 清空：记下到第几号，别的手机看到以后也删；keep = 只删云端的（关掉「加密存云端」），手机上的留着；ss = 只删这几份（删一段对话）
	chClr(uid, keep, ss) { return this.chQ(() => this._chClr(uid, keep, ss)); }
	async _chClr(uid, keep, ss) {
		const m = await this.chMeta(uid), del = ss ? m.l.filter((x) => ss.has(x[0])) : m.l;
		await this.chDrop(uid, del); m.l = m.l.filter((x) => !del.includes(x)); if (!keep && !ss) m.cs = m.seq; if (keep && !ss) await this.ctx.storage.delete('mm:' + uid); if (m.seq) await this.ctx.storage.put('cm:' + uid, m);
		return { st: 200, ok: true, cs: m.cs, n: del.length };
	}
	// 移除家人、自己退出、注销账号：整份删掉，一点不留
	chDel(uid) { return this.chQ(() => this._chDel(uid)); }
	async _chDel(uid) { const m = await this.chMeta(uid); await this.chDrop(uid, m.l); await this.ctx.storage.delete('cm:' + uid); await this.ctx.storage.delete('mm:' + uid); await this._ofDrop((x) => x.uid === uid); return true; }
	/* 7.1.1 第 39 项 かぐや 的记忆：mm:<账号> = { v, at, d } 一份密文，整个换。v 对不上（别的手机刚改过）不收，把现在的还回去；移除家人、注销、关掉「云端加密保存」时一起删 */
	async _mmOut(uid, o) { const m = await this.ctx.storage.get('mm:' + uid), u = m && new Uint8Array(m.d); let t = ''; if (u) for (let i = 0; i < u.length; i += 8192) t += String.fromCharCode(...u.subarray(i, i + 8192)); return { st: 200, ok: true, v: m ? m.v : 0, d: t ? btoa(t) : '', ...o }; }
	mmGet(uid) { return this.chQ(() => this._mmOut(uid)); }
	mmPut(uid, v, buf) { return this.chQ(async () => {
		const S = this.ctx.storage, now = Date.now(), h = Math.floor(now / 3600e3); if (!this._ch || this._ch.h !== h) this._ch = { h, n: 0 }; if (++this._ch.n > 900) return { st: 429, error: '保存过于频繁' };
		const m = await S.get('mm:' + uid); if ((m ? m.v : 0) !== v) return this._mmOut(uid, { cf: true });
		if (!m) { const all = [...(await S.list({ prefix: 'mm:' })).entries()]; if (all.length >= CH_UIDS) await S.delete(all.sort((a, b) => a[1].at - b[1].at)[0][0]); }
		await S.put('mm:' + uid, { v: v + 1, at: now, d: new Uint8Array(buf) }); return { st: 200, ok: true, v: v + 1 };
	}); }
	/* 7.1.1 第 35 项 离线操作：路由器离线时手机存在这里，路由器恢复后来拿，做完删。of = [{ id, uid, dev, t 几点存的, d 密文, c 取消要用的暗号的指纹 }]
	   密文是手机用自己的登录钥匙封的（那把钥匙只有这台手机和路由器有），这里打不开、改不了、也造不出来。24 小时删，移除家人和注销时一起删，不进备份 */
	async ofL() { const now = Date.now(), l = (await this.ctx.storage.get('of')) || [], k = l.filter((x) => now - x.t < OF_DAY); if (k.length !== l.length) await this._ofSave(k); return k; }
	async _ofSave(l) { if (l.length) { await this.ctx.storage.put('of', l); await this.chNext(l[0].t + OF_DAY); } else await this.ctx.storage.delete('of'); }
	async _ofDrop(f) { const l = (await this.ctx.storage.get('of')) || [], k = l.filter((x) => !f(x)); if (k.length !== l.length) await this._ofSave(k); return l.length - k.length; }
	ofPut(x) { return this.chQ(async () => {
		const now = Date.now(), h = Math.floor(now / 3600e3); if (!this._of || this._of.h !== h) this._of = { h, n: {} }; if ((this._of.n[x.uid] = (this._of.n[x.uid] || 0) + 1) > OF_HOUR) return { st: 429, error: '保存过于频繁' };
		const l = await this.ofL(); if (l.some((y) => y.id === x.id)) return { st: 409, error: '编号重复' }; if (l.filter((y) => y.uid === x.uid).length >= OF_ONE || l.length >= OF_ALL) return { st: 409, error: '最多同时保存 10 项' };
		l.push({ ...x, t: now }); await this._ofSave(l); return { st: 200, ok: true, now, n: l.length };
	}); }
	ofGet() { return this.chQ(async () => ({ st: 200, ok: true, now: Date.now(), l: (await this.ofL()).map((x) => ({ id: x.id, uid: x.uid, dev: x.dev, t: x.t, d: x.d })) })); } // 只给路由器
	ofDel(ids) { return this.chQ(async () => ({ st: 200, ok: true, n: await this._ofDrop((x) => ids.includes(x.id)) })); } // 只给路由器
	ofCut(uid, id, c) { return this.chQ(async () => ({ st: 200, ok: true, now: Date.now(), n: await this._ofDrop((x) => x.id === id && x.uid === uid && safeEq(x.c, c)) })); } // 手机上点「取消」：要有存的时候那个暗号
	chAlarm(now) { return this.chQ(() => this._chAlarm(now)); }
	async _chAlarm(now) { // 到期的自己删：没人再打开面板也会删
		const at = await this.ctx.storage.get('chn'); if (!at || now < at) return; const of = await this.ofL(); let next = of.length ? of[0].t + OF_DAY : 0;
		for (const [k, m] of await this.ctx.storage.list({ prefix: 'cm:' })) { const d = this.chTrim(m, now); if (d.length) { await this.ctx.storage.put(k, m); await this.chDrop(k.slice(3), d); } if (m.l.length) { const e = m.l[0][1] + CH_DAYS * 864e5; if (!next || e < next) next = e; } }
		if (next) await this.ctx.storage.put('chn', next); else await this.ctx.storage.delete('chn');
	}
	async bkRm(m) { const keys = [...Array(m.n)].map((_, i) => 'bk:' + (m.k || m.id) + ':' + i); for (let i = 0; i < keys.length; i += 128) await this.ctx.storage.delete(keys.slice(i, i + 128)); }
	// 6.0 第 9 项：以前没加密就上传的备份，路由器加密后原地换掉（编号、日期、名字不变）；只能把没加密的换成加密的
	async bkReenc(id, buf) {
		let list = await this.bkList();
		const m = list.find((x) => x.id === id);
		if (!m) return { error: '备份不存在' };
		if (m.enc) return { error: '这份已经加密了' };
		const k = id + 'e', u8 = new Uint8Array(buf), n = Math.ceil(u8.length / BK_CHUNK), put = {};
		for (let i = 0; i < n; i++) put['bk:' + k + ':' + i] = u8.slice(i * BK_CHUNK, (i + 1) * BK_CHUNK);
		const keys = Object.keys(put);
		for (let i = 0; i < keys.length; i += 16) await this.ctx.storage.put(Object.fromEntries(keys.slice(i, i + 16).map((x) => [x, put[x]])));
		list = await this.bkList();
		const cur = list.find((x) => x.id === id);
		if (!cur || cur.enc) { await this.bkRm({ id, k, n }); return { error: '备份已变化 请刷新后重试' }; }
		const old = { ...cur };
		Object.assign(cur, { k, n, size: u8.length, enc: true });
		await this.ctx.storage.put('bkl', list);
		await this.bkRm(old);
		return { ok: true, id, size: u8.length };
	}
	async bkDel(id) {
		const list = await this.bkList(), m = list.find((x) => x.id === id);
		if (!m) return false;
		await this.ctx.storage.put('bkl', list.filter((x) => x.id !== id));
		await this.bkRm(m);
		return true;
	}
	async subs(op, b) {
		let subs = (await this.ctx.storage.get('subs')) || [];
		if (op === 'sub' && b.sub && b.sub.endpoint && b.sub.keys) {
			const old = subs.find((s) => s.endpoint === b.sub.endpoint);
			subs = subs.filter((s) => s.endpoint !== b.sub.endpoint);
			// uid：这台手机是哪个账号的（路由器签过名，路由里核对过）；没带就沿用以前记的
			subs.push({ endpoint: b.sub.endpoint, keys: { p256dh: b.sub.keys.p256dh, auth: b.sub.keys.auth }, name: String(b.name || '手机').slice(0, 40), at: Date.now(), uid: b.uid || (old && old.uid) || null });
			subs = subs.slice(-10);
		}
		if (op === 'unsub') subs = subs.filter((s) => s.endpoint !== b.endpoint);
		if (op === 'ack') {
			const s = subs.find((x) => x.last && x.last.id === b.id);
			if (!s) return null;
			s.recv = { id: b.id, t: Date.now(), shown: !!b.shown, err: b.err ? String(b.err).slice(0, 200) : null, perm: String(b.perm || '').slice(0, 20) };
		}
		await this.ctx.storage.put('subs', subs);
		return subs.map((s) => ({ name: s.name, at: s.at, ok: s.ok || 0, err: s.err || null, host: (() => { try { return new URL(s.endpoint).host; } catch (e) { return ''; } })(), sent: s.last ? s.last.t : 0, recv: s.recv && s.last && s.recv.id === s.last.id ? s.recv : null, me: s.endpoint === (b.endpoint || b.sub?.endpoint) }));
	}
}

// 这个请求是哪台路由器的：自建模式只有一台；托管模式看子域名（钥匙存在那台路由器自己的 Watch 里）
// 心跳：一切正常、状态没变、离上次交给 Durable Object 不到 170 秒，就只在这里记一下（用 Cloudflare 的缓存），不叫醒它
// 缓存只在同一个机房有效；换了机房、缓存被清掉，就照常交过去，不会漏
// 只看会影响判断的字段（隧道连接数 ready 会在 2～4 之间跳，不算变化）
// po（最后有人用手机面板的时间）、hot（修复补丁编号）变了也要交过去：后台列表要用（用户 11/28）
// px（装着的代理插件，6.0.1 V4 起报）变了也交过去（后台排查用，用户 11/28 18:12）
// fc（面板程序文件被改过几个）、rp（官网让修复面板的那次做到哪了）变了也交过去（12/06 修复面板）
// ly（谁改过面板布局）、lyd（恢复默认布局做完的编号）、fmd（所有设备退出清完的编号）也一样（6.7）
const BEAT_KEYS = ['wan', 'net', 'dns', 'dnsw', 'tun', 'panel', 'clash', 'tcause', 'ver', 'ed', 'lan', 'po', 'hot', 'px', 'fc', 'rp', 'ly', 'lyd', 'fmd'];
export const beatSig = (rep) => JSON.stringify(BEAT_KEYS.map((k) => (rep && rep[k] != null ? rep[k] : null)));
// 账号编号带着路由器的签名（sha256(推送密钥 + ':push:' + 账号)，路由器的 P.push_id 给的）：手机自己编的账号不认
async function uidSig(rkey, uid, sig) {
	return /^[a-z2-9]{12}$/.test(String(uid || '')) && /^[0-9a-f]{64}$/.test(String(sig || '')) && !!rkey
		&& safeEq(sig, [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(rkey + ':push:' + uid)))].map((x) => x.toString(16).padStart(2, '0')).join(''));
}
async function beatRoute(req, env, u, who, key) {
	if (who !== 'r' && who !== 't') return J({ error: 'not found' }, 404);
	let w;
	if (env.BASE_DOMAIN) {
		const base = '.' + env.BASE_DOMAIN, h = u.hostname;
		if (!h.endsWith(base) || !SUB_RE.test(h.slice(0, -base.length))) return J({ error: 'not found' }, 404);
		w = env.W.get(env.W.idFromName('dev:' + h.slice(0, -base.length)));
	} else w = env.W.get(env.W.idFromName('home'));
	let rep = null;
	if (who === 'r' && req.method === 'POST') { try { rep = await req.json(); } catch (e) {} }
	const sig = who === 'r' ? beatSig(rep) : 't';
	const kh = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(key)))).slice(0, 16);
	// 平板（证人）的心跳不合并：已经装好的面板按「150 秒内」判断平板在不在报告，合并了会误报；而且用平板的人很少
	const cache = who === 'r' && typeof caches !== 'undefined' ? caches.default : null;
	const ck = new Request('https://' + u.hostname + '/__beat/' + who);
	let why = cache ? 'miss' : 'nocache'; // 为什么这次要交过去（方便排查）
	if (cache) {
		try {
			const hit = await cache.match(ck);
			if (hit) { const c = await hit.json(); why = c.kh !== kh ? 'key' : c.sig !== sig ? 'changed' : Date.now() - c.at >= BEAT_GAP ? 'due' : ''; if (!why) return J({ ok: true, m: 1, ...(await annv(env)) }); }
		} catch (e) { why = 'err'; }
	}
	const r = await w.beatIn(who, key, rep);
	if (r === 'off') return J({ error: 'not found' }, 404);
	if (r !== 'ok' && !(r && (r.probe || r.cmd || r.hotc || r.lyr || r.famc || r.off))) return J({ error: 'bad key' }, 403);
	// 钥匙核对过了、轮到探测隧道：在这里（Durable Object 外面）探，结果交回去判断
	if (r.probe) { const code = await probeFetch(r.probe, r.at); try { await w.probeIn(r.at, code); } catch (e) {} }
	if (cache) { try { await cache.put(ck, new Response(JSON.stringify({ at: Date.now(), sig, kh }), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=600' } })); } catch (e) { why += ',puterr:' + String(e && e.message || e).slice(0, 80); } }
	return J({ ok: true, m: 0, why, ...(r && r.cmd ? { cmd: r.cmd } : {}), ...(r && r.hotc ? { hotc: 1 } : {}), ...(r && r.lyr ? { lyr: r.lyr } : {}), ...(r && r.famc ? { famc: r.famc } : {}), ...(r && r.off ? { off: 1 } : {}), ...(await annv(env)) });
}
// 心跳回复里带上公告版本号（用户 11/27：后台发出、修改公告，所有路由器 1–2 分钟内收到）；读不到就不带
async function annv(env) { try { const v = await annVer(env); return v == null ? {} : { annv: v }; } catch (e) { return {}; } }
async function tenant(u, env) {
	if (!env.BASE_DOMAIN) return { w: env.W.get(env.W.idFromName('home')), rkey: env.RKEY, tkey: env.TKEY, pkey: env.PANEL_TOKEN };
	const h = u.hostname, base = '.' + env.BASE_DOMAIN;
	if (!h.endsWith(base)) return null;
	const sub = h.slice(0, -base.length);
	if (!SUB_RE.test(sub)) return null;
	const w = env.W.get(env.W.idFromName('dev:' + sub));
	const c = await w.getCfg();
	if (!c || c.off) return null;
	return { w, rkey: c.rkey, tkey: c.tkey, pkey: c.pkey, sub };
}
const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export default {
	async fetch(req, env) {
		try {
			if (env.BASE_DOMAIN) {
				const h = new URL(req.url).hostname;
				if (h === env.BASE_DOMAIN && new URL(req.url).pathname.startsWith('/api/relay/')) return await relay(req, env);
				// 6.0 第 36 项：「子域名-x」——路由器上其他端口的页面，先验通行证
				if (h.endsWith(X_SUFFIX + '.' + env.BASE_DOMAIN)) {
					const sub = h.slice(0, -(X_SUFFIX.length + env.BASE_DOMAIN.length + 1));
					if (!SUB_RE.test(sub)) return new Response('not found', { status: 404 });
					return await xGate(req, sub, await env.W.get(env.W.idFromName('dev:' + sub)).getCfg());
				}
				if (h === env.BASE_DOMAIN || h === 'www.' + env.BASE_DOMAIN) {
					try { return await hubFetch(req, env); }
					// 官网 / 开通中心出错：记到管理后台的「出错记录」里
					catch (e) { try { await hubObj(env).errLog(new URL(req.url).pathname, (e && e.stack) || String(e)); } catch (x) {} return J({ error: '出错 请稍后重试' }, 500); }
				}
			}
			return await handle(req, env);
		} catch (e) { return J({ error: '云端出错 ' + (e && e.message || e) }, 500); }
	},
	async scheduled(ev, env) { if (env.BASE_DOMAIN) await hubScheduled(env); },
};
/* ---------- 官网中转（5.2.3）----------
 * 有的手机网络连得上官网、却连不上自己的专属网址（各地运营商对 Cloudflare 的不同地址时通时不通）。
 * 这时面板改走：手机 → 官网 /api/relay/子域名/… → 云端内部转给专属网址 → 隧道 → 路由器。
 * 只转面板的两个接口（路由器接口、云端状态），只接受从这台路由器自己的专属网址打开的面板发来的请求（Origin 必须对上）；
 * 内容原样转发（钥匙照样由路由器自己检查），不记录、不改动。 */
// 6.0：手机平时走通行证地址 cgi-bin/mcp/pass，输登录码走 cgi-bin/mcp/open（钥匙都在请求内容里，路由器检查）
const RELAY_RE = /^\/api\/relay\/([a-z0-9]{4,32})\/(cgi-bin\/mcp\/(?:[A-Za-z0-9%_-]{8,200}|pass|open)|cloud\/s)$/;
const RELAY_OK = new Map(); // 这台路由器能不能中转：缓存 5 分钟，免得每个请求都去查
async function relay(req, env) {
	const u = new URL(req.url), m = RELAY_RE.exec(u.pathname);
	const host = m ? m[1] + '.' + env.BASE_DOMAIN : '';
	const origin = req.headers.get('origin') || '';
	const cors = { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type, accept', 'access-control-max-age': '600', 'access-control-expose-headers': 'x-cmcp-relay', vary: 'Origin' };
	if (!m || origin !== 'https://' + host) return new Response(JSON.stringify({ error: 'not found' }), { status: 404, headers: { 'content-type': 'application/json', vary: 'Origin' } });
	if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
	if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'method' }), { status: 405, headers: { 'content-type': 'application/json', ...cors } });
	if (+(req.headers.get('content-length') || 0) > 4 * 1024 * 1024) return new Response(JSON.stringify({ error: '内容过大' }), { status: 413, headers: { 'content-type': 'application/json', ...cors } });
	const c = RELAY_OK.get(m[1]);
	let okSub = c && Date.now() - c.at < 300e3 ? c.ok : null;
	if (okSub == null) { okSub = await hubObj(env).relayOk(m[1]); RELAY_OK.set(m[1], { ok: okSub, at: Date.now() }); if (RELAY_OK.size > 5000) RELAY_OK.clear(); }
	if (!okSub) return new Response(JSON.stringify({ error: '路由器的托管服务未开启' }), { status: 404, headers: { 'content-type': 'application/json', ...cors } });
	const body = await req.arrayBuffer();
	let r;
	if (m[2] === 'cloud/s') r = await handle(new Request('https://' + host + '/cloud/s', { method: 'POST', headers: { 'content-type': 'application/json' }, body }), env);
	else {
		try { r = await fetch('https://' + host + '/' + m[2], { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json', 'x-cmcp-relay': '1' }, body, redirect: 'manual' }); }
		catch (e) { return new Response(JSON.stringify({ error: '中转无法连接路由器' }), { status: 502, headers: { 'content-type': 'application/json', ...cors } }); }
	}
	return new Response(r.body, { status: r.status, headers: { 'content-type': r.headers.get('content-type') || 'application/json', 'cache-control': 'no-store', 'x-cmcp-relay': '1', ...cors } });
}

// 6.0 第 94 项：本地版 / 在家里局域网打开的面板（http://192.168.x.x:906）要读云端状态、设置推送：
// 这几个接口靠请求里的钥匙认人（不用 Cookie），允许家里局域网地址跨域来读
const LAN_ORIGIN = /^http:\/\/(10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3})(:\d{1,5})?$/;
async function handle(req, env) {
	const o = req.headers.get('origin') || '', u0 = new URL(req.url);
	if (!LAN_ORIGIN.test(o) || !/^\/cloud\/(s|push|push\/key)$/.test(u0.pathname)) return handleCore(req, env);
	const cors = { 'access-control-allow-origin': o, 'access-control-allow-methods': 'GET, POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '600', vary: 'Origin' };
	if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
	const r = await handleCore(req, env), h = new Headers(r.headers);
	for (const [k, v] of Object.entries(cors)) h.set(k, v);
	return new Response(r.body, { status: r.status, headers: h });
}
async function handleCore(req, env) {
	{
		const u = new URL(req.url);
		const p = u.pathname.split('/').filter(Boolean); // cloud, beat, r|t, key
		if (p[0] !== 'cloud') return J({ error: 'not found' }, 404);
		if (p[1] === 'beat' && p.length === 4) return beatRoute(req, env, u, p[2], p[3]);
		const T = await tenant(u, env);
		if (!T) return J({ error: 'not found' }, 404);
		const w = T.w;
		// 路由器发来的通知（新设备、节点切换、DNS/OpenClash 故障…）
		if (p[1] === 'n' && p.length === 3 && req.method === 'POST') {
			if (!safeEq(p[2], T.rkey)) return J({ error: 'bad key' }, 403);
			let b = {};
			try { b = await req.json(); } catch (e) {}
			if (!b.title) return J({ error: 'no title' }, 400);
			const icon = { err: '⚠️ ', warn: '', ok: '✅ ', info: '' }[b.lvl] ?? '';
			// 6.0 第 11 项：AI 想做危险操作 → 点开面板弹出「允许 / 拒绝」（只在面板里点，推送上不能直接允许）
			// 6.0 第 2 项：新设备连上了 → 点开去设备页，按钮「暂停它上网」（在面板里选多久、确认了才生效）
			const nm = b.kind === 'newdev' ? /^newdev-([0-9a-f]{2}(?::[0-9a-f]{2}){5})$/.exec(String(b.tag || '')) : null;
			// 6.0 第 16 项：上网计划快到停网时间 → 点开延长 30 分钟 / 1 小时（在面板里再点一次才生效）；换了 MAC → 把计划也用到新地址
			const pm = b.kind === 'plan' ? /^plan-([0-9a-f]{2}(?::[0-9a-f]{2}){5})$/.exec(String(b.tag || '')) : null;
			const pc = b.kind === 'planmac' ? /^planmac-([0-9a-f]{2}(?::[0-9a-f]{2}){5})-([0-9a-f]{2}(?::[0-9a-f]{2}){5})$/.exec(String(b.tag || '')) : null;
			const extra = pm ? { url: './?p=dev&ask=ext&mac=' + pm[1], actions: [{ action: 'ext30', title: '延长 30 分钟', url: './?p=dev&ask=ext&min=30&mac=' + pm[1] }, { action: 'ext60', title: '延长 1 小时', url: './?p=dev&ask=ext&min=60&mac=' + pm[1] }] }
				: pc ? { url: './?p=dev&ask=plancopy&mac=' + pc[1] + '&src=' + pc[2], actions: [{ action: 'plancopy', title: '计划也管它', url: './?p=dev&ask=plancopy&mac=' + pc[1] + '&src=' + pc[2] }] }
				: b.kind === 'claim' ? { url: './?p=dev&ask=claims' }
				: b.kind === 'offline' ? { url: './?p=main&ask=off' }
				: b.kind === 'subfail' ? ((p) => ({ url: './?p=' + p, actions: [{ action: 'subup', title: '重新更新', url: './?p=' + p + '&ask=subup' }, ...(p === 'main' ? [] : [{ action: 'subs', title: '查看订阅', url: './?p=' + p }])] }))(b.tag === 'subfail-openclash' ? 'subs' : b.tag === 'subfail-nikki' ? 'nksub' : 'main')
				: b.kind === 'ann' ? { url: './?p=notice' } : b.kind === 'chat' ? { url: './?p=chat' } : nm ? { url: './?p=dev', actions: [{ action: 'pause', title: '暂停它上网', url: './?p=dev&ask=pause&mac=' + nm[1] }] } : b.kind === 'ban' || b.kind === 'login' ? { url: './?p=auto' } : b.kind === 'ai' && /^aiask-[a-z0-9]{10}$/.test(String(b.tag || '')) ? { url: './?p=home&ask=ai', actions: [{ action: 'ai', title: '去确认', url: './?p=home&ask=ai' }] } : b.kind === 'fix' ? { url: './?p=home&ask=update', actions: [{ action: 'upd', title: '去更新', url: './?p=home&ask=update' }] } : {};
			const to = /^[a-z2-9]{12}$/.test(String(b.to || '')) ? b.to : null;
			// 看门狗报的问题存一份（统计和后台「详细信息」用，最近 300 条）：只存标题、级别；DNS 只多存第一行原因（6.0.2 V8 起有），不存日志
			if (WD_TAGS.includes(String(b.kind || '')) && ['err', 'warn', 'ok'].includes(b.lvl)) await w.wdLog(String(b.kind), b.lvl, String(b.title), b.kind === 'dns' ? String(b.body || '').split('\n')[0] : '');
			const sent = await w.push({ title: icon + String(b.title).slice(0, 120), body: String(b.body || '').slice(0, 500), tag: String(b.tag || b.kind || 'router').slice(0, 60), lvl: b.lvl || 'info', nolog: true, to, ...extra });
			return J({ ok: true, sent });
		}
		// 6.7 对话记录：/cloud/ch/<钥匙>/<账号>，只有路由器能用；内容是路由器加密过的
		if (p[1] === 'ch' && p.length === 4) {
			if (!T.sub) return J({ error: 'not found' }, 404); // 自建版不存（用户 12/24 定）
			if (!safeEq(p[2], T.rkey)) return J({ error: 'bad key' }, 403);
			const uid = p[3], q = u.searchParams, out = (r) => J(r, r.st), int = (k, d) => (/^\d{1,12}$/.test(q.get(k) || '') ? +q.get(k) : d);
			if (!/^[a-z2-9]{12}$/.test(uid)) return J({ error: 'bad uid' }, 400); const mem = q.get('m') === '1';
			if (mem && req.method === 'GET') return out(await w.mmGet(uid)); if (mem && req.method !== 'POST') return J({ error: 'bad request' }, 400);
			if (req.method === 'POST') {
				const buf = await req.arrayBuffer();
				if (buf.byteLength < 60 || buf.byteLength > CH_ONE) return J({ error: '大小不正确' }, 400);
				if (!/^CMCPCH1 /.test(new TextDecoder().decode(new Uint8Array(buf, 0, 8)))) return J({ error: '不是加密过的' }, 400);
				if (mem) return out(await w.mmPut(uid, int('v', 0), buf));
				return out(await w.chPut(uid, Math.max(1, Math.min(20, int('n', 1))), buf));
			}
			if (req.method === 'GET') return out(await w.chGet(uid, { after: int('after', 0), before: int('before', null), max: Math.max(1, Math.min(60, int('max', 20))) }));
			if (req.method === 'DELETE') { const ss = q.get('s'); if (ss != null && !/^\d{1,12}(,\d{1,12}){0,199}$/.test(ss)) return J({ error: 'bad request' }, 400); return out(await w.chClr(uid, q.get('keep') === '1', ss != null ? new Set(ss.split(',').map(Number)) : null)); }
			return J({ error: 'bad request' }, 400);
		}
		// 云端备份（只有路由器拿着 RKEY 能用；面板经路由器转发）
		if (p[1] === 'bk' && p.length >= 3) {
			if (!safeEq(p[2], T.rkey)) return J({ error: 'bad key' }, 403);
			const id = p[3];
			if (!id && req.method === 'POST') {
				const buf = await req.arrayBuffer();
				if (buf.byteLength < 100 || buf.byteLength > BK_LIMIT) return J({ error: '备份大小不正确（' + buf.byteLength + ' 字节）' }, 400);
				const q = u.searchParams;
				// enc=1：路由器上已经加密过（新版面板），云端只存密文；回复里带 enc 让路由器知道这边认得这个标记，可以清掉以前没加密的旧备份
				const enc = q.get('enc') === '1';
				const r = await w.bkPut({ name: String(q.get('name') || 'router').slice(0, 60), kind: q.get('kind') === 'auto' ? 'auto' : 'manual', files: +q.get('files') || 0, enc }, buf);
				return J({ ok: true, ...r, enc });
			}
			if (!id && req.method === 'GET') return J({ ok: true, list: await w.bkList(), max: BK_MAX });
			if (id && req.method === 'GET') {
				const r = await w.bkGet(id);
				if (!r) return J({ error: '备份不存在' }, 404);
				return new Response(r.buf, { headers: { 'content-type': r.meta.enc ? 'application/octet-stream' : 'application/gzip', 'content-disposition': 'attachment; filename="' + encodeURIComponent(r.meta.name) + (r.meta.enc ? '.enc' : '.tar.gz') + '"', 'cache-control': 'no-store' } });
			}
			if (id && req.method === 'DELETE') return J({ ok: await w.bkDel(id) });
			if (id && req.method === 'PUT' && u.searchParams.get('enc') === '1') {
				const buf = await req.arrayBuffer();
				if (buf.byteLength < 100 || buf.byteLength > BK_LIMIT) return J({ error: '备份大小不正确（' + buf.byteLength + ' 字节）' }, 400);
				// 只收路由器加密过的格式（第一行 CMCPBK1 / CMCPBK2）
				const head = new TextDecoder().decode(new Uint8Array(buf, 0, 8));
				if (!/^CMCPBK[12] $/.test(head)) return J({ error: '不是加密过的备份' }, 400);
				const r = await w.bkReenc(id, buf);
				return J(r, r.ok ? 200 : 400);
			}
			return J({ error: 'bad request' }, 400);
		}
		if (p[1] === 'push' && p[2] === 'key' && req.method === 'GET') return J({ key: env.VAPID_PUB || null });
		// 手机收到推送后回报（不需要密钥：只认云端刚发出去的随机编号）
		if (p[1] === 'push' && p[2] === 'ack' && req.method === 'POST') {
			let b = {};
			try { b = await req.json(); } catch (e) {}
			if (!b.id || typeof b.id !== 'string' || b.id.length > 16) return J({ error: 'bad id' }, 400);
			const r = await w.subs('ack', b);
			return J({ ok: !!r });
		}
		if (p[1] === 'push' && req.method === 'POST') {
			let b = {};
			try { b = await req.json(); } catch (e) {}
			if (!safeEq(b.token, T.pkey)) return J({ error: 'bad token' }, 403);
			// 6.0 第 16 项：开通知时带上账号编号和路由器的签名（sha256(推送密钥 + ':push:' + 账号)），核对不上就不记账号
			if (b.uid != null) {
				if (!(await uidSig(T.rkey, b.uid, b.sig))) b.uid = null;
			}
			if (b.op === 'test') {
				const sent = await w.push({ title: '测试通知 🔔', body: '路由器异常时会推送到这台手机', tag: 'test', lvl: 'info', force: true , nolog: true });
				return J({ ok: true, sent, subs: await w.subs('list', b), wx: await w.wxInfo(), bot: await w.botInfo() });
			}
			// 微信推送：设置 / 删除 PushPlus 的 token，设置后马上发一条测试
			if (b.op === 'wx') {
				const t = String(b.wx || '').trim();
				if (t && !/^[A-Za-z0-9]{16,64}$/.test(t)) return J({ error: 'token 格式不正确 应为 32 位左右的字母和数字' }, 400);
				if (!t) return J({ ok: true, wx: await w.wxSet(''), subs: await w.subs('list', b) });
				const r = await sendWx(t, { title: '微信推送已开启 🔔', body: '路由器断电、断网、异常和恢复时推送到这里', t: Date.now() }).catch((e) => ({ ok: false, err: '无法连接 PushPlus ' + e.message }));
				if (!r.ok) return J({ error: '微信发送失败 ' + r.err }, 400);
				await w.wxSet(t);
				return J({ ok: true, wx: await w.wxInfo(), subs: await w.subs('list', b) });
			}
			// 群机器人：开启时先发一条，发得出去才存；没填就是关掉；test 只发到群里，不打扰手机和微信
			if (b.op === 'bot') {
				if (b.test) return J({ ok: true, bot: await w.botTest() });
				if (!b.bot) return J({ ok: true, bot: await w.botSet(null) });
				const n = botParse(b.bot), sec = String(b.sec || '').trim();
				if (!n) return J({ error: '网址不正确 请输入钉钉、企业微信或飞书群机器人的 Webhook 地址' }, 400);
				if (sec && n.k !== 'wecom') { if (!/^[\x21-\x7e]{6,128}$/.test(sec)) return J({ error: '加签密钥错误 请重新复制' }, 400); n.sec = sec; }
				const r = await sendBot(n, { title: '群机器人已开启 🔔', body: '路由器断电、断网、异常和恢复时发送到这个群' });
				if (!r.ok) return J({ error: '发送失败 ' + r.err }, 400);
				return J({ ok: true, bot: await w.botSet(n) });
			}
			return J({ ok: true, subs: await w.subs(b.op || 'list', b), wx: await w.wxInfo(), bot: await w.botInfo() });
		}
		// 7.1.1 离线操作：手机存、取消（凭推送密钥 + 路由器签过名的账号）；路由器来拿、做完删（凭 RKEY）。内容是手机封好的，这里只看格式和大小
		if (p[1] === 'off' && p.length === 2 && req.method === 'POST') {
			if (!T.sub) return J({ error: 'not found' }, 404);
			if (+(req.headers.get('content-length') || 0) > 8192) return J({ error: '内容过大' }, 413);
			const bt = await req.text(); if (bt.length > 8192) return J({ error: '内容过大' }, 413); // 没写长度的也要看
			let b = {}; try { b = JSON.parse(bt); } catch (e) {} b = b && typeof b === 'object' ? b : {};
			if (!safeEq(b.token, T.pkey)) return J({ error: 'bad token' }, 403); if (!(await uidSig(T.rkey, b.uid, b.sig))) return J({ error: 'bad uid' }, 403);
			if (b.op === 'now') return J({ ok: true, now: Date.now() });
			const S16 = /^[a-z0-9]{16}$/; if (!S16.test(String(b.id || '')) || !/^[a-z0-9]{32}$/.test(String(b.cut || ''))) return J({ error: 'bad id' }, 400);
			const c = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('off-cut|' + b.id + '|' + b.cut)))].map((x) => x.toString(16).padStart(2, '0')).join('');
			if (b.op === 'cut') { const r = await w.ofCut(b.uid, b.id, c); return J(r, r.st); }
			if (b.op !== 'put') return J({ error: 'bad request' }, 400);
			if (!/^[a-z0-9]{8}$/.test(String(b.dev || '')) || typeof b.d !== 'string' || b.d.length > 3000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(b.d)) return J({ error: 'bad request' }, 400);
			let raw = ''; try { raw = atob(b.d); } catch (e) {} if (raw.length < 110 || !/^CMCPCH1 [0-9a-f]{24} [0-9a-f]{64}\n/.test(raw)) return J({ error: '不是加密过的' }, 400);
			const r = await w.ofPut({ id: b.id, uid: b.uid, dev: b.dev, d: b.d, c }); return J(r, r.st);
		}
		if (p[1] === 'off' && p.length === 3) {
			if (!T.sub) return J({ error: 'not found' }, 404); if (!safeEq(p[2], T.rkey)) return J({ error: 'bad key' }, 403);
			if (req.method === 'GET') return J(await w.ofGet());
			if (req.method === 'DELETE') { const l = (u.searchParams.get('id') || '').split(',').filter((x) => /^[a-z0-9]{16}$/.test(x)).slice(0, 80); return J(await w.ofDel(l)); }
			return J({ error: 'bad request' }, 400);
		}
		if (p[1] === 's' && req.method === 'POST') {
			let b = {};
			try { b = await req.json(); } catch (e) {}
			if (!safeEq(b.token, T.pkey)) return J({ error: 'bad token' }, 403);
			if (b.clear) await w.clear();
			return J(await w.status());
		}
		return J({ error: 'not found' }, 404);
	}
}
