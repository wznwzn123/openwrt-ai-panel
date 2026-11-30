// #96 开发者给某一台托管版路由器推版本（用户 11/27 同意加；11/30 00:4x 弹窗「只推托管版」；03:17 弹窗定：
//   只能推比现在新的，或者在用尝鲜版的退回正式版；主人 7 天没确认就作废；推的时候能附一句说明，选填 60 字）
// - 后台「路由器」里选一台，推最新正式版或挑中的尝鲜版（meta prerel）；同一台只有一个推送，再推就换掉
// - 推送到这台的手机：「开发者给这台推了 vX」，点开面板弹小卡片，主人点「装」才装（路由器上照样验签、不装比现在旧的）
// - 路由器凭钥匙问（/api/dev/vpush），带上现在的版本：版本到了就记「已装好」（不管是点推送装的还是自己一键更新的）
// 存：vp:<专属网址编号> = { id, ch, ver, tag, note, at, exp, st, from, ackAt, doneAt }，后台列表里显示，60 天后删
import { scrub } from './compat.js';

const DAY = 86400e3, EXP = 7 * DAY, KEEP = 60 * DAY;
const VER_RE = /^\d+\.\d+\.\d+$/, SUB_RE = /^[a-z2-9]{8}$/, ID_RE = /^[a-z2-9]{8}$/;
const A32 = 'abcdefghijkmnpqrstuvwxyz23456789';
const str = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const nv = (v) => String(v || '').replace(/^v/, '');
// 版本号比大小：1 = a 新，-1 = b 新，0 一样
export const vcmp3 = (a, b) => { const x = nv(a).split('.').map(Number), y = nv(b).split('.').map(Number); for (let i = 0; i < 3; i++) { const p = x[i] || 0, q = y[i] || 0; if (p !== q) return p > q ? 1 : -1; } return 0; };
const rid = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => A32[b % 32]).join('');
export const VP_ST = { wait: '等主人确认', ok: '主人点了装', done: '已装好', no: '主人不装', exp: '7 天没确认', cancel: '已撤回', fail: '装失败' };
// 这台面板认不认推送卡片（#96 在 hot-6.0.2-5 里发的）：6.0.2 装了 -5 以后、或者比 6.0.2 新。认不出版本的当认
export const vpCan = (ver, hot) => { const v = nv(ver); if (!VER_RE.test(v)) return true; const c = vcmp3(v, '6.0.2'); return c > 0 || (c === 0 && +hot >= 5); };
// 给路由器看的（不带后台的东西）
const pub = (vp) => ({ id: vp.id, ch: vp.ch, ver: vp.ver, tag: vp.tag, note: vp.note || '', at: vp.at, exp: vp.exp });
// 后台列表里：过期的算「7 天没确认」，路由器版本到了算「已装好」
export function vpView(vp, cur, now = Date.now()) {
	if (!vp || now - vp.at > KEEP) return null;
	let st = vp.st;
	if ((st === 'wait' || st === 'ok' || st === 'fail') && VER_RE.test(nv(cur)) && nv(cur) === vp.ver) st = 'done';
	else if (st === 'wait' && now > vp.exp) st = 'exp';
	return { ch: vp.ch, ver: vp.ver, note: vp.note || '', at: vp.at, exp: vp.exp, st, from: vp.from || '', ackAt: vp.ackAt || 0, doneAt: vp.doneAt || 0, why: st === 'fail' ? vp.why || '' : '' };
}
// 能推哪些：最新正式版（比现在新，或者现在用的比它新 = 尝鲜版退回正式版）、尝鲜版（比现在新）
export function vpChoices(cur, stable, beta) {
	const c = nv(cur), o = {};
	if (VER_RE.test(nv(stable)) && (!VER_RE.test(c) || vcmp3(stable, c) !== 0)) o.stable = { ver: nv(stable), back: VER_RE.test(c) && vcmp3(stable, c) < 0 };
	if (VER_RE.test(nv(beta)) && (!VER_RE.test(c) || vcmp3(beta, c) > 0) && (!o.stable || vcmp3(beta, o.stable.ver) !== 0)) o.beta = { ver: nv(beta) };
	return o;
}

