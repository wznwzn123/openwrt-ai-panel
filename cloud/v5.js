// 5.0 新加的托管服务功能（装在 Hub 上，跟 ops.js 一样）：
//   · 数据备份：每天自动快照到另一个独立存储（留 7 天），可以在后台导出全部数据、恢复到某一天
//   · 前端报错上报：面板（经路由器转发）和管理后台的脚本出错，记进「出错记录」
//   · 实时对话：开发者不在线时自动回复一句；对话可以标为已解决；不在线时新消息发邮件、推送到开发者手机
//   · 公告：定时发布；多少台路由器收到了、多少人点开看了
//   · 管理后台：新 IP 登录发邮件提醒；可选两步验证（手机验证码 App，TOTP）
import { sendPush } from './worker.js';

const DAY = 86400e3;
const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const RID_RE = /^[a-f0-9]{16}$/;
const ANN_RE = /^[a-z2-9]{10}$/;
export const ADMIN_ONLINE_MS = 3 * 60e3; // 后台开着时每 15 秒问一次，3 分钟没动静就当不在线
const BAK_KEEP = 7;
const CHUNK = 100 * 1024;

/* ---------- 小工具：base64、gzip、TOTP ---------- */
export const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function gzip(text) { const cs = new CompressionStream('gzip'); const w = cs.writable.getWriter(); w.write(new TextEncoder().encode(text)); w.close(); return new Uint8Array(await new Response(cs.readable).arrayBuffer()); }
async function gunzip(u8) { const ds = new DecompressionStream('gzip'); const w = ds.writable.getWriter(); w.write(u8); w.close(); return new TextDecoder().decode(await new Response(ds.readable).arrayBuffer()); }
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function b32enc(u8) { let bits = 0, v = 0, out = ''; for (const x of u8) { v = (v << 8) | x; bits += 8; while (bits >= 5) { out += B32[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) out += B32[(v << (5 - bits)) & 31]; return out; }
export function b32dec(s) { s = String(s).toUpperCase().replace(/[^A-Z2-7]/g, ''); let bits = 0, v = 0; const out = []; for (const c of s) { v = (v << 5) | B32.indexOf(c); bits += 5; if (bits >= 8) { out.push((v >>> (bits - 8)) & 255); bits -= 8; } } return new Uint8Array(out); }
export async function totp(secret, t = Date.now(), step = 0) {
	const key = await crypto.subtle.importKey('raw', b32dec(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
	const c = Math.floor(t / 30e3) + step, buf = new ArrayBuffer(8), dv = new DataView(buf);
	dv.setUint32(0, Math.floor(c / 2 ** 32)); dv.setUint32(4, c >>> 0);
	const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf)), o = h[19] & 15;
	const n = (((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3]) % 1e6;
	return String(n).padStart(6, '0');
}
async function totpOk(secret, code) { code = String(code || '').replace(/\D/g, ''); if (code.length !== 6) return false; for (const s of [-1, 0, 1]) if ((await totp(secret, Date.now(), s)) === code) return true; return false; }
// 管理后台两步验证的通行证：不勾「记住」12 小时；勾了 30 天、每次用往后续（12/03 用户定）
const SESS_SHORT = 12 * 3600e3, SESS_LONG = 30 * 864e5;
const sessExp = (v) => (typeof v === 'number' ? v : (v && v.e) || 0);
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((x) => x.toString(16).padStart(2, '0')).join('');
const rnd = (n) => b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[^A-Za-z0-9]/g, '').slice(0, n);

/* ---------- 存储里的值转成能放进 JSON 的样子（图片是二进制） ---------- */
const enc = (v) => (v instanceof Uint8Array ? { $u8: b64(v) } : v instanceof ArrayBuffer ? { $u8: b64(new Uint8Array(v)) } : v);
// 头像（官网账号和开发者的）：浏览器里压缩好的 data:image/...;base64 小图；核对开头几个字节确实是这种图片
export function avatarOk(a) {
	const m = /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(a || ''));
	if (!m || a.length > 60000) return false;
	let h = ''; try { h = atob(m[2].slice(0, 24)); } catch (e) { return false; }
	return { webp: h.slice(0, 4) === 'RIFF' && h.slice(8, 12) === 'WEBP', jpeg: h.charCodeAt(0) === 0xff && h.charCodeAt(1) === 0xd8, png: h.slice(1, 4) === 'PNG' }[m[1]];
}
const maskMail = (e) => { const [a, d] = String(e || '').split('@'); return d ? a.slice(0, 2) + '***@' + d : ''; };
const dec = (v) => (v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length === 1 && typeof v.$u8 === 'string' ? unb64(v.$u8) : v);

/* ---------- 装到 Hub 上的方法 ---------- */
export function installV5(Hub) {
	Object.assign(Hub.prototype, {
		async v5cfg() { return { autoOn: true, autoText: '收到啦！开发者现在不在线，看到后会尽快回复你（一般几个小时内）。回复会推送到你手机，不用一直开着这一页。', mailOn: true, pushOn: true, ...((await this.ctx.storage.get('v5cfg')) || {}) }; },
		async v5cfgSet(b) {
			const c = await this.v5cfg();
			if ('autoOn' in b) c.autoOn = !!b.autoOn;
			if ('autoText' in b) { const t = clip(b.autoText, 300).trim(); if (t) c.autoText = t; }
			if ('mailOn' in b) c.mailOn = !!b.mailOn;
			if ('pushOn' in b) c.pushOn = !!b.pushOn;
			await this.ctx.storage.put('v5cfg', c);
			return c;
		},
		/* ---------- 对话里的头像和名字（5.0.1） ---------- */
		// 开发者的名字和头像：管理后台「设置」里改，用户在面板里和开发者对话时看到
		async devProfile() { const c = await this.v5cfg(); return { name: c.devName || '开发者', avatar: (await this.ctx.storage.get('devav')) || '' }; },
		async devProfileSet(b) {
			const c = await this.v5cfg();
			if ('name' in b) { const n = clip(String(b.name || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim(), 20); if (n) c.devName = n; else delete c.devName; await this.ctx.storage.put('v5cfg', c); }
			if ('avatar' in b) { if (!b.avatar) await this.ctx.storage.delete('devav'); else if (avatarOk(b.avatar)) await this.ctx.storage.put('devav', b.avatar); else return { st: 400, error: '头像格式不对或太大，换一张图片' }; }
			return { st: 200, ok: true, ...(await this.devProfile()) };
		},
		// 对话那头的人：托管版路由器绑定的官网账号（第一个绑定的），带名字和头像；自建版没有账号
		// 对方是谁：家人各自的对话（带 uid）就是那个家人；路由器原来那个对话是主账号（还没定主账号的，取第一个绑定的账号）
		async chatPeer(sub, withAv, who) {
			if (!sub) return null;
			const d = await this.ctx.storage.get('d:' + sub), us = (d && d.users) || [], own = d ? this.famOf(d).owner : '';
			const order = who ? (us.includes(who) ? [who] : []) : own ? [own] : us;
			for (const uid of order) {
				const u = await this.ctx.storage.get('u:' + uid);
				if (!u) continue;
				const p = { uid, email: u.email, name: u.name || '', more: Math.max(0, (d.users || []).length - 1) };
				if (withAv) p.avatar = (await this.ctx.storage.get('av:' + uid)) || ''; else p.av = !!(await this.ctx.storage.get('av:' + uid));
				return p;
			}
			return null;
		},
		// 面板第一次打开对话（after = 0）时一起给：开发者的名字头像、自己账号的名字头像（邮箱打码）
		async chatProfiles(who) {
			const me = who && who.sub ? await this.chatPeer(who.sub, true, who.uid || '') : null;
			return { dev: await this.devProfile(), me: me ? { name: me.name || maskMail(me.email).split('@')[0], avatar: me.avatar, email: maskMail(me.email) } : null };
		},
		// 管理后台对话列表：每个对话对方的账号名字（不带头像，头像点开对话再拿）
		async chatPeers() { const out = {}; for (const t of await this.chatThreads()) { const p = await this.chatPeer(t.sub, false, t.uid || ''); if (p) out[t.tid] = { name: p.name, email: p.email, av: p.av }; } return out; },
		// 管理后台「查看对方所有信息」：对话、路由器、绑定的账号、登录过的设备、反馈、续期申请、登录记录、操作记录
		async chatInfo(tid) {
			const t = await this.chatThread(tid);
			if (!t) return null;
			const out = { thread: t, router: null, accounts: [], feedbacks: [], applications: [], logins: [], ops: [] };
			const keys = new Set([tid]);
			if (t.sub) {
				keys.add(t.sub);
				const d = await this.ctx.storage.get('d:' + t.sub);
				if (d) {
					let b = {}; try { b = await this.watch(t.sub).brief(); } catch (e) {}
					out.router = { sub: t.sub, name: d.name || '', model: d.model || '', state: d.state, created: d.at || d.created || 0, exp: d.exp || 0, off: !!d.off, offWhy: d.offWhy || '', invite: d.invite || '', last: b.last || 0, ver: b.ver || '', hot: b.hot || 0, po: b.po || 0, px: b.px || null, online: b.state || '' };
					for (const uid of d.users || []) {
						const u = await this.ctx.storage.get('u:' + uid);
						if (!u) continue;
						keys.add(u.email);
						let sess = []; try { sess = (await this.sessionList(u, null)).map((x) => ({ ua: x.ua || '', place: x.place || '', at: x.at || 0, last: x.last || 0 })); } catch (e) {}
						out.accounts.push({ uid, email: u.email, name: u.name || '', avatar: (await this.ctx.storage.get('av:' + uid)) || '', created: u.created || 0, lastAt: u.lastAt || 0, verified: !!u.verified, devs: (u.devs || []).length, links: (u.links || []).length, trial: u.trial ? { used: !!u.trial.used, got: !!u.trial.got || !!u.trial.code } : null, sessions: sess });
					}
				}
			}
			const emails = out.accounts.map((a) => a.email);
			out.feedbacks = (await this.feedbacks()).filter((f) => (t.sub && f.sub === t.sub) || (f.emails || []).some((e) => emails.includes(String(e).toLowerCase())) || (f.uid && out.accounts.some((a) => a.uid === f.uid))).slice(0, 50).map((f) => ({ code: (f.code || '').toUpperCase(), at: f.at, kind: f.kind || '', text: clip(f.text, 300), done: !!f.done, nofix: !!f.nofix, ack: !!f.ackAt }));
			if (t.sub) out.applications = (await this.applications()).filter((a) => a.sub === t.sub).slice(0, 30);
			out.logins = (await this.loginList()).filter((l) => emails.includes(String(l.who || '').toLowerCase())).slice(0, 60);
			out.ops = (await this.adminLog()).filter((l) => [...keys].some((k) => k && String(l.target || '').includes(k))).slice(0, 60);
			return out;
		},
		// 管理员在不在线：后台开着时每个请求都会碰一下（30 秒内只写一次）
		async admTouch() { const now = Date.now(); if (this._admSeen && now - this._admSeen < 30e3) return; this._admSeen = now; await this.ctx.storage.put('adm:seen', now); },
		async admOnline() { const t = this._admSeen || (await this.ctx.storage.get('adm:seen')) || 0; return Date.now() - t < ADMIN_ONLINE_MS; },

		/* 实时对话：用户发来消息以后 */
		async v5AfterUserMsg(tid) {
			const t = await this.chatThread(tid);
			if (!t) return;
			if (t.done) await this.chatSet(tid, 'done', 0); // 已解决的对话又来消息：重新打开
			if (await this.admOnline()) return;
			const c = await this.v5cfg(), now = Date.now();
			// 自动回复：上次开发者回复（或上次自动回复）以后只回一次
			if (c.autoOn && (!t.autoAt || t.autoAt <= (t.lastAdmin || 0))) {
				const r = await this.chatSend({ tid, kind: t.kind, sub: t.sub, name: t.name, model: t.model }, 'b', c.autoText, '');
				if (r.st === 200) await this.chatSet(tid, 'autoAt', now);
			}
			// 提醒开发者：同一个对话 30 分钟内只提醒一次
			if (t.alertAt && now - t.alertAt < 30 * 60e3) return;
			await this.chatSet(tid, 'alertAt', now);
			const who = (t.name || '路由器') + (t.kind === 'hosted' ? '（托管版）' : '（自建版）');
			const text = t.preview || '';
			if (c.pushOn) await this.admPush({ title: '💬 ' + who + ' 发来消息', body: text.slice(0, 120), tag: 'chat-' + tid, url: '/admin/#/chat?t=' + tid });
			if (c.mailOn && this.env.ADMIN_EMAIL) await this.mail(String(this.env.ADMIN_EMAIL), '实时对话：' + who + ' 发来消息',
				`<p>${esc(who)} 在面板里给你发了消息：</p><blockquote style="border-left:3px solid #ccc;margin:0;padding:6px 12px;color:#333">${esc(text.slice(0, 500)) || '[图片]'}</blockquote><p>打开管理后台的「实时对话」回复。这个对话 30 分钟内再来消息不会重复发邮件。</p>`);
		},

		/* 推送到管理员手机（后台设置里打开） */
		async admSubs() { return (await this.ctx.storage.get('adm:subs')) || []; },
		async admSubAdd(sub, label) {
			if (!sub || typeof sub.endpoint !== 'string' || !/^https:\/\//.test(sub.endpoint) || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) return { st: 400, error: '推送订阅不对' };
			const l = (await this.admSubs()).filter((x) => x.endpoint !== sub.endpoint);
			l.unshift({ endpoint: sub.endpoint, keys: { p256dh: String(sub.keys.p256dh), auth: String(sub.keys.auth) }, label: clip(label, 60), at: Date.now() });
			await this.ctx.storage.put('adm:subs', l.slice(0, 10));
			return { st: 200, ok: true, n: Math.min(10, l.length) };
		},
		async admSubDel(endpoint) { const l = await this.admSubs(); await this.ctx.storage.put('adm:subs', l.filter((x) => x.endpoint !== endpoint)); return true; },
		async admPush(msg) {
			if (!this.env.VAPID_PRIV) return 0;
			const l = await this.admSubs(), keep = [];
			let n = 0;
			for (const s of l) {
				let st = 0;
				try { st = await sendPush(s, { ...msg, t: Date.now(), lvl: 'info', force: true }, this.env); } catch (e) { st = -1; }
				if (st === 404 || st === 410) continue;
				if (st >= 200 && st < 300) { n++; s.ok = Date.now(); } else s.err = st;
				keep.push(s);
			}
			if (keep.length !== l.length || n) await this.ctx.storage.put('adm:subs', keep);
			return n;
		},

		/* 公告：收到、点开的路由器（匿名编号，每条最多记 5000 台） */
		async annGot(rid, ids) {
			if (!RID_RE.test(rid)) return;
			const now = Date.now();
			for (const id of ids.slice(0, 50)) {
				const k = 'as:' + id, s = (await this.ctx.storage.get(k)) || { got: {}, seen: {} };
				if (s.got[rid]) continue;
				if (Object.keys(s.got).length >= 5000) continue;
				s.got[rid] = now;
				await this.ctx.storage.put(k, s);
			}
		},
		async annSeen(rid, ids) {
			if (!RID_RE.test(rid)) return false;
			const live = new Set((await this.anns(false)).map((a) => a.id)), now = Date.now();
			for (const id of ids.slice(0, 50)) {
				if (!ANN_RE.test(id) || !live.has(id)) continue;
				const k = 'as:' + id, s = (await this.ctx.storage.get(k)) || { got: {}, seen: {} };
				if (s.seen[rid] || Object.keys(s.seen).length >= 5000) continue;
				s.seen[rid] = now; if (!s.got[rid]) s.got[rid] = now;
				await this.ctx.storage.put(k, s);
			}
			return true;
		},
		async annStats(ids) { const m = await this.ctx.storage.get(ids.map((id) => 'as:' + id)), o = {}; for (const id of ids) { const s = m.get('as:' + id); o[id] = { got: s ? Object.keys(s.got).length : 0, seen: s ? Object.keys(s.seen).length : 0 }; } return o; },

		/* 前端报错（面板经路由器转发、管理后台直接报）：同一条一小时只记一次 */
		async clientErr(src, e, ip) {
			if (src === '面板') { try { await this.spike('cerr'); } catch (er) {} }
			const msg = clip(e.msg, 300).replace(/[?#&](token|key|k|rkey|ckey|code|sess)=[^\s&'"]+/gi, '$1=…');
			const where = clip(e.where, 120).replace(/[?#].*$/, '');
			if (!msg) return false;
			const h = await sha(src + '|' + msg + '|' + where);
			if (!(await this.hit('ce:' + h.slice(0, 16), 1, 3600e3))) return false;
			if (ip && !(await this.hit('cei:' + ip, 30, 3600e3))) return false;
			const info = [e.ver ? 'v' + clip(e.ver, 20) : '', clip(e.ua, 60), e.w ? `${+e.w || 0}×${+e.h || 0}` : '', e.page ? '页面 ' + clip(e.page, 30) : ''].filter(Boolean).join(' · ');
			await this.errLog(src + '前端 ' + where, msg + (e.stack ? '\n' + clip(e.stack, 600).replace(/https?:\/\/[^\s)]+\//g, '') : '') + (info ? '\n' + info : ''), src !== '管理后台');
			return true;
		},

		/* 管理后台：新 IP 登录提醒、两步验证 */
		async admLoginSeen(ip, ua, place) {
			if (!ip) return false;
			const l = (await this.ctx.storage.get('adm:ips')) || [], hit = l.find((x) => x.ip === ip), now = Date.now();
			if (hit) { hit.t = now; await this.ctx.storage.put('adm:ips', l); return false; }
			l.unshift({ ip, t: now, place: clip(place, 60), ua: clip(ua, 60) });
			await this.ctx.storage.put('adm:ips', l.slice(0, 50));
			// 第一次用（还没有记录过任何 IP）不提醒
			if (l.length === 1 || !this.env.ADMIN_EMAIL) return false;
			await this.mail(String(this.env.ADMIN_EMAIL), '管理后台在新的地方登录了',
				`<p>刚才有人用管理员密钥登录了托管服务的管理后台，这个 IP 以前没登录过：</p><ul><li>IP：${esc(ip)}</li><li>大概在：${esc(place || '未知')}</li><li>设备：${esc(ua || '未知')}</li><li>时间：${esc(new Date(now + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' '))}（北京时间）</li></ul><p>是你自己就不用管。<b>不是你的话</b>：马上在 GitHub 里换一把新的管理员密钥（Secrets 里的 HUB_ADMIN_KEY），再部署一次托管服务，旧密钥就没用了；也建议在后台「设置」里打开两步验证。</p>`);
			return true;
		},
		async tfa() { return (await this.ctx.storage.get('adm:2fa')) || null; },
		async tfaBegin() { const sec = b32enc(crypto.getRandomValues(new Uint8Array(20))); await this.ctx.storage.put('adm:2fa:new', { sec, at: Date.now() }); return sec; },
		async tfaEnable(code) {
			const n = await this.ctx.storage.get('adm:2fa:new');
			if (!n || Date.now() - n.at > 30 * 60e3) return { st: 400, error: '设置超时了，重新点一次「开启两步验证」' };
			if (!(await totpOk(n.sec, code))) return { st: 400, error: '验证码不对：看看手机上的时间准不准，或者等下一个验证码' };
			await this.ctx.storage.put('adm:2fa', { sec: n.sec, at: Date.now() });
			await this.ctx.storage.delete('adm:2fa:new');
			return { st: 200, ok: true };
		},
		async tfaDisable(code) { const t = await this.tfa(); if (!t) return { st: 200, ok: true }; if (!(await totpOk(t.sec, code))) return { st: 400, error: '验证码不对' }; await this.ctx.storage.delete('adm:2fa'); await this.ctx.storage.delete('adm:sess'); return { st: 200, ok: true }; },
		// 开了两步验证：登录时输入验证码换一个 12 小时有效的通行证，之后每个请求带着它；GitHub 里的自动任务用 HUB_TOTP_SECRET 现算验证码
		// 12/03（用户弹窗）：登录时勾了「在这台设备上记住」的通行证 30 天，每次用往后续（一天最多续一次，省存储写入）；
		//   adm:sess 里老的值是到期时间（数字，12 小时），记住的是 { e: 到期时间, r: 1 }；最多留 50 张，最早到期的先删。
		//   「让所有设备重新验证」= 整张表删掉（这台也要重新输验证码）
		// 只收两个请求头的值：Durable Object 之间传 Request 会把请求内容（body）一起搬走，后面就读不到了
		// 安全加固（第二轮）：验证码用过就记下来（登录和请求头共用一张表，2 分钟内有效）
		// 登录用过的码不能再用；请求头里的码只认第一次用它的那个 IP（GitHub 自动任务一次要连发几个请求，都从同一台机器发出），换个 IP 拿去用不行
		// 两步验证的检查排成一队做（两个请求同时用同一个码，不会都通过）
		_tfaQ(fn) { const run = (this.tq || Promise.resolve()).then(fn, fn); this.tq = run.catch(() => {}); return run; },
		async _tfaUse(cd, ip, via) {
			const now = Date.now(), used = ((await this.ctx.storage.get('adm:2fa:used')) || []).filter((x) => x.t > now - 120e3);
			const hit = used.find((x) => x.c === cd);
			if (hit && (via === 'login' || hit.via === 'login' || !ip || hit.ip !== ip)) return false;
			if (!hit) { used.push({ c: cd, t: now, via, ip: ip || '' }); await this.ctx.storage.put('adm:2fa:used', used.slice(-40)); }
			return true;
		},
		// 返回：true 通过；false 不通过（没带有效凭证）；'bad' 请求头里的验证码不对或者已经被别处用过（要计入「错太多次」的锁）
		tfaCheck(s = '', otp = '', ip = '') { return this._tfaQ(() => this._tfaCheck(s, otp, ip)); },
		async _tfaCheck(s, otp, ip) {
			const t = await this.tfa();
			if (!t) return true;
			s = String(s || ''); otp = String(otp || '');
			if (s) {
				const l = (await this.ctx.storage.get('adm:sess')) || {}, h = await sha(s), v = l[h], e = sessExp(v), now = Date.now();
				if (e > now) {
					if (v && v.r && e - now < SESS_LONG - 864e5) { l[h] = { e: now + SESS_LONG, r: 1 }; await this.ctx.storage.put('adm:sess', l); }
					return true;
				}
			}
			if (!otp) return false;
			const cd = otp.replace(/\D/g, '');
			if (!(await totpOk(t.sec, cd))) return 'bad';
			return (await this._tfaUse(cd, String(ip || ''), 'otp')) ? true : 'bad';
		},
		tfaLogin(code, remember) { return this._tfaQ(() => this._tfaLogin(code, remember)); },
		tfaRevokeAll() { return this._tfaQ(() => this.ctx.storage.delete('adm:sess')); },
		async _tfaLogin(code, remember) {
			const t = await this.tfa();
			if (!t) return { st: 200, ok: true, sess: '' };
			if (!(await totpOk(t.sec, code))) return { st: 401, error: '验证码不对', need2fa: true };
			// 安全加固：同一个验证码只能用来登录一次（被人在旁边看到或者截到了，也不能再拿去登录）
			const cd = String(code || '').replace(/\D/g, '');
			if (!(await this._tfaUse(cd, '', 'login'))) return { st: 401, error: '这个验证码已经用过了，等手机上换一个新的再输', need2fa: true };
			const s = rnd(32), l = (await this.ctx.storage.get('adm:sess')) || {}, now = Date.now();
			for (const k in l) if (sessExp(l[k]) < now) delete l[k];
			l[await sha(s)] = remember ? { e: now + SESS_LONG, r: 1 } : now + SESS_SHORT;
			const ks = Object.keys(l);
			if (ks.length > 50) for (const k of ks.sort((x, y) => sessExp(l[x]) - sessExp(l[y])).slice(0, ks.length - 50)) delete l[k];
			await this.ctx.storage.put('adm:sess', l);
			return { st: 200, ok: true, sess: s };
		},

		/* 数据备份：把全部数据导出成一份（图片转成文字），压缩后存到另一个独立存储 */
		async exportAll() {
			const out = {};
			let start;
			for (;;) {
				const m = await this.ctx.storage.list({ start, limit: 512 });
				let last = null;
				for (const [k, v] of m) { last = k; if (k === start) continue; if (k.startsWith('ki:') || k.startsWith('kim:')) continue; /* 帮助改进かぐや：用户点「全部删掉」要真的没了，不进备份 */ if (k.startsWith('adm:sess') || k.startsWith('adm:2fa:new') || k === 'adm:2fa:used') continue; out[k] = enc(v); }
				if (m.size < 512 || last == null) break;
				start = last;
			}
			return { v: 1, at: Date.now(), n: Object.keys(out).length, data: out };
		},
		async exportGz() { const e = await this.exportAll(); return { gz: await gzip(JSON.stringify(e)), n: e.n }; },
		async importAll(e) {
			if (!e || e.v !== 1 || typeof e.data !== 'object') return { st: 400, error: '备份文件不对' };
			return this.lock(async () => {
				// 先把现在的数据也存一份（万一恢复错了还能回来）
				await this.backupNow('恢复前');
				const keep = { 'adm:2fa': await this.ctx.storage.get('adm:2fa'), 'adm:seen': Date.now() };
				for (;;) { const ks = [...(await this.ctx.storage.list({ limit: 256 })).keys()]; if (!ks.length) break; await this.ctx.storage.delete(ks); if (ks.length < 256) break; }
				const ents = Object.entries(e.data);
				for (let i = 0; i < ents.length; i += 100) { const put = {}; for (const [k, v] of ents.slice(i, i + 100)) put[k] = dec(v); await this.ctx.storage.put(put); }
				for (const [k, v] of Object.entries(keep)) if (v != null) await this.ctx.storage.put(k, v);
				return { st: 200, ok: true, n: ents.length };
			});
		},
		bak() { return this.env.H.get(this.env.H.idFromName('hub-backup')); },
		async backupNow(why) {
			const { gz, n } = await this.exportGz(), at = Date.now(), id = new Date(at + 8 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, '');
			await this.bak().bakPut(id, b64(gz), { at, n, size: gz.length, why: clip(why || '每天自动', 20) });
			return { id, n, size: gz.length };
		},
		async backupDaily() {
			const d = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10);
			if ((await this.ctx.storage.get('bak:day')) === d) return null;
			const r = await this.backupNow('每天自动');
			await this.ctx.storage.put('bak:day', d);
			return r;
		},
		// 下面三个在「hub-backup」那个独立存储上运行
		async bakPut(id, data, meta) {
			const parts = Math.ceil(data.length / CHUNK), put = {};
			for (let i = 0; i < parts; i++) put['b:' + id + ':' + String(i).padStart(4, '0')] = data.slice(i * CHUNK, (i + 1) * CHUNK);
			for (const [k, v] of Object.entries(put)) await this.ctx.storage.put(k, v);
			const l = ((await this.ctx.storage.get('bl')) || []).filter((x) => x.id !== id);
			l.unshift({ id, parts, ...meta });
			// 每天自动的留最近 7 份；恢复前存的留最近 3 份
			const auto = l.filter((x) => x.why === '每天自动'), other = l.filter((x) => x.why !== '每天自动');
			const keep = [...auto.slice(0, BAK_KEEP), ...other.slice(0, 3)].sort((a, b) => b.at - a.at), drop = l.filter((x) => !keep.includes(x));
			for (const x of drop) for (let i = 0; i < x.parts; i++) await this.ctx.storage.delete('b:' + x.id + ':' + String(i).padStart(4, '0'));
			await this.ctx.storage.put('bl', keep);
			return keep.length;
		},
		async bakList() { return (await this.ctx.storage.get('bl')) || []; },
		async bakGet(id) {
			const x = (await this.bakList()).find((y) => y.id === id);
			if (!x) return null;
			let s = '';
			for (let i = 0; i < x.parts; i++) s += (await this.ctx.storage.get('b:' + id + ':' + String(i).padStart(4, '0'))) || '';
			return s;
		},
		async restoreFrom(id) {
			const s = await this.bak().bakGet(id);
			if (!s) return { st: 404, error: '没有这份备份' };
			let e; try { e = JSON.parse(await gunzip(unb64(s))); } catch (x) { return { st: 500, error: '备份读不出来' }; }
			return this.importAll(e);
		},
	});
}

/* ---------- 公开接口（路由器、面板用） ---------- */
export async function v5Public(req, env, H, body, u, p) {
	const ip = req.headers.get('cf-connecting-ip') || '';
	// 面板脚本出错（经路由器转发）
	if (p === '/api/cerr' && req.method === 'POST') {
		const b = await body();
		if (!b || typeof b !== 'object') return J({ error: 'bad' }, 400);
		await H.clientErr('面板', b, ip);
		return J({ ok: true });
	}
	// 公告点开看了（面板经路由器转发；匿名编号）
	if (p === '/api/notices/seen' && req.method === 'POST') {
		const b = await body();
		if (!(await H.hit('ans:' + ip, 60, 3600e3))) return J({ ok: true });
		await H.annSeen(String(b.r || ''), Array.isArray(b.ids) ? b.ids.map(String) : []);
		return J({ ok: true });
	}
	return null;
}

/* ---------- 管理后台接口 ---------- */
export async function v5Admin(req, a, H, body, u, env) {
	const m = req.method;
	if (a[0] === 'cerr' && m === 'POST') { const b = await body(); await H.clientErr('管理后台', b || {}, ''); return J({ ok: true }); }
	if (a[0] === 'v5cfg' && m === 'GET') return J({ ok: true, cfg: await H.v5cfg(), vapid: env.VAPID_PUB || '', subs: (await H.admSubs()).map((s) => ({ label: s.label, at: s.at, ok: s.ok || 0, err: s.err || 0, end: s.endpoint.slice(-12) })), tfa: !!(await H.tfa()), mail: !!env.ADMIN_EMAIL });
	// 开发者的名字和头像（对话里用户看到的）
	if (a[0] === 'devprofile' && m === 'GET') return J({ ok: true, ...(await H.devProfile()) });
	if (a[0] === 'devprofile' && m === 'POST') { const { st, ...r } = await H.devProfileSet((await body()) || {}); if (st === 200) await H.alog('settings', '', '开发者名字和头像'); return J(r, st); }
	// 对话：每个对话对方的账号名字；点开对话拿对方的头像；「查看对方所有信息」
	if (a[0] === 'chatpeers' && m === 'GET') return J({ ok: true, map: await H.chatPeers() });
	if (a[0] === 'chat' && /^[ad][a-z0-9]{6,16}(\.[a-z2-9]{12})?$/.test(a[1] || '') && a[2] === 'peer' && m === 'GET') { const t = await H.chatThread(a[1]); if (!t) return J({ error: '没有这个对话' }, 404); return J({ ok: true, peer: await H.chatPeer(t.sub, true, t.uid || '') }); }
	if (a[0] === 'chat' && /^[ad][a-z0-9]{6,16}(\.[a-z2-9]{12})?$/.test(a[1] || '') && a[2] === 'info' && m === 'GET') { const r = await H.chatInfo(a[1]); return r ? J({ ok: true, ...r }) : J({ error: '没有这个对话' }, 404); }
	if (a[0] === 'v5cfg' && m === 'POST') { const c = await H.v5cfgSet((await body()) || {}); await H.alog('settings', '', '对话提醒设置'); return J({ ok: true, cfg: c }); }
	// 推送到这台设备
	if (a[0] === 'push' && a[1] === 'sub' && m === 'POST') { const b = (await body()) || {}; const { st, ...r } = await H.admSubAdd(b.sub, b.label); return J(r, st); }
	if (a[0] === 'push' && a[1] === 'sub' && m === 'DELETE') { const b = (await body()) || {}; await H.admSubDel(String(b.endpoint || '')); return J({ ok: true }); }
	if (a[0] === 'push' && a[1] === 'test' && m === 'POST') { const n = await H.admPush({ title: '✅ 推送打开了', body: '有用户发来新消息、你又没开着后台时，会这样提醒你。', tag: 'adm-test', url: '/admin/#/settings' }); return J({ ok: n > 0, n }, n > 0 ? 200 : 400); }
	// 对话：标为已解决 / 重新打开
	if (a[0] === 'chat' && a[2] && (a[2] === 'done' || a[2] === 'undone') && m === 'POST') { const ok = await H.chatSet(a[1], 'done', a[2] === 'done' ? Date.now() : 0); return J({ ok }, ok ? 200 : 404); }
	// 公告收到、点开统计
	if (a[0] === 'ann-stats' && m === 'GET') { const ids = (await H.anns(true)).map((x) => x.id); return J({ ok: true, stats: await H.annStats(ids) }); }
	// 两步验证
	if (a[0] === '2fa' && a[1] === 'begin' && m === 'POST') { if (await H.tfa()) return J({ error: '已经开着了' }, 400); const sec = await H.tfaBegin(); return J({ ok: true, secret: sec, uri: `otpauth://totp/${encodeURIComponent('路由器托管服务:管理员')}?secret=${sec}&issuer=${encodeURIComponent('路由器托管服务')}&period=30&digits=6` }); }
	if (a[0] === '2fa' && a[1] === 'enable' && m === 'POST') { const { st, ...r } = await H.tfaEnable(((await body()) || {}).code); if (st === 200) await H.alog('2fa_on', '', '开启两步验证'); return J(r, st); }
	// 让所有设备重新验证（手机丢了时用）：记住的、没记住的通行证全部作废，这台也要重新输验证码
	if (a[0] === '2fa' && a[1] === 'revoke' && m === 'POST') { await H.tfaRevokeAll(); await H.alog('2fa_revoke', '', '让所有设备重新验证'); return J({ ok: true }); }
	if (a[0] === '2fa' && a[1] === 'disable' && m === 'POST') { const { st, ...r } = await H.tfaDisable(((await body()) || {}).code); if (st === 200) await H.alog('2fa_off', '', '关闭两步验证'); return J(r, st); }
	// 数据备份
	if (a[0] === 'backups' && !a[1] && m === 'GET') return J({ ok: true, list: (await H.bak().bakList()).map(({ parts, ...x }) => x) });
	if (a[0] === 'backups' && a[1] === 'now' && m === 'POST') { const r = await H.backupNow('手动'); await H.alog('backup', '', '手动备份'); return J({ ok: true, ...r }); }
	if (a[0] === 'backups' && /^\d{12}$/.test(a[1] || '') && a[2] === 'restore' && m === 'POST') {
		const b = (await body()) || {};
		if (String(b.confirm || '') !== a[1]) return J({ error: '要输入备份编号确认' }, 400);
		const { st, ...r } = await H.restoreFrom(a[1]);
		if (st === 200) await H.alog('restore', '', '恢复到备份 ' + a[1]);
		return J(r, st);
	}
	if (a[0] === 'backups' && /^\d{12}$/.test(a[1] || '') && a[2] === 'download' && m === 'GET') {
		const s = await H.bak().bakGet(a[1]);
		if (!s) return J({ error: '没有这份备份' }, 404);
		return new Response(unb64(s), { headers: { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="hub-backup-${a[1]}.json.gz"`, 'cache-control': 'no-store' } });
	}
	if (a[0] === 'export' && m === 'GET') {
		const { gz } = await H.exportGz();
		await H.alog('export', '', '导出全部数据');
		const d = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 16).replace(/[-:T]/g, '');
		return new Response(gz, { headers: { 'content-type': 'application/gzip', 'content-disposition': `attachment; filename="hub-export-${d}.json.gz"`, 'cache-control': 'no-store' } });
	}
	return null;
}

/* ---------- 定时（每小时一次）：每天备份一次 ---------- */
export async function v5Scheduled(H) { try { await H.backupDaily(); } catch (e) { try { await H.errLog('定时备份', String(e && e.message || e)); } catch (x) {} } }
