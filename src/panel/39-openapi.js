/* ---------- 6.7 第 13 项：开放 API ----------
 * 给 Home Assistant、手机快捷指令、自己写的程序用的密钥（路由器那边 src/mcp/57-openapi.uc）。仅主账号可以用。
 * 新建和放宽权限要先验证身份；密钥只显示这一次，教程里的配置当场填好地址和密钥给他复制。 */
const OA = { d: null, all: false };
const OA_DOC = 'https://github.com/wznwzn123/openwrt-ai-panel/blob/main/docs/open-api.md';
async function loadOpenapi() {
	const [d] = await Promise.all([P('api_get'), OA.devs ? null : P('devices').then((r) => { OA.devs = r.devices || []; }).catch(() => {})]);
	OA.d = d;
	setStatus(true, '在线');
	oaRender();
}
// 地址：家里的由路由器给；在外面用的就是现在打开面板的这个网址（在家用 http 打开的时候没有）
const oaOut = () => (location.protocol === 'https:' ? location.origin + '/cgi-bin/mcp/api' : '');
const oaUrl = (k) => (k && k.lan ? OA.d.lan || oaOut() : oaOut() || OA.d.lan || '');
const oaCan = (k) => (k.ctl ? '可以操作' : '仅查看') + (k.lan ? ' · 仅在家' : '');
const OA_GUIDES = [['ha', 'Home Assistant'], ['ios', 'iPhone 快捷指令'], ['and', '安卓桌面按钮'], ['cmd', '全部命令']];
const oaAddr = (t, v) => `<div class="kv oakv"><span>${t}</span><span class="mono">${esc(v)}</span><button class="btn sm" type="button" data-oac="${esc(v)}">复制</button></div>`;
function oaLog(l) {
	return l.map((x) => `<div class="file oalog"><div style="flex:1;min-width:0"><b class="oam${x.bad ? ' oabad' : ''}">${esc(x.m)}</b><span class="muted ell" style="display:block;font-size:12.5px">${esc(x.n)} · ${esc(agoSec(x.t))}</span></div></div>`).join('');
}
function oaRender() {
	const d = OA.d;
	if (!d) return;
	const ks = d.keys || [], log = d.log || [], out = oaOut();
	let h = `<div class="sectitle"><b>密钥</b>${ks.length ? `<span class="muted">${ks.length} / ${d.max}</span>` : ''}</div><section class="card list">${ks.length ? ks.map((k) => `<button class="file oarow" type="button" data-oak="${esc(k.id)}"><div style="flex:1;min-width:0"><b class="ell" style="display:block">${esc(k.name)}</b><span class="muted ell" style="display:block;font-size:12.5px">${oaCan(k)} · ${k.seen ? esc(agoSec(k.seen)) + '使用' : '未使用'}</span></div><span class="muted">›</span></button>`).join('') : '<div class="empty">暂无密钥</div>'}</section>
		<button class="btn${ks.length ? '' : ' primary'}" id="oaAdd" type="button" style="width:100%;margin-top:12px"${ks.length >= d.max ? ' disabled' : ''}>新建密钥</button>`;
	if (ks.length) h += `<div class="sectitle"><b>地址</b></div><section class="card aucard">${d.lan ? oaAddr('家里', d.lan) : ''}${out ? oaAddr('外面', out) : ''}</section>`;
	h += `<div class="sectitle"><b>教程</b></div><section class="card list">${OA_GUIDES.map(([k, t]) => `<button class="file" type="button" data-oag="${k}"><div><b>${t}</b></div><span class="muted">›</span></button>`).join('')}</section>`;
	if (log.length) h += `<div class="sectitle"><b>最近操作</b></div><section class="card list">${oaLog(OA.all ? log : log.slice(0, 5))}</section>${log.length > 5 && !OA.all ? '<button class="btn" id="oaMore" type="button" style="width:100%;margin-top:12px">查看全部</button>' : ''}`;
	$('oaBody').innerHTML = h;
}
const oaSeg = (k, on, a, b) => `<div class="chips oaseg" data-oas="${k}"><button type="button" class="chip${on ? '' : ' on'}" data-v2="0">${a}</button><button type="button" class="chip${on ? ' on' : ''}" data-v2="1">${b}</button></div>`;
const oaSegOn = (m, k) => { const x = m.querySelector(`[data-oas="${k}"] .chip.on`); return !!x && x.dataset.v2 === '1'; };
function oaSegBind(m, fn) {
	m.querySelectorAll('[data-oas]').forEach((g) => g.querySelectorAll('.chip').forEach((c) => (c.onclick = () => {
		if (c.classList.contains('on')) return;
		if (fn) return fn(g.dataset.oas, c.dataset.v2 === '1', c);
		g.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c));
	})));
}
// 验证身份：托管版发验证码，自建版去「我的主页」输后台密码（敏感信息只有那一个入口）
async function oaSudo(why) {
	if (isHosted()) return needSudo(why);
	if (!sudoOn()) { toast('请先在「我的主页 → 敏感信息」中验证身份', true); go('me'); return null; }
	return SUDO.tok;
}
async function oaNew() {
	const local = edNow() === 'local';
	const v = await modal(`<h3>新建密钥</h3>
		<div class="fld"><div class="lb"><b>名称</b></div><div class="ctl"><input class="input" data-a="name" maxlength="20" placeholder="Home Assistant" autocomplete="off"></div></div>
		<div class="fld"><div class="lb"><b>权限</b></div><div class="ctl">${oaSeg('ctl', false, '仅查看', '可以操作')}</div></div>
		${local ? '' : `<div class="fld"><div class="lb"><b>使用范围</b></div><div class="ctl">${oaSeg('lan', false, '在家和在外', '仅在家')}</div></div>`}
		<div class="btngrid" style="margin:14px 0 0"><button class="btn" data-v="close">取消</button><button class="btn primary" data-ok>下一步</button></div>`,
	(m, close) => {
		const i = m.querySelector('[data-a="name"]'); setTimeout(() => i.focus(), 60); oaSegBind(m);
		m.querySelector('[data-ok]').onclick = () => (i.value.trim() ? close({ name: i.value.trim(), ctl: oaSegOn(m, 'ctl'), lan: oaSegOn(m, 'lan') }) : i.focus());
	});
	if (!v || typeof v !== 'object') return;
	const tok = await oaSudo('新建密钥前需要验证身份');
	if (!tok) return;
	let r;
	try { r = await P('api_new', { ...v, sudo: tok }, 20000); }
	catch (e) { if (/先验证身份/.test(e.message)) sudoSet(null); return toast(e.message, true); }
	OA.d = r; oaRender(); if (v.ctl) store.set('rp_api', '1');
	oaKey(r, v);
}
// 刚建好：密钥只在这里出现一次。复制的是整段「Bearer 密钥」，少一步拼空格
function oaKey(r, v) {
	const au = 'Bearer ' + r.key;
	modal(`<div class="sheethead"><h3>${esc(r.name)}</h3><button class="btn sm" data-v="close">完成</button></div>
		<div class="notice w" style="margin:0 0 10px">密钥仅显示一次 关闭后无法再次查看</div>
		<div class="oakey"><div class="muted">Authorization</div><div class="mono">${esc(au)}</div></div>
		<div class="btngrid" style="margin:12px 0 0"><button class="btn primary" type="button" data-oac="${esc(au)}">复制密钥</button><button class="btn" type="button" data-oac="${esc(oaUrl(v))}">复制地址</button></div>
		<div class="subhd">用在哪里</div><section class="card list" style="margin:0">${OA_GUIDES.slice(0, 3).map(([k, t]) => `<button class="file" type="button" data-oag="${k}"><div><b>${t}</b></div><span class="muted">›</span></button>`).join('')}</section>`,
	(m) => oaBind(m, { ...v, au }));
}
// 弹窗里的复制和教程按钮（页面上的由 oaBody 自己接）
function oaBind(m, k) {
	m.querySelectorAll('[data-oac]').forEach((b) => (b.onclick = () => copyText(b.dataset.oac)));
	m.querySelectorAll('[data-oag]').forEach((b) => (b.onclick = () => oaGuide(b.dataset.oag, k)));
	const h = m.querySelector('[data-oaha]'); if (h) h.onclick = () => oaHaPick(k);
}
const oaStep = (l) => `<ol class="oaol">${l.map((x) => `<li>${x}</li>`).join('')}</ol>`;
const oaErr = (l) => `<div class="subhd">出错时</div><div class="oaerr">${l.map(([a, b]) => `<div><b>${a}</b><span>${b}</span></div>`).join('')}</div>`;
const oaCode = (t) => `<div class="oacode"><pre class="mono">${esc(t)}</pre><button class="btn sm" type="button" data-oac="${esc(t)}">复制</button></div>`;
function oaGuide(g, k) {
	const u = oaUrl(k), au = (k && k.au) || 'Bearer 密钥', t = OA_GUIDES.find((x) => x[0] === g)[1], dv = (OA.devs || []).find((x) => /平板|孩子|pad|tablet/i.test(x.name || '')), dn = (dv && dv.name) || '孩子平板';
	const E401 = ['返回 401', '密钥错误或已删除 重新新建一把'], E403 = ['返回 403', '密钥仅可查看 或仅限在家使用'], ENO = ['没有找到设备', '名称需要与「设备」页面显示的一致'];
	const need = k && !k.ctl ? '<div class="notice w" style="margin:0 0 10px">这把密钥仅可查看 暂停上网需要「可以操作」的密钥</div>' : '';
	const body = JSON.stringify({ device: dn, minutes: 60 });
	let h = '';
	if (g === 'ha') h = `<div class="subhd">准备</div>${oaStep(['Home Assistant 装在 NAS、旧电脑或小主机上，需要约 2 GB 内存', '灯、空调先接进 Home Assistant，小米设备用官方插件「Xiaomi Home」，登录小米账号后自动出现'])}
		<div class="subhd">连接路由器</div><button class="btn primary" type="button" data-oaha style="width:100%;margin-bottom:10px">复制 Home Assistant 配置</button>
		${oaStep(['打开 Home Assistant 的 <code>configuration.yaml</code>，粘贴到最后', '「开发者工具 → YAML」点「检查配置」，没有报错后重新启动', '「设置 → 设备与服务 → 实体」搜索「路由器」，能看到在线设备数量即为成功'])}
		<div class="subhd">到家开灯</div>${oaStep(['「设置 → 自动化与场景 → 创建自动化」', '触发条件选实体「…在家」，从「关闭」变为「打开」', '动作选要打开的灯，点「保存」', '离家关灯时，触发条件的「持续时间」填 5 分钟'])}
		<div class="subhd">全家出门关灯</div>${oaStep(['复制配置时选择两台以上手机，会多一个实体「家里有人」', '触发条件选「家里有人」，从「打开」变为「关闭」，「持续时间」填 5 分钟', '动作选要关闭的灯，点「保存」'])}
		${oaErr([['实体不可用', 'Home Assistant 与路由器需要在同一个网络'], E401, E403, ['一直不在家', '手机的「私有 Wi-Fi 地址」选「固定」']])}`;
	else if (g === 'ios') h = `${need}<p class="muted oaeg">示例 暂停「${esc(dn)}」1 小时</p>${oaStep(['打开「快捷指令」App，点右上角「+」，添加「获取 URL 内容」', `URL 粘贴${oaCode(u + '/pause')}`, '点展开箭头，「方法」选 POST', `「头部」点「添加新头部」，键填 <code>Authorization</code>，文本粘贴${k && k.au ? oaCode(au) : '新建密钥时复制的内容'}`, `「请求体」选 JSON，添加两个字段<br>文本 <code>device</code> 填「${esc(dn)}」<br>数字 <code>minutes</code> 填 60`, '点运行，返回「已暂停」即为成功', '点「共享 → 添加到主屏幕」'])}${oaErr([E401, E403, ENO])}`;
	else if (g === 'and') h = `${need}<p class="muted oaeg">示例 暂停「${esc(dn)}」1 小时</p>${oaStep(['安装免费的「HTTP Shortcuts」App，新建「HTTP 快捷方式」', `方法选 POST，URL 粘贴${oaCode(u + '/pause')}`, `请求头添加 <code>Authorization</code>，值粘贴${k && k.au ? oaCode(au) : '新建密钥时复制的内容'}`, `请求体类型填 <code>application/json</code>，内容粘贴${oaCode(body)}`, '保存后点一次，返回「已暂停」即为成功', '长按它，选择放到桌面'])}${oaErr([E401, E403, ENO])}`;
	else {
		const G = [['read', '查看'], ['ctl', '操作'], ['ask', '需要在手机上允许']];
		h = G.map(([x, n]) => `<div class="subhd">${n}</div><div class="oacmd">${(OA.d.cmds || []).filter((c) => c.k === x).map((c) => `<div><code>${esc(c.n)}</code><span>${esc(c.t)}</span></div>`).join('')}</div>`).join('') + `<a class="btn" href="${OA_DOC}" target="_blank" rel="noopener" style="display:flex;justify-content:center;margin-top:14px">查看参数和返回内容</a>`;
	}
	modal(`<div class="sheethead"><h3>${t}</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div class="oaguide">${h}</div>`, (m) => oaBind(m, k));
}
/* Home Assistant 配置：选好要判断「在不在家」的手机，地址、密钥、设备都填好再给他复制 */
const oaYq = (s) => String(s).replace(/["\\\n\r]/g, '').trim();
function oaYaml(k, devs) {
	const u = OA.d.lan || oaUrl(k), au = (k && k.au) || 'Bearer 密钥', H = `    headers:\n      Authorization: "${au}"\n`;
	let y = `rest:\n  - resource: "${u}/status"\n${H}    scan_interval: 60\n    timeout: 30\n    sensor:\n      - name: "路由器在线设备"\n        value_template: "{{ value_json.online }}"\n        unit_of_measurement: "台"\n      - name: "路由器温度"\n        value_template: "{{ value_json.temp }}"\n        availability: "{{ value_json.temp is not none }}"\n        unit_of_measurement: "°C"\n    binary_sensor:\n      - name: "路由器宽带"\n        value_template: "{{ value_json.wan }}"\n        device_class: connectivity\n`;
	if (devs.length) y += `  - resource: "${u}/devices"\n${H}    scan_interval: 30\n    timeout: 30\n    binary_sensor:\n` + devs.map((d) => `      - name: "${oaYq(d.name || d.mac).replace(/([\w)])$/, '$1 ')}在家"\n        value_template: "{{ value_json.devices | selectattr('mac', 'eq', '${d.mac}') | selectattr('online') | list | count > 0 }}"\n        device_class: presence\n`).join('') + (devs.length > 1 ? `      - name: "家里有人"\n        value_template: "{{ value_json.devices | selectattr('mac', 'in', [${devs.map((d) => "'" + d.mac + "'").join(', ')}]) | selectattr('online') | list | count > 0 }}"\n        device_class: presence\n` : ''); // 任何一台在就算在家，全家出门用这一个判断
	if (!k || k.ctl) y += `\nrest_command:\n  router:\n    url: "${u}/{{ cmd }}"\n    method: post\n${H}    content_type: "application/json"\n    payload: "{{ args | default({}) | to_json }}"\n    timeout: 30\n`;
	return y;
}
async function oaHaPick(k) {
	const c = (OA.devs || []).filter((x) => x.mac && x.name).sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0));
	const v = await modal(`<div class="sheethead"><h3>选择家人的手机</h3><button class="btn sm" data-v="close">取消</button></div>
		<div class="wgpick">${c.length ? c.map((x, i) => `<label class="kv aswon"><span class="ell"><b>${esc(x.name)}</b><span class="muted">${x.online ? '在线' : '离线'}</span></span><span class="sw"><input type="checkbox" data-i="${i}" aria-label="${esc(x.name)}"><i></i></span></label>`).join('') : '<div class="empty">暂无设备</div>'}</div>
		<div class="btngrid" style="margin:14px 0 0;grid-template-columns:1fr"><button class="btn primary" data-ok>复制配置</button></div>`,
	(m, close) => { m.querySelector('[data-ok]').onclick = () => close([...m.querySelectorAll('[data-i]:checked')].map((x) => c[+x.dataset.i])); });
	if (Array.isArray(v)) copyText(oaYaml(k, v));
}
async function oaSet(k, body, why) {
	let tok;
	if (why) { tok = await oaSudo(why); if (!tok) return false; }
	try { OA.d = await P('api_set', { id: k.id, ...body, sudo: tok }, 20000); }
	catch (e) { if (/先验证身份/.test(e.message)) sudoSet(null); toast(e.message, true); return false; }
	if (body.ctl) store.set('rp_api', '1');
	oaRender(); return true;
}
function oaEdit(id) {
	const k = OA.d.keys.find((x) => x.id === id); if (!k) return;
	const log = (OA.d.log || []).filter((x) => x.k === id).slice(0, 5), local = edNow() === 'local';
	modal(`<div class="sheethead"><h3>${esc(k.name)}</h3><button class="btn sm lqx" data-v="close">关闭</button></div>
		<div class="fld"><div class="lb"><b>权限</b></div><div class="ctl">${oaSeg('ctl', k.ctl, '仅查看', '可以操作')}</div></div>
		${local ? '' : `<div class="fld"><div class="lb"><b>使用范围</b></div><div class="ctl">${oaSeg('lan', k.lan, '在家和在外', '仅在家')}</div></div>`}
		<div class="kv"><span>新建时间</span><span>${ymdhm(k.at * 1000)}</span></div><div class="kv"><span>最近使用</span><span>${k.seen ? esc(agoSec(k.seen)) : '未使用'}</span></div>
		${log.length ? `<div class="subhd">最近操作</div><section class="card list" style="margin:0">${oaLog(log)}</section>` : ''}
		<div class="btngrid" style="margin:14px 0 0"><button class="btn" type="button" data-oar>重命名</button><button class="btn danger" type="button" data-oax>删除</button></div>`,
	(m, close) => {
		oaSegBind(m, async (g, on, c) => {
			const up = (g === 'ctl' && on) || (g === 'lan' && !on);
			if (g === 'ctl' && on && !(await confirmBox('允许「' + k.name + '」操作路由器', '可以暂停设备上网、切换节点\n重启路由器和代理每次都会在手机上询问', '允许', false, { compact: true }))) return;
			if (!(await oaSet(k, { [g]: on }, up ? '修改权限前需要验证身份' : ''))) return;
			k[g] = on; if (m.isConnected) c.parentNode.querySelectorAll('.chip').forEach((x) => x.classList.toggle('on', x === c));
			toast('已保存');
		});
		m.querySelector('[data-oar]').onclick = async () => {
			close(null);
			const n = await modal(`<h3>重命名</h3><div class="fld"><div class="lb"><b>名称</b></div><div class="ctl"><input class="input" data-a="n" maxlength="20" value="${esc(k.name)}" autocomplete="off"></div></div>
				<div class="btngrid" style="margin:14px 0 0"><button class="btn" data-v="close">取消</button><button class="btn primary" data-ok>保存</button></div>`,
			(m2, c2) => { const i = m2.querySelector('[data-a="n"]'); m2.querySelector('[data-ok]').onclick = () => (i.value.trim() ? c2({ n: i.value.trim() }) : i.focus()); });
			if (n && n.n && n.n !== k.name && (await oaSet(k, { name: n.n }))) toast('已重命名');
		};
		m.querySelector('[data-oax]').onclick = async (e) => {
			if (!(await confirmBox('删除「' + k.name + '」', '使用这把密钥的程序将无法连接路由器', '删除', true, { compact: true }))) return;
			busy(e.target, async () => { try { OA.d = await P('api_del', { id: k.id }, 20000); oaRender(); close(null); toast('已删除「' + k.name + '」'); } catch (er) { toast(er.message, true); } });
		};
	});
}
$('oaBody').addEventListener('click', (e) => {
	const t = e.target, c = t.closest('[data-oac]'), g = t.closest('[data-oag]'), k = t.closest('[data-oak]');
	if (c) return copyText(c.dataset.oac);
	if (g) return oaGuide(g.dataset.oag, null);
	if (k) return oaEdit(k.dataset.oak);
	if (t.id === 'oaAdd') return oaNew();
	if (t.id === 'oaMore') { OA.all = true; oaRender(); }
});
