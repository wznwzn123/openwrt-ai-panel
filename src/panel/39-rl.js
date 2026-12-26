/* ---------- 6.0 第 20 项：每台设备限速 ----------
 * 设备「更多 → 上网控制 → 限速」：下载、上传上限（Mbps，选填，不填不限）。路由器那边按设备现在的 IP 生效，换 IP 跟着走。
 * 开着绕过防火墙的加速时路由器会说直连的流量限不住，这里照写。
 * 12/04：OpenClash 用户第一次限速时设置一次「进 OpenClash」（重启 OpenClash），之后直连的也限得住，不再提示（39-wifi.js 的 ocfSetup） */
let DRL = { devs: {}, caps: null };
const rlMb = (k) => { const v = k / 1000; return (v >= 10 ? Math.round(v) : Math.round(v * 10) / 10) + ''; };
function rlSub(mac) {
	const e = mac && (DRL.devs || {})[mac];
	if (!e) return '';
	if (DRL.bad) return '未生效'; // 12/03 晚：规则没加上（比如缺限速模块），不再照写上限
	return [e.down ? '下载 ' + rlMb(e.down) : '', e.up ? '上传 ' + rlMb(e.up) : ''].filter(Boolean).join(' · ') + ' Mbps';
}
// 能不能限速：缺模块的主账号能一键装，装好再打开。能用回 true
async function rlReady() {
	const c = DRL.caps; if (!c || c.ok) return true;
	if (!c.pkg || ME_ROLE.role === 'sub') { toast(c.why, true); return false; }
	if (!(await rlInstall(c.pkg, null))) return false;
	try { DRL = await P('rl_get', {}); } catch (e) { toast(e.message, true); return false; }
	if (DRL.caps && !DRL.caps.ok) { toast(DRL.caps.why, true); return false; }
	return true;
}
/* 限速（7.1.1 第 36 项）：转盘 + 下载、上传两格能自己填。点哪一格转盘就管哪一格；刻度 1 到 100 按倍数走，再大的自己填 */
function rlPg(d) {
	const c = DRL.caps, e = (DRL.devs || {})[d.mac] || {}, nm = d.name || d.ip, had = !!(e.down || e.up);
	return {
		ic: LQ_IC.sp, t: '限速', k: 2, sub: nm, body: `${c && c.warn ? `<div class="notice w">${esc(c.warn)}</div>` : ''}<div class="lqtwo">${lqDial('限速', 0, 1)}<div>${lqNf([['下载', 'inputmode="decimal" placeholder="不限" aria-label="下载上限" data-r="down"', 'Mbps'], ['上传', 'inputmode="decimal" placeholder="不限" aria-label="上传上限" data-r="up"', 'Mbps']])}${lqChips(['5', '10', '20', '50', '不限'])}</div></div>`,
		foot: `${had ? '<button class="btn" data-clear>取消限速</button>' : '<button class="btn" data-lqc>取消</button>'}<button class="btn primary" data-ok>保存</button>`,
		on(el, done) {
			const L = [1, 2, 3, 5, 8, 10, 15, 20, 30, 50, 80, 100, 0], Q = [5, 10, 20, 50, 0], A = [-125, 125], at = (i) => A[0] + 250 * i / 12, v = [(e.down || 0) / 1000, (e.up || 0) / 1000]; let k0 = !v[0] && v[1] ? 1 : 0;
			const pos = (x) => { if (!x) return 12; if (x >= 100) return Math.min(11.7, 11 + Math.log10(x / 100) * .7); if (x <= 1) return 0; let k = 0; while (L[k + 1] <= x) k++; return k + Math.log(x / L[k]) / Math.log(L[k + 1] / L[k]); };
			const N = lqFields(el, (k, t) => { k0 = k; t = t.trim().replace(/[。，,]/, '.'); const n = t === '' ? 0 : Number(t); if (t !== '' && !(n > 0 && n <= 10000)) { N.l[k].classList.add('er'); v[k] = NaN; } else v[k] = Math.round(n * 10) / 10 || (n ? .1 : 0); show(k); });
			const show = (typing) => { N.l.forEach((x, k) => x.classList.toggle('on', k === k0)); N.i.forEach((x, k) => { if (k !== typing && v[k] === v[k]) x.value = v[k] ? v[k] : ''; }); lqChipOn(el, Q.indexOf(v[k0])); R.sync(); };
			const R = lqRing(el, {
				arc: A, ticks: L.map((x, k) => ({ a: at(k), h: [1, 5, 20, 100].includes(x), t: { 1: '1', 5: '5', 20: '20', 100: '100' }[x] || '' })), get: () => at(pos(v[k0] || 0)),
				text: () => (v[k0] ? [String(v[k0]), (k0 ? '上传' : '下载') + ' Mbps', String(v[k0]).length > 4 ? '' : 'xl', '约 ' + (v[k0] / 8).toFixed(v[k0] < 8 ? 2 : 1).replace(/\.?0+$/, '') + ' MB/s'] : [v[k0] === 0 ? '不限' : '—', k0 ? '上传' : '下载', '']),
				set: (a) => { if (a < -125 || a > 125) a = a < 0 ? -125 : 125; const n = L[Math.round((a - A[0]) / 250 * 12)], z = n !== v[k0]; v[k0] = n; N.l[k0].classList.remove('er'); show(); return z; }, nudge: (k) => { v[k0] = L[lqClamp(Math.round(pos(v[k0] || 0)) + k, 0, 12)]; show(); }
			});
			show(); N.l.forEach((x, k) => { x.addEventListener('pointerdown', () => { k0 = k; show(k); }); N.i[k].addEventListener('focus', () => { k0 = k; show(k); }); }); $$('.lqch button', el).forEach((x, k) => { x.onclick = () => { v[k0] = Q[k]; N.l[k0].classList.remove('er'); show(); }; });
			const ok = el.querySelector('[data-ok]'), cl = el.querySelector('[data-clear]');
			if (cl) cl.onclick = () => busy(cl, async () => { DRL = await P('rl_set', { mac: d.mac, down: 0, up: 0 }); toast('已取消「' + nm + '」的限速'); done(); }, false);
			ok.onclick = () => {
				const b = v.findIndex((x) => x !== x); if (b >= 0) return N.bad(b); const down = Math.round(v[0] * 1000), up = Math.round(v[1] * 1000);
				busy(ok, async () => {
					// 12/04：OpenClash 还没设置、开着硬件加速（直连的限不住）：先设置一次（重启 OpenClash）。取消就不存；子账号不能设置，照旧只限走代理的
					const oc = !!((down || up) && c && c.warn && c.oc && c.oc.run && !c.oc.live && c.oc.low == null && !c.oc.off && ME_ROLE.role !== 'sub'); // off：「限速也管直连」关着，不提示重启
					if (oc && !(await confirmBox('重启 OpenClash', OCF_TXT, '重启'))) return;
					const r = await P('rl_set', { mac: d.mac, down, up, name: d.name || undefined, ocf: oc || undefined }, 20000);
					DRL = r; done();
					toast(down || up ? '已限速「' + nm + '」 ' + rlSub(d.mac) : '已取消「' + nm + '」的限速');
					if (oc && r.setup) ocfWait();
					else if (r.setup_why) toast(r.setup_why, true);
				}, false);
			};
		}
	};
}
async function rlSheet(d) { if (await rlReady()) return lqSheet(rlPg(d)); }
