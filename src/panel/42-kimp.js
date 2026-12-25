/* ---------------- 6.7 第 28 项「帮助改进かぐや」（用户 12/25 定）----------------
 * 第一次跟她说话弹一张小卡片问，没选之前一句不发；设置里能改、能看发过哪几句、能全部删掉。
 * 只记三种：没听懂的（lost）、做了又撤回的（undo）、说「不对，是…」纠正的（fix）；后面 1 分钟里他点了哪个、换了什么说法做成的，当成「他要的」。
 * 这里先把设备名、节点名、密码换掉；路由器（54-kimp.uc）和官网（cloud/kimp.js）各再洗一遍 */
const KI = { on: undefined, asked: false, cur: null, q: [], timer: 0 };
const KI_KD = { phone: '手机', tablet: '平板', tv: '电视', pc: '电脑', laptop: '电脑', speaker: '音箱', watch: '手表', camera: '摄像头', printer: '打印机', nas: 'NAS', router: '路由器', game: '游戏机' }, kiKd = (m) => { const k = devKind(kyDev(m)); return [KI_KD[k] || '设备', k]; };
function kiHide(t) { // 名字换成种类：「爸爸的 iPad」→【平板】。本来就是普通词的（电视、手机）不换
	t = tkHide(String(t || '')); const l = []; KY.devs.forEach((d) => [d.name, d.orig].forEach((n) => { if (n && n.length > 1 && !/^(?:电视|手机|平板|电脑|音箱|ipad|iphone)$/i.test(n)) l.push([n, '【' + kiKd(d.mac)[0] + '】']); }));
	kyNodes().forEach((n) => l.push([n.name, '【节点】'])); KY.groups.forEach((g) => { if (g.name.length > 1) l.push([g.name, '【策略组】']); }); Object.values(KY.cfg.cmds || {}).forEach((c) => c.n && l.push([c.n, '【命令】']));
	l.sort((a, b) => b[0].length - a[0].length).forEach(([n, r]) => { const i = () => t.toLowerCase().indexOf(n.toLowerCase()); for (let k = i(), z = 0; k >= 0 && z < 20; k = i(), z++) t = t.slice(0, k) + r + t.slice(k + n.length); }); return t.slice(0, 80);
}
// 做的那件事：给人看的一句、给以后出题用的一串，都不带名字
function kiAct(a) {
	const d = (a.dev || []).map(kiKd), t = a.t && (a.t.min ? kyTmN(a.t) : a.t.hm ? '到 ' + a.t.hm : a.t.inf ? '一直' : ''), r = a.rate && a.rate.v ? a.rate.v + ' Mbps' : '';
	return [[(KG_I[a.i] || {}).n || a.i, d.map((x) => x[0]).join('、'), t, r, a.node ? '【节点】' : '', a.mode ? MODE[a.mode] || '' : ''].filter(Boolean).join(' '), [a.i, d.length && 'dev=' + d.map((x) => x[1]).join(','), a.t && a.t.min && 'min=' + a.t.min, a.t && a.t.hm && 'hm=' + a.t.hm, a.t && a.t.inf && 'inf', a.rate && a.rate.v && 'rate=' + a.rate.v, a.mode && 'mode=' + a.mode, a.node && 'node'].filter(Boolean).join(' ')];
}
function kiAdd(x) { if (KI.on !== true || !x.q) return; kiFlush(); KI.cur = { ...x, said: x.q, q: kiHide(x.q), t: Date.now() }; clearTimeout(KI.timer); KI.timer = setTimeout(kiFlush, 60000); }
function kiLost(text, r) { const l = (r.alts || []).slice(0, 3).filter((i) => KG_I[i]); kiAdd({ k: 'lost', q: text, a: l.map((i) => KG_I[i].n).join('、'), c: l.join('|') }); }
function kiBad(x, k) { if (x.q && Date.now() - x.t < 180000) { const [a, c] = kiAct({ i: x.i, dev: x.dev }); kiAdd({ k: k || 'undo', q: x.q, a, c }); } }
// 接着做成了一件：这就是他要的。换了说法的把说法也带上
function kiRan(a) { const c = KI.cur; if (!c || c.w) return; const [w, wc] = kiAct(a); c.w = (KY.said && KY.said !== c.said ? '说「' + kiHide(KY.said) + '」 ' : '') + w; c.wc = wc; clearTimeout(KI.timer); KI.timer = setTimeout(kiFlush, 8000); } // 做成了又马上撤回的：那一份另算
function kiFlush() {
	clearTimeout(KI.timer); if (KI.cur) { const { k, q, a, c, w, wc } = KI.cur; KI.cur = null; KI.q = KI.q.concat({ k, q, a, c, w, wc }).slice(-10); }
	if (KI.on !== true || !KI.q.length || !token) return; const l = KI.q; KI.q = []; P('kimp_send', { l }, 30000).catch(() => { KI.q = l.concat(KI.q).slice(-10); });
}
async function kiLoad() { if (KI.on !== undefined) return; try { KI.on = (await P('kimp_get')).on; } catch (e) {} }
async function kiSet(on) { KI.on = (await P('kimp_set', { on }, 20000)).on; if (!KI.on) { KI.cur = null; KI.q = []; } if (KY.setDraw) KY.setDraw(); }
// 第一次说完一句以后问。两个按钮一样大，不替他选；点旁边关掉算没选，下次再问
function kiAsk() {
	if (KI.on !== null || KI.asked) return; setTimeout(() => {
		if (KI.on !== null || KI.asked || page !== 'aic' || KY.busy || KY.pend || AX.on || popBusy()) return; KI.asked = true;
		modal(`<h3>帮助改进かぐや</h3><p class="muted kimt">将未听懂和执行错误的内容发送给开发者<br>设备名、IP、密码和网址会先移除 不包含账号</p><div class="btngrid" style="margin:14px 0 0"><button class="btn" type="button" data-n>不允许</button><button class="btn" type="button" data-y>允许</button></div>`, (m, close) => {
			const go = (on) => (e) => busy(e.currentTarget, async () => { await kiSet(on); close('ok'); toast(on ? '感谢参与 可在设置中修改' : '不会发送 可在设置中修改'); }); m.querySelector('[data-y]').onclick = go(true); m.querySelector('[data-n]').onclick = go(false);
		}, { compact: true });
	}, 1200);
}
const KI_T = (x) => (x.k === 'lost' ? '未听懂' : '识别为 ' + (x.a || '其他') + (x.k === 'undo' ? ' 已撤回' : '')) + (x.w ? ' 实际要做 ' + x.w : '');
// 设置里点进来的那张
function ksImp() {
	return modal(`<div class="sheethead"><h3>帮助改进かぐや</h3><button class="btn sm lqx" data-v="close">关闭</button></div><section class="card list kyc kset"><div class="ksrow"><div><b>发送未听懂和做错的内容</b><span class="muted">先移除设备名、IP、密码和网址 不包含账号</span></div><label class="sw"><input type="checkbox" data-on${KI.on === true ? ' checked' : ''} aria-label="发送未听懂和做错的内容"><i></i></label></div></section><div data-l><div class="axsk skel" aria-hidden="true"><i></i><i></i></div></div>`, (m) => {
		const L = m.querySelector('[data-l]'), put = (h) => axGrowBox(L, () => { L.innerHTML = h; axIn(L); }), i = m.querySelector('[data-on]');
		const draw = async () => { try { const r = await P('kimp_list', {}, 30000); put(r.l.length ? `<h4 class="kyh4">已发送</h4><section class="card list kyc">${r.l.map((x) => `<div class="kimr"><b>${esc(x.q)}</b><span class="muted">${esc(KI_T(x))} · ${esc(ago(x.at))}</span></div>`).join('')}</section><button class="btn danger kimd" type="button" data-del>全部删除</button>` : '<div class="empty">未发送过</div>'); } catch (e) { put(`<div class="empty">读取失败 ${esc(e.message)}</div>`); } };
		i.onchange = () => busy(null, async () => { try { await kiSet(i.checked); } catch (e) { i.checked = !i.checked; throw e; } }); draw();
		L.onclick = async (e) => { const b = e.target.closest('[data-del]'); if (!b || !(await confirmBox('全部删除', '已发送到官网的内容都会删除 无法恢复', '全部删除', true))) return; busy(b, async () => { await P('kimp_del', {}, 30000); toast('已删除'); draw(); }); };
	});
}
document.addEventListener('visibilitychange', () => { if (document.hidden) kiFlush(); });
