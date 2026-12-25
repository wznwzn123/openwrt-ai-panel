/* ---------- 6.0 第 31、35 项：定时重启、定时关 Wi-Fi（特色功能里）、关机（系统操作里） ----------
 * 用户 11/26 定：定时开关机改成「定时重启 + 定时关 Wi-Fi」；关机只做手动按钮，写清「关了要拔插电源才能开」。仅主账号可以设。 */
const SCH = { d: null };
const SCH_DAY = ['日', '一', '二', '三', '四', '五', '六'];
async function loadSched() {
	try { SCH.d = await P('sched_get'); } catch (e) { SCH.d = null; }
	SCH.done = true;
	schRender();
}
// 12/07：6 天写「除周日」（演示里 320 宽「周一二三四五六」会被省略）
const schDays = (d) => (d.length === 7 ? '每天' : d.join() === '1,2,3,4,5' ? '周一到周五' : d.join() === '0,6' ? '周末' : d.length === 6 ? '除周' + SCH_DAY[[0, 1, 2, 3, 4, 5, 6].find((x) => !d.includes(x))] : '周' + d.slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((x) => SCH_DAY[x]).join('、'));
// 12/07 特色功能页照演示 A：一行一个（名字 + 什么时候 + 开关），点名字那块打开设置；子账号只能看
function schRender() {
	const d = SCH.d, box = $('scBox');
	if (!box) return;
	if (!d && !SCH.done && page === 'auto') { box.innerHTML = `<div class="sectitle"><b>定时</b></div><section class="card aulst skel">${['定时重启', '定时关 Wi-Fi'].map((t) => `<div class="aur"><div class="aurh aursk"><b class="sk">${t}</b><span class="sk ausw0"></span></div></div>`).join('')}</section>`; return; }
	if (!d || !d.reboot || !d.wifi) { box.innerHTML = ''; return; }
	const r = d.reboot, w = d.wifi, ro = !d.owner;
	const chev = mIc('<path d="M9 6l6 6-6 6"/>');
	const row = (k, t, on, sub) => `<div class="aur schrow" data-k="sc-${k}" data-sch="${k}"><div class="aurh"><button class="aurb" type="button" ${ro ? 'disabled' : `data-sch-set="${k}"`}><span class="aurn"><b>${t.replace('Wi-Fi', '<span class="nw">Wi-Fi</span>')}</b><span class="aust2">${esc(sub)}</span></span>${ro ? '' : `<i class="auchev" aria-hidden="true">${chev}</i>`}</button>${ro ? `<span class="pill">${on ? '已开启' : '已关闭'}</span>` : `<label class="sw"><input type="checkbox" data-sch-on="${k}"${on ? ' checked' : ''} aria-label="${t}"><i></i></label>`}</div></div>`;
	box.innerHTML = `<div class="sectitle"><b>定时</b>${ro ? '<span class="muted auro">仅主账号可以设</span>' : ''}</div><section class="card aulst">
		${row('reboot', '定时重启', r.on, r.on ? schDays(r.days) + ' ' + r.at : '已关闭')}
		${row('wifi', '定时关 Wi-Fi', w.on, w.on ? schDays(w.days) + ' ' + w.off + ' 关 ' + w.on_at + ' 开' : '已关闭')}
		${w.on && d.sta ? '<div class="notice w auntc austa">正在使用无线中继上网 到时间不会关闭</div>' : ''}</section>`;
}
async function schSheet(k) {
	const d = SCH.d, cur = d[k], isR = k === 'reboot', days = new Set(cur.days);
	const v = await modal(`<h3>${isR ? '定时重启' : '定时关 Wi-Fi'}</h3>
		<div class="ofdays" style="margin-top:6px">${[1, 2, 3, 4, 5, 6, 0].map((x) => `<button type="button" class="chip${days.has(x) ? ' on' : ''}" data-d="${x}">${SCH_DAY[x]}</button>`).join('')}</div>
		${isR ? `<div class="fld"><div class="lb"><b>时间</b></div><div class="ctl"><input class="input" type="time" data-t="at" value="${esc(cur.at)}"></div></div>`
		: `<div class="lsrange"><div class="fld"><div class="lb"><b>关</b></div><div class="ctl"><input class="input" type="time" data-t="off" value="${esc(cur.off)}"></div></div><div class="fld"><div class="lb"><b>开</b></div><div class="ctl"><input class="input" type="time" data-t="on_at" value="${esc(cur.on_at)}"></div></div></div>`}
		${isR ? '' : '<p class="muted" style="font-size:13px;margin:8px 0 0">关闭时连接 Wi-Fi 的设备会断开</p>'}
		<div class="btngrid" style="margin:14px 0 0"><button class="btn" data-v="close">取消</button><button class="btn primary" data-v="save">保存</button></div>`,
	(m, close) => {
		m.querySelectorAll('[data-d]').forEach((b) => (b.onclick = () => { const x = +b.dataset.d; if (days.has(x)) days.delete(x); else days.add(x); b.classList.toggle('on'); }));
		const save = m.querySelector('[data-v="save"]');
		save.addEventListener('click', (e) => {
			e.stopPropagation();
			if (!days.size) return toast('至少选择一天', true);
			const g = (n) => m.querySelector(`[data-t="${n}"]`).value;
			const body = isR ? { on: true, days: [...days], at: g('at') } : { on: true, days: [...days], off: g('off'), on_at: g('on_at') };
			busy(save, async () => { SCH.d = await P('sched_set', { [k]: body }); close('ok'); schRender(); toast(isR ? '已开启定时重启' : '已开启定时关 Wi-Fi'); });
		});
	});
	if (v !== 'ok') schRender();
}
$('scBox').addEventListener('click', (e) => { const b = e.target.closest('[data-sch-set]'); if (b) schSheet(b.dataset.schSet); });
$('scBox').addEventListener('change', async (e) => {
	const k = e.target.dataset.schOn; if (!k) return;
	if (e.target.checked) return schSheet(k);
	try { SCH.d = await P('sched_set', { [k]: { ...SCH.d[k], on: false } }); schRender(); toast(k === 'reboot' ? '已关闭定时重启' : '已关闭定时关闭 Wi-Fi'); } catch (er) { e.target.checked = true; toast(er.message, true); }
});
$('pwOff').addEventListener('click', async () => {
	if (!(await confirmBox('关机', '关机后需要重新插拔电源才能开机', '关机', true))) return;
	try { await P('poweroff', { confirm: 'OFF' }); setStatus(false, '已关机'); toast('路由器正在关机'); } catch (e) { toast(e.message, true); }
});
