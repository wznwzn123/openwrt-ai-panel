/* ---------------- 6.7 AI 对话的「设置」（右上角齿轮，用户 12/24 看过效果图同意）----------------
 * 分四类：かぐや / AI / 权限和额度 / 对话记录。原来的入口（点头像、点左下角模型名、钟）都留着，存的是同一份。家人只看到自己能用的 */
const KS_ROW = (k, t, v, o) => `<button class="file" type="button" data-s="${k}"><div><b class="${(o || {}).red ? 'ksred' : ''}">${esc(t)}</b></div><span class="muted ell">${esc(v == null ? '' : String(v))} ›</span></button>`;
const ksEf = (x) => ((x.efs || []).length ? `<div class="kyef"><b>思考强度</b><div class="kyseg" style="--n:${x.efs.length + 1}">${[''].concat(x.efs).map((e) => `<button type="button" data-ef="${e}" class="chip${(x.ef || '') === e ? ' on' : ''}">${esc(e === 'off' ? '关' : e === 'on' ? '开' : axEfT(e))}</button>`).join('')}</div></div>` : '');
// 换思考强度：当场问厂家一次，成了才算（设置里和左下角那张卡片共用）
async function ksEff(box, t, x, e, dr) {
	if (e === (x.ef || '')) return; box.querySelectorAll('[data-ef]').forEach((y) => y.classList.toggle('on', y === t));
	await busy(null, async () => { const r = await P('aic_eff', { v: x.v, e }, 100000); AX.d = r; AX.use = r.use; toast(e ? '已更换' + (r.rt == null ? '' : r.rt > 0 ? ' 思考 ' + r.rt + ' token' : ' 未思考') : '改为自动'); }); dr();
}
function ksSet() {
	const own = axOwn(), h = () => {
		const c = KY.cfg, d = AX.d || {}, off = c.ai === false || !d.cur, x = off ? null : (d.list || []).find((y) => y.v === d.cur), n = Object.keys(c.cmds || {}).length, sec = (t, b) => (b ? `<h4 class="kyh4">${t}</h4><section class="card list kyc" data-key="ks-${t}">${b}</section>` : '');
		return sec('かぐや', (own ? `<div class="ksrow">${kyAv('k')}<div><b>头像</b></div>${KY.img ? '<button class="btn sm" type="button" data-s="noimg">恢复原来的</button>' : ''}<button class="btn sm" type="button" data-s="img">更换头像</button></div>` : '') + KS_ROW('say', '自定义的句子', (c.say || []).length ? c.say.length + ' 句' : own ? '未添加' : '无') + (own ? KS_ROW('cmds', '自定义命令', n ? n + ' 条' : '无') : '') + kmRows() + KS_ROW('imp', '帮助改进かぐや', KI.on === true ? '允许' : KI.on === false ? '不允许' : '未选择'))
			+ sec('AI', !own ? '' : KS_ROW('ai', '选择服务', x ? x.n : d.cur ? '不交给 AI' : '未接入') + (x && !x.lost ? KS_ROW('model', '模型', x.model) + ksEf(x) + KS_ROW('tone', '说话口气', d.tone || '默认') : ''))
			+ sec('权限和额度', !own ? '' : KS_ROW('mode', 'AI 的权限', axModeT(d.mode)) + (x ? KS_ROW('web', '联网搜索', x.web ? AX_WEB.find((y) => y[0] === (d.web || 'ask'))[1] : x.n + ' 暂不支持') : '') + (d.cur ? KS_ROW('cap', '每日上限', d.cap ? axWan(d.cap) + ' token' : '不限') : ''))
			+ sec('对话记录', (isHosted() && ME_ROLE.uid ? `<div class="ksrow"><div><b>云端加密保存</b><span class="muted">保留 30 天 最多 200 句</span></div><label class="sw"><input type="checkbox" data-cl${TK.on === false ? '' : ' checked'} aria-label="云端加密保存"><i></i></label></div>` : '') + KS_ROW('clear', '清空对话', '', { red: 1 }));
	};
	return modal(`<div class="sheethead"><h3>设置</h3><button class="btn sm" data-v="close">完成</button></div><div data-b class="kset">${h()}</div>`, (m, close) => {
		const B0 = m.querySelector('[data-b]'), dr = () => { if (B0.isConnected) B0.innerHTML = h(); kyFace(); axDraw(); }; KY.setDraw = dr;
		B0.addEventListener('change', (e) => { if ('cl' in e.target.dataset) ksCloud(e.target).then(dr); else if (e.target.dataset.ms) kmSet(e.target); });
		B0.addEventListener('click', async (e) => {
			const t = e.target.closest('button'); if (!t) return; const d = t.dataset, x = ((AX.d || {}).list || []).find((y) => y.v === AX.d.cur);
			if ('ef' in d) return void ksEff(B0, t, x, d.ef, dr);
			switch (d.s) {
			case 'img': return kyImgPick(t); case 'noimg': return kyImgPut(t, '');
			case 'say': return void ksSay(close); case 'cmds': return void ksCmds();
			case 'ai': if (!(AX.d || {}).cur) { close(null); return aiLink(); } if ((await kyAiSheet(true)) === 'link') return close(null); return dr();
			case 'model': await axModel(x.v); return dr(); case 'tone': await ksTone(); return dr();
			case 'mode': await axMode(); return dr(); case 'web': await axWeb(); return dr(); case 'cap': await axCap(); return dr();
			case 'clear': return void ksClear(t); case 'imp': return void ksImp(); case 'mem': return void ksMem();
			}
		});
	}).then(() => { KY.setDraw = null; });
}
// 教过的话、写过的命令：点一条去改，最下面加新的
function ksList(t, h, on) {
	const was = KY.setDraw; return modal(`<div class="sheethead"><h3>${t}</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div data-b>${h()}</div>`, (m, close) => { const B0 = m.querySelector('[data-b]'); KY.setDraw = () => { if (B0.isConnected) B0.innerHTML = h(); if (was) was(); }; B0.onclick = (e) => { const b = e.target.closest('button'); if (b) on(b.dataset, close); }; }).then(() => { KY.setDraw = was; });
}
function ksSay(up) {
	const own = axOwn(); return ksList('自定义的句子', () => `<section class="card list kyc" data-key="ks-say">${kySayRows()}</section>`, (d, close) => { if (d.r) { close(null); up(null); return kyRun(KY.cfg.say.find((x) => x.id === d.r).acts); } if (own) kyTeach(d.e ? KY.cfg.say.find((x) => x.id === d.e) : {}); });
}
const ksCmds = () => ksList('自定义命令', () => `<section class="card list kyc" data-key="ks-cmds">${kyCmdRows()}<button class="file" type="button"><div><b class="kybl">新建</b></div><span class="muted">＋</span></button></section>`, (d) => kyCmd(d.c));
// 说话口气：自己写一句，最多 200 个字；只管怎么说话，不能代替「允许」（50-aichat.uc 的 aic_sys）
function ksTone() {
	const n = (s) => [...s].length; return modal(`<div class="sheethead"><h3>说话口气</h3><button class="btn sm lqx" data-v="close">关闭</button></div><textarea class="kstx" data-t placeholder="如 叫我老板 不用列表" aria-label="说话口气">${esc((AX.d || {}).tone || '')}</textarea><p class="muted kstn" data-n></p><div class="btngrid" style="margin:12px 0 0"><button class="btn" type="button" data-v="close">取消</button><button class="btn primary" type="button" data-ok>保存</button></div>`, (m, close) => {
		const t = m.querySelector('[data-t]'), c = m.querySelector('[data-n]'), up = () => { if (n(t.value) > 200) t.value = [...t.value].slice(0, 200).join(''); c.textContent = n(t.value) + ' / 200'; }; t.oninput = up; up();
		m.querySelector('[data-ok]').onclick = (e) => busy(e.currentTarget, async () => { const v = t.value.trim(); AX.d = await P('aic_use', { tone: v }, 20000); close('ok'); toast(v ? '已保存 下一句开始生效' : '恢复默认'); });
	});
}
async function ksCloud(i) {
	const on = i.checked; if (!on && !(await confirmBox('关闭云端加密保存', '云端的对话立即删除 更换手机后无法查看历史对话\n这台手机中的对话保留', '关闭', true))) { i.checked = true; return; }
	try { await busy(null, async () => { const r = await P('talk_set', { on }, 60000); TK.on = !!r.on; if (!TK.on) tkLocal(); tkSave(); KM.got = false; KM.on = on ? null : false; if (!on) KM.ops = []; setTimeout(kmSync, 800); }); toast(on ? '已开启 从现在开始保存' : '已关闭 云端对话已删除'); tkLater(500); } catch (e) { i.checked = !on; toast(e.message, true); }
}
async function ksClear(b) {
	if (AX.on) return toast('AI 正在回答 请先停止', true); if (!(await confirmBox('清空对话', TK.on ? '云端、路由器和所有手机中的对话都会删除 无法恢复' : '无法恢复', '清空', true))) return;
	busy(b, async () => { await tkClear(); toast('已清空'); }, false);
}
