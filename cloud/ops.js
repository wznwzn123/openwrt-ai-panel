// 4.0：统计（访问次数、访客 IP、国家/地区）、登录记录、出错记录、邮件记录、实时对话（用户 ↔ 开发者）
// 这些方法挂到托管服务的 Hub（Durable Object）上；数据都在自己的 Cloudflare 存储里，不交给任何第三方
import { rnd, safeEq, SUB_RE, placeOf, uaLabel, maskEmail } from './hub.js';
import { fileStartFor, signFiles, ipGroup } from './files.js';

const DAY = 86400e3;
// 按北京时间算「哪一天」（管理页按天看统计）
export const dayKey = (t) => new Date(t + 8 * 3600e3).toISOString().slice(0, 10);
const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n);
const IP_MAX = 3000; // 一天最多记多少个不同的访客 IP（超过的只计数）
// 对话编号：d+路由器（主账号的）、d+路由器.账号（家人各自的，第二轮安全审查后）、a+匿名身份（自建版）
export const TID_RE = /^(d[a-z2-9]{8}(\.[a-z2-9]{12})?|a[a-z2-9]{12})$/;
const CHAT_KEEP = 500, CHAT_THREADS = 1000, CHAT_IMG = 1024 * 1024, CHUNK = 96 * 1024, CHAT_RECALL = 120e3; // 撤回：发出 2 分钟内（用户 11/30 21:07）
const BOT_RE = /bot|spider|crawl|slurp|curl|wget|python|go-http|headless|monitor|preview|facebookexternalhit|bytespider/i;
export const isBot = (ua) => !ua || BOT_RE.test(ua);
const pad = (n) => String(n).padStart(8, '0');

// 12/07 优化（用户弹窗定）：不用登录的入口被刷时推送管理员。这一小时的次数超过前 24 小时平均每小时的 10 倍（最少 30 次）就推一次，一小时最多推一次
export const SPIKE = { report: ['官网报告和安装失败上报', 'feedback'], compat: ['兼容上报', 'compat'], cerr: ['面板报错', 'errors'], anon: ['自建版匿名对话', 'chat'], hotrep: ['补丁结果上报', 'hot'], notices: ['公告统计', 'ann'] };
const SPIKE_MIN = 30;

