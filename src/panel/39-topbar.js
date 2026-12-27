/* ---------- 7.1.1 顶栏和大标题（用户 12/28 发录屏「还有我们的顶栏能不能做成这样子的」，看过 A、B 两种实时演示选 B） ----------
   每页最上面是大标题（#ltb）：首页写路由器名，别的页写页面名；下面一行「● 在线 · 路由器名」，首页是「● 在线 · 插件状态」。
   往上滑：大标题从顶栏下面滑过去变糊变淡，小标题在顶栏中间出来；顶栏没有底板，内容越往上越糊（#topfx），左右两个按钮变成圆玻璃。
   原版后台、聊天这几页自己占满屏幕，没有大标题，小标题一直在。
   点大标题、「在线」那行、收起来以后的整条顶栏都是刷新（跟下拉一样）；顶栏自己接住点按，不会点到滑到下面的东西（12/28 00:39 他试演示时误触）。
   路由器名、页面名照旧写在 #topSub、#pageTitle 里（各处不用改），这里再放到大小标题上 */
const TOPN = {}, TOPB = { bot: 1e9, was: '', t: 0, seg: 0 };
const topFlat = () => document.body.classList.contains('chatp') || document.body.classList.contains('luci');
function topText() {
	const s = $('topSub'), x = s.querySelector('.subx'), px = x ? x.textContent : '', n = (px ? s.textContent.slice(0, -px.length) : s.textContent).trim(), main = page === 'main';
	return [main && !topFlat() ? n : (TOPN[page] || $('pageTitle').textContent), main ? px.replace(/^\s*·\s*/, '') : /^正在连接/.test(n) ? '' : n];
}
// col：换页那一刻大标题是不是已经收起来了（滚动位置马上会变，go() 换页以前先记下）
function topDraw(col) {
	const T = $('ltT'), B = $('topMini').lastChild, [t, r] = topText(), dot = $('statusDot').className.replace(/\s*pop\b/, '');
	if (t !== TOPB.was) {
		const mo = TOPB.was && !/^正在连接/.test(TOPB.was) && !RM() && T.animate && !topFlat() && !document.hidden;
		if (mo && !col && T.offsetHeight) { const g = T.cloneNode(true); g.removeAttribute('id'); g.setAttribute('aria-hidden', 'true'); g.style.cssText = 'position:absolute;left:0;bottom:0;pointer-events:none'; $('ltR').append(g); g.animate([{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(8px)', transform: 'translateY(-6px)' }], { duration: 200, fill: 'both' }).onfinish = () => g.remove(); setTimeout(() => g.remove(), 400); }
		if (mo) T.animate([{ opacity: 0, filter: 'blur(8px)', transform: 'translateY(8px)' }, { opacity: 1, filter: 'blur(0px)', transform: 'none' }], { duration: 340, delay: col ? 130 : 0, fill: 'backwards', easing: 'cubic-bezier(.2,.8,.2,1)' });
		if (mo && col) $('statusPill').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 170, fill: 'backwards' });
		T.textContent = t; T.classList.toggle('long', t.length > 14 && t.replace(/[^\x00-\xff]/g, 'xx').length > 18); TOPB.was = t;
		// 大标题收着的时候换页：小标题先带着旧名字淡出，再换字；不然会闪一下新名字
		clearTimeout(TOPB.t); if (mo && col) TOPB.t = setTimeout(() => { B.textContent = TOPB.was; }, 260); else B.textContent = t;
		topMeas();
	}
	const N = $('ltN'); if (N.textContent !== r) N.textContent = r; $('statusPill').querySelector('.tsep').classList.toggle('hidden', !r);
	const d = $('topMini').firstChild; if (d.className !== dot) d.className = dot;
}
function topLx() {
	$('ltR').querySelectorAll('.ltx').forEach((x) => { const on = x.dataset.lx === page, was = x.classList.contains('on'); if (on === was) return; x.classList.remove('out'); x.classList.toggle('on', on); if (was && !RM()) { x.classList.add('out'); setTimeout(() => x.classList.remove('out'), 200); } });
}
// go() 换页时叫
function topGo(p) { const col = $('topbar').classList.contains('col') || +($('ltT').style.opacity || 1) < .4; $('pageTitle').textContent = pageTitle(p); topDraw(col); topLx(); }
// 这一页的大标题不用页面名（家人看到的「我的设备」）；空的就用回页面名
function topName(p, t) { if (t) TOPN[p] = t; else delete TOPN[p]; topDraw(); }
// 大标题右边放东西（状态、按钮）；内容没变就不动。返回那一块
function topX(p, html) {
	let x = $('ltR').querySelector(`.ltx[data-lx="${p}"]`);
	if (!x) { x = document.createElement('div'); x.className = 'ltx' + (p === page ? ' on' : ''); x.dataset.lx = p; $('ltR').append(x); }
	if (x._h !== html) { x._h = html; x.innerHTML = html; }
	return x;
}
// 大标题滑到哪算收起来
function topMeas() { const T = $('ltT'); TOPB.bot = T.offsetParent ? T.getBoundingClientRect().bottom + scrollY - $('topbar').offsetHeight + 6 : 0; topRoll(); }
function topRoll() {
	const y = scrollY, tb = $('topbar'), flat = topFlat(), b = TOPB.bot;
	tb.classList.toggle('scrolled', y > 2); $('topfx').classList.toggle('on', y > 2);
	tb.classList.toggle('col', flat || (b > 0 && y > b));
	const o = flat || y <= b * .45 ? '' : Math.max(0, 1 - (y - b * .45) / (b * .55)).toFixed(2);
	for (const e of [$('ltT'), $('statusPill'), $('ltR').querySelector('.ltx.on')]) if (e && e.style.opacity !== o) e.style.opacity = o;
	// 贴在顶栏下面的分段按钮（规则、插件设置那几页）：模糊一直铺到它下面
	const g = document.querySelector('section.page.on .seg'), on = g && y > 2 && g.offsetParent && g.getBoundingClientRect().top < tb.offsetHeight + 2 ? g.offsetHeight - 14 : 0;
	if (g) g.classList.toggle('stk', !!on);
	if (on !== TOPB.seg) { TOPB.seg = on; $('topfx').style.setProperty('--fxs', on + 'px'); }
}
{
	addEventListener('scroll', topRoll, { passive: true });
	addEventListener('resize', () => topMeas());
	try { const mo = new MutationObserver(() => topDraw()); for (const id of ['topSub', 'pageTitle']) mo.observe($(id), { childList: true, characterData: true, subtree: true }); } catch (e) {}
	const st = () => { if (!ptrBusy && !$('app').classList.contains('hidden')) ptrRun(); };
	// 顶栏：按钮照旧；大标题收起来以后，中间那一整条点了刷新。原版后台、聊天页只认小标题上的字，免得点空白处把写到一半的东西刷掉
	$('topbar').addEventListener('click', (e) => { if (e.target.closest('button, #jobPill') || !$('topbar').classList.contains('col')) return; if (topFlat() && !e.target.closest('#topMini b, #topMini .dot')) return; st(); });
	$('ltR').addEventListener('click', (e) => { if (!e.target.closest('.ltx')) st(); });
	$('statusPill').addEventListener('click', st);
	$('statusPill').addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); st(); } });
}
