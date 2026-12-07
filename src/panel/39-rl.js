/* ---------- 6.0 第 20 项：每台设备限速 ----------
 * 设备「更多 → 上网控制 → 限速」：下载、上传上限（Mbps，选填，不填不限）。路由器那边按设备现在的 IP 生效，换 IP 跟着走。
 * 开着绕过防火墙的加速时路由器会说直连的流量限不住，这里照写。
 * 12/04：OpenClash 用户第一次限速时设置一次「进 OpenClash」（重启 OpenClash），之后直连的也限得住，不再提示（39-wifi.js 的 ocfSetup） */
let DRL = { devs: {}, caps: null };
const rlMb = (k) => { const v = k / 1000; return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + ''; };
function rlSub(mac) {
	const e = mac && (DRL.devs || {})[mac];
	if (!e) return '';
	if (DRL.bad) return '没生效'; // 12/03 晚：规则没加上（比如缺限速模块），不再照写上限
	return [e.down ? '下载 ' + rlMb(e.down) : '', e.up ? '上传 ' + rlMb(e.up) : ''].filter(Boolean).join(' · ') + ' Mbps';
}
async function rlSheet(d) {
	let c = DRL.caps;
	// fw3 缺 hashlimit 模块：主账号能一键装（12/03 第 6b 项），装好再打开
	if (c && !c.ok) {
		if (!c.pkg || ME_ROLE.role === 'sub') return toast(c.why, true);
		if (!(await rlInstall(c.pkg, null))) return;
		try { DRL = await P('rl_get', {}); } catch (e) { return toast(e.message, true); }
		if (DRL.caps && !DRL.caps.ok) return toast(DRL.caps.why, true);
	}
	c = DRL.caps;
	const e = (DRL.devs || {})[d.mac] || {}, nm = d.name || d.ip;
	const fld = (k, t, v) => `<div class="fld"><div class="lb"><b>${t}</b></div><div class="ctl rlin"><input class="input" data-r="${k}" inputmode="decimal" autocomplete="off" placeholder="不限" value="${v ? rlMb(v) : ''}"><span class="muted">Mbps</span></div></div>`;
	const v = await modal(`<h3>限速「${esc(nm)}」</h3>
		${c && c.warn ? `<div class="notice w">${esc(c.warn)}</div>` : ''}
		<div class="lsrange">${fld('down', '下载（选填）', e.down)}${fld('up', '上传（选填）', e.up)}</div>
		<div class="btngrid" style="margin:14px 0 0">${e.down || e.up ? '<button class="btn" data-v="clear">取消限速</button>' : '<button class="btn" data-v="close">取消</button>'}<button class="btn primary" data-v="save">保存</button></div>`,
	(m, close) => {
		const save = m.querySelector('[data-v="save"]');
		save.addEventListener('click', (ev) => {
			ev.stopPropagation();
			const g = (k) => { const s = m.querySelector(`[data-r="${k}"]`).value.trim(); if (!s) return 0; const n = parseFloat(s); return isFinite(n) && n >= 0 ? Math.round(n * 1000) : NaN; };
			const down = g('down'), up = g('up');
			if (isNaN(down)) return m.querySelector('[data-r="down"]').focus();
			if (isNaN(up)) return m.querySelector('[data-r="up"]').focus();
			busy(save, async () => {
				// 12/04：OpenClash 还没设置、开着硬件加速（直连的限不住）：先设置一次（重启 OpenClash）。取消就不存；子账号不能设置，照旧只限走代理的
				const oc = !!((down || up) && c && c.warn && c.oc && c.oc.run && !c.oc.live && c.oc.low == null && !c.oc.off && ME_ROLE.role !== 'sub'); // off：「限速也管直连」关着，不提示重启
				if (oc && !(await confirmBox('重启 OpenClash', OCF_TXT, '重启'))) return;
				const r = await P('rl_set', { mac: d.mac, down, up, name: d.name || undefined, ocf: oc || undefined }, 20000);
				DRL = r; close('ok');
				toast(down || up ? '已限速「' + nm + '」：' + rlSub(d.mac) : '已取消「' + nm + '」的限速');
				if (oc && r.setup) ocfWait();
				else if (r.setup_why) toast(r.setup_why, true);
			});
		});
		m.querySelector('[data-r="down"]').focus({ preventScroll: true });
	});
	if (v === 'clear') {
		try { DRL = await P('rl_set', { mac: d.mac, down: 0, up: 0 }); toast('已取消「' + nm + '」的限速'); } catch (er) { toast(er.message, true); }
	}
}
