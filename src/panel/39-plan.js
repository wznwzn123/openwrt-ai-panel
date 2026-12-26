
/* ---------- 6.0 第 16 项：孩子上网计划 ----------
 * 每台设备按星期设能上网的时段，其余时间断网（路由器的时间为准）。快到停网时间推送给设计划的家长，
 * 点开能临时延长 30 分钟 / 1 小时（推送上的按钮只是打开面板，在这里再点一次才生效）。
 * 有新 MAC 用了计划里设备的名字（换地址绕过），推送里点「计划也管它」。 */
const PL_WD = ['一', '二', '三', '四', '五', '六', '日'];
function plDays(d) {
	const k = d.join();
	if (k === '1,2,3,4,5,6,7') return '每天';
	if (k === '1,2,3,4,5') return '周一到周五';
	if (k === '6,7') return '周末';
	if (d.length > 2 && d.every((x, i) => !i || x === d[i - 1] + 1)) return '周' + PL_WD[d[0] - 1] + '到周' + PL_WD[d[d.length - 1] - 1];
	return '周' + d.map((x) => PL_WD[x - 1]).join('、');
}
const plMin = (t) => { const m = /^(\d+):(\d+)$/.exec(t || ''); return m ? +m[1] * 60 + +m[2] : 0; };
const plSlot = (s) => `${plDays(s.d)} ${s.from}–${s.to}${plMin(s.to) <= plMin(s.from) ? '（至第二天）' : ''}`;
// 几点：今天只写时间，明天写「明天」，再往后写星期几
function plWhen(t) {
	const x = new Date(t * 1000), n = new Date(), day = Math.round((new Date(x.getFullYear(), x.getMonth(), x.getDate()) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
	return (day === 0 ? '' : day === 1 ? '明天 ' : '周' + PL_WD[(x.getDay() + 6) % 7] + ' ') + hm(t * 1000);
}
// 计划现在怎样（路由器算好的 pn：ok 能不能上网、at 几点停 / 几点能上、ext 延长到）
function plState(e) {
	const pn = e && e.pn;
	if (!pn) return '';
	if (pn.ok) return pn.at ? `可上网 ${plWhen(pn.at)} 断网${pn.ext ? '（已延长）' : ''}` : '始终可上网';
	return pn.at ? `断网中 ${plWhen(pn.at)} 可上网` : '断网中';
}
// 按手机上的时间粗算：这些时段现在能不能上网（只用来提醒「保存后马上断网」）
function plOkNow(slots) {
	const n = new Date(), wd = (n.getDay() + 6) % 7 + 1, m = n.getHours() * 60 + n.getMinutes(), y = (wd + 5) % 7 + 1;
	return slots.some((s) => {
		const a = plMin(s.from), b = plMin(s.to);
		if (b > a) return s.d.includes(wd) && m >= a && m < b;
		return (s.d.includes(wd) && m >= a) || (s.d.includes(y) && m < b);
	});
}
// 随机 MAC（第一个字节第二位是 1）：手机的「私有地址」，换一个就不受计划限制
const plRandMac = (mac) => /^[0-9a-f]([2367abef]):/.test(mac || '');
/* 上网计划（7.1.1 第 36 项）：24 小时圈两头能拖、整段也能拖。用户 12/26 定：断网时段、可上网时段两种都能选，默认断网时段；
   以前设的（可上网时段）照原样显示。已有时段以后不能换另一种，删除后再选 */
const plTxt = (p) => (p.off && p.off.length ? p.off.map(plSlot).join('、') + ' 断网' : p.slots.map(plSlot).join('、')), plArg = (off, l) => (off ? { off: l } : l);
// o：在对话里开的（42-kyform.js）。pre 先填好的 { on, from, to, d }，保存不在这里存，把要存的放进 o.v；o.get() 填到哪了
function planPg(d, o) {
	const name = d.name || d.ip || d.mac, PL = () => (PZ.devs[d.mac] || {}).plan, S = () => PZ.devs[d.mac] || {};
	let off = PL() ? !!(PL().off && PL().off.length) : !(o && o.pre.on), i = 0;
	const L = () => (PL() ? (off ? PL().off : PL().slots) || [] : []), M = (t) => lqMin(t) % 1440;
	const top = () => { const e = S(), st = plState(e); return (st ? `<div class="notice${e.pn && !e.pn.ok ? ' w' : ''}"><b>${esc(st)}</b></div>` : ''); }, rnd = plRandMac(d.mac) ? '<div class="notice w" style="margin-top:12px">设备使用随机 MAC 请在它的 Wi-Fi 设置中关闭「私有地址」 否则更换地址后不受计划限制</div>' : '';
	const tabs = () => { const l = L(); return !l.length ? `<div class="lqch lqseg"><i class="sb" style="width:calc((100% - 6px)/2);opacity:1;transform:translateX(${off ? 0 : 100}%)"></i><button type="button" class="${off ? 'on' : ''}" data-md="1">断网时段</button><button type="button" class="${off ? '' : 'on'}" data-md="0">可上网时段</button></div>` : `<div class="lqtabs"><span class="muted">${off ? '断网时段' : '可上网时段'}</span>${l.map((s, k) => `<button type="button" class="chip${k === i ? ' on' : ''}" data-sl="${k}">${esc(plDays(s.d))} ${s.from}</button>`).join('')}${l.length < 8 ? `<button type="button" class="chip${i >= l.length ? ' on' : ''}" data-sl="${l.length}">＋ 添加时段</button>` : ''}</div>`; };
	const foot = () => { const l = L(); return (o ? '<button class="btn" data-lqc>取消</button>' : i < l.length ? `<button class="btn" data-del>${l.length > 1 ? '删除时段' : '删除'}</button>` : '<button class="btn" data-lqc>取消</button>') + '<button class="btn primary" data-ok>保存</button>'; };
	const more = () => (L().length && !o ? `<div class="btngrid lqext"><button class="btn sm" data-ext="30">延长 30 分钟</button><button class="btn sm" data-ext="60">延长 1 小时</button></div>${L().length > 1 ? '<button class="btn danger lqall" data-delall>删除上网计划</button>' : ''}` : '');
	return {
		ic: LQ_IC.pl, t: '上网计划', k: 3, sub: name, body: `<div data-top>${top()}</div><div data-tabs>${tabs()}</div><div class="lqtwo">${lqDial('时段', 1)}<div>${lqNf([['断网', 'type="time" data-from', ''], ['恢复', 'type="time" data-to', '']])}<div class="lqwk" role="group" aria-label="星期">${PL_WD.map((w, k) => `<button type="button" data-wk="${k + 1}">${w}</button>`).join('')}</div></div></div><div data-more>${more()}</div>${rnd}`, foot: foot(),
		on(el, done, m) {
			let s = 1320, e = 420, dd = [1, 2, 3, 4, 5, 6, 7], sa, ea; const q = (x) => el.querySelector(x), len = () => ((e - s) % 1440 + 1440) % 1440 || 1440;
			const near = (x, y) => x + (((y - x) % 360 + 540) % 360 - 180), fix = () => { sa = near(sa, s / 4); ea = near(ea, e / 4); while (ea <= sa) ea += 360; while (ea - sa > 360) ea -= 360; };
			const N = lqFields(el, (k, t) => { const x = lqMin(t); if (x == null) return; if (x === (k ? s : e)) { N.l[k].classList.add('er'); N.l[k].querySelector('b').textContent = t; return; } if (k) e = x; else s = x; fix(); fill(); R.sync(); });
			const fill = () => { N.ok(); N.time(0, lqHm(s)); N.time(1, lqHm(e)); }, wk = () => $$('.lqwk button', el).forEach((x) => { const o = dd.includes(+x.dataset.wk); x.classList.toggle('on', o); x.setAttribute('aria-pressed', o); });
			const names = (now) => { const l = N.l.map((x) => x.querySelector('span')); [off ? '断网' : '开始', off ? '恢复' : '结束'].forEach((t, k) => (now ? (l[k].textContent = t) : lqTxt(l[k], t))); N.i[0].setAttribute('aria-label', off ? '断网时间' : '开始时间'); N.i[1].setAttribute('aria-label', off ? '恢复时间' : '结束时间'); };
			const load = (first) => { const x = L()[i]; if (x) { s = M(x.from); e = M(x.to); dd = x.d.slice(); } else { s = off ? 1320 : 960; e = off ? 420 : 1260; dd = off ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5]; } if (first && o && !!o.pre.on !== off) { if (o.pre.from) s = M(o.pre.from); if (o.pre.to) e = M(o.pre.to); if (o.pre.d && o.pre.d.length) dd = o.pre.d.slice(); if (s === e) e = (s + 60) % 1440; } sa = s / 4; ea = e / 4; while (ea <= sa) ea += 360; fill(); wk(); names(first); if (!first) R.sync(); }; sa = s / 4; ea = e / 4;
			const R = lqRing(el, {
				two: 1, ticks: Array.from({ length: 24 }, (_, x) => ({ a: x * 15, h: x % 6 === 0, t: x % 6 === 0 ? String(x) : '' })), get: () => { if (ea <= sa) ea += 360; return [sa, ea]; }, text: () => [lqDurS(len()), lqHm(s) + '–' + lqHm(e), len() % 60 ? 'md' : ''],
				set: (a, w) => { const x = Math.round(((a % 360 + 360) % 360) * 4 / 15) * 15 % 1440, was = w ? e : s, ot = w ? s : e; if (Math.abs(((x - ot) % 1440 + 2160) % 1440 - 720) < 30) return false; if (w) e = x; else s = x; fix(); fill(); return was !== x; },
				move: (a) => { const x = Math.round(a * 4 / 15) * 15; if (!x) return 0; s = ((s + x) % 1440 + 1440) % 1440; e = ((e + x) % 1440 + 1440) % 1440; fix(); fill(); lqBuzz(3); return x / 4; }, nudge: (k) => { const x = ((e + k * 15) % 1440 + 1440) % 1440; if (x === s) return; e = x; fix(); fill(); }
			});
			load(1); R.sync(1); if (o) o.get = () => ({ on: off ? 0 : 1, from: lqHm(s), to: lqHm(e), d: dd.slice() });
			const set = async (args, msg) => { PZ = await P('pause_set', { mac: d.mac, name: d.name || undefined, ...args }); if (msg) toast(msg); renderPz(); loadDev().catch(() => {}); };
			const redo = () => { if (PL()) off = !!(PL().off && PL().off.length); i = Math.min(i, L().length); q('[data-top]').innerHTML = top(); q('[data-tabs]').innerHTML = tabs(); q('[data-more]').innerHTML = more(); q('.lqft').innerHTML = foot(); load(); };
			// 改完以后现在就该断网：先说清楚会马上断网
			const warn = async (l) => { const pn = S().pn, now = off ? plOkNow(l) : !plOkNow(l); return !(l.length && now && (!pn || pn.ok) && !(pn && pn.ext)) || confirmBox('保存上网计划', `${off ? '当前在断网时段内' : '当前不在可上网时段'} 保存后「${name}」立即断网`, '保存', true); };
			const delAll = async (b) => { if (await confirmBox('删除上网计划', `删除后「${name}」任何时间都可上网`, '删除', true)) busy(b, async () => { await set({ plan: null }, '已删除上网计划'); done(); }, false); };
			el.addEventListener('click', async (ev) => {
				const b = ev.target.closest('button'); if (!b || !el.contains(b)) return; const D = b.dataset, l = L().map((x) => ({ d: x.d, from: x.from, to: x.to }));
				if (D.wk) { const x = +D.wk; dd = dd.includes(x) ? dd.filter((y) => y !== x) : [...dd, x].sort((a, c) => a - c); if (!dd.length) dd = [x]; lqBuzz(3); return wk(); }
				if (D.md != null) { if (off === (D.md === '1')) return; off = D.md === '1'; const t = q('.lqseg'); t.querySelector('.sb').style.transform = `translateX(${off ? 0 : 100}%)`; $$('button', t).forEach((x) => x.classList.toggle('on', x === b)); return load(); }
				if (D.sl != null) { i = +D.sl; $$('[data-sl]', el).forEach((x) => x.classList.toggle('on', x === b)); q('.lqft').innerHTML = foot(); return load(); }
				if (D.ext) return busy(b, async () => { await set({ ext: +D.ext }, ''); const pn = S().pn; toast(pn && pn.at ? '已延长到 ' + plWhen(pn.at) : '已延长'); q('[data-top]').innerHTML = top(); }, false);
				if (D.delall != null) return delAll(b);
				if (D.del != null) { if (l.length < 2) return delAll(b); l.splice(i, 1); if (!(await warn(l))) return; return busy(b, async () => { await set({ plan: plArg(off, l) }, '已删除这个时段'); redo(); }, false).then(() => { i = 0; redo(); }); }
				if (D.ok == null) return;
				const er = N.l.findIndex((x) => x.classList.contains('er')); if (er >= 0) return N.bad(er);
				const x = { d: dd.slice(), from: lqHm(s), to: !s && !e ? '24:00' : lqHm(e) }, fresh = i >= l.length, same = (y) => y.d.join() === x.d.join() && y.from === x.from && M(y.to) === M(x.to);
				if (l.some((y, k) => k !== i && same(y))) return toast('时段已存在', true); if (!fresh && same(l[i])) return o ? toast('无修改') : done(); if (fresh) l.push(x); else l[i] = x;
				if (!(await warn(l))) return; if (o) { o.v = Object.assign(o.get(), { plan: plArg(off, l), s: plSlot(x) + (off ? ' 断网' : ' 可上网') }); return done(); } const okb = q('[data-ok]'); busy(okb, async () => { await set({ plan: plArg(off, l) }, fresh ? '已添加 ' + plSlot(x) + (off ? ' 断网' : '') : '已保存'); done(); }, false);
			});
		}
	};
}
function planSheet(d) {
	if (!d.mac) return toast('无法读取设备的 MAC 地址 无法设置上网计划', true);
	if (!canPerm('parent')) return toast('主账号未开放「家长控制」 不能设置上网计划', true);
	lqSheet(planPg(d));
}
// 推送「快到停网时间」点进来：问延长多久（推送上点的是哪个按钮，那个就是蓝色的）
async function askExt(mac, min) {
	if (!/^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/.test(mac || '')) return;
	if (!canPerm('parent')) return toast('主账号未开放「家长控制」 不能延长上网时间', true);
	if (page !== 'dev') await go('dev');
	try { await loadDev(); } catch (e) {}
	const e = PZ.devs[mac], d = devices.find((x) => x.mac === mac) || { mac, name: e && e.name };
	if (!e || !e.plan) return toast('设备已没有上网计划');
	const name = d.name || mac;
	modal(`<h3>「${esc(name)}」${esc(plState(e))}</h3>
		<div class="btngrid" style="margin:14px 0 0"><button class="btn${min === 60 ? '' : ' primary'}" data-e="30">延长 30 分钟</button><button class="btn${min === 60 ? ' primary' : ''}" data-e="60">延长 1 小时</button></div>
		<button class="btn" data-v="close" style="width:100%;margin-top:8px">取消</button>`, (m, close) => {
		m.dataset.ext = 1;
		m.querySelectorAll('[data-e]').forEach((b) => (b.onclick = () => busy(b, async () => {
			PZ = await P('pause_set', { mac, ext: +b.dataset.e });
			close(null); renderPz(); loadDev().catch(() => {});
			const pn = (PZ.devs[mac] || {}).pn;
			toast(`「${name}」已延长到 ` + (pn && pn.at ? plWhen(pn.at) : ''));
		}, false)));
	}, { compact: true });
}
// 推送「可能换了 MAC 地址」点进来：把原来那台的计划也用到新地址
async function askPlanCopy(mac, src) {
	const re = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/;
	if (!re.test(mac || '') || !re.test(src || '')) return;
	if (!canPerm('parent')) return toast('主账号未开放「家长控制」 不能设置上网计划', true);
	if (page !== 'dev') await go('dev');
	try { await loadDev(); } catch (e) {}
	const e = PZ.devs[src], d = devices.find((x) => x.mac === mac) || { mac }, sd = devices.find((x) => x.mac === src) || {};
	if (!e || !e.plan) return toast('原来的设备已没有上网计划');
	const sn = sd.name || e.name || src;
	if (!(await confirmBox('将上网计划用于这台设备', `把「${sn}」的上网计划（${plTxt(e.plan)}）同时用于${d.name ? '「' + d.name + '」（' + mac + '）' : ' ' + mac}`, '使用'))) return;
	try {
		PZ = await P('pause_set', { mac, name: d.name || sn, plan: plArg(e.plan.off && e.plan.off.length, e.plan.off && e.plan.off.length ? e.plan.off : e.plan.slots) });
		renderPz(); loadDev().catch(() => {}); toast('上网计划已包含这台设备');
	} catch (x) { toast(x.message, true); }
}
// 这台手机开了通知：告诉官网是哪个账号的手机（计划提醒只推给设计划的家长）。每台手机每个账号只报一次
async function pushTag() {
	try {
		if (!('serviceWorker' in navigator) || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
		const reg = await navigator.serviceWorker.getRegistration(), sub = reg && (await reg.pushManager.getSubscription());
		if (!sub) return;
		const id = await P('push_id');
		if (!id || !id.uid) return;
		const k = id.uid + '|' + sub.endpoint.slice(-24);
		if (store.get('rp_push_uid') === k) return;
		if (!cinfo) { try { cinfo = await P('cloud_info'); } catch (e) {} }
		await cloudPush({ op: 'sub', sub: sub.toJSON(), name: devName(), uid: id.uid, sig: id.sig });
		store.set('rp_push_uid', k);
	} catch (e) {}
}
