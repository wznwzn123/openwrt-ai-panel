/* =====================================================================
   节点
   ===================================================================== */
let groups = [];
const openG = new Set(JSON.parse(store.get('rp_open') || '[]'));
async function loadProxy() {
	groups = (await P('groups')).groups || [];
	setStatus(true, '在线');
	renderProxy();
	loadProviders();
	loadAsw();
}
// 节点自动切换：看门狗每分钟测一次当前节点，连不上按「同地区同类型同倍率 → 同地区同类型 → 同地区 → 其他地区」换（6.0 第 92 项）
const ASW = { st: null, dry: null };
async function loadAsw(b) {
	try { ASW.st = await P('autosw', b || {}, b && b.dry ? 60000 : 15000); if (b && b.dry) ASW.dry = ASW.st.dry; }
	catch (e) { if (b) throw e; ASW.st = { err: e.message }; }
	renderAsw();
}
// 节点页上的一行状态（点了去「特色功能」页设置）
function renderAswSum() {
	const t = $('aswSumT'), s = ASW.st; if (!t || !s) return;
	t.textContent = s.err ? s.err : s.enabled ? '已开启 · 看「' + s.group + '」' + (s.hist && s.hist[0] ? ' · 最近一次 ' + s.hist[0].from + ' → ' + s.hist[0].to : '') : '已关闭';
}
$('aswSum').addEventListener('click', () => goAutoAsw()); // 12/07：进特色功能页后展开那一行并闪一下
// 「特色功能」页里「节点挂了自动换」展开后的详细设置：看哪个策略组、机场订阅、最近切换、挂了不换到、模拟一次（开关就是那一行；12/07 照演示 A 改样子）
function renderAsw() {
	renderAswSum();
	const el = $('aswCard'); if (el) el.innerHTML = aswHTML();
}
function aswHTML() {
	const s = ASW.st;
	if (!s) return '';
	if (s.err) return `<div class="notice w">${esc(s.err)}</div>`;
	if (!s.enabled) return '';
	const isGroup = s.now && groups.some((g) => g.name === s.now);
	const d = ASW.dry, dn = mIc('<path d="M6 9l6 6 6-6"/>'), rt = mIc('<path d="M9 6l6 6-6 6"/>');
	let dry = '';
	if (d && d.err) dry = `<div class="notice w auntc">${esc(d.err)}</div>`;
	else if (d) {
		const cur = `当前「${esc(d.cur)}」${d.curDelay > 0 ? `${d.curDelay} ms，正常` : '<b style="color:var(--danger)">测不通</b>'}。`;
		const nxt = d.subbad ? '订阅' + (d.subbad === 'traffic' ? '流量用光了' : '已经到期') + '，就算当前节点挂了也<b>不会自动切换</b>。'
			: !d.node ? '当前选的是策略组，不是具体节点，自动切换不会动它。'
			: d.pick ? `要是它挂了，会换到${d.pick.why ? (d.pick.tier === 3 ? '<b>' + esc(d.pick.why) + '</b>' : esc(d.pick.why)) : d.same ? '同地区' : '<b>其他地区</b>'}的「${esc(d.pick.n)}」（${d.pick.d} ms）。原来的节点恢复 10 分钟后会自动换回去。`
			: '<b>其他节点也都测不通</b>，到时候会推送提醒你检查机场。';
		dry = `<div class="notice auntc${d.node && !d.pick ? ' w' : ''}">${cur}${nxt}<span class="audry">一共测了 ${d.tested} 个节点，${d.ok} 个能用</span></div>`;
	}
	const fmt = (t) => { const x = new Date(t * 1000), n = new Date(); return (x.toDateString() === n.toDateString() ? '今天' : x.toDateString() === new Date(n - 864e5).toDateString() ? '昨天' : (x.getMonth() + 1) + ' 月 ' + x.getDate() + ' 日') + ' ' + hm(t * 1000); };
	const hist = (s.hist || []).slice(0, 5);
	// 机场订阅：流量用光或到期时不自动切换
	const sb = (d && d.sub) || s.sub, now = Date.now() / 1000;
	const sbad = sb && (sb.total > 0 && sb.up + sb.down >= sb.total ? 'traffic' : sb.expire > 0 && sb.expire <= now ? 'expire' : null);
	const sday = (x) => { const y = new Date(x * 1000); return y.getFullYear() + '-' + String(y.getMonth() + 1).padStart(2, '0') + '-' + String(y.getDate()).padStart(2, '0'); };
	const grp = s.groups.length > 1 ? `<button class="auval" type="button" data-aswg><span>${esc(s.group)}</span>${dn}</button>` : `<span>${esc(s.group)}</span>`;
	const sk = (s.skip || []).length;
	return `<div class="aukvs">
		<div class="aukvr"><span class="muted">看哪个策略组</span>${grp}</div>
		${sb && sb.total ? `<div class="aukvr"><span class="muted">订阅流量</span><span class="${sbad === 'traffic' ? 'badc' : ''}">剩 ${B(Math.max(0, sb.total - sb.up - sb.down))} / ${B(sb.total)}</span></div>` : ''}
		${sb && sb.expire ? `<div class="aukvr"><span class="muted">订阅到期</span><span class="${sbad === 'expire' ? 'badc' : ''}">${sday(sb.expire)}</span></div>` : ''}
		<div class="aukvr"><span class="muted">挂了不换到</span><button class="auval" type="button" data-aswskip><span>${sk ? sk + ' 个节点' : '设置'}</span>${rt}</button></div></div>
		${sbad ? `<div class="notice w auntc">${sbad === 'traffic' ? '订阅流量用光了' : '订阅已经到期'}：这时节点连不上是因为这个，换节点也没用，所以<b>不会自动切换</b>，只推送提醒你。续费或重置流量后自动恢复。</div>` : ''}
		${isGroup ? `<div class="notice w auntc">「${esc(s.group)}」现在选的是「${esc(s.now)}」（策略组），自动切换只在选了具体节点时才起作用。</div>` : ''}
		${hist.length ? `<div class="subhd">最近切换</div><div class="auhist">${hist.map((h) => `<div class="auhr" data-k="h-${h.t}"><span>${esc(h.from)} → <b>${esc(h.to)}</b>${h.back ? '<i>换回原来的</i>' : h.tier === 3 || h.same === false ? '<i>换了地区</i>' : h.tier === 1 ? '<i>倍率不同</i>' : h.tier === 2 ? '<i>类型不同</i>' : ''}</span><span class="muted">${fmt(h.t)}</span></div>`).join('')}</div>` : ''}
		${dry}
		<button class="btn aubig" type="button" data-aswdry>模拟一次：当前节点挂了会换到哪</button>`;
}
// 看哪个策略组：从下面拉出来选（12/07 用户要加「取消」：电脑上是居中的卡片，原来只能点外面关）
async function aswGroupSheet() {
	const s = ASW.st; if (!s) return;
	const ok = mIc('<path d="M5.5 12.5l4.2 4.2 8.8-9.4"/>');
	const v = await modal(`<h3>看哪个策略组</h3><div class="auolst">${s.groups.map((g) => { const now = (groups.find((x) => x.name === g) || {}).now; return `<button class="file${g === s.group ? ' on' : ''}" type="button" data-v="g:${esc(g)}"><div><b>${esc(g)}</b>${now ? `<span class="muted">现在用「${esc(now)}」</span>` : ''}</div>${g === s.group ? `<span class="auokm">${ok}</span>` : ''}</button>`; }).join('')}</div>
		<div class="btngrid" style="margin:14px 0 0;grid-template-columns:1fr"><button class="btn" type="button" data-v="close">取消</button></div>`);
	if (!v || !v.startsWith('g:') || v.slice(2) === s.group) return;
	const g = v.slice(2);
	busy(null, async () => { ASW.dry = null; await loadAsw({ set: true, group: g }); if (page === 'auto') renderAuto(); toast('改为看「' + g + '」'); });
}
// 详细设置在「特色功能」页里每次重画，事件挂在外面那层（auCard）上
$('auCard').addEventListener('click', (e) => {
	if (e.target.closest('#aswCard [data-aswg]')) return aswGroupSheet();
	const b = e.target.closest('#aswCard [data-aswdry]');
	if (b) busy(b, async () => { await loadAsw({ dry: true }); if (page === 'auto') renderAuto(); }, '正在测…');
	// 「挂了不换到这些节点」（用户 11/29：跟分流共用一个名单）：节点从这个策略组里列
	const k = e.target.closest('#aswCard [data-aswskip]');
	if (k) busy(k, async () => {
		const gs = (await P('groups')).groups || [], g = gs.find((x) => x.name === ASW.st.group), nd = g ? g.nodes.filter((x) => !x.group && !/^(DIRECT|REJECT|REJECT-DROP|PASS)$/.test(x.name)).map((x) => ({ n: x.name, d: +x.delay || 0 })) : [];
		const r = await splSkipEdit(nd, ASW.st.now, ASW.st.skip || []);
		if (r) renderAsw();
	});
});
function renderProxy() {
	$('pxCount').textContent = groups.length + ' 个';
	if (!groups.length) { $('pxList').innerHTML = '<div class="card empty">没有策略组（OpenClash 没有运行？）</div>'; return; }
	if (!openG.size) openG.add(groups[0].name);
	$('pxList').innerHTML = groups.map((g, gi) => {
		const sel = g.type === 'Selector';
		const cur = g.nodes.find((n) => n.name === g.now);
		const open = openG.has(g.name);
		return `<section class="card grp ${open ? 'open' : ''}" data-g="${gi}">
			<div class="sechead" data-toggle>
				<div style="min-width:0">
					<div class="grpt"><b>${esc(g.name)}</b><span class="muted">${g.nodes.length} 个${sel ? '' : ' · 自动'}</span></div>
					<div class="grpnow">${sel ? '当前' : '自动选中'}：${esc(g.now || '—')}</div>
				</div>
				<div class="actions" style="flex-wrap:nowrap">${cur && !cur.group ? delayPill(cur.delay) : ''}<button class="btn sm blue" data-test>测速</button>
				<svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg></div>
			</div>
			<div class="nodes">${open ? nodesHtml(g) : ''}</div>
		</section>`;
	}).join('');
}
// 切换节点（12/03）：busy = 正在切；until = 成功以后这个时间之前不能再切（2 秒）
const PXSW = { busy: false, until: 0 };
// 「正在用」的浅蓝底从旧节点滑到新节点：重画前记下旧那行的位置，重画后放一块同色的底从旧位置滑过去（0.4 秒，跟行滑一样）
function pxHlSnap(gi) {
	const c = document.querySelector(`#pxList .grp[data-g="${gi}"] .nodes`), r = c && c.querySelector('.file.cur');
	return r ? { top: r.offsetTop, h: r.offsetHeight, n: r.dataset.n } : null;
}
function pxHlSlide(gi, from) {
	const c = document.querySelector(`#pxList .grp[data-g="${gi}"] .nodes`), r = c && c.querySelector('.file.cur');
	if (!from || !r || !r.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
	const to = { top: r.offsetTop, h: r.offsetHeight };
	if (Math.abs(to.top - from.top) < 2) return;
	c.querySelectorAll('x-pxhl').forEach((x) => x.remove());
	const hl = document.createElement('x-pxhl');
	// 行自己的底有 0.35 秒的颜色过渡：藏起来、放回去都要一下子（不然跟滑动的底叠成两块）
	const o = c.querySelector(`.file[data-n="${from.n}"]`);
	r.style.transition = 'none'; c.prepend(hl); r.classList.add('hlmv'); if (o) o.classList.add('hlo'); void r.offsetWidth; r.style.transition = '';
	const a = hl.animate([{ transform: `translateY(${from.top}px)`, height: from.h + 'px' }, { transform: `translateY(${to.top}px)`, height: to.h + 'px' }], { duration: 400, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'forwards' });
	const end = () => { r.style.transition = 'none'; hl.remove(); r.classList.remove('hlmv'); if (o) o.classList.remove('hlo'); void r.offsetWidth; r.style.transition = ''; };
	a.onfinish = end; a.oncancel = end;
}
const nodesHtml = (g) => g.nodes.map((n, ni) => `<button class="file ${n.name === g.now ? 'cur' : ''}" data-n="${ni}" ${g.type === 'Selector' ? '' : 'style="cursor:default"'}>
	<div><b>${esc(n.name)}</b><span class="muted">${esc(n.group ? '策略组' : n.type)}<em class="nowt"> · 正在用</em></span></div>
	${n.group ? '' : delayPill(n.delay)}</button>`).join('');
$('pxList').addEventListener('click', async (e) => {
	const card = e.target.closest('.grp'); if (!card) return;
	const g = groups[+card.dataset.g];
	const t = e.target.closest('[data-test]');
	if (t) { e.stopPropagation(); return busy(t, async () => { await tool('test_delay', { name: g.name, timeout: 4000 }, 90000); await loadProxy(); }); }
	const nb = e.target.closest('[data-n]');
	if (nb) {
		const n = g.nodes[+nb.dataset.n];
		if (g.type !== 'Selector') return toast(`「${g.name}」是自动选择的策略组，不能手动切换`);
		if (n.name === g.now) return;
		// 12/03 用户定：点下去马上动（高亮滑过去、提示转圈），路由器回了再画勾，失败滑回原来的；切换中和成功后 2 秒内不能再切（点了轻晃一下）
		if (PXSW.busy || Date.now() < PXSW.until) { nb.classList.remove('pxno'); void nb.offsetWidth; nb.classList.add('pxno'); return; }
		PXSW.busy = true;
		const gi = +card.dataset.g, prev = g.now;
		const go = (name) => { const G = groups.find((x) => x.name === g.name) || g, f = pxHlSnap(gi); G.now = name; g.now = name; renderProxy(); pxHlSlide(gi, f); };
		go(n.name);
		try {
			// 没测过或上次测不通的节点，先测一下；测不通就提醒（面板在家里 Wi-Fi 下也走代理节点）
			if (!(n.delay > 0)) {
				toast('先测一下这个节点…');
				const c = await P('node_check', { node: n.name }, 20000).catch(() => ({ ok: false }));
				if (c.ok) n.delay = c.delay;
				else if (!(await confirmBox('这个节点测不通', `「${n.name}」现在连不上。\n切过去以后海外网站会打不开；你在家里 Wi-Fi 下打开的这个面板也走代理节点，可能也会打不开（换回能用的节点就恢复）。`, '仍然切换', true))) { go(prev); toastHide(); return; }
			}
			toast(`正在切换到 ${n.name}…`);
			await tool('switch_proxy', { group: g.name, node: n.name, close_connections: $('pxClose').checked });
			ncStale();
			toast(`已切换到 ${n.name}`);
			PXSW.until = Date.now() + 2000;
		} catch (er) { go(prev); toast(er.message || '没切换成功', true); }
		finally { PXSW.busy = false; }
		return;
	}
	if (e.target.closest('[data-toggle]')) {
		const open = !card.classList.contains('open');
		card.classList.toggle('open', open);
		card.querySelector('.nodes').innerHTML = open ? nodesHtml(g) : '';
		open ? openG.add(g.name) : openG.delete(g.name);
		store.set('rp_open', JSON.stringify([...openG]));
	}
});
/* 打开就测速（6.1，用户 11/30 23:50「每次看节点的时候都自动测延迟一遍」，弹窗：每次打开都测、5 秒内不重复，所有看节点的地方都这样；默认开，能关）。
   开关存在这台手机上（rp_autodelay）。同一个节点只测一次：后面的组要是节点前面都测过了就跳过（OpenClash 的延迟按节点记，几个组共用） */
const PXA_AT = {}; // 每组上次自动测的时间：5 秒内不重复
const pxAutoOn = () => store.get('rp_autodelay') !== '0';
async function pxAutoTest(gs, btn) {
	if (!pxAutoOn()) return false;
	const seen = new Set(), todo = [], now = Date.now();
	for (const g of gs) {
		if (now - (PXA_AT[g.name] || 0) < 5000) continue;
		const ns = (g.nodes || []).filter((n) => !n.group).map((n) => n.name);
		if (!ns.length || ns.every((n) => seen.has(n))) continue;
		ns.forEach((n) => seen.add(n)); todo.push(g); PXA_AT[g.name] = now;
	}
	if (!todo.length) return false;
	const old = btn ? btn.innerHTML : '';
	if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin">↻</span> 测速中'; }
	try { for (const g of todo) await tool('test_delay', { name: g.name, timeout: 4000 }, 90000); return true; }
	catch (e) { return false; }
	finally { if (btn) { btn.disabled = false; btn.innerHTML = old; } }
}
async function loadProxyPage() {
	await loadProxy();
	if (await pxAutoTest(groups.filter((g) => g.type === 'Selector'), $('pxTestAll')) && page === 'proxy') {
		const gs = (await P('groups')).groups || [];
		if (PXSW.busy) return; // 正在切节点：这份可能是切之前读的，别把高亮弄回去
		groups = gs; renderProxy();
	}
}
$('pxAuto').checked = pxAutoOn();
$('pxAuto').onchange = (e) => { store.set('rp_autodelay', e.target.checked ? '1' : '0'); if (e.target.checked) { for (const k in PXA_AT) delete PXA_AT[k]; loadProxyPage(); } };
$('pxTestAll').onclick = (e) => busy(e.currentTarget, async () => {
	if (!groups.length) groups = (await P('groups')).groups || [];
	const sel = groups.filter((g) => g.type === 'Selector');
	if (!sel.length) return toast('没有可测速的策略组');
	for (const g of sel) await tool('test_delay', { name: g.name, timeout: 4000 }, 90000);
	await loadProxy(); toast('测速完成');
}, '测速中');
async function loadProviders() {
	let r; try { r = await P('providers'); } catch (e) { $('ppList').innerHTML = `<div class="empty">${esc(e.message)}</div>`; return; }
	$('ppCount').textContent = r.proxies.length + ' 个';
	$('ppList').innerHTML = r.proxies.length ? r.proxies.map((p) => `<div class="file" data-pp="${esc(p.name)}"><div><b>${esc(p.name)}</b><span class="muted">${p.count} 个节点 · ${esc(p.vehicle)} · ${ago(p.updated)}${p.info && p.info.Total ? ' · 剩 ' + B(p.info.Total - p.info.Upload - p.info.Download) : ''}</span></div>
		<div class="actions" style="flex-wrap:nowrap"><button class="btn sm" data-h>测速</button>${p.vehicle === 'HTTP' ? '<button class="btn sm blue" data-u>更新</button>' : ''}</div></div>`).join('') : '<div class="empty">当前配置没有使用代理集（proxy-providers）</div>';
}
$('ppList').onclick = (e) => {
	const row = e.target.closest('[data-pp]'); if (!row) return;
	const name = row.dataset.pp, h = e.target.closest('[data-h]'), u = e.target.closest('[data-u]');
	if (h) busy(h, async () => { await P('provider_update', { kind: 'proxies', name, health: true }, 90000); toast('测速完成'); loadProxy(); });
	if (u) busy(u, async () => { await P('provider_update', { kind: 'proxies', name }, 90000); toast('已更新'); loadProviders(); });
};

