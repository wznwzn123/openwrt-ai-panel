
/* ---------- 6.0 第 14 项：Wi-Fi 设置 ----------
 * 每个频段一张卡片：开关、名字、密码、隐藏、信道。两个频段名字和密码一样时合成一份（「用同一个名字」）。
 * 保存后新设置马上生效，弹出小卡片倒数 90 秒：点「保留」才算数，不点路由器自己改回原来的（cmcp-netguard）。
 * 手机连着这个 Wi-Fi 时会断开，重新连上后打开面板，卡片还在（记在 rp_ng）。 */
const WF = { d: null, same: false, keys: {}, show: {} };
const WF_WEAK = ['12345678', '123456789', '1234567890', '87654321', '12341234', '11223344', '12344321', '123123123', '147258369', '1qaz2wsx', 'qwertyui', 'qwerty123', 'asdfghjk', 'password', 'password1', 'passw0rd', 'abcd1234', 'abc12345', 'a1234567', 'admin123', 'wifi1234', 'iloveyou', '5201314520', '520520520', '1314520520', 'woaini1314'];
function wfKeyMsg(k) {
	if (/^[0-9a-fA-F]{64}$/.test(k)) return '';
	if (k.length < 8) return '至少 8 位';
	if (k.length > 63) return '最多 63 位';
	if (!/^[ -~]+$/.test(k)) return '仅限英文字母、数字和英文符号';
	const l = k.toLowerCase(), d = [...l].slice(1).map((c, i) => c.charCodeAt(0) - l.charCodeAt(i));
	if (WF_WEAK.includes(l) || d.every((x) => x === 0) || d.every((x) => x === 1) || d.every((x) => x === -1)) return '过于简单';
	return '';
}
function wfStrength(k) {
	if (!k) return null;
	const bad = wfKeyMsg(k); if (bad) return { t: bad, c: 'bad' };
	const n = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^a-zA-Z0-9]/].filter((r) => r.test(k)).length;
	return k.length >= 12 && n >= 3 ? { t: '强', c: 'good' } : k.length >= 10 && n >= 2 ? { t: '中', c: '' } : { t: '弱', c: 'warn' };
}
const wfBytes = (s) => new TextEncoder().encode(s).length;
const wfMain = () => (WF.d?.radios || []).filter((r) => r.wifi);
async function loadWifi() {
	const [d, g] = await Promise.all([P('wifi_get'), P('guest_get').catch(() => null)]);
	GU.d = g;
	WF.d = d; WF.keys = {}; WF.show = {};
	const ms = wfMain();
	WF.same = ms.length > 1 && !!d.same;
	setStatus(true, '在线');
	wfRender(); guRender();
	if (d.pending && d.pending.token && !document.querySelector('.modal[data-ng]')) { const o = wfSaved(); wfConfirm(d.pending.token, d.pending.left, o && o.tok === d.pending.token ? o.ssid : null, d.pending.what); }
}
function wfRender() {
	const d = WF.d, box = $('wfBody');
	$('wfPend').innerHTML = d?.pending && !d.pending.token ? `<div class="notice w" style="margin-top:12px">刚修改了${esc(d.pending.what)} 等待确认 ${d.pending.left} 秒后未确认则恢复原来的设置</div>` : '';
	if (d?.none) {
		$('wfPill').textContent = '无 Wi-Fi';
		box.innerHTML = `<section class="card empty">${d.none === 'nocfg' ? '路由器没有无线配置 可能没有无线网卡或未安装无线驱动' : '未检测到无线网卡'}</section>`;
		$('wfBar').classList.add('hidden');
		return;
	}
	const R = d.radios || [], on = R.filter((r) => r.on).length;
	$('wfPill').textContent = on ? (R.length > 1 ? `已开启 ${on} 个` : '已开启') : '均已关闭';
	$('wfPill').className = 'pill' + (on ? ' good' : '');
	const ms = wfMain();
	const sw = (k, v, label, dis) => `<label class="sw"><input type="checkbox" data-wf="${k}"${v ? ' checked' : ''}${dis ? ' disabled' : ''} aria-label="${esc(label)}"><i></i></label>`;
	const first = ms[0]?.id;
	const card = (r) => {
		const w = r.wifi, shared = WF.same && r.id !== first;
		const head = `<div class="wfhd"><div><b>${esc(r.name)}</b><span class="muted">${!w ? (r.sta != null ? '正在中继 已连接「' + esc(r.sta) + '」' : '没有家里网络的 Wi-Fi') : r.on ? (r.channel === 'auto' ? '信道自动' : '信道 ' + r.channel) : '关着'}</span></div>${w ? sw('on', r.on, r.name + ' 开关') : ''}</div>`;
		if (!w) return `<section class="card wfc" data-r="${esc(r.id)}">${head}</section>`;
		const k = w.kind, pw = k === 'ent' ? '<span class="val">企业认证</span>' : k === 'wep' ? '<span class="val">WEP</span>'
			: `<div class="wfpw"><input class="input" data-wf="key" type="${WF.show[r.id] ? 'text' : 'password'}" autocomplete="new-password" autocapitalize="off" spellcheck="false" placeholder="${w.key ? '••••••••' : '无密码'}" value="${esc(WF.keys[r.id] ?? '')}" aria-label="${esc(r.name)} 密码">${w.key || WF.keys[r.id] != null ? `<button class="btn sm" data-wf="eye">${WF.show[r.id] ? '隐藏' : '显示'}</button>` : ''}</div><div class="wfst" data-st></div>`;
		const ch = r.chans.length ? `<select class="input wfch" data-wf="channel" aria-label="${esc(r.name)} 信道"><option value="auto"${r.channel === 'auto' ? ' selected' : ''}>自动</option>${r.chans.map((c) => `<option value="${c}"${r.channel === c ? ' selected' : ''}>${c}</option>`).join('')}</select>` : '';
		return `<section class="card wfc${r.on ? '' : ' off'}" data-r="${esc(r.id)}">${head}
			${shared ? `<div class="fld row"><div class="lb"><b>名字和密码</b></div><span class="val muted">同 ${esc(ms[0].name)}</span></div>` : `
			<div class="fld"><div class="lb"><b>名字</b></div><div class="ctl"><input class="input" data-wf="ssid" maxlength="32" autocapitalize="off" spellcheck="false" value="${esc(w.ssid)}" aria-label="${esc(r.name)} 名字"></div><div class="wfst" data-sn></div></div>
			<div class="fld"><div class="lb"><b>密码</b></div><div class="ctl">${pw}</div></div>
			<label class="fld row"><div class="lb"><b>隐藏名字</b></div>${sw('hidden', w.hidden, '隐藏名字')}</label>`}
			${ch ? `<div class="fld row"><div class="lb"><b>信道</b></div>${ch}</div>` : ''}
		</section>`;
	};
	box.innerHTML = (ms.length > 1 ? `<section class="card wfsame"><label class="kv aswon"><span><b>${ms.map((r) => r.name).join(' 和 ')} 用同一个名字</b></span>${sw('same', WF.same, '用同一个名字和密码')}</label></section>` : '')
		+ R.map(card).join('');
	wfDirty();
}
// 跟现在的比，改了哪些（合成一份时，第一个频段的名字、密码、隐藏也用到其他频段）
function wfDiff() {
	const out = [], ms = wfMain(), first = ms[0];
	let err = '';
	const val = (id, k) => $('wfBody').querySelector(`.wfc[data-r="${CSS.escape(id)}"] [data-wf="${k}"]`);
	// 新输入的密码（跟原来的一样、没填，都算没改）
	const kNew = (id) => { const k = val(id, 'key'); return k && k.value !== '' && k.value !== WF.keys[id] ? k.value : null; };
	for (const r of WF.d?.radios || []) {
		if (!r.wifi) continue;
		const q = { id: r.id }, src = WF.same ? first : r;
		const on = val(r.id, 'on'); if (on && on.checked !== r.on) q.on = on.checked;
		const ch = val(r.id, 'channel'); if (ch && String(ch.value) !== String(r.channel)) q.channel = ch.value === 'auto' ? 'auto' : +ch.value;
		const s = val(src.id, 'ssid'), h = val(src.id, 'hidden');
		if (s) { const v = s.value.trim(); if (v !== r.wifi.ssid) { q.ssid = v; if (!v) err = 'Wi-Fi 名字不能为空'; else if (wfBytes(v) > 32) err = 'Wi-Fi 名字过长 最多 32 个字节（中文约 10 个字）'; } }
		let key = kNew(src.id);
		// 刚打开「用同一个名字」：其他频段换成第一个频段的密码
		if (key == null && WF.same && r.id !== first.id && !WF.d.same && WF.keys[first.id]) key = WF.keys[first.id];
		if (key != null) { q.key = key; const m = wfKeyMsg(key); if (m) err = '密码' + m; }
		if (h && h.checked !== r.wifi.hidden) q.hidden = h.checked;
		if (Object.keys(q).length > 1) out.push(q);
	}
	return { list: out, err };
}
function wfDirty() {
	const box = $('wfBody');
	box.querySelectorAll('.wfc').forEach((c) => {
		const k = c.querySelector('[data-wf="key"]'), st = c.querySelector('[data-st]');
		if (k && st) { const s = k.value && k.value !== WF.keys[c.dataset.r] ? wfStrength(k.value) : null; st.innerHTML = s ? `<span class="pill ${s.c}">${s.c === 'bad' ? esc(s.t) : '强度 ' + s.t}</span>` : ''; }
		const n = c.querySelector('[data-wf="ssid"]'), sn = c.querySelector('[data-sn]');
		if (n && sn) { const b = wfBytes(n.value.trim()); sn.innerHTML = b > 32 ? '<span class="pill bad">过长</span>' : ''; }
	});
	const { list } = wfDiff(), n = list.reduce((a, q) => a + Object.keys(q).length - 1, 0);
	$('wfBar').classList.toggle('hidden', !n);
	$('wfN').textContent = n + ' 项修改';
}
$('wfBody').addEventListener('input', wfDirty);
$('wfBody').addEventListener('change', async (e) => {
	const t = e.target;
	if (t.dataset.wf === 'same') {
		const ms = wfMain();
		if (t.checked) {
			// 合成一份：先拿第一个频段的密码，保存时一起用到其他频段
			try { const k = (await P('wifi_key', { id: ms[0].id })).key; WF.keys[ms[0].id] = k; } catch (x) { t.checked = false; return toast(x.message, true); }
		}
		WF.same = t.checked;
		wfRender();
		return;
	}
	if (t.dataset.wf === 'on') t.closest('.wfc').classList.toggle('off', !t.checked);
	wfDirty();
});
$('wfBody').addEventListener('click', async (e) => {
	const b = e.target.closest('[data-wf="eye"]'); if (!b) return;
	e.preventDefault();
	const id = b.closest('.wfc').dataset.r, i = b.closest('.wfc').querySelector('[data-wf="key"]');
	if (WF.show[id]) { WF.show[id] = false; i.type = 'password'; b.textContent = '显示'; return; }
	if (WF.keys[id] == null) {
		b.disabled = true;
		try { WF.keys[id] = (await P('wifi_key', { id })).key; } catch (x) { b.disabled = false; return toast(x.message, true); }
		b.disabled = false;
		if (!i.value) i.value = WF.keys[id];
	}
	WF.show[id] = true; i.type = 'text'; b.textContent = '隐藏';
	wfDirty();
});
$('wfUndo').addEventListener('click', () => { WF.same = wfMain().length > 1 && !!WF.d?.same; WF.keys = {}; WF.show = {}; wfRender(); });
$('wfSave').addEventListener('click', async () => {
	const { list, err } = wfDiff();
	if (err) return toast(err, true);
	if (!list.length) return;
	const R = WF.d.radios, nm = (id) => R.find((r) => r.id === id)?.name || id;
	const offs = list.filter((q) => q.on === false).map((q) => nm(q.id));
	const left = R.filter((r) => r.wifi && (list.find((q) => q.id === r.id && 'on' in q)?.on ?? r.on));
	const lines = [];
	if (list.some((q) => 'ssid' in q || 'key' in q)) lines.push('连接这个 Wi-Fi 的手机和电脑会断开 需要用新' + (list.some((q) => 'ssid' in q) && list.some((q) => 'key' in q) ? '名字和新密码' : list.some((q) => 'key' in q) ? '密码' : '名字') + '重新连接');
	if (offs.length) lines.push(left.length ? `关闭 ${offs.join('、')} 后 连接它的设备会断开` : '所有 Wi-Fi 都关闭后 只能用网线连接路由器 或在外面从官网打开面板');
	if (list.some((q) => 'channel' in q) && !lines.length) lines.push('更换信道时 Wi-Fi 断开几秒');
	lines.push('保存后请在 90 秒内点按「保留」 否则自动恢复原来的设置');
	if (!(await confirmBox('保存 Wi-Fi 设置', lines.join('\n'), '保存', !left.length))) return;
	const btn = $('wfSave'); btn.disabled = true;
	try {
		const r = await P('wifi_set', { radios: list }, 20000);
		if (!r.changed) { toast('无修改'); return loadWifi(); }
		const ms = wfMain(), q0 = list.find((q) => 'ssid' in q || 'key' in q);
		const ssid = q0 ? (q0.ssid ?? R.find((x) => x.id === q0.id).wifi.ssid) : null;
		wfConfirm(r.token, r.wait + 2, ssid && ms.length ? ssid : null);
	} catch (x) { toast(x.message, true); }
	finally { btn.disabled = false; }
});
// 倒数卡片：点「保留」/「改回去」；连不上路由器时留着卡片，连上新 Wi-Fi 再点
// what：路由器记的「改的是什么」（Wi-Fi 设置 / 访客 Wi-Fi）；after：点了「保留」以后接着做的（比如出访客二维码）
// end：不管怎么收场都叫一次，true = 保留了（对话里接话用）
function wfConfirm(tok, secs, ssid, what, after, end) {
	if (document.querySelector('.modal[data-ng]')) return end && end(false);
	const until = Date.now() + Math.max(0, +secs || 0) * 1000, gu = what === '访客 Wi-Fi';
	// 各处的文案：标题、倒数后面的字、点「保留」后、没确认自动改回后
	const T = gu ? { h: '访客网络已添加 家里是否可以上网', s: '秒后自动撤销', kept: '访客 Wi-Fi 已开启', auto: '未确认 访客 Wi-Fi 已撤销', back: '撤销', going: '正在撤销访客 Wi-Fi' }
		: what === '端口转发' ? { h: '是否保留新的端口转发', kept: '已保留', auto: '未确认 端口转发已恢复原来的设置' }
		: what === '上网设置' ? { h: '是否可以上网', kept: '已保留新的上网设置', auto: '未确认 已恢复原来的上网设置' }
		: what === '无线中继' ? { h: '是否保留新的中继设置', kept: '已保留', auto: '未确认 中继设置已恢复', note: '手机断开时 请重新连接 Wi-Fi 后点按「保留」' }
		: what === 'AI' ? { h: '是否保留 AI 修改的设置', kept: '已保留', auto: '没有设备连接 正在恢复原来的设置', note: '有设备连接后自动保留' }
		: what === '局域网设置' ? { h: '是否保留新的局域网设置', kept: '已保留新的局域网设置', auto: '未确认 已恢复原来的局域网设置', note: '手机断开时 请重新连接 Wi-Fi 后点按「保留」' }
		: { h: '是否保留新的 Wi-Fi 设置', kept: '已保留新的 Wi-Fi 设置', auto: '未确认 已恢复原来的 Wi-Fi 设置' };
	store.set('rp_ng', JSON.stringify({ tok, until, ssid, what }));
	const done = (msg, kept) => { if (end) { end(!!kept); msg = ''; } store.del('rp_ng'); if (msg) toast(msg); if (['wifi', 'pf', 'wan', 'lanset', 'wisp'].includes(page)) setTimeout(() => refresh(), 600); };
	modal(`<h3>${T.h}</h3>
		<div class="wfcd"><b data-n>${Math.ceil((until - Date.now()) / 1000)}</b><span>${T.s || '秒后恢复原来的设置'}</span></div>
		${ssid ? `<div class="notice">手机断开时 请先连接「${esc(ssid)}」再点按「保留」</div>` : T.note ? `<div class="notice">${T.note}</div>` : ''}
		<div class="btngrid" style="margin:14px 0 0"><button class="btn" data-back>${T.back || '恢复'}</button><button class="btn primary" data-keep>保留</button></div>`,
	(m, close) => {
		m.dataset.ng = 1; m.dataset.lock = 1;
		const n = m.querySelector('[data-n]'), keep = m.querySelector('[data-keep]'), back = m.querySelector('[data-back]');
		const tick = setInterval(() => {
			const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
			n.textContent = s;
			if (!s) { clearInterval(tick); clearInterval(ask); close(null); done(T.auto); }
		}, 500);
		// AI 改的：有设备连上来路由器自己就保留了，隔几秒问一次，卡片跟着收起来
		const ask = what === 'AI' ? setInterval(async () => {
			let r; try { r = await P('net_pending', {}, 8000); } catch (e) { return; }
			if (!m.isConnected || keep.disabled || (r.pending && r.pending.token === tok)) return;
			clearInterval(tick); clearInterval(ask); close(null); done(r.back ? '已恢复原来的设置' : '设备已连接 已保留');
		}, 4000) : 0;
		const act = async (b, m2) => {
			keep.disabled = back.disabled = true;
			try {
				const r = await P(m2, { token: tok }, 8000);
				clearInterval(tick); clearInterval(ask); close(null);
				done(r.gone ? '已恢复原来的设置' : m2 === 'net_confirm' ? T.kept : T.going || '正在恢复原来的设置…', m2 === 'net_confirm' && !r.gone);
				if (m2 === 'net_confirm' && !r.gone && after) after();
			} catch (x) {
				keep.disabled = back.disabled = false;
				toast(x instanceof OfflineError ? (ssid ? `无法连接路由器 请先连接「${ssid}」再点按` : what === '上网设置' || what === '局域网设置' || what === '无线中继' ? '无法连接路由器 请在网络恢复后重试' : '无法连接路由器 请在 Wi-Fi 恢复后重试') : x.message, true);
			}
		};
		keep.onclick = () => act(keep, 'net_confirm');
		back.onclick = () => act(back, 'net_revert');
	}, { compact: true });
}
// AI 改了 Wi-Fi、局域网，等设备连上来（路由器 33-ng.uc an_card）：人不在家时可以自己点「保留」
function aiNet(p) { if (p && p.token && !document.querySelector('.modal')) wfConfirm(p.token, p.left, null, 'AI'); }
// 改完 Wi-Fi 手机断开、重新连上打开面板：卡片接着倒数
function wfSaved() { try { return JSON.parse(store.get('rp_ng') || 'null'); } catch (e) { return null; } }
function wfResume() {
	const o = wfSaved();
	if (!o || !o.tok || document.querySelector('.modal[data-ng]')) return;
	if (o.until < Date.now()) { store.del('rp_ng'); return; }
	P('net_pending').then((r) => {
		const p = r.pending;
		if (p && p.token === o.tok) wfConfirm(p.token, p.left, o.ssid, p.what); else store.del('rp_ng');
	}).catch(() => wfConfirm(o.tok, (o.until - Date.now()) / 1000, o.ssid, o.what));
}

