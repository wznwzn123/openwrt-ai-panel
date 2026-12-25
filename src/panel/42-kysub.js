/* ---------------- 6.7 第 33 项：对かぐや说「添加订阅」「更换订阅地址」（用户 12/26 02:0x 弹窗定）----------------
 * 在对话里弹表单，保存完她自己接话：正在下载节点 → 已添加「名称」 节点几个、剩余流量、到期，给「使用此订阅」；失败写原因，给「修改地址」「重试」
 * 字是用户看过表定下来的，要改先问他。订阅地址等于密码：只放在这个页面的内存里，不写进对话、不存、不带给接的 AI
 * OpenClash、Nikki 在这里加；PassWall、HomeProxy 这类没有接口，给它自己那一页的按钮 */
const SB_WHY = { net: '无法访问订阅地址', empty: '订阅中没有节点', format: '订阅格式不支持' }, SB_CUT = '代理插件将重新启动\n预计断网 10–30 秒';
const sbKind = () => { const a = pxAct(); return !a ? null : pxOC() ? 'oc' : a.id === 'nikki' ? 'nk' : ''; };
// 现有的订阅：{ id, name, on 正在使用 }
async function sbList(k) {
	if (k === 'nk') { const d = await P('nk_get'); return { run: !!d.running, l: (d.subs || []).map((s) => ({ id: s.id, name: s.name, on: s.active })) }; }
	const st = await state(true), f = st.files || []; return { run: true, names: f.map((x) => x.name.replace(/\.ya?ml$/i, '')), l: (st.subs || []).map((s) => ({ id: s.sid, name: s.name, on: f.some((x) => x.sub === s.name && x.active) })) };
}
const sbHost = (u) => { try { const h = new URL(u).hostname; if (/^[\d.]+$|:/.test(h)) return ''; const p = h.split('.').filter((x) => !/^(?:www|sub|api|link|dash)$/.test(x)); return (p.length > 1 ? p[p.length - 2] : p[0] || '').replace(/[^\w-]/g, '').slice(0, 20); } catch (e) { return ''; } };
// 表单。x：{ ed 更换哪个, name, url, on }；回 { name, url }，取消回 null
function sbForm(k, x, used) {
	return modal(`<div class="sheethead"><h3>${x.ed ? '更换订阅地址' : '添加订阅'}</h3></div>
		<label class="lglabel" style="margin-top:0" for="sbN">名称</label>${x.ed ? `<div class="input sbro" id="sbN">${esc(x.name)}</div>` : `<input class="input" id="sbN" maxlength="40" autocomplete="off" value="${esc(x.name || '')}">`}
		<label class="lglabel" for="sbU">订阅地址</label><input class="input" id="sbU" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="https://" value="${esc(x.url || '')}">
		${x.ed && x.on ? `<p class="muted sbcut">${esc(SB_CUT)}</p>` : ''}
		<div class="btngrid" style="margin:18px 0 0"><button class="btn" type="button" data-v="false">取消</button><button class="btn primary" type="button" data-ok>${x.ed ? '更换' : '添加'}</button></div>`, (m, close) => {
		m.dataset.lock = '1'; const N = m.querySelector('#sbN'), U = m.querySelector('#sbU'), ok = m.querySelector('[data-ok]'); let auto = !x.name;
		if (!x.ed) N.oninput = () => { auto = !N.value; };
		// 粘贴进来的可能是 clash:// 这种导入链接：换成里面的地址；没起名字的照网址先填一个
		U.oninput = () => { const q = qrKind(U.value); if (q.k === 'sub' && q.u !== U.value.trim()) { U.value = q.u; if (q.n && auto && !x.ed) N.value = q.n; } if (!x.ed && auto && !(q.k === 'sub' && q.n)) N.value = sbHost(U.value.trim()); };
		if (x.url && !x.name) U.oninput();
		m.querySelector('[data-v="false"]').addEventListener('click', () => { const n = x.ed ? '' : N.value.trim(), u = U.value.trim(); SB.d = u || (n && n !== x.name) ? { ed: x.ed, id: x.id, name: x.ed ? x.name : n, url: u, on: x.on, u0: x.u0 } : null; }); // 不小心点了取消：留着给「继续填写」，只在这个页面的内存里
		U.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) ok.click(); };
		ok.onclick = () => busy(ok, async () => {
			const name = x.ed ? x.name : N.value.trim(), url = U.value.trim();
			if (!name) throw new Error('请输入名称'); if (!url) throw new Error('请输入订阅地址'); if (!/^https?:\/\/[^\s]+$/i.test(url)) throw new Error('订阅地址必须以 http:// 或 https:// 开头');
			if (!x.ed && k === 'oc' && !/^[\w.\-\u4e00-\u9fff]+$/.test(name)) throw new Error('名称不支持空格和特殊符号'); // 名称就是配置文件的文件名
			if (!x.ed && used.includes(name)) throw new Error('名称已存在');
			close({ name, url });
		});
		if (!matchMedia('(any-pointer:coarse)').matches) (x.ed || x.name ? U : N).focus();
	});
}
// 存、下载、等结果。x 多了 id
async function sbGet(k, x) {
	if (k === 'nk') { if (!x.id || x.url) x.id = (await P('nk_sub_save', { id: x.id, name: x.name, url: x.url || undefined, ua: x.id ? undefined : 'clash.meta' })).id; await P('nk_sub_update', { id: x.id }); }
	else if (x.id) { if (x.url) await P('oc_sec', { op: 'edit', type: 'config_subscribe', sid: x.id, values: { address: x.url } }); }
	else x.id = (await P('oc_sec', { op: 'add', type: 'config_subscribe', values: { enabled: '1', name: x.name, address: x.url, sub_convert: '0' } })).sid;
	S.state = null; delete subCache[x.id]; const u = k === 'oc' ? await P('sub_update', { name: x.name }) : null, q = u ? { name: x.name, o: u.o, t: u.t } : { id: x.id };
	let idle = 0; for (let n = 0; n < 130; n++) {
		await new Promise((r) => setTimeout(r, n ? 2000 : 1200)); let r = null; try { r = await P('sub_res', q, 15000); } catch (e) { continue; } // 正在使用的那个：重启那十几秒连不上，接着等
		if (r.idle) { if (++idle > 10) return { ok: false, why: '' }; } else if (r.busy) idle = 0; else return r;
	}
	return { ok: false, why: '' };
}
const sbCard = (t, r, i) => { const tot = i ? +i.total || 0 : 0, use = i ? (+i.upload || 0) + (+i.download || 0) : 0, ex = i ? +i.expire || 0 : 0; return [{ ok: 1, t }, r.n != null ? { t: '节点', s: r.n + ' 个' } : null, tot ? { t: '剩余流量', s: B(Math.max(0, tot - use)) } : null, ex ? { t: '到期', s: new Date(ex * 1000).toLocaleDateString('zh-CN') } : null]; };
async function sbRun(b, k, x) {
	const r = await kyDo(b, '正在下载节点', () => sbGet(k, x)), y = { k, id: x.id, name: x.name, on: x.on, ed: x.ed };
	if (!r.ok) {
		kyCard(b, [{ bad: 1, t: '下载失败', sub: SB_WHY[r.why] || '请查看代理插件的日志' }], [['修改地址', () => kyRun([{ i: 'subadd', y: Object.assign({ fix: 1, url: x.url || x.u0 }, y) }]), 1], r.why === 'empty' || r.why === 'format' ? null : ['重试', () => kyRun([{ i: 'subadd', y: Object.assign({ again: 1, url: x.url || x.u0 }, y) }])]]); return false;
	}
	const i = await (k === 'oc' ? P('sub_info', { sid: x.id }, 30000) : P('subx_info', { id: x.id }, 30000)).catch(() => null), use = !x.on && ['使用此订阅', () => kyRun([{ i: 'subuse', y }]), 1];
	kyCard(b, sbCard(x.ed ? '已更换「' + x.name + '」的订阅地址' : '已添加「' + x.name + '」', r, i && i.ok !== false ? i : null), [use || null]);
}
KY_DO.subadd = async function(b, a) {
	const k = sbKind(); if (k === null) { kyTx(b, '未安装代理插件'); kyChips(b, [kyPage('store')]); return; }
	if (!k) { const p = pxAct(); kyTx(b, '在「' + p.name + '」的页面中添加订阅'); kyChips(b, [PX_LUCI[p.id] ? ['打开 ' + p.name, () => go('k:' + PX_LUCI[p.id]), 1] : null]); return; }
	const y = a.y; if (y && y.again) return sbRun(b, k, { id: y.id, name: y.name, on: y.on, ed: y.ed, u0: y.url }); // 地址已经存过了，不再存一次
	const L = await sbList(k); let x = y && y.go ? { ed: y.ed, id: y.id, name: y.name, url: y.url, on: y.on } : y ? { ed: 1, id: y.id, name: y.name, url: y.url, on: y.on } : { url: SB.u || '' }; SB.u = '';
	if (a.ed && !y) {
		if (!L.l.length) { kyTx(b, '暂无订阅'); kyChips(b, [['添加订阅', () => kyRun([{ i: 'subadd' }]), 1]]); return; }
		const s = L.l.length === 1 ? L.l[0] : await kyAsk(b, '选择要更换的订阅', L.l.slice(0, 12).map((z) => [z.name, z])); if (!s) { kyTx(b, '已取消'); return false; }
		x = { ed: 1, id: s.id, name: s.name, on: s.on && L.run, url: x.url };
	}
	const v = await sbForm(k, x, L.l.map((s) => s.name).concat(L.names || [])); if (!v) { kyTx(b, '已取消'); const d = SB.d; SB.d = null; if (d) kyChips(b, [['继续填写', () => kyRun([{ i: 'subadd', y: Object.assign({ go: 1, ed0: y ? y.ed : x.ed }, d) }])]]); return false; }
	return sbRun(b, k, Object.assign(x, v, { ed: y ? (y.go ? y.ed0 : y.ed) : x.ed }));
};
KY_DO.subed = (b, a) => KY_DO.subadd(b, Object.assign({}, a, { ed: 1 }));
KY_DO.subuse = async function(b, a) {
	const y = a.y; if (!y) return kyTx(b, '没有上一件可以改'); const nk = y.k === 'nk' ? await P('nk_get') : null, run = !nk || !!nk.running;
	if (!(await kyOk(b, '切换到「' + y.name + '」', run ? SB_CUT : 'Nikki 未运行\n下次启动时使用', '切换'))) return false;
	await kyDo(b, '正在切换', async () => {
		if (nk) await P('nk_use', { kind: 'sub', id: y.id, restart: run }); else await P('cfg_switch', { name: y.name + '.yaml' }); S.state = null; if (!run) return;
		await new Promise((r) => setTimeout(r, 5000)); for (let n = 0; n < 25; n++) { try { const o = await P('overview', {}, 8000), j = nk ? {} : (await P('jobs', {}, 8000)).jobs || {}; if (o.clash && o.clash.running && !j.service) return; } catch (e) {} await new Promise((r) => setTimeout(r, 2500)); }
	});
	kyCard(b, [{ ok: 1, t: '已切换到「' + y.name + '」' }], [kyCan('delay') ? ['测试节点延迟', () => kyRun([{ i: 'delay' }])] : null]);
};
/* 直接把订阅地址打进来的：地址先收着给表单用，对话里显示「订阅地址已隐藏」 */
const SB = { u: '', d: null }, SB_HID = '（订阅地址已隐藏）', SB_URL = /[a-z][a-z\d+.-]*:\/\/[^\s，。；、]+/i;
function sbHear(text) { // 回 { t 显示的, r 听成什么 }；不是在说订阅的回 null
	const m = SB_URL.exec(text); if (!m || !axOwn() || KY.pend || KY.busy) return null; const q = qrKind(m[0]), t = (text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim();
	const p = t ? kgParse(t, kyCtx()).acts[0] || {} : {}, i = p.i === 'subed' || p.i === 'subadd' ? p.i : !t && q.k === 'sub' ? 'subadd' : ''; if (!i || !/^https?:/i.test(q.u || '')) return null;
	SB.u = q.u; return { t: (t || '添加订阅') + ' ' + SB_HID, i };
}
const sbHide = (t) => t.replace(/[a-z][a-z\d+.-]*:\/\/[^\s，。；、]+/gi, (u) => (qrKind(u).k === 'sub' || qrKind(u).k === 'node' ? SB_HID : u));