const M = {
	async spike(name, now = Date.now()) {
		if (!SPIKE[name]) return false;
		const k = 'sp:' + name, h = Math.floor(now / 3600e3), s = (await this.ctx.storage.get(k)) || { h, n: 0, hist: [] };
		if (s.h !== h) { const gap = h - s.h; if (gap > 24) s.hist = []; else if (gap > 0) { s.hist.push(s.n); for (let i = 1; i < gap; i++) s.hist.push(0); } s.hist = s.hist.slice(-24); s.h = h; s.n = 0; } // 隔了一天以上：前面的不算
		s.n++;
		const avg = s.hist.length ? s.hist.reduce((a, b) => a + b, 0) / s.hist.length : 0, lim = Math.max(SPIKE_MIN, Math.ceil(avg * 10));
		let told = false;
		if (s.n > lim && s.told !== h) { s.told = h; told = true; }
		await this.ctx.storage.put(k, s);
		if (told) {
			const [label, page] = SPIKE[name], body = `这一小时已经 ${s.n} 次，前 24 小时平均每小时 ${Math.round(avg * 10) / 10} 次`;
			try { await this.admPush({ title: '⚠ ' + label + '被刷', body, tag: 'spike-' + name, url: '/admin/#/' + page }); } catch (e) {}
			try { await this.alog('spike', name, label + '被刷：' + body, 'system'); } catch (e) {}
		}
		return told;
	},
	/* ---------- 统计：按天计数 ---------- */
	// n：计数名（pv 访问、login_ok、login_fail、reg、reset、adm_ok、adm_fail、fb、report、install_fail、chat_in、chat_out、err、mail_ok、mail_fail、dev_reg）
	async track(n, x = {}) {
		const k = 'st:' + dayKey(Date.now());
		const s = (await this.ctx.storage.get(k)) || { n: {}, pv: {}, ip: {}, ipn: 0, cc: {} };
		s.n[n] = (s.n[n] || 0) + 1;
		if (n === 'pv') {
			const pg = clip(x.page, 20) || '?';
			s.pv[pg] = (s.pv[pg] || 0) + 1;
			if (x.bot) s.n.bot = (s.n.bot || 0) + 1;
			const ip = clip(x.ip, 45);
			if (ip && !x.bot) {
				if (s.ip[ip]) s.ip[ip]++;
				else if (s.ipn < IP_MAX) { s.ip[ip] = 1; s.ipn++; }
				else s.n.uv_over = (s.n.uv_over || 0) + 1;
			}
			const cc = clip(x.cc, 2).toUpperCase();
			if (cc && !x.bot) s.cc[cc] = (s.cc[cc] || 0) + 1;
		}
		await this.ctx.storage.put(k, s);
	},
	async statDays(days) {
		days = Math.max(1, Math.min(120, Math.round(+days || 30)));
		const now = Date.now(), keys = [];
		for (let i = days - 1; i >= 0; i--) keys.push('st:' + dayKey(now - i * DAY));
		const got = await this.ctx.storage.get(keys);
		return keys.map((k) => { const s = got.get(k) || { n: {}, pv: {}, ip: {}, ipn: 0, cc: {} }; return { d: k.slice(3), n: s.n, pv: s.pv, uv: s.ipn || 0, cc: s.cc }; });
	},
	async statVisitors(day) {
		if (!/^\d{4}-\d\d-\d\d$/.test(day || '')) day = dayKey(Date.now());
		const s = (await this.ctx.storage.get('st:' + day)) || { ip: {} };
		return Object.entries(s.ip || {}).sort((a, b) => b[1] - a[1]).slice(0, 500).map(([ip, n]) => ({ ip, n }));
	},
	// 汇总给管理后台的概览页
	async overview() {
		const now = Date.now(), devs = await this.devices(), users = await this.ctx.storage.list({ prefix: 'u:' });
		const live = devs.filter((d) => !d.off && d.state === 'ok');
		const fb = (await this.feedbacks()) || [];
		const th = (await this.ctx.storage.get('cth')) || [];
		const ll = (await this.ctx.storage.get('ll')) || [];
		const days = await this.statDays(30);
		return {
			now,
			devices: { total: live.length, online1h: live.filter((d) => d.seen && now - d.seen < 3600e3).length, online24h: live.filter((d) => d.seen && now - d.seen < DAY).length, off: devs.filter((d) => d.off).length, new7: live.filter((d) => d.created && now - d.created < 7 * DAY).length, expiring: live.filter((d) => d.exp && d.exp > now && d.exp - now < 7 * DAY).length },
			users: { total: users.size, new7: [...users.values()].filter((u) => u && u.created && now - u.created < 7 * DAY).length },
			fb: { open: fb.filter((x) => !x.done && !x.nofix).length, total: fb.length, week: fb.filter((x) => now - x.at < 7 * DAY).length },
			chat: { threads: th.length, unread: th.reduce((a, t) => a + (t.ua || 0), 0), waiting: th.filter((t) => t.ua > 0).length },
			logins: { ok24: ll.filter((x) => x.ok && now - x.t < DAY).length, fail24: ll.filter((x) => !x.ok && now - x.t < DAY).length, ips24: new Set(ll.filter((x) => now - x.t < DAY).map((x) => x.ip)).size },
			days,
		};
	},
	async opsGc(now) {
		now = now || Date.now();
		const all = await this.ctx.storage.list({ prefix: 'st:' }), del = [];
		for (const [k, s] of all) {
			const age = now - Date.parse(k.slice(3) + 'T00:00:00+08:00');
			if (age > 180 * DAY) del.push(k);
			else if (age > 31 * DAY && s && s.ip && Object.keys(s.ip).length) { s.ip = {}; s.ipStripped = 1; await this.ctx.storage.put(k, s); } // 访客 IP 只留 30 天，计数留着
		}
		for (let i = 0; i < del.length; i += 128) await this.ctx.storage.delete(del.slice(i, i + 128));
		const ll = (await this.ctx.storage.get('ll')) || [];
		const keep = ll.filter((x) => now - x.t < 90 * DAY); // 登录记录留 90 天
		if (keep.length !== ll.length) await this.ctx.storage.put('ll', keep);
		return del.length;
	},
	/* ---------- 登录记录（账号登录、注册、找回密码、管理后台） ---------- */
	async loginLog(e) {
		const l = (await this.ctx.storage.get('ll')) || [];
		l.unshift({ t: Date.now(), k: e.k, who: clip(e.who, 120), ok: !!e.ok, why: clip(e.why, 80), ip: clip(e.ip, 45), place: clip(e.place, 60), ua: clip(e.ua, 60) });
		await this.ctx.storage.put('ll', l.slice(0, 3000));
		const n = e.k === 'admin' ? (e.ok ? 'adm_ok' : 'adm_fail') : e.k === 'reg' ? 'reg' : e.k === 'reset' ? 'reset' : e.ok ? 'login_ok' : 'login_fail';
		await this.track(n);
	},
	async loginList() { return (await this.ctx.storage.get('ll')) || []; },
	// 管理后台：同一个 IP 15 分钟内密钥错 10 次就先锁住（防猜密钥）
	async admBlocked(ip) { const a = ((await this.ctx.storage.get('r:af:' + ip)) || []).filter((t) => t > Date.now() - 900e3); return a.length >= 10; },
	async admFail(ip, ua, place, path, why) { await this.hit('af:' + ip, 1000, 900e3); await this.loginLog({ k: 'admin', who: '管理后台', ok: false, why: (why || '密钥不对') + ' · ' + clip(path, 40), ip, ua, place }); },
	/* ---------- 出错记录、邮件记录 ---------- */
	/* ---------- 第 66 项：人机验证和受攻击模式 ---------- */
	// 返回 true：这次要人机验证；'slow'：受攻击模式但没配置人机验证，这个来源 10 分钟内试太多次了；false：照常
	async capNeed(kind, ip, cap) {
		const atk = await this.atkGet();
		if (atk.on) return cap ? true : (await this.hit('ax:' + kind + ':' + ip, 3, 600e3)) ? false : 'slow';
		if (!cap) return false;
		const T = { login: [5, 900e3], code: [3, 3600e3], reg: [3, 3600e3], reset: [3, 3600e3], report: [2, 86400e3] }[kind] || [5, 900e3];
		return !(await this.hit('cx:' + kind + ':' + ip, T[0], T[1]));
	},
	// 受攻击模式：后台一键开；最长 24 小时自动关（忘了关也不会一直打扰用户）
	async atkGet() { const a = (await this.ctx.storage.get('atk')) || {}; return a.on && a.until > Date.now() ? a : { on: false }; },
	async atkSet(on, hours) {
		const h = Math.max(1, Math.min(24, +hours || 24));
		const a = on ? { on: true, at: Date.now(), until: Date.now() + h * 3600e3 } : { on: false, off: Date.now() };
		await this.ctx.storage.put('atk', a);
		await this.alog(on ? 'atk_on' : 'atk_off', '', on ? '开启受攻击模式（' + h + ' 小时后自动关）' : '关闭受攻击模式', 'admin');
		return this.atkGet();
	},
	// 第 8 项：浏览器报上来的「内容安全策略拦了什么」；全站每小时最多记 30 条（防止被刷）
	async cspLog(page, dir, blocked) {
		if (!(await this.hit('csp:all', 30, 3600e3))) return;
		let pg = ''; try { pg = new URL(page).pathname; } catch (e) {}
		await this.errLog('CSP ' + clip(pg, 60), '浏览器拦下了：' + clip(dir, 60) + ' ← ' + clip(String(blocked).replace(/\?.*$/, ''), 160));
	},
	// cli：面板、后台浏览器里报上来的错（/api/cerr 不用登录）。12/07 全面检查 M3：这种最多占 100 条，刷再多也挤不掉官网程序自己的出错记录
	async errLog(path, msg, cli) {
		const l = (await this.ctx.storage.get('el')) || [];
		l.unshift({ t: Date.now(), path: clip(path, 120), msg: clip(msg, 500), ...(cli ? { c: 1 } : {}) });
		let nc = 0;
		await this.ctx.storage.put('el', l.filter((x) => !x.c || ++nc <= 100).slice(0, 300));
		await this.track('err');
	},
	// 管理后台读出错记录、邮件记录（路由代码拿到的是 Durable Object 的远程句柄，只能调方法，不能直接读存储）
	async errList() { return (await this.ctx.storage.get('el')) || []; },
	async mailList() { return (await this.ctx.storage.get('ml')) || []; },
	async mailLog(to, subject, ok, err) {
		const l = (await this.ctx.storage.get('ml')) || [];
		l.unshift({ t: Date.now(), to: clip(to, 120), subject: clip(subject, 120), ok: !!ok, err: clip(err, 200) });
		await this.ctx.storage.put('ml', l.slice(0, 300));
		await this.track(ok ? 'mail_ok' : 'mail_fail');
	},
	/* ---------- 实时对话：用户在面板里「实时联系开发者」，开发者在管理后台回复 ---------- */
	// 自建版没有托管身份：第一次用时给这台路由器一个匿名身份（只存钥匙的哈希）
	async chatAnon({ ip, name, model }) {
		try { await this.spike('anon'); } catch (e) {}
		// IPv6 按 /64 网段算同一个网络（一户人家的地址可以随便换）
		if (!(await this.hit('can:' + ipGroup(ip), 5, DAY))) return { st: 429, error: '今天建的对话太多了，明天再试' };
		const cid = rnd(12), ckey = rnd(32);
		await this.ctx.storage.put('ca:' + cid, { kh: await sha(ckey), at: Date.now(), name: clip(name, 40), model: clip(model, 60) });
		return { st: 200, ok: true, cid, ckey };
	},
	// 认出是谁：托管版凭 sub + rkey；自建版凭 cid + ckey
	async chatWho(b) {
		if (b.sub) {
			if (!SUB_RE.test(b.sub) || !(await this.devOk(b.sub, b.rkey))) return null;
			const d = await this.ctx.storage.get('d:' + b.sub);
			// 安全加固（第二轮）：同一台路由器的家人各说各的。路由器转发时带上是哪个账号（新面板才带）：主账号用原来那个对话（以前的记录都在这里），
			// 其他账号各自一个对话，互相看不到；老路由器不带，照旧用原来那个
			const uid = /^[a-z2-9]{12}$/.test(String(b.uid || '')) ? String(b.uid) : '', own = d ? this.famOf(d).owner : '';
			if (uid && uid !== own) {
				const u = await this.ctx.storage.get('u:' + uid), mn = u ? u.name || maskEmail(u.email).split('@')[0] : '家人';
				return { tid: 'd' + b.sub + '.' + uid, uid, mname: mn, kind: 'hosted', off: !!(d && d.off && d.offWhy !== 'exp'), sub: b.sub, name: ((d && d.name) || b.sub) + '（' + mn + '）', model: (d && d.model) || '' };
			}
			return { tid: 'd' + b.sub, kind: 'hosted', off: !!(d && d.off && d.offWhy !== 'exp'), sub: b.sub, name: (d && d.name) || b.sub, model: (d && d.model) || '' }; }
		if (b.cid) { if (!/^[a-z2-9]{12}$/.test(b.cid)) return null; const a = await this.ctx.storage.get('ca:' + b.cid); if (!a || !safeEq(await sha(String(b.ckey || '')), a.kh)) return null; return { tid: 'a' + b.cid, kind: 'self', name: a.name || '自建版路由器', model: a.model || '' }; }
		return null;
	},
	async chatThreads() { return (await this.ctx.storage.get('cth')) || []; },
	async chatThread(tid) { return (await this.chatThreads()).find((t) => t.tid === tid) || null; },
	async chatMsgs(tid, after, limit) {
		after = Math.max(0, Math.floor(+after || 0)); limit = Math.max(1, Math.min(200, +limit || 100));
		const m = await this.ctx.storage.list({ prefix: 'cm:' + tid + ':', start: 'cm:' + tid + ':' + pad(after + 1), reverse: !after, limit });
		const l = [...m.values()];
		return after ? l : l.reverse();
	},
	// 发一条：from 'u' 用户 / 'a' 开发者
	chatSend(who, from, text, img, extra) { return this.lock(() => this._chatSend(who, from, text, img, extra)); },
	async _chatSend(who, from, text, img, extra = {}) {
		// from：u = 用户，a = 开发者，b = 自动回复（显示成开发者那边，但不算开发者已经回复：后台的「没看」「等回复」不变）
		const bot = from === 'b';
		if (bot) from = 'a';
		text = clip(text, 2000);
		let im = null;
		if (img) {
			const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(img));
			if (!m) return { st: 400, error: '图片格式不对（只支持 JPG、PNG、WebP）' };
			let u8; try { u8 = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0)); } catch (e) { return { st: 400, error: '图片读不出来' }; }
			if (!u8.length || u8.length > CHAT_IMG) return { st: 400, error: '图片太大了（最大 1MB）' };
			im = { type: m[1], size: u8.length, u8 };
		}
		const files = Array.isArray(extra.files) ? extra.files : [];
		if (!text && !im && !files.length) return { st: 400, error: '写点什么再发吧' };
		const l = await this.chatThreads(), now = Date.now();
		let t = l.find((x) => x.tid === who.tid);
		if (t && t.blocked && from === 'u') return { st: 403, error: '暂时不能发消息了。有问题可以在官网报告问题' };
		if (!t) { if (from === 'a') return { st: 404, error: '没有这个对话' }; t = { tid: who.tid, kind: who.kind, sub: who.sub || '', ...(who.uid ? { uid: who.uid, mname: who.mname || '' } : {}), at: now, seq: 0, ua: 0, uu: 0, n: 0 }; l.unshift(t); }
		if (from === 'u') { t.name = who.name; t.model = who.model; for (const [k, v] of Object.entries(extra)) if (v && k !== 'files') t[k] = v; }
		const seq = ++t.seq, msg = { s: seq, f: from, t: now, x: text };
		if (bot) msg.auto = 1;
		if (files.length) msg.files = files;
		if (im) {
			const n = Math.ceil(im.u8.length / CHUNK), put = {};
			for (let k = 0; k < n; k++) put['cmi:' + who.tid + ':' + pad(seq) + ':' + k] = im.u8.slice(k * CHUNK, (k + 1) * CHUNK);
			await this.ctx.storage.put(put);
			msg.img = { type: im.type, size: im.size, n };
		}
		await this.ctx.storage.put('cm:' + who.tid + ':' + pad(seq), msg);
		t.n = (t.n || 0) + 1;
		if (!bot) { t.last = now; t.lastFrom = from; t.preview = text ? text.slice(0, 80) : files.length ? ('[文件] ' + files[0].name + (files.length > 1 ? ' 等 ' + files.length + ' 个' : '')).slice(0, 80) : '[图片]'; }
		if (from === 'a' && !bot) t.lastAdmin = now;
		if (from === 'u') t.ua = (t.ua || 0) + 1; else { t.uu = (t.uu || 0) + 1; if (!bot) t.ua = 0; }
		l.sort((a, b) => (b.last || 0) - (a.last || 0));
		const drop = l.splice(CHAT_THREADS);
		await this.ctx.storage.put('cth', l);
		for (const x of drop) await this._chatPurge(x.tid);
		// 只留最近 500 条
		if (seq > CHAT_KEEP) await this._chatTrim(who.tid, seq - CHAT_KEEP);
		return { st: 200, ok: true, msg };
	},
	async _chatTrim(tid, upto) {
		const old = await this.ctx.storage.list({ prefix: 'cm:' + tid + ':', end: 'cm:' + tid + ':' + pad(upto + 1), limit: 50 });
		const del = [];
		for (const [k, m] of old) { del.push(k); if (m && m.img) for (let i = 0; i < m.img.n; i++) del.push('cmi:' + tid + ':' + pad(m.s) + ':' + i); }
		for (let i = 0; i < del.length; i += 128) await this.ctx.storage.delete(del.slice(i, i + 128));
	},
	async _chatPurge(tid) {
		for (const pre of ['cm:' + tid + ':', 'cmi:' + tid + ':']) {
			for (;;) { const ks = [...(await this.ctx.storage.list({ prefix: pre, limit: 128 })).keys()]; if (!ks.length) break; await this.ctx.storage.delete(ks); }
		}
	},
	chatDel(tid) { return this.lock(async () => { const l = await this.chatThreads(); if (!l.some((x) => x.tid === tid)) return false; await this.ctx.storage.put('cth', l.filter((x) => x.tid !== tid)); await this._chatPurge(tid); return true; }); },
	chatSet(tid, k, v) { return this.lock(async () => { const l = await this.chatThreads(), t = l.find((x) => x.tid === tid); if (!t) return false; t[k] = v; await this.ctx.storage.put('cth', l); return true; }); },
	async chatImg(tid, seq) {
		const m = await this.ctx.storage.get('cm:' + tid + ':' + pad(seq));
		if (!m || !m.img) return null;
		const ks = []; for (let i = 0; i < m.img.n; i++) ks.push('cmi:' + tid + ':' + pad(seq) + ':' + i);
		const got = await this.ctx.storage.get(ks), parts = ks.map((k) => got.get(k)).filter(Boolean);
		if (parts.length !== m.img.n) return null;
		const buf = new Uint8Array(parts.reduce((a, p) => a + p.length, 0)); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
		return { type: m.img.type, buf };
	},
	// 撤回（6.1，用户 11/30 21:07，弹窗选「双方 2 分钟内」）：只能撤回自己发的、发出 2 分钟内；撤回后只留「撤回了一条消息」，图片、文件一起删。
	// 别人已经拉到的旧消息靠对话里的 rc（最近撤回的 50 个编号）更新：两边每次拉新消息都带上
	chatRecall(tid, from, seq) { return this.lock(() => this._chatRecall(tid, from, seq)); },
	async _chatRecall(tid, from, seq) {
		seq = Math.floor(+seq || 0);
		const k = 'cm:' + tid + ':' + pad(seq), m = seq > 0 ? await this.ctx.storage.get(k) : null;
		if (!m || m.f !== from || m.auto) return { st: 404, error: '没有这条消息' };
		if (m.rc) return { st: 200, ok: true, msg: m };
		if (Date.now() - m.t > CHAT_RECALL) return { st: 400, error: '发出超过 2 分钟，不能撤回了' };
		if (m.img) { const ks = []; for (let i = 0; i < m.img.n; i++) ks.push('cmi:' + tid + ':' + pad(seq) + ':' + i); await this.ctx.storage.delete(ks); }
		if (m.files && m.files.length && this.fileGone) await this.fileGone(m.files.map((f) => f.id));
		const r = { s: m.s, f: m.f, t: m.t, rc: Date.now() };
		await this.ctx.storage.put(k, r);
		const l = await this.chatThreads(), t = l.find((x) => x.tid === tid);
		if (t) {
			t.rc = [...(t.rc || []).filter((x) => x !== seq), seq].slice(-50);
			if (t.seq === seq) t.preview = from === 'u' ? '对方撤回了一条消息' : '你撤回了一条消息';
			// 还没被看过的那条撤回了：未读数跟着减
			if (from === 'u' && seq > (t.adminSeen || 0) && t.ua > 0) t.ua--;
			if (from === 'a' && seq > (t.userSeen || 0) && t.uu > 0) t.uu--;
			await this.ctx.storage.put('cth', l);
		}
		return { st: 200, ok: true, msg: r };
	},
	// 用户那边拿新消息；read：标为看过（开发者的消息不再算未读）
	async chatGet(who, after, read) {
		const t = await this.chatThread(who.tid);
		if (!t) return { st: 200, ok: true, msgs: [], uu: 0, seq: 0 };
		// 已读（6.1：开发者后台也看得到用户读到哪一条）
		if (read && (t.uu || (t.userSeen || 0) < (t.seq || 0))) await this.lock(async () => { const l = await this.chatThreads(), x = l.find((y) => y.tid === who.tid); if (x) { x.uu = 0; x.userSeen = x.seq || 0; await this.ctx.storage.put('cth', l); } });
		return { st: 200, ok: true, msgs: await this.chatMsgs(who.tid, after, 100), uu: read ? 0 : t.uu || 0, seq: t.seq || 0, blocked: !!t.blocked, adminSeen: t.adminSeen || 0, rc: t.rc || [] };
	},
};

