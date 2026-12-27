// 第一页跟程序说话：window.App 跟安卓的一样（MainActivity.java Bridge），这边是发消息；要马上有结果的（版本、列表）在打开时就给好了
(() => {
	const st = JSON.parse(document.getElementById('rpst').textContent), wv = window.chrome && window.chrome.webview, post = (o) => { if (wv) wv.postMessage(o); };
	let routers = st.routers, dark = st.dark, plain = st.plain;
	let asks = [], got = null; // 查更新：程序查到了才回；没人在等的（程序自己定时查到的）直接弹
	window.PC = {
		auto: st.auto, close: st.close, failed: st.failed, set(k, v) { this[k] = v; post({ op: 'set', k, v }); },
		check(manual) { if (got) { const j = got; got = null; return j; } return new Promise((ok, no) => { asks.push([ok, no]); post({ op: 'check', manual: !!manual }); }); },
		fail() { onUpdateFail(); toast('更新失败\n请稍后重试'); },
	};
	window.App = {
		version: () => st.version, hub: () => st.hub, dark: () => dark, routers: () => routers,
		plainLaunch: () => { const p = plain; plain = false; return p; },
		saveRouters: (j) => { routers = j; post({ op: 'save', list: j }); },
		open: (u) => post({ op: 'open', url: u }), openTemp: (u) => post({ op: 'temp', url: u }), external: (u) => post({ op: 'external', url: u }),
		home: () => post({ op: 'home' }), discover: () => post({ op: 'discover' }), update: () => post({ op: 'update' }), clipboard: () => '',
	};
	if (!wv) return;
	document.documentElement.classList.add('pre'); // 程序打开时先画着图标，等它淡掉再出内容
	// 鼠标正按着的时候不重画列表，不然松手时那一行已经换掉了，点了没反应；没变化也不重画
	let down = false, later = [], lan = ''; const up = () => setTimeout(() => { down = false; const L = later; later = []; L.forEach((f) => f()); }, 0), paint = (f) => (down ? later.push(f) : f());
	addEventListener('pointerdown', () => (down = true), true); addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true); addEventListener('blur', up);
	wv.addEventListener('message', (e) => {
		const m = e.data || {};
		if (typeof m.routers === 'string') routers = m.routers;
		if ('auto' in m) window.PC.auto = m.auto; if ('close' in m) window.PC.close = m.close;
		if ('dark' in m) { dark = m.dark; setDark(dark); }
		if (m.op === 'show') { document.documentElement.classList.remove('pre'); if (!RM()) document.querySelector('.wrap').animate([{ opacity: 0, transform: 'translateY(5px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: 'ease-out' }); }
		else if (m.op === 'away') document.documentElement.classList.toggle('away', m.on); // 面板推进来时这一页让开并变暗，返回时亮回来
		else if (m.op === 'refresh') paint(refresh); else if (m.op === 'found') { const k = JSON.stringify(m.list); if (k !== lan && !(lan === '' && k === '[]')) paint(() => onFound(m.list)); lan = k; } else if (m.op === 'lanfail') lanFail(m.url); else if (m.op === 'fail') pcFail(m.url, m.name);
		else if (m.op === 'settings') setSheet(); else if (m.op === 'check') checkUpdate(true); else if (m.op === 'updfail') PC.fail();
		else if (m.op === 'updgo') document.querySelectorAll('[data-upgo]').forEach((b) => { b.disabled = true; b.textContent = '正在安装…'; }), document.querySelectorAll('[data-later]').forEach((b) => b.remove());
		else if (m.op === 'updone') showUpdate({ version: m.version, notes: m.notes }, false);
		else if (m.op === 'upd') { const L = asks; asks = []; if (L.length) L.forEach(([ok, no]) => (m.j ? ok(m.j) : no(new Error('x')))); else if (m.j) { got = m.j; checkUpdate(false); } }
	});
	addEventListener('DOMContentLoaded', () => post({ op: 'ready' }));
})();
