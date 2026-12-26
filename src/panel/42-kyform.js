/* ---------------- 7.1.1 第 34 项：常填的在对话里弹表单，保存完かぐや接话（用户 12/26 18:1x 看过字表定）----------------
 * 修改 Wi-Fi、访客 Wi-Fi 密码、设置分流、上网计划、定时重启、定时关 Wi-Fi。话里说过的先填好，都要点「保存」才改
 * 表单锁住：点外面、往下拖都不关；取消以后给「继续填写」；失败写原因，给「修改」「重试」
 * 密码只放在这个页面的内存里：对话里显示「密码已隐藏」，不存、不带给接的 AI、不进「帮助改进」 */
const KF = { d: null, pw: '', nm: '' }, KF_CH = mIc('<path d="M9.500 5.500L16 12l-6.500 6.500"/>'), KF_RE = /^(?:split|wifiset|guestset|plan|sched)$/;
const KF_Q = /怎么|如何|咋|能不能|能.*吗|可以.*吗|会不会|多少|什么|哪|为什么|[?？]/;

/* ---- 话里带的密码、名称 ---- */
const KF_PW = [/((?:密码|口令|password|passwd)\s*(?:给我|帮我)?(?:改|换|设|设置|更换|修改|更改|固定|就|弄)*\s*(?:成|为|到|叫|做|是|用)?[\s：:=“”"'‘’「」]*)([!-~]{4,64})/i, /((?:用|把)\s*[“"「]?)([!-~]{8,64})(?=[”"」]?\s*(?:当|做|作为|设为|设成|设置成).{0,10}密码)/];
const KF_PWN = /^(?:wi-?fi|wlan|openclash|please|qrcode|ssid|5g|2\.4g)$/i;
function kfPw(t) { for (const r of KF_PW) { const m = r.exec(t); if (m && !KF_PWN.test(m[2]) && (/[改换设为成是用到：:=]/.test(m[1]) || /\d/.test(m[2]))) return { pw: m[2], t: t.slice(0, m.index) + m[1].replace(/[\s“"'‘「]+$/, '') + ' ' + TK_SEC + t.slice(m.index + m[0].length).replace(/^[”"'’」]/, ''), rest: t.slice(0, m.index) + m[1] + t.slice(m.index + m[0].length) }; } return null; }
function kfName(t) { const m = /(?:名称|名字?|ssid)\s*(?:给我|帮我)?(?:改|换|设置?|更换|修改|更改)?(?:成|为|叫做?|到)\s*[“"「『]?(.+?)[”"」』]?(?=\s*(?:[,，。;；]|然后|并且?|同时|再把|(?:把)?(?:新)?密码|$))/i.exec(t); return m ? m[1].trim().replace(/(?:吧|好了)$/, '').slice(0, 32) : ''; }
// 听完以后把要填的放进动作里：原话里的名称、密码、频段，几点到几点
function kfFill(text, acts) {
	const p = kfPw(text), T = p ? p.rest : text, cs = kgCut(kgNorm(T), kyCtx());
	acts.forEach((a) => {
		if (a.i === 'wifiset') Object.assign(a, { pw: p ? p.pw : '', nm: kfName(T), bd: /5\s*g/i.test(T) ? '5' : /2\.4/.test(T) ? '2' : '' });
		else if (a.i === 'guestset') { if (p) Object.assign(a, { pw: p.pw, fx: 1 }); }
		else if (a.i === 'plan' || a.i === 'sched') { const re = /重启/, wf = /wifi/, c = cs.filter((x) => (a.i === 'plan' ? !re.test(x) && !wf.test(x) : a.w === 'reboot' ? re.test(x) : a.w === 'wifi' ? !re.test(x) : true)); if (a.i === 'sched' && !/^(?:reboot|wifi|led)$/.test(a.w || '')) a.w = re.test(T) ? 'reboot' : wf.test(kgNorm(T)) ? 'wifi' : /灯/.test(T) ? 'led' : ''; a.sp = kgSpan((cs.length > 1 && c.length ? c : cs).join(' '), a.i === 'plan' ? 'plan' : a.w); }
	});
	return p;
}

/* ---- 都一样的：开表单、保存、接话 ---- */
const kfTx = (b, t, rows, btns) => kyCard(b, [{ ok: 1, t }].concat(rows || []), btns, 'kfok');
// o：{ form(先填的) 回填好的，取消回 null（KF.d 是没填完的）, save(填好的) }
async function kfRun(b, a, o) {
	const v = a.re ? a.f : await o.form(a.f); if (v === undefined) return false; const go = (f, re) => kyRun([Object.assign({}, a, { f, re })]);
	if (!v) { kyTx(b, '已取消'); const d = KF.d; KF.d = null; if (d) kyChips(b, [['继续填写', () => go(d)]]); return false; }
	let r; try { r = await kyDo(b, '正在保存', () => o.save(v)); } catch (e) { kyCard(b, [{ bad: 1, t: '保存失败', sub: e.message }], [['修改', () => go(v), 1], ['重试', () => go(v, 1)]]); return false; }
	return o.said(r, v);
}
// 开一张锁住的弹窗。def.get()：取消时填到哪；done(v) 填好了
const kfSheet = (def, on, get) => modal(`<div class="lqpg">${lqPgHtml({ nox: 1, foot: '<button class="btn" type="button" data-no>取消</button><button class="btn primary" type="button" data-ok>保存</button>', ...def })}</div>`, (m, close) => {
	m.dataset.lock = '1'; const el = m.querySelector('.lqpg'); el.style.setProperty('--k', def.k ? `var(--lq${def.k})` : 'var(--text)');
	const G = on(el, close, m); el.addEventListener('click', (e) => { if (e.target.closest('[data-no]')) { KF.d = (get || G.get)(); close(null); } else if (e.target.closest('[data-ok]')) G.ok(); }); lqSlide(m);
}, { cls: 'nar pgs' });
const kfErr = (i, t) => { const f = i.closest('.lqfd'); f.classList.toggle('er', !!t); i.setAttribute('aria-invalid', !!t); if (t) { f.querySelector('.lqem span').textContent = t; lqShake(f.firstElementChild); i.focus(); } };
const kfIn = (id, n, at, eye) => `<div class="lqfd"><div class="lqfi kffi"><span>${n}</span><input class="input${eye ? ' ps' : ''}" id="${id}" aria-label="${n}" autocomplete="${eye ? 'new-password' : 'off'}" autocapitalize="off" spellcheck="false" ${at}>${eye ? '<button type="button" class="lqps" data-eye>显示</button>' : ''}</div><div class="lqem"><span role="alert"></span></div></div>`;
const kfEye = (el) => { const b = el.querySelector('[data-eye]'); if (b) b.onclick = () => { const i = b.parentElement.querySelector('input'), s = i.type === 'password'; i.type = s ? 'text' : 'password'; b.textContent = s ? '隐藏' : '显示'; }; };
const kfSeg = (l, k) => `<div class="lqch lqseg"><i class="sb" style="width:calc((100% - 6px)/${l.length});opacity:1;transform:translateX(${k * 100}%)"></i>${l.map((t, i) => `<button type="button" class="${i === k ? 'on' : ''}" data-sg="${i}">${esc(t)}</button>`).join('')}</div>`;
const kfNote = (t) => (t ? `<p class="muted sbcut">${esc(t)}</p>` : '');

/* ---- 修改 Wi-Fi ---- */
const kfWifi = (R, same, x, note) => {
	let k = Math.max(0, same ? 0 : R.findIndex((r) => (x.bd ? r.name.includes(x.bd === '5' ? '5' : '2.4') : r.id === x.id))); const keep = {};
	return kfSheet({ ic: '<path d="M5 12.500a10 10 0 0 1 14 0M8.500 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><path d="M12 19.500h.01"/>', t: '修改 Wi-Fi', body: `${!same && R.length > 1 ? kfSeg(R.map((r) => r.name), k) : ''}<div class="kffs">${kfIn('kfN', '名称', 'maxlength="32"')}${kfIn('kfP', '密码', 'type="password" maxlength="64"', 1)}</div>${kfNote(note)}` }, (el, close) => {
		const N = el.querySelector('#kfN'), P2 = el.querySelector('#kfP'), pf = P2.closest('.lqfd'), noKey = (r) => /^(?:ent|wep)$/.test(r.wifi.kind);
		const show = (v) => { const r = R[k]; N.value = v && v.nm ? v.nm : r.wifi.ssid; P2.value = (v && v.pw) || ''; P2.placeholder = r.wifi.key ? '••••••••' : '无密码'; pf.classList.toggle('hidden', noKey(r)); kfErr(N, ''); kfErr(P2, ''); }, get = () => ({ id: R[k].id, nm: N.value.trim(), pw: P2.value });
		show(x); kfEye(el); N.oninput = () => kfErr(N, ''); P2.oninput = () => kfErr(P2, ''); N.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) P2.focus(); };
		el.addEventListener('click', (e) => { const s = e.target.closest('[data-sg]'); if (!s || +s.dataset.sg === k) return; keep[k] = get(); k = +s.dataset.sg; el.querySelector('.lqseg .sb').style.transform = `translateX(${k * 100}%)`; $$('[data-sg]', el).forEach((b) => b.classList.toggle('on', b === s)); show(keep[k]); });
		const ok = () => { const v = get(), a = !v.nm ? '请输入名称' : wfBytes(v.nm) > 32 ? '名称过长 最多 32 个字节（中文约 10 个字）' : '', w = v.pw && wfKeyMsg(v.pw), p = w ? '密码' + w : ''; kfErr(N, a); kfErr(P2, p); if (a || p) return (a ? N : P2).focus(); if (v.nm === R[k].wifi.ssid && !v.pw) return toast('无修改'); close(v); };
		P2.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) ok(); }; return { get, ok };
	});
};
KY_DO.wifiset = async function (b, a) {
	const d = await kyDo(b, '正在查看', () => P('wifi_get')), R = (d.radios || []).filter((r) => r.wifi);
	if (d.none || !R.length) { kyTx(b, d.none === 'nocfg' ? '路由器没有无线配置 可能没有无线网卡或未安装无线驱动' : '未检测到无线网卡'); return; }
	if (d.pending) { kyTx(b, '刚修改了' + d.pending.what + ' 等待确认 ' + d.pending.left + ' 秒后未确认则恢复原来的设置'); kyChips(b, [kyPage('wifi')]); return; }
	const same = R.length > 1 && !!d.same;
	return kfRun(b, a, {
		form: (f) => kfWifi(R, same, f || a, '保存后 Wi-Fi 会断开\n所有设备需要重新连接'),
		save: async (v) => { const l = (same ? R : R.filter((r) => r.id === v.id)).map((r) => { const q = { id: r.id }; if (v.nm !== r.wifi.ssid) q.ssid = v.nm; if (v.pw) q.key = v.pw; return q; }).filter((q) => Object.keys(q).length > 1), r = await P('wifi_set', { radios: l }, 20000); r.kn = l.some((q) => 'ssid' in q); return r; },
		said: async (r, v) => {
			const n = r.kn && v.pw ? '名称和密码' : v.pw ? '密码' : '名称'; if (!r.changed) return kyTx(b, '无修改');
			const kept = r.token ? await new Promise((ok) => wfConfirm(r.token, r.wait + 2, v.nm, null, null, ok)) : true;
			if (kept) kfTx(b, '已更换 Wi-Fi ' + n); else kyTx(b, '已恢复原来的 Wi-Fi 设置');
		},
	});
};

/* ---- 访客 Wi-Fi 密码 ---- */
const kfGuest = (g, x) => {
	let fx = x.fx != null ? +x.fx : g.fixed ? 1 : 0; const warn = g.on ? `Wi-Fi 会断开几秒${g.devs ? `\n连接它的 ${g.devs} 台访客设备需要重新输入密码` : ''}` : '';
	return kfSheet({ ic: '<path d="M15 7a4 4 0 1 1-3.500 6L5 19.500H2.500V17L9 10.500A4 4 0 0 1 15 7z"/>', t: '访客 Wi-Fi 密码', body: `${kfSeg(['每次开启更换', '固定'], fx)}<div class="kfgr${fx ? ' on' : ''}"${fx ? '' : ' inert'}><div>${kfIn('kfP', '密码', 'maxlength="63" placeholder="8 到 63 位"')}</div></div>${kfNote(warn)}` }, (el, close) => {
		const P2 = el.querySelector('#kfP'), w = el.querySelector('.kfgr'); P2.value = x.pw || (g.fixed && x.pw == null ? g.key || '' : ''); P2.oninput = () => kfErr(P2, ''); const get = () => ({ fx, pw: P2.value });
		el.addEventListener('click', (e) => { const s = e.target.closest('[data-sg]'); if (!s || +s.dataset.sg === fx) return; fx = +s.dataset.sg; el.querySelector('.lqseg .sb').style.transform = `translateX(${fx * 100}%)`; $$('[data-sg]', el).forEach((b) => b.classList.toggle('on', b === s)); w.classList.toggle('on', !!fx); w.inert = !fx; if (fx) P2.focus({ preventScroll: true }); });
		const ok = () => { const k = P2.value; if (fx) { const t = k.length < 8 || k.length > 63 ? '密码长度为 8 到 63 位' : !/^[ -~]+$/.test(k) ? '密码仅限英文字母、数字和英文符号' : ''; kfErr(P2, t); if (t) return; } if (fx ? g.fixed && k === g.key : !g.fixed && !g.on) return toast('无修改'); close({ fx, pw: fx ? k : '' }); };
		P2.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) ok(); }; return { get, ok };
	});
};
KY_DO.guestset = async function (b, a) {
	const g = GU.d = await kyDo(b, '正在查看', () => P('guest_get')); if (!g.can && !g.on) { kyTx(b, g.why); return; }
	return kfRun(b, a, {
		form: (f) => kfGuest(g, f || a), save: (v) => P('guest_cfg', { key: v.fx ? v.pw : null }, 20000),
		said: (r, v) => { GU.d = r; guRender(); kfTx(b, v.fx || r.on ? '已更换访客 Wi-Fi 密码' : '已改为每次开启时更换', r.on || v.fx ? [{ t: '密码', s: r.key, mono: 1, sec: 1 }] : null, r.on ? [['二维码', guQr]] : null); },
	});
};

/* ---- 设置分流 ---- */
// 所有能选的：分流里有的软件、自己加的、官网表里的。{ k 种类, id, n 名字, t 现在的去向, m 用来搜的 }
function kfApps() { const d = SPL.d, have = new Set(), l = []; for (const [id, c] of Object.entries(d.capp || {})) l.push({ k: 'capp', id, n: c.name, t: c.t || '', doms: c.doms }); for (const a of d.apps || []) { have.add(a.id); const t = SPL.tbl && SPL.tbl.byId.get(a.id); l.push({ k: 'app', id: a.id, n: a.name, en: t && t[2], py: t && t[4], t: (d.app || {})[a.id] || '', doms: a.doms }); } if (SPL.tbl) for (const a of SPL.tbl.apps) if (a[3] !== 'sys' && !have.has(a[0])) l.push({ k: 'app', id: a[0], n: a[1], en: a[2], py: a[4], t: '', doms: a[5] }); return l; }
const kfDom = (s) => { const m = /^(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:[/:?].*)?$/i.exec(String(s || '').trim()); return m ? m[1].toLowerCase() : ''; };
const kfSite = (dm) => { const t = (SPL.d.site || {})[dm]; return { k: 'site', id: dm, n: dm, t: t || '', doms: [dm] }; };
const kfFind = (q) => { q = String(q || '').trim().toLowerCase(); return q ? kfApps().map((x) => [splScore(q, x.n, x.en, x.py, x.doms), x]).filter((x) => x[0]).sort((x, y) => y[0] - x[0]) : []; };
// 去向：地区 → 这个地区延迟最低的
const kfBest = (rg) => (SPL.d.nodes || []).filter((n) => !n.p && (SPL_REG[n.reg] || '') === rg && n.d !== 0).sort((x, y) => (x.d > 0 ? x.d : 1e9) - (y.d > 0 ? y.d : 1e9))[0];
const kfRow = (k, t, v, un) => `<button type="button" class="lqrow kfrow" data-kf="${k}"><span>${t}</span><em class="ell${un ? '' : ' v'}">${esc(v)}</em>${KF_CH}</button>`;
function kfSplit(x0, miss) {
	let x = x0.x || null, t = x0.t; const d = SPL.d, two = !!((d.cap || {}).two && d.main), cur = () => (t !== undefined ? t : x ? x.t : '');
	const rows = () => kfRow('x', '网站或软件', x ? x.n : '请选择', !x) + kfRow('t', '去向', splName(cur()), 0);
	return kfSheet({ ic: LQ_IC.px, t: '设置分流', body: `<div class="kfrs">${rows()}</div>${kfNote(miss)}` }, (el, close, m) => {
		const box = el.querySelector('.kfrs'), set = (k, v) => { const r = box.querySelector(`[data-kf="${k}"] em`); r.classList.add('v'); lqTxt(r, v); }, upd = () => { if (x) set('x', x.n); set('t', splName(cur())); };
		const pickX = () => lqPush(m, { t: '网站或软件', body: '<input class="input spcq" type="search" placeholder="搜索软件或输入网址" aria-label="搜索软件或输入网址" autocapitalize="off" autocomplete="off" spellcheck="false"><div class="spcrows kfl"></div>', on(p, done) {
			const q = p.querySelector('input'), L = p.querySelector('.kfl'); let l = [];
			const draw = () => { const dm = kfDom(q.value), s = q.value.trim(); l = (dm ? [kfSite(dm)] : []).concat(s ? kfFind(s).map((y) => y[1]) : Object.keys(d.site || {}).map(kfSite).concat(kfApps())).slice(0, 40); L.innerHTML = l.map((y, i) => `<button class="spcn${x && y.k === x.k && y.id === x.id ? ' on' : ''}" type="button" data-i="${i}"><span class="ell">${esc(y.n)}</span>${y.t ? `<span class="spcms x">${esc(splName(y.t))}</span>` : ''}</button>`).join('') || '<div class="empty">未找到</div>'; };
			q.value = x || !x0.q ? '' : x0.q; q.oninput = draw; draw(); L.onclick = (e) => { const y = e.target.closest('[data-i]'); if (!y) return; x = l[+y.dataset.i]; upd(); done(); };
		} });
		const pickT = () => lqPush(m, { t: '去向', body: `<div class="spctop${two ? ' three' : ''}">${[['', '跟随全局'], ['DIRECT', '直连'], ...(two ? [['PROXY', '代理']] : [])].map(([v, n]) => `<button class="spctb${v === cur() ? ' on' : ''}" type="button" data-t="${v}">${n}</button>`).join('')}</div>${two || !(d.nodes || []).length ? '' : '<input class="input spcq" type="search" placeholder="搜索节点名或地区" aria-label="搜索节点名或地区" autocapitalize="off" autocomplete="off" spellcheck="false"><div class="spcrows kfl"></div>'}`, on(p, done) {
			const q = p.querySelector('input'), L = p.querySelector('.kfl'), N = (d.nodes || []).filter((n) => !n.p).sort((a, b) => (a.d > 0 ? a.d : 1e9) - (b.d > 0 ? b.d : 1e9)), rn = (n) => SPL_REG[n.reg] || '';
			const draw = () => { const s = q.value.trim().toLowerCase(), l = N.filter((n) => !s || (n.n + ' ' + rn(n)).toLowerCase().includes(s)); L.innerHTML = l.map((n) => `<button class="spcn${n.n === cur() ? ' on' : ''}${n.d === 0 ? ' dim' : ''}" type="button" data-t="${esc(n.n)}"><span class="ell">${esc(n.n)}</span>${n.d > 0 ? `<span class="spcms ${splMsC(n.d)}">${n.d} ms</span>` : n.d === 0 && d.live ? '<span class="spcms x">无法连接</span>' : ''}</button>`).join('') || '<div class="empty">未找到</div>'; };
			if (q) { q.oninput = draw; draw(); } p.addEventListener('click', (e) => { const y = e.target.closest('[data-t]'); if (!y) return; t = y.dataset.t; upd(); done(); });
		} });
		box.addEventListener('click', (e) => { const r = e.target.closest('[data-kf]'); if (r) (r.dataset.kf === 'x' ? pickX : pickT)(); });
		return { get: () => ({ x, t, q: x0.q }), ok: async () => { if (!x) { lqShake(box.firstElementChild); return toast('选择网站或软件', true); } const v = cur(); if (v === x.t) return toast('无修改'); if (!(await splBypOk(x.k, x.id, v, x.n, x.doms))) return; close({ x, t: v }); } };
	});
}
KY_DO.split = async function (b, a) {
	const px = pxAct(); if (!px) { kyTx(b, '未安装代理插件'); kyChips(b, [kyPage('store')]); return; }
	const d = SPL.d = await kyDo(b, '正在查看', () => P('split_get', {}, 20000).then(async (z) => { SPL.d = z; if (z.kind) await splTbl().catch(() => null); return z; }));
	if (!d.kind) { kyTx(b, '当前代理插件不支持分流'); return; }
	if ((d.cap || {}).need === 'shunt') { kyTx(b, SPL_PX(d) + ' 的主节点需要更换为分流节点'); kyChips(b, [kyPage('split')]); return; }
	let f = a.f, miss = '';
	if (!f) { // 说过的先填好；没对上的留着让他选
		f = { q: a.q || '' }; if (a.site) f.x = kfSite(a.site); else if (a.q) { const l = kfFind(a.q); if (l.length && (l[0][0] >= 90 || (l.length === 1 && l[0][0] >= 70))) f.x = l[0][1]; }
		const two = !!(d.cap || {}).two; if (a.to != null && (a.to !== 'PROXY' || two)) f.t = a.to; else if (two && (a.rg || a.node)) miss = String(d.cap.lim || '').split('\n')[0]; else if (a.rg) { const n = kfBest(a.rg); if (n) f.t = n.n; else miss = '没有「' + a.rg + '」的节点'; } else if (a.node && (d.nodes || []).some((n) => n.n === a.node && !n.p)) f.t = a.node;
	}
	return kfRun(b, a, {
		form: (y) => kfSplit(y || f, miss),
		save: async (v) => { const { x, t } = v, ov = (SPL.d.ov || {})[x.k + ':' + x.id]; if (ov && !ov.part) throw new Error('覆写中设置为「' + splName(ov.t) + '」 以覆写为准'); return P('split_set', { [x.k]: x.k === 'site' ? { d: x.id, t } : { id: x.id, t } }, 30000); },
		said: (r, v) => { SPL.d = r; const w = r.pending ? splWhen(r, '生效') : ''; kfTx(b, v.x.n + ' 的去向已更换为「' + splName(v.t) + '」', w ? [{ t: w }] : null, r.pending && (!r.why || r.why === 'mem') ? [['现在重启', async () => { const c = kyRow(); if (!(await kyOk(c, '重启 ' + SPL_PX(r), '断网十几秒', '重启'))) return; try { await P('split_restart'); kyTx(c, '正在重启 ' + SPL_PX(r)); } catch (e) { kyErr(c, e.message); } }]] : null); },
	});
};

/* ---- 上网计划：用设备页那张 24 小时圈（39-plan.js planPg） ---- */
KY_DO.plan = async function (b, a) {
	let m = (a.dev || [])[0]; if (!m || a.dev.length > 1) { const l = (m ? a.dev.map(kyDev) : KY.devs.slice().sort((x, y) => (y.online ? 1 : 0) - (x.online ? 1 : 0))).slice(0, 8); if (!l.length) { kyTx(b, '没有能选的设备'); return; } const v = await kyAsk(b, '选择设备', kyDevOpt(l), kyHearDev('plan', l)); if (!v) { kyTx(b, '已取消'); return false; } m = v[0]; }
	a.dev = [m]; const d = kyDev(m); PZ = await P('pause_list');
	return kfRun(b, a, {
		form: (f) => new Promise((ok) => { const o = { pre: f || a.sp || {}, v: null }; lqSheet(Object.assign(planPg(d, o), { nox: 1 })).then(() => { if (!o.v) KF.d = o.get(); ok(o.v); }); const q = document.querySelectorAll('.modal'), z = q[q.length - 1]; if (z) z.dataset.lock = '1'; }),
		save: (v) => P('pause_set', { mac: m, name: d.name || undefined, plan: v.plan }),
		said: (r, v) => { PZ = r; renderPz(); loadDev().catch(() => {}); kfTx(b, '已保存「' + kyN(m) + '」的上网计划', [{ t: v.s }]); },
	});
};

/* ---- 定时重启、定时关 Wi-Fi ---- */
const kfSched = (w, x, sta) => {
	const isR = w === 'reboot'; let dd = (x.d || [1, 2, 3, 4, 5, 6, 7]).slice(), T = [x.from, x.to];
	return kfSheet({ ic: LQ_IC.pl, k: 3, t: isR ? '定时重启' : '定时关 Wi-Fi', body: `<div class="lqwk" role="group" aria-label="星期">${PL_WD.map((n, k) => `<button type="button" data-wk="${k + 1}">${n}</button>`).join('')}</div><div class="${isR ? 'kfone' : ''}">${lqNf(isR ? [['时间', 'type="time" aria-label="时间"', '']] : [['关闭', 'type="time" aria-label="关闭"', ''], ['开启', 'type="time" aria-label="开启"', '']])}</div>${kfNote(isR ? '' : sta ? '正在使用无线中继上网 到时间不会关闭' : '关闭时连接 Wi-Fi 的设备会断开')}` }, (el, close) => {
		const N = lqFields(el, (k, t) => { if (lqMin(t) == null) return; T[k] = t; N.time(k, t); N.ok(); }), wk = () => $$('.lqwk button', el).forEach((y) => { const o = dd.includes(+y.dataset.wk); y.classList.toggle('on', o); y.setAttribute('aria-pressed', o); });
		N.l.forEach((_, k) => N.time(k, T[k])); wk(); el.addEventListener('click', (e) => { const y = e.target.closest('[data-wk]'); if (!y) return; const n = +y.dataset.wk; dd = dd.includes(n) ? dd.filter((z) => z !== n) : [...dd, n].sort(); lqBuzz(3); wk(); });
		const get = () => ({ d: dd, from: T[0], to: T[1] }); return { get, ok: () => { if (!dd.length) { lqShake(el.querySelector('.lqwk')); return toast('至少选择一天', true); } if (!isR && T[0] === T[1]) { N.bad(1); return toast('关闭和开启时间不能相同', true); } close(get()); } };
	});
};
KY_DO.sched = async function (b, a) {
	if (!/^(?:reboot|wifi)$/.test(a.w || '')) { if (a.w === 'led') { kyTx(b, '定时的在特色功能里设'); kyChips(b, [kyPage('auto')]); return; } const v = await kyAsk(b, '请选择要做的事', [['定时重启', 'reboot'], ['定时关 Wi-Fi', 'wifi']]); if (!v) { kyTx(b, '已取消'); return false; } a.w = v; }
	const isR = a.w === 'reboot', S0 = SCH.d = await kyDo(b, '正在查看', () => P('sched_get')), c = S0[a.w] || {}, js = (l) => l.map((x) => x % 7), ds = (l) => (l || []).map((x) => x || 7).sort(), sp = a.sp || {};
	const f = { d: sp.d || (c.on && c.days ? ds(c.days) : undefined), from: sp.from || (isR ? c.at : c.off) || (isR ? '04:00' : '23:00'), to: sp.to || c.on_at || '07:00' };
	return kfRun(b, a, {
		form: (y) => kfSched(a.w, y || f, !isR && S0.sta), save: (v) => P('sched_set', { [a.w]: isR ? { on: true, days: js(v.d), at: v.from } : { on: true, days: js(v.d), off: v.from, on_at: v.to } }),
		said: (r, v) => { SCH.d = r; schRender(); kfTx(b, isR ? '已开启定时重启 ' + schDays(js(v.d).sort()) + ' ' + v.from : '已开启定时关 Wi-Fi ' + schDays(js(v.d).sort()) + ' ' + v.from + '–' + v.to); },
	});
};