/* ---------- 6.0 第 15 项：访客 Wi-Fi ----------
 * Wi-Fi 页下面一张卡片：关着时直接点「开 2 小时 / 1 天 / 7 天 / 一直开着」；开着时显示名字、密码、还剩多久、几台设备，能出二维码、延长、关掉。
 * 第一次打开要加访客网络：先弹「家里还能上网吗？」倒数确认，点「保留」后出二维码。
 * 12/03 第 6b 项：「一直开着」（不提醒）；卡片上「密码」「限速」两行点进去改：密码每次打开换新或固定（不能跟家里一样），
 *   限速是整个访客网络共用一个上限（fw3 缺 hashlimit 模块的给「安装限速模块」，设备限速也用这个）
 * 12/04（用户定）：OpenClash 用户多一行「走代理」（开关，默认关 = 访客直连；访客借代理也打不开家里的设备），
 *   第一次要设置一次（重启 OpenClash，ocfSetup）；其他代理插件写「暂不支持该功能」，没装代理插件不显示这一行 */
const GU = { d: null };
const guLeft = (s) => { const M = Math.max(1, Math.ceil((s | 0) / 60)), d = Math.floor(M / 1440), h = Math.floor(M % 1440 / 60), m = M % 60; return d ? `${d} 天${h ? ' ' + h + ' 小时' : ''}` : h ? `${h} 小时${m ? ' ' + m + ' 分' : ''}` : `${m} 分钟`; };
function guAt(t) {
	const d = new Date(t * 1000), n = new Date(), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
	const day = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5);
	return (day === 0 ? '今天 ' : day === 1 ? '明天 ' : day === 2 ? '后天 ' : `${d.getMonth() + 1}月${d.getDate()}日 `) + hm;
}
const guQrText = (g) => { const e = (x) => String(x).replace(/([\;,:"])/g, '\\$1'); return `WIFI:T:WPA;S:${e(g.ssid)};P:${e(g.key)};;`; };
const guLim = (l) => (l && (l.down || l.up) ? [l.down ? '下载 ' + rlMb(l.down) : '', l.up ? '上传 ' + rlMb(l.up) : ''].filter(Boolean).join(' · ') + ' Mbps' : '不限');
const GU_CHEV = '<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
const guRow = (k, t, v, cls) => `<div class="fld row wfgr" data-gu="${k}" role="button" tabindex="0"><div class="lb"><b>${t}</b></div><span class="val${cls ? ' ' + cls : ''}">${esc(v)}</span>${GU_CHEV}</div>`;
// 「走代理」那一行：OpenClash 生效了是开关；没设置 / 没生效能点（设置一次）；OpenClash 没在跑、其他插件只写状态
function guPxRow(g) {
	const p = g.px || {}, st = (v) => `<div class="fld row"><div class="lb"><b>走代理</b></div><span class="val muted">${v}</span></div>`;
	if (p.kind === 'oc' && p.live) return `<div class="fld row wfgr wfgsw"><div class="lb"><b>走代理</b></div><label class="sw"><input type="checkbox" data-gupx${g.proxy ? ' checked' : ''} aria-label="访客走代理"><i></i></label></div>`;
	// 还没生效、可用内存不到 60 MB（12/05 内存保护）：不让设置，只写原因
	if (p.kind === 'oc' && p.run && p.low != null) return st('内存不足');
	if (p.kind === 'oc' && p.run) return ME_ROLE.role === 'sub' ? st(p.ready ? '未生效' : '未设置') : guRow('px', '走代理', p.ready ? '未生效' : '未设置', 'muted');
	if (p.kind === 'oc') return st('OpenClash 未运行');
	if (p.kind === 'other') return st('暂不支持该功能');
	return '';
}
// 第一次设置「进 OpenClash」（访客、被限速的设备）：重启 OpenClash，等它起来
const OCF_TXT = '代理中断 10–30 秒\n被限速的设备和访客之后也经过 OpenClash\nOpenClash 无响应时这些设备会断网';
const ocfNeed = (px) => !!(px && px.kind === 'oc' && px.run && !px.live && px.low == null && !px.off && ME_ROLE.role !== 'sub'); // off：「限速也管直连」关着，不设置
let OCF_W = 0;
async function ocfWait() {
	const me = ++OCF_W;
	for (let i = 0; i < 25; i++) {
		await new Promise((z) => setTimeout(z, 3000));
		if (me !== OCF_W) return;
		let g = null;
		try { g = await P('guest_get', {}, 10000); } catch (e) { continue; }
		if (g?.px?.live) {
			GU.d = g; guRender();
			try { DRL = await P('rl_get', {}); } catch (e) {}
			return toast('OpenClash 已重启');
		}
	}
	if (me === OCF_W) toast('OpenClash 正在启动', true);
}
async function ocfSetup(ask = true) {
	if (ask && !(await confirmBox('重启 OpenClash', OCF_TXT, '重启'))) return false;
	try { await P('ocf_setup', {}, 20000); } catch (x) { toast(x.message, true); return false; }
	toast('正在重启 OpenClash…');
	ocfWait();
	return true;
}
function guRender() {
	const box = $('wfGuest'), g = GU.d;
	if (!box) return;
	if (!g || WF.d?.none) { box.innerHTML = ''; return; }
	const st = g.on ? `${g.forever ? '一直开启' : '剩余 ' + guLeft(g.left)} · ${g.devs ? g.devs + ' 台设备已连接' : '无设备连接'}` : g.can ? '已关闭' : g.why;
	const down = g.on ? (g.bands || []).filter((b) => b.up === false) : [];
	const keyRow = guRow('key', '密码', g.key || '每次开启更换', g.key ? 'mono' : 'muted'), limRow = (g.limit_bad ? guRow('lim', '限速', '未生效', 'bad') : guRow('lim', '限速', guLim(g.limit), g.limit && (g.limit.down || g.limit.up) ? '' : 'muted')) + guPxRow(g);
	box.innerHTML = `<section class="card wfc wfg${g.on ? '' : ' off'}">
		<div class="wfhd"><div><b>访客 Wi-Fi</b><span class="muted">${esc(st)}</span></div>${g.on ? '<span class="pill good">已开启</span>' : ''}</div>
		${g.on ? `<div class="fld row"><div class="lb"><b>名字</b></div><span class="val">${esc(g.ssid)}</span></div>
		${keyRow}${limRow}
		${down.length ? `<div class="notice w" style="margin-top:4px">${esc(down.map((b) => b.name).join('、'))} 上的访客 Wi-Fi 开启失败 无线芯片可能不支持同时开启两个 Wi-Fi</div>` : ''}
		<div class="wfgo three"><button class="btn primary" data-gu="qr">二维码</button><button class="btn" data-gu="ext">${g.forever ? '定时关闭' : '延长'}</button><button class="btn" data-gu="off">关闭</button></div>`
		: g.can ? `${keyRow}${limRow}<div class="wfgo four"><button class="btn" data-gu="2">开启 2 小时</button><button class="btn" data-gu="24">开启 1 天</button><button class="btn" data-gu="168">开启 7 天</button><button class="btn" data-gu="0">一直开启</button></div>` : ''}
	</section>`;
}
async function guQr() {
	const g = GU.d; if (!g || !g.on) return;
	try { await loadQr(); } catch (x) { return toast(x.message, true); }
	modal(`<h3>访客 Wi-Fi</h3>
		<div class="cscroll"><div class="qrbox wfqr">${qrSvg(guQrText(g))}</div>
		<div class="kv"><span>名字</span><span>${esc(g.ssid)}</span></div>
		<div class="kv"><span>密码</span><span class="mono">${esc(g.key)}</span></div>
		<div class="kv"><span>${g.forever ? '时间' : '自动关闭'}</span><span>${g.forever ? '一直开启' : esc(guAt(g.until))}</span></div></div>
		<div class="btngrid" style="margin:14px 0 0"><button class="btn" data-copy>复制名字和密码</button><button class="btn primary" data-v="close">完成</button></div>`,
	(m) => { m.dataset.guqr = 1; m.querySelector('[data-copy]').onclick = () => copyText(`Wi-Fi：${g.ssid}\n密码 ${g.key}`); }, { compact: true });
}
// 密码：每次打开换新 / 固定（自己输）。开着时保存马上换（Wi-Fi 断开几秒），每次换新的保存 = 换一个新密码
async function guKeySheet() {
	const g = GU.d; if (!g) return;
	const fx0 = !!g.fixed, warn = g.on ? `Wi-Fi 会断开几秒${g.devs ? ` 连接它的 ${g.devs} 台访客设备需要重新输入密码` : '重新连接'}` : '';
	await modal(`<h3>访客 Wi-Fi 密码</h3>
		<div class="chips" id="guKeySeg"><button class="chip${fx0 ? '' : ' on'}" type="button" data-m="0">每次开启更换</button><button class="chip${fx0 ? ' on' : ''}" type="button" data-m="1">固定</button></div>
		<div class="gukfx${fx0 ? '' : ' hidden'}"><div class="fld"><div class="lb"><b>密码</b></div><input class="input mono" data-k="key" maxlength="63" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="8 到 63 位" value="${fx0 ? esc(g.key || '') : ''}"></div></div>
		${warn ? `<div class="notice w">${esc(warn)}</div>` : ''}
		<div class="btngrid" style="margin:14px 0 0"><button class="btn" data-v="close">取消</button><button class="btn primary" data-ok>保存</button></div>`,
	(m, close) => {
		const inp = m.querySelector('[data-k="key"]'), ok = m.querySelector('[data-ok]');
		const fx = () => m.querySelector('#guKeySeg .chip.on')?.dataset.m === '1';
		const lab = () => { ok.textContent = !fx() && g.on ? '更换密码' : '保存'; };
		lab();
		m.querySelector('#guKeySeg').addEventListener('click', (e) => {
			const c = e.target.closest('.chip'); if (!c) return;
			m.querySelectorAll('#guKeySeg .chip').forEach((b) => b.classList.toggle('on', b === c));
			m.querySelector('.gukfx').classList.toggle('hidden', !fx());
			lab();
			if (fx()) inp.focus({ preventScroll: true });
		});
		ok.addEventListener('click', (ev) => {
			ev.stopPropagation();
			const f = fx(), k = inp.value;
			if (f) {
				if (k.length < 8 || k.length > 63) { inp.focus(); return toast('密码长度为 8 到 63 位', true); }
				if (!/^[ -~]+$/.test(k)) { inp.focus(); return toast('密码仅限英文字母、数字和英文符号', true); }
				if (fx0 && k === g.key) return close('same');
			} else if (!fx0 && !g.on) return close('same');
			busy(ok, async () => {
				GU.d = await P('guest_cfg', { key: f ? k : null }, 20000);
				guRender(); close('ok');
				toast(f ? '已改为固定密码' : g.on ? '密码已更换' : '已改为每次开启时更换');
			});
		});
	});
}
// 装限速模块（fw3 缺 iptables-mod-hashlimit，它带着内核模块 kmod-ipt-hashlimit 一起装）：软件中心那套（store_install），装完再看一次能不能用
async function rlInstall(pkg, btn) {
	if (!(await confirmBox('安装限速模块', `从软件源下载 ${pkg}\n安装后访客 Wi-Fi 和设备都可限速`, '安装'))) return false;
	try { await busy(btn, () => P('store_install', { name: pkg }, 30000)); }
	catch (x) {
		if (/软件源[里中]没有/.test(x.message) && await confirmBox('软件源中未找到', '请先在软件中心更新软件源', '打开软件中心')) { document.querySelectorAll('.modal').forEach((m) => m._close && m._close(null)); stFind(pkg); }
		return false;
	}
	toast('正在安装限速模块…');
	for (let i = 0; i < 90; i++) {
		await new Promise((z) => setTimeout(z, 2000));
		let s = null;
		try { s = (await P('store_state', {}, 8000)).state; } catch (e) { continue; }
		if (s && s.st === 'run') continue;
		if (s && s.st === 'ok') { toast('限速模块已安装'); return true; }
		toast('限速模块安装失败 ' + ((s && (s.msg || (s.log || '').split('\n').filter(Boolean).pop())) || '未知原因'), true);
		return false;
	}
	return false;
}
// 限速：整个访客网络共用一个上限。抽屉马上弹出，再读能不能用（缺模块的给安装按钮）
async function guLimSheet() {
	const g = GU.d; if (!g) return;
	const l = g.limit || {}, has = !!(l.down || l.up);
	const fld = (k, t, v) => `<div class="fld"><div class="lb"><b>${t}</b></div><div class="ctl rlin"><input class="input" data-r="${k}" inputmode="decimal" autocomplete="off" placeholder="不限" value="${v ? rlMb(v) : ''}"><span class="muted">Mbps</span></div></div>`;
	const v = await modal(`<h3>访客 Wi-Fi 限速</h3>
		<div class="gucap"></div>
		<div class="lsrange">${fld('down', '下载（选填）', l.down)}${fld('up', '上传（选填）', l.up)}</div>
		<div class="btngrid" style="margin:14px 0 0">${has ? '<button class="btn" data-v="clear">取消限速</button>' : '<button class="btn" data-v="close">取消</button>'}<button class="btn primary" data-ok>保存</button></div>`,
	(m, close) => {
		const save = m.querySelector('[data-ok]'), cap = m.querySelector('.gucap');
		let lastCaps = null;
		const caps = async () => {
			let c = null;
			try { c = (await P('guest_get', { caps: true }, 15000)).caps; } catch (e) { c = null; }
			lastCaps = c;
			if (!m.isConnected) return;
			const sub = ME_ROLE.role === 'sub';
			// 12/03 晚：存了限速但规则没加上（缺模块以外的原因）也说出来；缺模块的上面已经说了，装好以后保存一次就补上
			const bad = GU.d?.limit_bad && c?.ok && !/缺限速模块/.test(GU.d.limit_bad) ? `<div class="notice w">限速未生效 ${esc(GU.d.limit_bad)}</div>` : '';
			cap.innerHTML = !c ? '' : !c.ok ? `<div class="notice w">${esc(c.why)}</div>${c.pkg && !sub ? '<button class="btn primary gucapb" type="button" data-inst>安装限速模块</button>' : ''}`
				: bad || (c.warn ? `<div class="notice w">${esc(c.warn)}</div>` : '');
			save.disabled = !!(c && !c.ok);
			const ib = cap.querySelector('[data-inst]');
			if (ib) ib.onclick = async () => { if (await rlInstall(c.pkg, ib)) caps(); };
		};
		caps();
		save.addEventListener('click', (ev) => {
			ev.stopPropagation();
			const gv = (k) => { const s = m.querySelector(`[data-r="${k}"]`).value.trim(); if (!s) return 0; const n = parseFloat(s); return isFinite(n) && n >= 0 ? Math.round(n * 1000) : NaN; };
			const down = gv('down'), up = gv('up');
			if (isNaN(down)) return m.querySelector('[data-r="down"]').focus();
			if (isNaN(up)) return m.querySelector('[data-r="up"]').focus();
			busy(save, async () => {
				// OpenClash 还没设置：开着硬件加速时直连的限不住，先设置一次（重启 OpenClash）。取消就不存
				const oc = (down || up) && lastCaps?.warn && ocfNeed(GU.d?.px);
				if (oc && !(await confirmBox('重启 OpenClash', OCF_TXT, '重启'))) return;
				GU.d = await P('guest_cfg', { limit: { down, up } }, 20000);
				guRender(); close('ok');
				toast(down || up ? '访客 Wi-Fi 已限速 ' + guLim(GU.d.limit) : '访客 Wi-Fi 已取消限速');
				if (oc) ocfSetup(false);
			});
		});
	});
	if (v === 'clear') {
		try { GU.d = await P('guest_cfg', { limit: { down: 0, up: 0 } }, 20000); guRender(); toast('访客 Wi-Fi 已取消限速'); } catch (er) { toast(er.message, true); }
	}
}
$('wfGuest').addEventListener('click', async (e) => {
	const b = e.target.closest('[data-gu]'); if (!b) return;
	const v = b.dataset.gu, g = GU.d;
	if (v === 'qr') return guQr();
	if (v === 'key') return guKeySheet();
	if (v === 'lim') return guLimSheet();
	if (v === 'px') return ocfSetup();
	if (v === 'off') {
		if (!(await confirmBox('关闭访客 Wi-Fi', g.devs ? `连接访客 Wi-Fi 的 ${g.devs} 台设备会断开\n` : g.fixed ? '下次开启时使用相同的密码' : '下次开启时更换新密码', '关闭', true))) return;
		return busy(b, async () => { GU.d = await P('guest_set', { on: false }, 20000); guRender(); toast('访客 Wi-Fi 已关闭'); });
	}
	if (v === 'ext') {
		const CLK = '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', INF = '<path d="M7.5 9.5a3.5 3.5 0 1 0 0 5c2-1.5 7-5 9 0a3.5 3.5 0 1 0 0-5c-2 5-7 1.5-9 0"/>';
		const h = g.forever
			? await moreSheet({ t: '定时关闭访客 Wi-Fi', sub: '当前一直开启' }, [{ items: [{ v: '2', ic: CLK, t: '2 小时后关闭' }, { v: '24', ic: CLK, t: '1 天后关闭' }, { v: '168', ic: CLK, t: '7 天后关闭' }] }])
			: await moreSheet({ t: '延长访客 Wi-Fi', sub: '现在 ' + guAt(g.until) + ' 自动关闭' }, [{ items: [{ v: '2', ic: CLK, t: '2 小时' }, { v: '24', ic: CLK, t: '1 天' }, { v: '168', ic: CLK, t: '7 天' }, { v: '0', ic: INF, t: '一直开启' }] }]);
		if (!h || h === 'close') return;
		try { GU.d = await P('guest_set', { extend: +h }, 15000); guRender(); toast(GU.d.forever ? '已改为一直开启' : (g.forever ? '已改为 ' : '已延长到 ') + guAt(GU.d.until) + (g.forever ? ' 自动关闭' : '')); } catch (x) { toast(x.message, true); }
		return;
	}
	const hours = +v, first = !g.net, len = hours === 2 ? '2 小时' : hours === 24 ? '1 天' : hours === 168 ? '7 天' : '';
	// OpenClash 还没设置：打开时一起设置（访客默认直连、借代理也打不开家里的设备），重启一次 OpenClash
	const oc = ocfNeed(g.px);
	const txt = (hours ? '' : '不会自动关闭\n') + (first ? '首次开启需要为访客添加单独的网络 路由器的网络重新加载 家里的设备断开几秒\n请在 90 秒内点按「保留」 否则自动撤销'
		: 'Wi-Fi 断开几秒后自动重连\n访客只能访问外网 不能访问家里的设备和路由器后台') + (oc ? '\nOpenClash 重启一次 代理中断 10–30 秒' : '');
	if (!(await confirmBox(hours ? `开启访客 Wi-Fi ${len}` : '开启访客 Wi-Fi', txt, '开启'))) return;
	await busy(b, async () => {
		try {
			const r = await P('guest_set', { on: true, hours }, 20000);
			GU.d = r; guRender();
			const after = oc ? () => { guQr(); ocfSetup(false); } : guQr;
			if (r.token) wfConfirm(r.token, r.wait + 2, null, '访客 Wi-Fi', after);
			else after();
		} catch (x) { toast(x.message, true); }
	});
});
// 「走代理」开关：改了马上生效（路由器刷新规则集、断开访客现有的连接）；点这一行别处也算点开关
$('wfGuest').addEventListener('change', async (e) => {
	const i = e.target.closest('[data-gupx]'); if (!i) return;
	const want = i.checked;
	i.disabled = true;
	try { GU.d = await P('guest_cfg', { proxy: want }, 20000); guRender(); toast(want ? '访客已走代理' : '访客已直连'); }
	catch (x) { i.checked = !want; i.disabled = false; toast(x.message, true); }
});
$('wfGuest').addEventListener('click', (e) => { const r = e.target.closest('.wfgsw'); if (r && !e.target.closest('.sw')) r.querySelector('input')?.click(); });
$('wfGuest').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.wfgr')) { e.preventDefault(); e.target.click(); } });
// 有没保存的修改：离开这一页先问；面板装了新补丁也先不换新（11/27 全面检查第 3 条）
DIRTY.wifi = () => !$('wfBar').classList.contains('hidden');