async function sha(s) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(s))); return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, '0')).join(''); }

export function installOps(Cls) { for (const [k, f] of Object.entries(M)) Cls.prototype[k] = f; }

// 用户发来的消息里图片换成「有图」标记（图片另外按编号拿）
const pubMsg = (m) => (m.rc ? { s: m.s, f: m.f, t: m.t, x: '', rc: 1 } : { s: m.s, f: m.f, t: m.t, x: m.x || '', img: m.img ? { type: m.img.type, size: m.img.size } : null, ...(m.auto ? { auto: 1 } : {}), ...(m.files ? { files: m.files } : {}) });
// 消息里的文件：加上带签名的下载地址（7 天有效；过期了重新打开对话就会换新的）
const signMsgs = async (env, H, l) => Promise.all(l.map(async (m) => (m.files ? { ...m, files: await signFiles(env, H, m.files) } : m)));

/* ---------- 路由（面板经路由器转发来的对话请求） ---------- */
export async function chatApi(req, env, H, body) {
	const b = await body(), ip = req.headers.get('cf-connecting-ip') || '', s = (v) => String(v == null ? '' : v);
	const op = s(b.op);
	if (op === 'anon') { const { st, ...r } = await H.chatAnon({ ip, name: s(b.name), model: s(b.model) }); return J(r, st); }
	const who = await H.chatWho({ sub: s(b.sub), rkey: s(b.rkey), uid: s(b.uid), cid: s(b.cid), ckey: s(b.ckey) });
	if (!who) return J({ error: '身份不对（路由器的钥匙对不上）', relogin: !!b.cid }, 403);
	// 管理员封禁 / 放进回收站的路由器：还能看对话（开发者可能写了原因），不能再发消息、传文件
	if (who.off && (op === 'send' || op === 'up')) return J({ error: '这台路由器的托管服务已停用，暂时不能发消息' }, 403);
	if (op === 'get') { const { st, ...r } = await H.chatGet(who, b.after, !!b.read); const pf = !(+b.after) && st === 200 ? await H.chatProfiles(who) : {}; return J({ ...r, ...pf, files: !!env.F, msgs: await signMsgs(env, H, (r.msgs || []).map(pubMsg)) }, st); }
	// 5.2 发文件：领上传票（对话 chat、反馈 fb；反馈只有托管版）
	if (op === 'up') { const ctx = s(b.ctx) === 'fb' ? 'fb' : 'chat'; if (ctx === 'fb' && who.kind !== 'hosted') return J({ error: '自建版的反馈还不能带文件，请在对话里发' }, 400); const { st, ...r } = await fileStartFor(env, H, who.tid, ctx, b, ip); return J(r, st); }
	if (op === 'img') { const im = await H.chatImg(who.tid, Math.floor(+b.seq || 0)); if (!im) return J({ error: '图片没有了' }, 404); let bin = ''; for (let i = 0; i < im.buf.length; i += 0x8000) bin += String.fromCharCode(...im.buf.subarray(i, i + 0x8000)); return J({ ok: true, data: 'data:' + im.type + ';base64,' + btoa(bin) }); }
	if (op === 'recall') { const { st, ...r } = await H.chatRecall(who.tid, 'u', b.seq); return J(st === 200 ? { ok: true, msg: pubMsg(r.msg) } : r, st); }
	if (op === 'send') {
		if (!(await H.hit('cs:' + who.tid, 20, 600e3)) || !(await H.hit('csd:' + who.tid, 200, DAY))) return J({ error: '发得太快了，歇一会儿再发' }, 429);
		let files = [];
		if (Array.isArray(b.files) && b.files.length) { const c = await H.fileClaim(b.files, who.tid, 'chat'); if (c.error) return J({ error: c.error }, 400); files = c.files; }
		const { st, ...r } = await H.chatSend(who, 'u', s(b.text), b.img ? s(b.img) : '', { ver: s(b.ver).slice(0, 20), place: placeOf(req.cf), dev: uaLabel(s(b.ua)), files });
		if (st === 200) { await H.track('chat_in'); try { if (H.v5AfterUserMsg) await H.v5AfterUserMsg(who.tid); } catch (e) {} }
		return J(st === 200 ? { ok: true, msg: (await signMsgs(env, H, [pubMsg(r.msg)]))[0] } : r, st);
	}
	return J({ error: 'not found' }, 404);
}

