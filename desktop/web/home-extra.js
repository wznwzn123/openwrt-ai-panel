/* ---------- 电脑版：设置、打不开（字用户 12/28 点过头） ---------- */
function setSheet() {
	closeDlg();
	openSheet(`<h3>设置</h3><div class="card set"><button class="row" data-auto role="switch"><span class="tx"><b>开机自动启动</b></span><span class="sw"></span></button></div><div class="lbl">关闭窗口时</div><div class="card set" role="radiogroup" aria-label="关闭窗口时">${[['tray', '最小化到托盘'], ['exit', '退出程序']].map(([k, n]) => `<button class="row" data-c="${k}" role="radio"><span class="tx"><b>${n}</b></span><span class="ck">${ic('check', 2.2)}</span></button>`).join('')}</div>`, (s) => {
		const a = s.querySelector('[data-auto]'), L = [...s.querySelectorAll('[data-c]')];
		const show = () => { a.setAttribute('aria-checked', !!PC.auto); a.querySelector('.sw').classList.toggle('on', !!PC.auto); L.forEach((b) => { const on = b.dataset.c === (PC.close || 'tray'); b.classList.toggle('on', on); b.setAttribute('aria-checked', on); }); };
		show();
		a.onclick = () => { PC.set('auto', !PC.auto); show(); };
		L.forEach((b) => (b.onclick = () => { PC.set('close', b.dataset.c); show(); }));
	});
}
// 面板或官网打不开（程序调）
function pcFail(url, name) {
	closeSheet();
	openDlg(`<h3>无法打开「${esc(name)}」</h3><p class="msg">请检查网络后重试</p><div class="two"><button class="btn" data-n>路由器列表</button><button class="btn pri" data-y>重试</button></div>`, (b) => {
		b.querySelector('[data-n]').onclick = closeDlg;
		b.querySelector('[data-y]').onclick = () => { closeDlg(); A.open(url); };
	});
}
addEventListener('keydown', (e) => { if (e.key === 'Tab') document.documentElement.classList.add('kb'); if (e.key === 'Escape') appBack(); }); // 用键盘的才画选中框
addEventListener('pointerdown', () => document.documentElement.classList.remove('kb'));
