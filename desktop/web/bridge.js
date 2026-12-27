// 第一页跟程序说话：window.App 跟安卓的一样（MainActivity.java Bridge），这边是发消息；要马上有结果的（版本、列表）在打开时就给好了
(() => {
	const st = JSON.parse(document.getElementById('rpst').textContent), wv = window.chrome && window.chrome.webview, post = (o) => { if (wv) wv.postMessage(o); };
	let routers = st.routers, dark = st.dark, plain = st.plain;
	window.PC = { auto: st.auto, close: st.close, set(k, v) { this[k] = v; post({ op: 'set', k, v }); } };
	window.App = {
		version: () => st.version, hub: () => st.hub, dark: () => dark, routers: () => routers,
		plainLaunch: () => { const p = plain; plain = false; return p; },
		saveRouters: (j) => { routers = j; post({ op: 'save', list: j }); },
		open: (u) => post({ op: 'open', url: u }), openTemp: (u) => post({ op: 'temp', url: u }), external: (u) => post({ op: 'external', url: u }),
		home: () => post({ op: 'home' }), discover: () => post({ op: 'discover' }), update: () => post({ op: 'update' }), clipboard: () => '',
	};
	if (!wv) return;
	wv.addEventListener('message', (e) => {
		const m = e.data || {};
		if (typeof m.routers === 'string') routers = m.routers;
		if ('auto' in m) window.PC.auto = m.auto; if ('close' in m) window.PC.close = m.close;
		if ('dark' in m) { dark = m.dark; setDark(dark); }
		if (m.op === 'refresh') refresh(); else if (m.op === 'found') onFound(m.list); else if (m.op === 'lanfail') lanFail(m.url); else if (m.op === 'fail') pcFail(m.url, m.name);
		else if (m.op === 'settings') setSheet(); else if (m.op === 'check') checkUpdate(true); else if (m.op === 'updfail') onUpdateFail();
	});
	addEventListener('DOMContentLoaded', () => post({ op: 'ready' }));
})();