/* ---------- 管理后台用的接口（已经验过管理员密钥） ---------- */
export async function opsAdmin(req, a, H, body, u, env = {}) {
	const m = req.method;
	if (a[0] === 'atk' && m === 'GET') return J({ ok: true, atk: await H.atkGet(), captcha: !!(env.TURNSTILE_SITE && env.TURNSTILE_SECRET) });
	if (a[0] === 'atk' && m === 'POST') { const b = (await body()) || {}; return J({ ok: true, atk: await H.atkSet(!!b.on, b.hours), captcha: !!(env.TURNSTILE_SITE && env.TURNSTILE_SECRET) }); }
	// 第 46 项：托管名额上限（后台能调）、排队的人
	if (a[0] === 'max' && m === 'POST') { const b = (await body()) || {}; const r = await H.setMax(b.max); const { st, ...rest } = r; return J(rest, st); }
	if (a[0] === 'wait' && m === 'GET') return J({ ok: true, list: (await H.waitList()).map((x) => ({ email: x.email, at: x.at, sent: x.sent || 0 })) });
	if (a[0] === 'health' && m === 'GET') return J({ ok: true, ...(await H.stats()), mail: !!env.RESEND_API_KEY, files: !!env.F }); // 第 7 项：原来 /api/ping 里的名额等
	if (a[0] === 'overview' && m === 'GET') return J({ ok: true, ...(await H.overview()) });
	if (a[0] === 'stats' && m === 'GET') return J({ ok: true, days: await H.statDays(u.searchParams.get('days')) });
	if (a[0] === 'visitors' && m === 'GET') return J({ ok: true, list: await H.statVisitors(u.searchParams.get('day')) });
	if (a[0] === 'logins' && m === 'GET') return J({ ok: true, list: await H.loginList() });
	if (a[0] === 'errors' && m === 'GET') return J({ ok: true, list: await H.errList() });
	if (a[0] === 'mails' && m === 'GET') return J({ ok: true, list: await H.mailList(), quota: await H.mailQuota() });
	if (a[0] === 'badge' && m === 'GET') { const th = await H.chatThreads(), fb = await H.feedbacks(); return J({ ok: true, chat: th.reduce((x, t) => x + (t.ua || 0), 0), chatWaiting: th.filter((t) => t.ua > 0).length, fb: fb.filter((x) => !x.done && !x.nofix).length, hot: await H.hotPausedN(), last: th[0] ? th[0].last : 0 }); }
	if (a[0] === 'chat') {
		if (!a[1] && m === 'GET') return J({ ok: true, list: await H.chatThreads() });
		const tid = a[1] || '';
		if (!TID_RE.test(tid)) return J({ error: 'not found' }, 404);
		if (!a[2] && m === 'GET') {
			const t = await H.chatThread(tid); if (!t) return J({ error: '没有这个对话' }, 404);
			if (u.searchParams.get('read') === '1' && t.ua) { await H.chatSet(tid, 'ua', 0); await H.chatSet(tid, 'adminSeen', t.seq); }
			return J({ ok: true, thread: t, files: !!env.F, msgs: await signMsgs(env, H, (await H.chatMsgs(tid, u.searchParams.get('after'), 200)).map(pubMsg)) });
		}
		if (!a[2] && m === 'POST') {
			const b = await body(), t = await H.chatThread(tid);
			if (!t) return J({ error: '没有这个对话' }, 404);
			let files = [];
			if (Array.isArray(b.files) && b.files.length) { const c = await H.fileClaim(b.files, 'admin', 'chat'); if (c.error) return J({ error: c.error }, 400); files = c.files; }
			const { st, ...r } = await H.chatSend({ tid, kind: t.kind, sub: t.sub, name: t.name, model: t.model }, 'a', String(b.text || ''), b.img ? String(b.img) : '', { files });
			if (st !== 200) return J(r, st);
			await H.chatSet(tid, 'adminSeen', r.msg.s);
			await H.track('chat_out');
			// 托管版：推送到这台路由器绑定的手机（自建版由路由器自己每 30 分钟来看一次，有新回复再推送）
			// 推送会到这台路由器的每一部手机：家人的对话、或者这台路由器有好几个人用时，不带回复内容（只说回复了谁），内容打开面板才看得到
			if (t.kind === 'hosted' && t.sub) {
				const dd = await H.devData(t.sub), many = !!t.uid || ((dd && dd.users) || []).length > 1;
				const body = many ? '打开面板「联系开发者」查看' : r.msg.x ? r.msg.x.slice(0, 120) : files.length ? '[文件] ' + files[0].name : '[图片]';
				try { await H.watch(t.sub).push({ title: t.uid ? '💬 开发者回复了' + (t.mname || '家人') : '💬 开发者回复了你', body, tag: 'chat', lvl: 'info', url: './?p=chat', force: true, nolog: true }); } catch (e) {}
			}
			return J({ ok: true, msg: (await signMsgs(env, H, [pubMsg(r.msg)]))[0] });
		}
		if (a[2] === 'img' && /^\d{1,8}$/.test(a[3] || '') && m === 'GET') { const im = await H.chatImg(tid, +a[3]); return im ? new Response(im.buf, { headers: { 'content-type': im.type, 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff' } }) : J({ error: '图片没有了' }, 404); }
		if (a[2] === 'recall' && /^\d{1,8}$/.test(a[3] || '') && m === 'POST') { const { st, ...r } = await H.chatRecall(tid, 'a', +a[3]); if (st === 200) await H.alog('chat_recall', tid, '第 ' + a[3] + ' 条'); return J(st === 200 ? { ok: true, msg: pubMsg(r.msg) } : r, st); }
		if ((a[2] === 'block' || a[2] === 'unblock') && m === 'POST') { const ok = await H.chatSet(tid, 'blocked', a[2] === 'block'); if (ok) await H.alog(a[2] === 'block' ? 'chat_block' : 'chat_unblock', tid, ''); return J({ ok }, ok ? 200 : 404); }
		if (!a[2] && m === 'DELETE') { const ok = await H.chatDel(tid); if (ok) await H.alog('chat_del', tid, ''); return J({ ok }, ok ? 200 : 404); }
	}
	return null;
}
