/* ---------- 6.0 新手引导（用户 11/26：第一次用的、升级到 6.0 的老用户都要有，怕不知道左上角图标是切换） ----------
   5 步：左上角图标（菜单）、菜单里的「AI 助手」（6.4 加的，只有主账号有；手机上这一步自己打开菜单，下一步收起）、往下拉刷新（没有触摸屏的电脑是点「● 在线」）、铃铛（通知）、底部快捷栏。每步把那一处挖空高亮，旁边一张小卡片。
   每台手机只出一次（rp_tour64）；能跳过。用户 12/23 21:45：6.4 起新用户、老用户都重新出一遍（以前记的 rp_tour6 不认了）。等连上路由器、没有别的弹窗、没锁屏、在概览页时才出来，不跟「强制更新」公告这些叠在一起。 */
const TOUR_KEY = 'rp_tour64';
function tourSteps() {
	const wide = matchMedia('(min-width:900px)').matches && document.body.classList.contains('app');
	// 鼠标拉不动页面：没有触摸屏的电脑，窗口再窄也是点「● 在线」刷新（用户 12/23 问「有教电脑怎么刷新吗」查出来的）
	const click = wide || !matchMedia('(any-pointer:coarse)').matches;
	const st = [
		wide ? null : { el: '#menuBtn', t: '点这里打开菜单', d: '所有页面都在菜单里，从这里切换。' },
		axOwn() && pxShow(NAV_AI) && !LY.n.nhide.includes('aic') ? { el: '#sidenav .navtop[data-p="aic"]', t: '新加的 AI 助手', d: '直接跟 AI 说话 让它查问题 改设置', side: !wide } : null,
		click ? { el: '#statusPill', t: '点这里刷新', d: '' } : { el: '#topbar', t: '往下拉刷新', d: '在页面最上面往下拉，松手就刷新。', pull: true },
		{ el: '#bellBtn', t: '通知在这里', d: '' },
		{ el: '#dock', t: '常用操作', d: '' },
	];
	return st.filter((x) => x && (() => { const e = document.querySelector(x.el); return e && e.getClientRects().length > 0 && e.getBoundingClientRect().width > 0 && getComputedStyle(e).visibility !== 'hidden'; })());
}
function tourReady() {
	// 用户 11/26：一进去就出来（哪一页都行，升级完刷新后也是）；有别的弹窗就等它关掉
	return token && !LK.on && $('statusDot').classList.contains('on') && !popBusy() && !$('side').classList.contains('open') && $('needcode').classList.contains('hidden') && !document.hidden;
}
function tourRun() {
	const steps = tourSteps();
	if (!steps.length) return;
	try { localStorage.setItem('rp_aic1', '1'); } catch (e) {} // 引导里已经介绍「AI 助手」：40-aic.js 那张小卡片不再弹（用户 12/23 21:54 问会不会冲突）
	let i = 0;
	const ov = document.createElement('div');
	ov.className = 'tour'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', '新手引导');
	ov.innerHTML = '<div class="tourhole"></div><div class="tourcard"><b></b><p></p><div class="tourbar"><span class="tourn"></span><button class="btn sm tourskip" type="button">跳过</button><button class="btn sm primary tournext" type="button"></button></div></div>';
	document.body.appendChild(ov);
	const hole = ov.querySelector('.tourhole'), card = ov.querySelector('.tourcard');
	let mine = false; // 菜单是引导打开的：走开这一步就收起
	const side = (on) => { if (on === mine) return; mine = on; sideOpen(on); };
	const end = () => { side(false); try { localStorage.setItem(TOUR_KEY, '1'); } catch (e) {} removeEventListener('resize', draw); removeEventListener('keydown', key); ov.remove(); popFree(); };
	function draw() {
		const s = steps[i]; side(!!s.side);
		const e = document.querySelector(s.el);
		if (!e) return end();
		// 「● 在线」那一行跟标题一样宽、紧挨着标题：只圈住字（12/23 看截图：直角的框把上面的标题切了半截）
		const st = s.el === '#statusPill', rg = document.createRange(); if (st) rg.selectNodeContents(e);
		// 菜单正在滑出来：按它停下以后的位置算，框和菜单一起到位
		let r = (st ? rg : e).getBoundingClientRect(); if (s.side) { let x = 0, y = 0, n = e; const sd = $('side'); for (; n && n !== sd; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop - (n === e ? 0 : n.scrollTop); } r = { left: x, top: y, width: e.offsetWidth, height: e.offsetHeight }; }
		const pad = s.el === '#topbar' ? 0 : 6, py = st ? 0 : pad, br = getComputedStyle(e).borderRadius;
		const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - py), w = Math.min(innerWidth - 8, r.width + pad * 2), h = r.height + py * 2;
		Object.assign(hole.style, { left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', borderRadius: s.el === '#topbar' ? '0 0 18px 18px' : st ? '9px' : br && br !== '0px' ? br : '14px' });
		hole.classList.toggle('pull', !!s.pull);
		card.querySelector('b').textContent = s.t;
		const p = card.querySelector('p'); p.textContent = s.d; p.classList.toggle('hidden', !s.d);
		card.querySelector('.tourn').textContent = i + 1 + ' / ' + steps.length;
		card.querySelector('.tournext').textContent = i === steps.length - 1 ? '知道了' : '下一步';
		card.querySelector('.tourskip').classList.toggle('hidden', i === steps.length - 1);
		// 卡片放在高亮处下面，放不下就放上面；左右不出屏幕
		const cw = Math.min(300, innerWidth - 24);
		card.style.width = cw + 'px';
		const ch = card.offsetHeight, below = y + h + 12;
		card.style.top = (below + ch < innerHeight - 8 ? below : Math.max(8, y - ch - 12)) + 'px';
		card.style.left = Math.min(innerWidth - cw - 12, Math.max(12, x + w / 2 - cw / 2)) + 'px';
		card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
	}
	const key = (e) => { if (e.key === 'Escape') end(); };
	card.querySelector('.tournext').onclick = () => { if (++i >= steps.length) end(); else draw(); };
	card.querySelector('.tourskip').onclick = end;
	addEventListener('resize', draw); addEventListener('keydown', key);
	draw();
	card.querySelector('.tournext').focus({ preventScroll: true });
}
// 引导还没出过（马上要出）：别的介绍先等着
function tourDue() { try { return !(localStorage.getItem(TOUR_KEY) || (navigator.webdriver && !localStorage.getItem('rp_tourtest'))); } catch (e) { return false; } }
// 打开面板就等时机：连上路由器、没有别的弹窗就马上出来（每 0.3 秒看一次，最多等 30 分钟）
(function tourWait() {
	// 自动化测试（navigator.webdriver）里不出，免得挡住别的测试；测引导本身时设 rp_tourtest=1
	if (!tourDue()) return;
	let n = 0;
	const t = setInterval(() => {
		if (++n > 6000) return clearInterval(t);
		if (!tourReady()) return;
		clearInterval(t);
		tourRun();
	}, 300);
})();