export function installVpush(Hub) {
	Object.assign(Hub.prototype, {
		// 后台推一台。stable：外面传进来的最新正式版号；beta：挑中的尝鲜版
		vpPush({ sub, ch, note, stable, noBack }) { return this.lock(async () => {
			sub = String(sub || '');
			if (!SUB_RE.test(sub)) return { st: 400, error: '路由器编号不对' };
			if (ch !== 'stable' && ch !== 'beta') return { st: 400, error: '选正式版或尝鲜版' };
			const d = await this.ctx.storage.get('d:' + sub);
			if (!d || d.state !== 'ok' || d.offWhy === 'deleted') return { st: 404, error: '没有这台路由器' };
			if (d.off) return { st: 400, error: '这台停用了，先解封' };
			let beta = ''; try { const p = await this.meta('prerel'); beta = nv(p && p.ver); } catch (e) {}
			let cur = '', hot = 0; try { const b = (await this.watch(sub).brief()) || {}; cur = nv(b.ver); hot = +b.hot || 0; } catch (e) {}
			const can = vpChoices(cur, stable, beta)[ch], card = vpCan(cur, hot);
			// 一次推多台不顺带把在用尝鲜版的退回正式版（要退回请单独推）
			if (can && can.back && noBack) return { st: 400, error: '在用尝鲜版 v' + cur + '，要退回正式版请单独推' };
			// 面板太旧（没装 -5）：看不到推送卡片。正式版照样推（手机推送 + 平常的新版本提示能装），尝鲜版装不上就不推
			if (can && ch === 'beta' && !card) return { st: 400, error: '这台面板太旧（v' + cur + (hot ? '-h' + hot : '') + '），收不到推送，尝鲜版装不上' };
			if (!can) {
				if (ch === 'beta' && !VER_RE.test(beta)) return { st: 400, error: '现在没有尝鲜版' };
				if (ch === 'stable' && !VER_RE.test(nv(stable))) return { st: 400, error: '查不到最新正式版' };
				return { st: 400, error: '这台是 v' + cur + '，只能推比它新的版本' };
			}
			const now = Date.now(), vp = { id: rid(), ch, ver: can.ver, tag: 'v' + can.ver, note: str(scrub(str(note, 200)), 60), at: now, exp: now + EXP, st: 'wait', from: cur };
			await this.ctx.storage.put('vp:' + sub, vp);
			let pushed = 0;
			try { pushed = (await this.watch(sub).push({ title: '开发者给这台推了 v' + vp.ver, body: vp.note || '打开面板确认后安装', tag: 'vpush', lvl: 'info', url: './?p=home&ask=vpush' })) || 0; } catch (e) {}
			return { st: 200, ok: true, vp: vpView(vp, cur, now), back: !!can.back, pushed, card };
		}); },
		// 一次推多台（用户 11/30 11:19 弹窗：给后台列表筛选出来的那些台推）：一台一台推，推不了的列出原因
		async vpPushMany({ subs, ch, note, stable }) {
			const list = [...new Set((Array.isArray(subs) ? subs : []).map(String).filter((x) => SUB_RE.test(x)))].slice(0, 300);
			if (!list.length) return { st: 400, error: '没有选到路由器' };
			const ok = [], skip = [];
			for (const sub of list) {
				const r = await this.vpPush({ sub, ch, note, stable, noBack: true });
				if (r.st === 200) ok.push({ sub, ver: r.vp.ver, back: r.back, card: r.card, pushed: r.pushed }); else skip.push({ sub, why: r.error });
			}
			return { st: 200, ok: true, n: ok.length, list: ok, skip };
		},
		vpCancel(sub) { return this.lock(async () => {
			const k = 'vp:' + String(sub || ''), vp = SUB_RE.test(String(sub || '')) && (await this.ctx.storage.get(k));
			if (!vp || vp.st !== 'wait') return { st: 400, error: '没有等确认的推送' };
			vp.st = 'cancel'; vp.ackAt = Date.now();
			await this.ctx.storage.put(k, vp);
			return { st: 200, ok: true };
		}); },
		// 后台列表用：{ sub: 推送记录 }
		async vpMap(subs) {
			const m = new Map();
			for (let i = 0; i < subs.length; i += 100) for (const [k, v] of await this.ctx.storage.get(subs.slice(i, i + 100).map((s) => 'vp:' + s))) m.set(k.slice(3), v);
			return m;
		},
		// 路由器问（凭钥匙）：v = 现在的版本；act = ok（主人点了装）/ no（不装），id = 推送编号
		devVpush({ sub, rkey, v, act, id, why }) { return this.lock(async () => {
			if (!(await this.devOk(sub, rkey))) return { st: 403, error: '钥匙不对' };
			if (!(await this.hit('vpq:' + sub, 200, DAY))) return { st: 429, error: '问得太频繁了' };
			const k = 'vp:' + sub, vp = await this.ctx.storage.get(k), now = Date.now();
			if (act && act !== 'ok' && act !== 'no' && act !== 'fail') return { st: 400, error: '不认识的操作' };
			if (!vp) return act ? { st: 409, error: '这次推送已经撤回或过期了' } : { st: 200, ok: true, push: null };
			let ch = false;
			const cur = nv(v);
			// 版本到了：记「已装好」（自己一键更新装上的也算）
			if (VER_RE.test(cur) && cur === vp.ver && ['wait', 'ok', 'exp', 'no', 'fail'].includes(vp.st)) { vp.st = 'done'; vp.doneAt = now; ch = true; }
			if (vp.st === 'wait' && now > vp.exp) { vp.st = 'exp'; ch = true; }
			// 点了装以后没装成（路由器报上来原因）：后台显示「装失败：原因」，推送照样作废（开发者可以再推）
			if (act === 'fail') {
				if (!ID_RE.test(String(id || '')) || id !== vp.id || vp.st !== 'ok') { if (ch) await this.ctx.storage.put(k, vp); return { st: 409, error: '这次推送已经撤回或过期了' }; }
				vp.st = 'fail'; vp.why = str(scrub(str(why, 300)), 120) || '没装成'; vp.failAt = now;
				await this.ctx.storage.put(k, vp);
				try { await this.alog('vpush_fail', sub, '推的 v' + vp.ver + ' 没装成：' + vp.why, 'system'); } catch (e) {}
				try { await this.admPush({ title: '⚠ 推的 v' + vp.ver + ' 没装成', body: vp.why, tag: 'vpush-' + sub, url: '/admin/#/devices' }); } catch (e) {}
				return { st: 200, ok: true, push: null };
			}
			if (act) {
				// 点了装以后没装成（下载失败这类），可以再点一次：「主人点了装」也照样给
				if (!ID_RE.test(String(id || '')) || id !== vp.id || !(vp.st === 'wait' || (act === 'ok' && vp.st === 'ok' && now <= vp.exp))) {
					if (ch) await this.ctx.storage.put(k, vp);
					return { st: 409, error: '这次推送已经撤回或过期了' };
				}
				if (vp.st === 'wait') {
					vp.st = act; vp.ackAt = now; ch = true;
					try { await this.alog('vpush_' + act, sub, (act === 'ok' ? '主人点了装 v' : '主人不装 v') + vp.ver, 'system'); } catch (e) {}
				}
				await this.ctx.storage.put(k, vp);
				return { st: 200, ok: true, push: act === 'ok' ? pub(vp) : null };
			}
			if (ch) await this.ctx.storage.put(k, vp);
			return { st: 200, ok: true, push: vp.st === 'wait' ? pub(vp) : null };
		}); },
	});
}
