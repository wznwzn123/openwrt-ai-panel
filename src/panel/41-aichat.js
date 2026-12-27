/* ---------- 6.4 AI 助手----------
   用户自己的 API Key 或 ChatGPT 账号，在面板里直接说话让 AI 看路由器、改设置。规矩跟 AI 连接器一样（同一个「AI 的权限」）。
   路由器在后台跑（src/mcp/50-aichat.uc），这一页每秒问一次；关掉手机也接着跑。对话只在路由器内存里，这台手机不存。
   图片、视频、文件在手机上先处理小了再传：图片缩小，视频抽几张画面，Word / Excel / PPT / PDF 取文字 */
const AX_PV = [
	{ v: 'deepseek', n: 'DeepSeek', m: 'D', c: '#4d6bfe', u: 'https://platform.deepseek.com/api_keys' }, { v: 'kimi', n: 'Kimi', m: 'K', c: '#1f6feb', u: 'https://platform.kimi.com/' },
	{ v: 'glm', n: '智谱', m: '智', c: '#3859ff', u: 'https://bigmodel.cn/usercenter/proj-mgmt/apikeys' }, { v: 'qwen', n: '通义千问', m: '千', c: '#6f4cf5', u: 'https://bailian.console.aliyun.com/' },
	{ v: 'doubao', n: '豆包', m: '豆', c: '#3b6cf6', u: 'https://console.volcengine.com/ark' }, { v: 'claude', n: 'Claude', m: 'C', c: '#d9774b', u: 'https://platform.claude.com/' },
	{ v: 'openai', n: 'OpenAI', m: 'O', c: '#10a37f', u: 'https://platform.openai.com/api-keys' }, { v: 'gemini', n: 'Gemini', m: 'G', c: '#4285f4', u: 'https://aistudio.google.com/apikey' },
	{ v: 'other', n: '其他', m: '+', c: '#8e8e93', u: '' }, { v: 'gpt', n: 'ChatGPT 账号', m: 'G', c: '#10a37f', u: '' },
];
const axPv = (v) => AX_PV.find((x) => x.v === v) || { v, n: v, m: '?', c: '#8e8e93', u: '' };
// 每一步在做什么（路由器回的是工具名）
const AX_T = { router_status: '查看状态', list_proxy_groups: '查看节点', test_delay: '测节点', switch_proxy: '切换节点', set_mode: '切换模式', list_connections: '查看连接', close_connections: '断开连接', list_rules: '查看规则', get_logs: '查看代理日志', get_custom_rules: '查看自定义规则',
	set_custom_rules: '修改自定义规则', restore_custom_rules: '恢复自定义规则', restart_openclash: '重启 OpenClash', openclash_log: '查看 OpenClash 日志', oaf_show: '查看应用过滤', oaf_find_app: '搜索应用', oaf_uci: '修改应用过滤', system_info: '查看系统', net_speed: '查看网速', device_list: '查看设备', network_info: '查看网络',
	list_services: '查看服务', service_control: '控制服务', firewall_overview: '查看防火墙', uci_show: '查看设置', uci_set: '修改设置', uci_backups: '设置备份', uci_revert: '撤销改动', system_log: '查看系统日志', packages: '软件', panel_layout: '面板布局', run_command: '执行命令', reboot_router: '重启路由器', web_search: '联网搜索', panel_help: '查看常见问题' };
const AX_IC = {
	hist: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', add: '<path d="M12 5v14M5 12h14"/>', dn: '<path d="M6 9l6 6 6-6"/>', ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', no: '<path d="M7 7l10 10M17 7L7 17"/>',
	send: '<path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/>', cam: '<path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.5-2h4.8l1.5 2h1.6A2.5 2.5 0 0 1 20 8.5v8a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5z"/><circle cx="12" cy="12.5" r="3.3"/>',
	img: '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M20.5 15.5l-5-5L7 19"/>', file: '<path d="M7 3.5h7l4 4V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V5"/><path d="M14 3.5V8h4M9 13h6M9 16.5h4"/>',
	out: '<path d="M14 5h5v5M19 5l-8 8"/><path d="M18 14v3.5a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 5 17.5v-10A1.5 1.5 0 0 1 6.5 6H10"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>', bin: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12"/>', copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V7A2.5 2.5 0 0 0 13 4.5H7A2.5 2.5 0 0 0 4.5 7v6A2.5 2.5 0 0 0 7 15.5h1.5"/>',
};
const axSvg = (k, w) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w || 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${AX_IC[k] || k}</svg>`;
const AX = { tab: 'chat', d: null, err: '', cid: '', l: [], on: false, live: null, step: null, ask: null, use: 0, timer: 0, view: '', pv: 'deepseek', need: false, busy: false, att: [], img: {}, draft: '', seq: 0, ty: null, fails: 0, t: '' };
const axOwn = () => ME_ROLE.role !== 'sub';
const axCon = () => store.get('rp_ai') === '1' && axOwn(); // 有 AI 连接器（能用自己的 Claude 账号）
const axWan = (n) => n >= 1e8 ? +(n / 1e8).toFixed(1) + ' 亿' : n >= 1e4 ? (n >= 1e6 ? Math.round(n / 1e4) : +(n / 1e4).toFixed(1)) + ' 万' : String(n || 0);
const axModeT = (m) => ({ ro: '只读', ask: '危险操作要确认', full: '完全放开' }[m] || '危险操作要确认');

/* ---- 确认是本人：有官网账号的发验证码，自建版、本地版、应急登录的输路由器后台密码 ---- */
function axSudo(why) {
	if (sudoOn()) return Promise.resolve(SUDO.tok);
	if (isHosted() && !ME_ROLE.emerg) return needSudo(why);
	return ldAsk(modal(`<h3>请先验证身份</h3><p class="muted" style="margin:0 0 12px;line-height:1.65">${esc(why)}需要输入路由器后台密码 10 分钟内无需再次输入</p>
	<form data-pwf><input class="input" type="password" data-pw autocomplete="current-password" placeholder="路由器后台密码" aria-label="路由器后台密码">
	<div class="btngrid" style="margin:14px 0 0"><button class="btn" type="button" data-v="close">取消</button><button class="btn primary" type="submit" data-ok>确认</button></div></form>`,
	(m, close) => {
		const i = m.querySelector('[data-pw]'); setTimeout(() => i.focus(), 60);
		m.querySelector('[data-pwf]').onsubmit = (e) => { e.preventDefault(); if (!i.value) return i.focus(); busy(m.querySelector('[data-ok]'), async () => { const x = await P('sudo_local', { pw: i.value }, 20000); i.value = ''; sudoSet({ tok: x.sudo, exp: x.exp, kind: 'local' }); close(x.sudo); }, '正在核对'); };
	})).then((v) => (v && v !== 'close' ? v : null));
}
async function axSec(m, a, t, why) {
	for (let i = 0; ; i++) {
		const tok = await axSudo(why); if (!tok) return null;
		try { return await P(m, { ...a, sudo: tok }, t); } catch (e) { if (i || !/确认是你本人|先验证身份/.test(e.message)) throw e; sudoSet(null); }
	}
}

/* ---- 打开这一页（用户 18:03：跟「接入 AI」合成一个「AI 助手」，分「对话」「接入 AI」两格）---- */
async function loadAi() {
	if (!store.get('rp_axv')) { store.set('rp_axv', '1'); try { renderNav(); } catch (e) {} } // 菜单里的「新」看过就去掉
	axHead();
	kyLoad().catch(() => {}); // かぐや：设备、节点、教过的话（42-kaguya.js）
	tkRead(); // 6.7 说过的话刷新后还在（42-ktalk.js）
	kiLoad(); // 帮助改进かぐや：选过没有（42-kimp.js）
	if (!axOwn()) { AX.tab = 'chat'; AX.d = { list: [], cur: null, hist: [] }; tkOpen(); axView(); tkStart(); return; } // 家人：只有かぐや，交给 AI 仅主账号可以用
	const con = AX.tab === 'link' && axCon() ? loadAic() : null;
	const gd = P('aic_get', {}, 20000); if (!AX.d && AX.tab === 'chat' && tkOpen()) { AX.d = { list: [], cur: null, hist: [], tmp: gd }; axView(); axDown(false); } // 手机里有刚说过的：先放出来，不等路由器
	if (!AX.d && !$('axBody').firstChild) $('axBody').innerHTML = '<div class="axsk skel" aria-hidden="true"><i></i><i></i><i></i></div>';
	try { AX.d = await gd; AX.err = ''; AX.fails = 0; AX.use = AX.d.use; } catch (e) { AX.err = e.message; if (!AX.d && koOffErr(e)) { KO.dn = KO.dn || Date.now(); koInit(); koFill(); AX.d = { list: [], cur: null, hist: [], tmp: 1 }; tkOpen(); axView(); } if (!AX.d) { axView(); return con; } if (AX.d.tmp) { AX.d.tmp = null; AX.fails = 3; axDraw(); setTimeout(() => { if (axOnp() && !document.hidden && AX.fails > 2) loadAi().catch(() => {}); }, 6000); return con; } }
	if (AX.gone && tkHas(AX.cid)) { AX.gone = false; AX.re = true; }
	if (AX.d.run && AX.d.run !== AX.cid) tkShow(AX.d.run, true); // 上次发的还在跑：接着看
	if (AX.cid && !tkHas(AX.cid)) { if (AX.l.length) AX.gone = true; else axNew(true); } // 路由器重启过，那段没了：手机里的还在，再说一句时带过去
	tkOpen(); axView(); tkStart();
	if (AX.cid && !AX.gone && AX.tab === 'chat') axPoll();
	return con;
}
const axOnp = () => page === 'aic' && AX.tab === 'chat';
function axTab(t, quiet) {
	if (AX.tab === t) return; AX.tab = t; axHead(); axStop();
	if (quiet) return;
	axIn($(t === 'chat' ? 'axBody' : 'axLink')); scrollTo({ top: 0 }); axView(); refresh();
}
function aiLink() { if (page === 'aic') return axTab('link'); axTab('link', true); go('aic'); } // 直接到「接入 AI」那一格
function axHead() {
	const ch = AX.tab === 'chat', on = ch && AX.view === 'chat', own = axOwn();
	$('aiTab').classList.toggle('hidden', !own);
	$$('#aiTab .chip').forEach((b) => b.classList.toggle('on', b.dataset.axt === AX.tab));
	requestAnimationFrame(() => { try { segPlace($('aiTab')); } catch (e) {} });
	$$('#p-aic .axhead .axib').forEach((b) => b.classList.toggle('hidden', !on || (b.dataset.ax === 'set' ? false : b.dataset.ax === 'hist' ? !TK.p.length && !((AX.d && AX.d.hist) || []).length : !AX.l.length && !KY.l.length)));
	$('axBody').classList.toggle('hidden', !ch); $('axLink').classList.toggle('hidden', ch); $('axApp').classList.toggle('hidden', !axCon());
	$('p-aic').classList.toggle('axchat', on);
	if (page === 'aic') { document.body.classList.toggle('chatp', ch); topMeas(); }
}
const axStop = () => { clearTimeout(AX.timer); AX.timer = 0; };
const axRow = (at, ic, t, s, r) => `<button class="file" type="button" ${at}>${ic}<div><b>${esc(t)}</b>${s ? `<span class="muted">${esc(s)}</span>` : ''}</div><span class="muted">${r || '›'}</span></button>`;
const axGptOk = () => !REMOTE_OFF.has('gpt') && !(AX.d.list || []).some((x) => x.v === 'gpt' && !x.lost);
function axView() {
	const box = $('axBody'); if (!box) return;
	if (AX.err && !AX.d) { AX.view = 'err'; const h = `<section class="card empty">读取失败 ${esc(AX.err)}<div style="margin-top:12px"><button class="btn sm" type="button" data-ax="reload">重试</button></div></section>`; box.innerHTML = h; $('axLk').innerHTML = AX.tab === 'link' ? h : ''; axHead(); return; }
	const d = AX.d;
	if (!axOwn()) $('axLk').innerHTML = ''; else
	// 接入 AI 这一格：面板里用的
	$('axLk').innerHTML = `<div class="sectitle"><b>在面板中对话</b></div><section class="card list axways">${(d.list || []).map((x) => axRow(`data-ax="one" data-pv="${x.v}" data-k="w-${x.v}"`, axMono(x.v), x.n, x.lost ? '需要重新输入' : [x.model, x.em || (x.k4 ? 'Key …' + x.k4 : '')].filter(Boolean).join(' · '), x.v === d.cur ? '正在使用 ›' : '›')).join('')}
		${axGptOk() ? axRow('data-ax="gpt" data-k="w-g"', axMono('gpt'), 'ChatGPT 账号登录', 'Plus 或 Pro 会员 使用套餐额度') : ''}${axRow('data-ax="key" data-k="w-k"', `<span class="aimono s" style="--c:#8e8e93">${axSvg('key')}</span>`, '输入 API Key', 'GPT Claude DeepSeek Kimi 智谱 千问 豆包 等')}
		${axCon() ? '' : axRow('data-ax="mode" data-k="w-m"', `<span class="aimono s" style="--c:#5e5ce6">${axSvg('ok', 2.6)}</span>`, 'AI 的权限', axModeT(d.mode))}</section>`;
	if (AX.view !== 'chat') {
		AX.view = 'chat';
		box.innerHTML = `<div class="axlist" id="axList" data-nomx></div>
		<div class="chbox axbox"><div class="axatt hidden" id="axAtt" data-nomx></div>
		<div class="chin"><button type="button" data-ax="plus" ${axOwn() ? 'aria-label="添加图片、视频或文件" title="添加图片、视频或文件"' : 'aria-label="识别二维码" title="识别二维码"'}>${axSvg('add', 2.1)}</button><textarea id="axText" rows="1" maxlength="20000" placeholder="跟かぐや说" aria-label="跟かぐや说"></textarea><button type="button" class="send" id="axSend" data-ax="send" aria-label="发送" title="发送"></button></div>
		<div class="axft" data-nomx><button class="axmd" type="button" data-ax="menu"></button><button type="button" class="kywhat" data-kys="help">可以说什么 ›</button><span id="axFt"></span></div></div>`;
		const t = $('axText'); t.value = AX.draft; t.oninput = () => { AX.draft = t.value; axGrow(); };
		t.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover) and (pointer:fine)').matches) { e.preventDefault(); axSend(); } };
		t.onpaste = (e) => { if (!axOwn()) return; const f = [...((e.clipboardData && e.clipboardData.files) || [])]; if (f.length) { e.preventDefault(); axAdd(f); } };
		axGrow(); axAttDraw(); kyBg();
		AX.drawn = 0;
	}
	axHead(); axDraw(true);
}
const axGrow = () => { const t = $('axText'); if (!t) return; t.style.height = 'auto'; t.style.height = Math.min(132, t.scrollHeight) + 'px'; };
function axNew(quiet) { tkGrab(true); TK.c = ''; AX.gone = AX.re = false; axStop(); if (KY.pend) KY.pend.done(null); if (!quiet || AX.cid) { KY.l = []; KY.note = []; } Object.assign(AX, { cid: '', l: [], on: false, live: null, step: null, ask: null, ty: null, t: '', drawn: 0 }); if (!quiet) axDraw(true); }
function axOpen(cid, quiet) { axNew(true); AX.cid = TK.c = cid; if (!quiet) { axDraw(true); axPoll(); } }

/* ---- 对话 ---- */
// 简单的 Markdown：先转义再认粗体、代码、列表、标题、表格、https 链接（AI 写的内容不能当网页代码）
function axInl(s) {
	const cs = [];
	s = s.replace(/`([^`]+)`/g, (m, c) => { cs.push(c); return '\u0001' + (cs.length - 1) + '\u0001'; });
	s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>').replace(/(^|[^"'>=\w/])(https?:\/\/([^\s<>()（）「」，。；、"']+[^\s<>()（）「」，。；、"'.,;:!?]))/g, (m, a, u, r) => `${a}<a href="${u}" target="_blank" rel="noopener noreferrer">${r.replace(/^www\./, '').split(/[/?#]/)[0]}</a>`).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>'); // 光写网址的也能点，只显示网站名
	return s.replace(/\u0001(\d+)\u0001/g, (m, i) => `<code>${cs[+i]}</code>`);
}
function axMd(t) {
	const L = esc(String(t || '').replace(/\u0001/g, '')).split('\n'); let h = '', p = [], li = null, code = null;
	const fp = () => { if (p.length) { h += '<p>' + p.map(axInl).join('<br>') + '</p>'; p = []; } }, fl = () => { if (li) { h += `<${li.t}${li.t === 'ol' && li.s > 1 ? ` start="${li.s}"` : ''}>` + li.x.map((y) => `<li${y[0] ? ' class="in"' : ''}>${axInl(y[1])}</li>`).join('') + `</${li.t}>`; li = null; } };
	for (let i = 0; i < L.length; i++) {
		const s = L[i];
		if (code) { if (/^\s*```/.test(s)) { h += `<pre>${code.join('\n')}</pre>`; code = null; } else code.push(s); continue; }
		if (/^\s*```/.test(s)) { fp(); fl(); code = []; continue; }
		if (/^\s*\|.*\|\s*$/.test(s) && /^\s*\|[\s:|-]+\|\s*$/.test(L[i + 1] || '')) {
			fp(); fl(); const row = (x) => x.trim().replace(/^\||\|$/g, '').split('|').map((c) => axInl(c.trim()));
			let r = `<tr>${row(s).map((c) => `<th>${c}</th>`).join('')}</tr>`; i += 2;
			while (i < L.length && /^\s*\|.*\|\s*$/.test(L[i])) { r += `<tr>${row(L[i]).map((c) => `<td>${c}</td>`).join('')}</tr>`; i++; }
			i--; h += `<div class="axtb"><table>${r}</table></div>`; continue;
		}
		let m;
		if ((m = /^#{1,6}\s+(.*)$/.exec(s))) { fp(); fl(); h += `<h4>${axInl(m[1])}</h4>`; continue; }
		if ((m = /^(\s*)(?:[-*•]|(\d+)[.)、])\s+(.*)$/.exec(s))) { fp(); const k = m[2] ? 'ol' : 'ul', inr = m[1].length > 1; if (li && li.t !== k && !inr) fl(); if (!li) li = { t: k, s: +m[2] || 1, x: [] }; li.x.push([inr, m[3]]); continue; }
		if (/^\s*(---+|\*\*\*+)\s*$/.test(s)) { fp(); fl(); h += '<hr>'; continue; }
		if (!s.trim()) { fp(); fl(); continue; }
		if (li && /^\s{2,}/.test(s)) { li.x[li.x.length - 1][1] += ' ' + s.trim(); continue; }
		fl(); p.push(s);
	}
	if (code) h += `<pre>${code.join('\n')}</pre>`;
	fp(); fl(); return h;
}
const axSec1 = (ms) => (ms < 950 ? (ms / 1000).toFixed(1) : ms < 60000 ? +(ms / 1000).toFixed(1) : Math.round(ms / 1000)) + ' 秒';
const axEl = (c, h) => { const e = document.createElement('div'); e.className = c; if (h != null) e.innerHTML = h; return e; };
const axStepH = (x, st) => `<i class="${st}">${st === 'run' ? '' : axSvg(st === 'ok' ? 'ok' : 'no', 3.4)}</i><b>${esc(AX_T[x.name] || x.name)}</b><span class="ell">${esc(x.b || '')}</span><em>${st === 'run' ? '' : axSec1(x.ms || 0)}</em>`;
// 回答下面写厂家报的模型名（用户 18:18：「不会是选 A 模型，结果它还是 B 模型吧？」）；跟选的对不上就写清楚。名字只多了日期、版本后缀的算同一个
const axSame = (a, b) => { const n = (s) => String(s || '').toLowerCase().replace(/^.*\//, '').replace(/-latest$/, ''); a = n(a); b = n(b); if (a.length > b.length) [a, b] = [b, a]; const z = b.slice(a.length); return a === b || (b.startsWith(a) && /^[-@:][\d-]+$/.test(z) && z.replace(/\D/g, '').length >= 4); };
// 思考强度：只列这个模型真有的几档（路由器给 efs）
const AX_EF = { off: ['不思考 直接回答', '速度最快 用量最少'], on: ['思考后回答', ''], low: ['低', '快 省'], medium: ['中', ''], high: ['高', ''], xhigh: ['很高', ''], max: ['最高', '速度最慢 用量最多'] };
const axEfT = (e) => (e ? (AX_EF[e] || [e])[0] : '自动');
const axTail = (x) => (x.cut ? '<p class="muted axcut">未说完 回复「继续」</p>' : '') + (x.rm && !x.c ? (axSame(x.m, x.rm) ? `<p class="axm">${esc(x.rm)}${axThk(x)}</p>` : `<p class="axm df">选择 ${esc(x.m)} 实际用了 ${esc(x.rm)}${axThk(x)}</p>`) : '');
// 这句一共用了多少（一句里用几次工具就问几次，加起来的）；点开看其中想了多少、多少是缓存。历史对话没记，照旧只写想了多少
const axN = (n) => (n >= 1e4 ? axWan(n) : String(n || 0));
function axTk(x) { const k = x.tk; if (!k || !k.n) return ''; const l = [x.rt > 0 ? '思考 ' + axN(x.rt) : x.rt === 0 ? '未思考' : '', k.c > 0 ? '缓存 ' + axN(k.c) : ''].filter(Boolean), t = (k.g ? '约 ' : '') + axN(k.n) + ' token'; return l.length ? `<button type="button" class="axtk" data-ax="tk" aria-expanded="false">${t}</button><span class="axtkd" hidden>${l.join(' · ')}</span>` : t; }
function axTkOpen(b) { const d = b.nextElementSibling, on = b.getAttribute('aria-expanded') !== 'true'; b.setAttribute('aria-expanded', on); axGrowBox(b.closest('.axm') || b.parentElement, () => { d.hidden = !on; if (on) axIn(d); }); }
function axThk(x) { return (x.ef ? ' · 强度 ' + esc(axEfT(x.ef)) : '') + (x.tk && x.tk.n ? ' · ' + axTk(x) : x.rt != null ? ' · ' + (x.rt > 0 ? '思考 ' + (x.rt >= 1e4 ? axWan(x.rt) : x.rt) + ' token' : '未思考') : ''); }
// 想了什么：平时一行「正在想 8 秒」，点开看内容；厂家不给内容的只有时间
const axHkS = (ms) => (ms < 1000 ? '不到 1 秒' : ms < 60000 ? Math.round(ms / 1000) + ' 秒' : Math.floor(ms / 60000) + ' 分 ' + Math.round(ms % 60000 / 1000) + ' 秒');
function axHk(el, run, ms, h) {
	if (!el) { el = document.createElement('details'); el.className = 'axhk'; el.innerHTML = '<summary><i></i><span></span></summary><div class="axht"></div>'; el.querySelector('summary').onclick = (e) => { if (el.classList.contains('no')) e.preventDefault(); }; }
	const s = el.querySelector('span'), b = el.querySelector('.axht'), t = (run ? '正在思考 ' : '思考 ') + axHkS(ms); el.classList.toggle('run', !!run); el.classList.toggle('no', !h); if (s.textContent !== t) s.textContent = t;
	if (h && b.textContent !== h) { const low = b.scrollHeight - b.scrollTop - b.clientHeight < 30; b.textContent = h; if (low) b.scrollTop = b.scrollHeight; }
	return el;
}
// AI 改断了网自动撤回的那条：放回了哪些设置
const AX_CF = { network: '网络', wireless: 'Wi-Fi', firewall: '防火墙', dhcp: 'DHCP 和 DNS', openclash: 'OpenClash', nikki: 'Nikki', passwall: 'PassWall', passwall2: 'PassWall 2', homeproxy: 'HomeProxy', shadowsocksr: 'SSR Plus+', adguardhome: 'AdGuard Home', AdGuardHome: 'AdGuard Home' };
const axNtF = (n) => { const l = [...new Set((Array.isArray(n.f) ? n.f : []).map((k) => AX_CF[k] || k))]; return l.length ? '已恢复 ' + l.join(' ') : '已重启网络服务'; };
function axNode(x) { // 一条 → 一块（工具那几步并在一张卡片里）
	if (x.r === 'u') {
		const a = (x.a || []).map((f) => f.k === 'img' && f.id ? `<span class="axim" data-im="${esc(f.id)}">${AX.img[f.id] ? `<img src="${esc(AX.img[f.id])}" alt="${esc(f.n)}">` : ''}</span>` : `<span class="axfc">${axSvg('file', 1.9)}<span class="ell">${esc(f.n)}</span></span>`).join('');
		return axEl('chrow me', `${a ? `<div class="axas">${a}</div>` : ''}${x.t ? `<div class="chbub">${esc(x.t)}</div>` : ''}`);
	}
	if (x.r === 'e') { const k = axTk(x); return /^已停[下止]$/.test(x.t) ? axEl('axstop', '已停止' + (k ? ' · ' + k : '')) : axEl('axer', `<div><b>${esc(x.t)}</b>${x.d || x.nt ? `<span class="muted">${esc(x.d || axNtF(x.nt))}</span>` : ''}${k ? `<span class="axm">${k}</span>` : ''}</div>`); }
	return axEl('axai', axMd(x.t) + axTail(x));
}
function axStepRow(x) {
	const d = document.createElement('details'); d.className = 'axsr';
	d.innerHTML = `<summary>${axStepH(x, x.ok ? 'ok' : 'bad')}</summary><pre>${esc((x.b ? x.b + '\n\n' : '') + (x.o == null ? '查询的原文未保存' : x.o))}</pre>`;
	return d;
}
const axNear = () => innerHeight + scrollY >= document.documentElement.scrollHeight - 160;
const axDown = (smooth) => requestAnimationFrame(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: smooth && !RM() ? 'smooth' : 'auto' }));
const axIn = (el) => { if (!RM() && el.animate) el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: MXE }); return el; };
// 卡片高度从旧的平滑变到新的（下面的东西跟着移，不是一下子顶开）。只给聊天里的卡片用：弹窗里的内容 39-motion.js 自己会过渡，两套叠着动完会跳一下
function axGrowBox(el, fn) {
	const h0 = el.isConnected ? el.offsetHeight : 0; fn(); const h1 = el.offsetHeight;
	if (h0 && h1 !== h0 && el.animate && !RM()) { el.style.overflow = 'hidden'; const a = el.animate([{ height: h0 + 'px' }, { height: h1 + 'px' }], { duration: 300, easing: MXE }); a.onfinish = a.oncancel = () => { el.style.overflow = ''; }; }
}
function axDraw(full) {
	const box = $('axList'); if (!box || AX.view !== 'chat') return;
	const d = AX.d, cur = (d.list || []).find((x) => x.v === d.cur) || {}, near = axNear();
	// 左下角：听不懂的现在交给谁、想多深；没接的写一句，点开能接
	const ai = kyAi(), md = document.querySelector('#axBody .axmd'), mh = `<span class="ell">${esc(ai ? (cur.v === 'gpt' ? 'ChatGPT' : cur.n || '') + (cur.ef ? ' ' + axEfT(cur.ef) : '') : d.cur ? '未提交给 AI' : '未接入 AI')}</span>${axSvg('dn', 3)}`;
	md.classList.toggle('hidden', !axOwn() || 'tmp' in d); document.querySelector('#axBody .kywhat').classList.toggle('hidden', ai || 'tmp' in d);
	if (md._h !== mh) { md._h = mh; md.innerHTML = mh; }
	if (full || AX.drawn > AX.l.length) { box.textContent = ''; AX.drawn = 0; AX.kyn = 0; AX.ty = null; AX.runEl = null; AX.askEl = null; AX.wait = null; AX.hk = null; }
	// 空的：先给几个能直接点的
	if (!AX.cid && !AX.l.length && !KY.l.length) {
		if (!box.querySelector('.axhi')) { box.innerHTML = `<div class="axhi kyhome">${kyHomeH()}</div>`; kmDraw(); kyHome(); }
	} else { const hi = box.querySelector('.axhi'); if (hi) hi.remove(); }
	const lost = cur.lost ? '重刷固件后需要重新输入 Key' : '';
	// かぐや 自己做的那几条：整页重画时按原来的先后放回去（平时是直接接在后面的）
	const kyIn = (n) => { if (!full) return; while (AX.kyn < KY.l.length && KY.l[AX.kyn].at <= n) box.appendChild(KY.l[AX.kyn++].el); };
	for (; AX.drawn < AX.l.length; AX.drawn++) {
		kyIn(AX.drawn);
		const x = AX.l[AX.drawn], anim = !full;
		if (x.r === 'x' || (x.r === 'e' && !x.t)) continue; // 前面过期了、没取回来的
		if (x.r === 't') {
			let g = box.lastElementChild; if (AX.wait && g === AX.wait) { AX.wait.remove(); AX.wait = null; g = box.lastElementChild; }
			if (x.name === 'panel_layout' && !full) lyPull(); // 6.7 AI 改了布局：马上跟着变
			const row = axStepRow(x), ran = AX.runEl && AX.runEl.isConnected;
			if (ran) { AX.runEl.replaceWith(row); AX.runEl = null; } // 转圈那一行原地打勾
			else if (g && g.classList.contains('axst')) axGrowBox(g, () => g.appendChild(row)); else { const n = axEl('axst'); n.appendChild(row); box.appendChild(anim ? axIn(n) : n); }
			continue;
		}
		if (AX.runEl) { const g = AX.runEl.parentElement; AX.runEl.remove(); AX.runEl = null; if (g && !g.firstElementChild) g.remove(); }
		if (x.r === 'a' && x.hm) { if (AX.hk) { axHk(AX.hk, 0, x.hm, x.h); AX.hk = null; } else { if (AX.wait) { AX.wait.remove(); AX.wait = null; } const e = axHk(null, 0, x.hm, x.h); box.appendChild(anim ? axIn(e) : e); } }
		if (x.r === 'a' && !x.t && !x.cut) continue;
		if (x.r === 'a' && AX.ty && !AX.ty.done) { AX.ty.text = x.t; AX.ty.done = true; AX.ty.x = x; continue; } // 正在一个字一个字出来的那块：接着出完
		if (AX.wait) { AX.wait.remove(); AX.wait = null; }
		const n = axNode(x); box.appendChild(anim && x.r !== 'u' ? axIn(n) : n);
	}
	kyIn(1e9);
	// 正在想：一秒一秒走，点开看它想到哪
	const lv = AX.on ? AX.live : null; if (lv && lv.hs != null && (lv.th || AX.hk)) { if (!AX.hk) { if (AX.wait) { AX.wait.remove(); AX.wait = null; } AX.hk = axHk(null, 1, lv.hs, lv.h); box.appendChild(axIn(AX.hk)); } AX.hk._t = Date.now() - lv.hs; AX.hk._r = !!lv.th; axHk(AX.hk, lv.th, lv.hs, lv.h); if (!AX.hkT) AX.hkT = setInterval(() => { const e = AX.hk; if (!e || !e._r || !e.isConnected || !AX.on) { clearInterval(AX.hkT); AX.hkT = 0; return; } const s = e.querySelector('span'), t = '正在思考 ' + axHkS(Date.now() - e._t); if (s.textContent !== t) s.textContent = t; }, 500); }
	else if (AX.hk && !AX.on) { axHk(AX.hk, 0, Date.now() - AX.hk._t, AX.hk.querySelector('.axht').textContent); AX.hk = null; }
	// 正在写的字
	const lt = AX.on && AX.live && AX.live.t;
	if (lt) {
		if (!AX.ty || AX.ty.done) { if (AX.ty) axTyEnd(); if (AX.wait) { AX.wait.remove(); AX.wait = null; } const el = axEl('axai'); box.appendChild(el); AX.ty = { el, text: '', n: 0, done: false }; }
		AX.ty.text = AX.live.t;
	}
	if (AX.ty) { if (!AX.on) AX.ty.done = true; axType(); }
	// 在做的那一步
	const st = AX.on && AX.step;
	if (st) {
		const h = axStepH({ name: AX.ask ? '等待确认' : st.name, b: AX.ask ? '' : st.b }, 'run');
		if (!AX.runEl || !AX.runEl.isConnected) {
			if (AX.wait) { AX.wait.remove(); AX.wait = null; }
			let g = box.lastElementChild; AX.runEl = axEl('axsr run', h);
			if (g && g.classList.contains('axst')) axGrowBox(g, () => g.appendChild(AX.runEl)); else { g = axEl('axst'); g.appendChild(AX.runEl); box.appendChild(axIn(g)); }
		} else if (AX.runEl._h !== h) AX.runEl.innerHTML = h;
		AX.runEl._h = h;
	} else if (AX.runEl) { const g = AX.runEl.parentElement; AX.runEl.remove(); AX.runEl = null; if (g && !g.firstElementChild) g.remove(); }
	axAskDraw(box);
	// 还没出字、没在做工具：在想
	const w = AX.on && !lt && !st && !(AX.ty && !AX.ty.done) && !(AX.hk && AX.live && AX.live.th);
	if (w && !AX.wait) { AX.wait = axEl('axth', '<span></span><span></span><span></span>'); AX.wait.setAttribute('aria-label', '正在思考'); box.appendChild(axIn(AX.wait)); }
	if (!w && AX.wait) { AX.wait.remove(); AX.wait = null; }
	if (w && AX.wait) box.appendChild(AX.wait);
	// 出错的最后一条带「重试」
	box.querySelectorAll('.axer .btn').forEach((b) => b.remove());
	const last = AX.l[AX.l.length - 1];
	if (!AX.on && last && last.r === 'e' && !last.nt && !/^已停[下止]$/.test(last.t)) { const e = box.querySelectorAll('.axer'), z = e[e.length - 1]; if (z) { const b = document.createElement('button'); b.className = 'btn sm'; b.type = 'button'; b.dataset.ax = /重新填|重新输入 Key|Key 无效|不认这个 Key|重新登录/.test(last.t) ? 'rekey' : /重新选择?思考强度/.test(last.t) ? 'eff' : 'retry'; b.textContent = b.dataset.ax === 'rekey' ? (d.cur === 'gpt' ? '重新登录' : '重新输入') : b.dataset.ax === 'eff' ? '重新选择' : '重试'; z.appendChild(b); } }
	axImgs(box);
	const s = $('axSend'), stop = AX.on ? '1' : ''; if (s && s.dataset.stop !== stop) { s.dataset.stop = stop; s.innerHTML = stop ? '<span class="axsq"></span>' : axSvg('send', 2.1); s.setAttribute('aria-label', stop ? '停下' : '发送'); s.title = stop ? '停下' : '发送'; }
	const ft = $('axFt'), f = ai && lost ? lost : AX.fails > 2 ? '无法连接路由器 正在重试' : ai ? `今天 ${axWan(AX.use)}${d.cap ? ' / ' + axWan(d.cap) : ''} token` : ''; if (ft && ft.textContent !== f) { ft.textContent = f; ft.classList.toggle('bad', !!lost || AX.fails > 2); }
	if (near || full) axDown(!full);
}
// 字从一段一段变成一个个出来：落后得越多出得越快，约 0.9 秒追上
function axTyEnd() { const y = AX.ty; if (!y) return; clearTimeout(y.t); AX.ty = null; const near = axNear(); y.el.innerHTML = axMd(y.text) + (y.x ? axTail(y.x) : ''); const m = y.el.querySelector('.axm'); if (m) axIn(m); if (near) axDown(true); } // 模型名那行也要露出来，不能压在输入框后面
function axType() {
	const y = AX.ty; if (!y || y.t) return;
	const step = () => {
		y.t = 0; if (AX.ty !== y || !y.el.isConnected) return;
		if (RM() || document.hidden) y.n = y.text.length;
		const left = y.text.length - y.n;
		if (left > 0) { y.n += Math.max(1, Math.ceil(left / 14)); if (/[\ud800-\udbff]/.test(y.text[y.n - 1] || '')) y.n++; const near = axNear(); y.el.innerHTML = axMd(y.text.slice(0, y.n)); const l = y.el.lastElementChild; (l && /^(P|H4)$/.test(l.tagName) ? l : y.el).insertAdjacentHTML('beforeend', '<span class="axcur"></span>'); if (near) scrollTo({ top: document.documentElement.scrollHeight }); }
		else if (y.done) return axTyEnd();
		else return; // 等下一段
		y.t = setTimeout(step, 55);
	};
	step();
}
// 要确认的：直接在对话里点
function axAskDraw(box) {
	const a = AX.on ? AX.ask : null;
	if (AX.askEl && (!a || AX.askEl.dataset.id !== a.id)) { const e = AX.askEl; AX.askEl = null; clearInterval(e._t); if (e.animate && !RM() && e.isConnected) { const h = e.offsetHeight; e.style.overflow = 'hidden'; e.animate([{ height: h + 'px', opacity: 1 }, { height: '0px', opacity: 0, paddingTop: 0, paddingBottom: 0, margin: 0 }], { duration: 260, easing: MXE }).onfinish = () => e.remove(); } else e.remove(); }
	if (!a || AX.askEl) return;
	const web = a.k === 'web', sec = (a.detail || '').startsWith('会读取密钥 ') ? a.detail.split('\n')[0] : '', det = sec ? a.detail.slice(sec.length + 1) : a.detail;
	const e = AX.askEl = axEl('axok' + (web ? ' web' : ''), web ? axWebH(a) : `<h4>${esc(a.title)}</h4>${sec ? `<div class="notice d" style="margin-top:8px">${esc(sec)}</div>` : ''}${det ? `<pre>${esc(det)}</pre>` : ''}
	<div class="btngrid"><button class="btn" type="button" data-axa="no">拒绝</button><button class="btn primary" type="button" data-axa="ok">允许</button></div>
	<div class="axokf"><span data-left></span>${a.pt ? `<button type="button" class="btn sm" data-axa="always">始终允许${esc(a.pt)}</button>` : ''}</div>`);
	e.dataset.id = a.id;
	const tick = () => { const s = Math.max(0, Math.round(a.exp - Date.now() / 1000)), el = e.querySelector('[data-left]'); if (el) el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' 后过期'; if (!s) clearInterval(e._t); };
	tick(); e._t = setInterval(tick, 1000); box.appendChild(axIn(e)); axDown(true);
}
async function axAnswer(b) {
	const e = b.closest('.axok'), k = b.dataset.axa;
	e.querySelectorAll('button').forEach((x) => { x.disabled = true; });
	try { await P('ai_answer', { id: e.dataset.id, ok: k !== 'no', always: k === 'always' }, 20000); AX.ask = null; axAskDraw($('axList')); if (k === 'always') { if (e.classList.contains('web')) { AX.d.web = 'on'; toast('已始终允许联网搜索'); } else toast('以后不再询问 可在「AI 的权限」中收回'); } }
	catch (x) { toast(x.message, true); e.querySelectorAll('button').forEach((y) => { y.disabled = false; }); }
	axPoll(200);
}
// 联网搜索的确认卡片：搜什么、大约多少钱；对话里和别的页面弹的共用
const axWebH = (a) => `<h4>联网搜索</h4><p class="axwq">${esc(a.detail)}</p><p class="muted axwf">${esc(axFee(a.fee))}</p>
	<div class="btngrid axwb"><button class="btn" type="button" data-axa="no">不允许</button><button class="btn" type="button" data-axa="always">始终允许</button><button class="btn primary" type="button" data-axa="ok">允许一次</button></div>
	<div class="axokf"><span data-left></span></div>`;
const axFee = (f) => (f ? ((AX.d && axPvN(AX.d.cur)) || '') + ' ' + f : '').trim();
const axPvN = (v) => (v ? ((AX.d.list || []).find((x) => x.v === v) || axPv(v)).n : '');
// 在别的页面时弹出来的（跟 AI 请求确认一样是居中小卡片）
function axWebBox(x) {
	modal(`<div class="axok web box">${axWebH(x)}</div>`, (m, close) => {
		m.dataset.lock = '1'; const L = () => Math.max(0, Math.round(x.exp - Date.now() / 1000)), el = m.querySelector('[data-left]');
		const tick = () => { const s = L(); el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' 后过期'; if (!s || !el.isConnected) clearInterval(t); if (!s) close(null); }, t = setInterval(tick, 1000); tick();
		m.querySelectorAll('[data-axa]').forEach((b) => (b.onclick = () => busy(b, async () => {
			const k = b.dataset.axa; try { await P('ai_answer', { id: x.id, ok: k !== 'no', always: k === 'always' }, 20000); if (k === 'always' && AX.d) AX.d.web = 'on'; toast(k === 'no' ? '已拒绝' : k === 'always' ? '已始终允许联网搜索' : '已允许'); } catch (e) { toast(e.message, true); }
			clearInterval(t); close(null); setTimeout(() => aiCheck(true), 600);
		})));
	}, { compact: true });
}
const AX_WEB = [['ask', '每次询问'], ['on', '始终允许'], ['off', '关闭']];
function axWeb() {
	const x = (AX.d.list || []).find((y) => y.v === AX.d.cur), h = () => AX_WEB.map(([k, t]) => `<button class="aimode${(AX.d.web || 'ask') === k ? ' on' : ''}" type="button" data-w="${k}" aria-pressed="${(AX.d.web || 'ask') === k}"><b>${t}</b></button>`).join('');
	return modal(`<div class="sheethead"><h3>联网搜索</h3><button class="btn sm" data-v="close">完成</button></div><div class="aimodes" data-ms>${h()}</div><p class="muted axwf" style="margin:12px 2px 0">${esc(x && x.web ? axFee(x.web) : x ? x.n + ' 暂不支持联网搜索' : '')}</p>`, (m) => {
		const box = m.querySelector('[data-ms]');
		box.onclick = (e) => { const b = e.target.closest('[data-w]'); if (b && !b.classList.contains('on')) busy(b, async () => { AX.d = await P('aic_use', { web: b.dataset.w }, 20000); box.innerHTML = h(); toast('已更改为「' + AX_WEB.find((y) => y[0] === AX.d.web)[1] + '」'); }); };
	});
}
// 以前发的图片：看到了才读
const axImgQ = new Set();
async function axImgs(box) {
	for (const s of box.querySelectorAll('.axim:empty')) {
		const id = s.dataset.im; if (axImgQ.has(id)) continue; axImgQ.add(id);
		try { const r = await P('aic_att', { id }, 30000); AX.img[id] = 'data:' + r.mime + ';base64,' + r.data; const i = new Image(); i.alt = '图片'; i.src = AX.img[id]; if (s.isConnected) { s.appendChild(i); axIn(i); } }
		catch (e) { s.classList.add('gone'); s.textContent = '图片已清除'; }
	}
}
function axPoll(ms) {
	axStop(); const seq = ++AX.seq, cid = AX.cid;
	AX.timer = setTimeout(async () => {
		if (!axOnp() || !cid || document.hidden) return;
		let r;
		try { r = await P('aic_poll', { cid, after: AX.re ? 0 : AX.l.length }, 15000); AX.fails = 0; }
		catch (e) {
			if (seq !== AX.seq) return;
			if (/清掉了|已清除/.test(e.message)) { if (AX.l.length) { AX.gone = true; AX.on = false; axDraw(); return; } toast(e.message, true); axNew(); return; }
			AX.fails++; axDraw(); AX.on && axPoll(Math.min(8000, 1500 * AX.fails)); return; // 网络断一下（AI 重启了网络）：接着问
		}
		if (seq !== AX.seq || cid !== AX.cid) return;
		if (AX.re) { AX.re = false; const l = r.l || [], k = (y) => y.r + (y.t || y.name || ''), z = AX.l.length; if (l.length < z || AX.l.some((y, i) => y.r === 't' || k(y) !== k(l[i]))) { AX.l = []; AX.drawn = 1e9; } else { AX.l = l.slice(0, z); r.l = l.slice(z); } } // 先放手机里的，再换成路由器上的
		if (r.n < AX.l.length) { AX.l = []; AX.drawn = 1e9; axPoll(0); return; } // 重试以后变短了：整段重读
		AX.l.push(...(r.l || [])); Object.assign(AX, { on: r.on, at: Date.now(), live: r.live || null, step: r.step || null, ask: r.ask || null, use: r.use });
		if (r.t) AX.t = r.t;
		if (r.net) aiNet(r.net); // AI 改了 Wi-Fi、局域网，还没有设备连上来
		axDraw(AX.drawn > AX.l.length);
		if (r.on) axPoll(AX.live && AX.live.t ? 800 : 1000); else tkLater(4000); // 说完了：路由器存好以后取回来
	}, ms == null ? 0 : ms);
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && axOnp() && AX.cid) axPoll(); });
async function axSend(retry, toAi) {
	if (AX.busy) return;
	if (AX.on) { AX.busy = true; try { await P('aic_stop', {}, 15000); } catch (e) { toast(e.message, true); } AX.busy = false; return axPoll(200); }
	if (AX.d.tmp) { AX.busy = true; await AX.d.tmp.catch(() => {}); AX.busy = false; } // 刚打开：等路由器说接了谁
	const t = $('axText'), text = t.value.trim();
	if (!retry && AX.att.some((a) => a.st === 'run')) return toast('附件正在处理 完成后再发送');
	const att = AX.att.filter((a) => a.st === 'ok');
	if (!retry && !text && !att.length) return t.focus();
	// 先给かぐや：常用的话她直接做；带了图片、文件的一律交给 AI（不能因为字像「关灯」就只关灯）
	if (!retry && !toAi) {
		if (att.length && !kyAi()) { const b = kyRow(); kyTx(b, '查看图片和文件需要接入 AI 附件已保留 接入后可直接发送'); kyChips(b, [AX.d.cur ? ['交给 AI', kyAiSheet, 1] : ['接入 AI', () => aiLink(), 1]]); return; }
		if (!att.length) {
			AX.busy = true; let own = true; t.value = ''; AX.draft = ''; axGrow();
			try { own = await kyHear(text); } catch (e) { handleErr(e); } AX.busy = false;
			if (own !== false) return kiAsk(); t.value = text; AX.draft = text;
		}
	}
	if (!AX.d.cur) return aiLink();
	const kx = retry ? '' : kyFor(text, text ? await kbAsk(text).catch(() => []) : []);
	AX.busy = true; const s = $('axSend'); s.disabled = true;
	try {
		const ids = att.flatMap((a) => a.ids), old = AX.gone ? { hist: AX.l.map(tkAix), t: AX.t } : {}, nc = !AX.cid && TK.c ? { cid: TK.c, neu: true } : { cid: AX.cid || undefined }, r = await P('aic_send', retry ? { cid: AX.cid, retry: true, ...old } : { ...nc, ...old, text, att: ids, kx: kx || undefined }, 30000);
		if (!retry) { att.forEach((a) => a.ids.forEach((id, i) => { if (a.src[i]) AX.img[id] = a.src[i]; })); AX.att = []; axAttDraw(); t.value = ''; AX.draft = ''; axGrow(); }
		AX.gone = false; if (AX.cid !== r.cid) { AX.cid = TK.c = r.cid; AX.l = []; } if (!tkHas(r.cid)) AX.d.hist = [{ id: r.cid, t: text || '图片', at: Math.floor(Date.now() / 1000) }, ...(AX.d.hist || [])];
		if (retry) { while (AX.l.length && AX.l[AX.l.length - 1].r === 'e' && !AX.l[AX.l.length - 1].nt) AX.l.pop(); axDraw(true); }
		else AX.l.push({ r: 'u', t: text, a: att.flatMap((a) => a.ids.map((id, i) => ({ id, k: a.k, n: a.ids.length > 1 ? a.n + ' ' + (i + 1) : a.n }))) });
		AX.on = true; AX.live = null; AX.step = null; axHead(); axDraw(); axDown(true); axPoll(500);
	} catch (e) { toast(e.message, true); if (/还在做|正在处理|正在进行/.test(e.message)) { AX.on = true; axPoll(); } }
	AX.busy = false; s.disabled = false;
}

/* ---- 图片、视频、文件 ---- */
const AX_LOW = 100000; // 文件最多多少字
async function axUnzip(f, want) { // Word / Excel / PPT 是压缩包：在浏览器里解开，只拿要的那几份
	if (typeof DecompressionStream === 'undefined') throw new Error('浏览器版本过低 无法打开 Word 和 Excel 请另存为文本后上传');
	const b = new Uint8Array(await f.arrayBuffer()), v = new DataView(b.buffer), out = {}; let e = b.length - 22;
	while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
	if (e < 0) throw new Error('文件已损坏 无法打开');
	let p = v.getUint32(e + 16, true);
	for (let i = v.getUint16(e + 10, true); i > 0 && p + 46 <= b.length; i--) {
		const m = v.getUint16(p + 10, true), cs = v.getUint32(p + 20, true), us = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), off = v.getUint32(p + 42, true), n = new TextDecoder().decode(b.subarray(p + 46, p + 46 + nl));
		if (want.test(n)) {
			if (us > 40e6) throw new Error('文件过大 无法打开');
			const s = off + 30 + v.getUint16(off + 26, true) + v.getUint16(off + 28, true), d = b.subarray(s, s + cs);
			let raw; try { raw = new Uint8Array(await new Response(m ? new Blob([d]).stream().pipeThrough(new DecompressionStream('deflate-raw')) : new Blob([d])).arrayBuffer()); } catch (x) { throw new Error('浏览器版本过低 无法打开 Word 和 Excel 请另存为文本后上传'); }
			out[n] = new TextDecoder().decode(raw);
		}
		p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
	}
	return out;
}
const axXml = (s) => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&amp;/g, '&');
const axNum = (n) => +(/(\d+)\.xml$/.exec(n) || [0, 0])[1];
async function axOffice(f, ext) {
	if (ext === 'docx') { const z = await axUnzip(f, /^word\/document\.xml$/), x = z['word/document.xml']; if (!x) throw new Error('无法打开这份 Word'); return axXml(x.replace(/<w:tab\/>|<\/w:tc>/g, '\t').replace(/<w:br[^>]*>|<\/w:p>/g, '\n')); }
	if (ext === 'pptx') { const z = await axUnzip(f, /^ppt\/slides\/slide\d+\.xml$/); return Object.keys(z).sort((a, b) => axNum(a) - axNum(b)).map((k, i) => '第 ' + (i + 1) + ' 页\n' + axXml(z[k].replace(/<\/a:p>/g, '\n'))).join('\n'); }
	const z = await axUnzip(f, /^xl\/(sharedStrings|workbook|worksheets\/sheet\d+)\.xml$/), ss = ((z['xl/sharedStrings.xml'] || '').match(/<si>[\s\S]*?<\/si>/g) || []).map((s) => axXml(s.replace(/<rPh[\s\S]*?<\/rPh>/g, ''))), nm = [...(z['xl/workbook.xml'] || '').matchAll(/<sheet [^>]*name="([^"]*)"/g)].map((m) => axXml(m[1]));
	return Object.keys(z).filter((k) => /worksheets/.test(k)).sort((a, b) => axNum(a) - axNum(b)).map((k, i) => '工作表 ' + (nm[i] || i + 1) + '\n' + [...z[k].matchAll(/<row [^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)].map((r) => {
		const c = []; for (const m of (r[1] || '').matchAll(/<c ([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) { const ref = /r="([A-Z]+)/.exec(m[1]); let col = 0; if (ref) for (const h of ref[1]) col = col * 26 + h.charCodeAt(0) - 64; else col = c.length + 1; const v = /<v>([\s\S]*?)<\/v>/.exec(m[2] || ''); if (col < 300) c[col - 1] = /t="s"/.test(m[1]) ? ss[+(v || [0, -1])[1]] || '' : /t="inlineStr"/.test(m[1]) ? axXml(m[2] || '') : v ? axXml(v[1]) : ''; }
		return Array.from(c, (y) => y || '').join('\t');
	}).join('\n')).join('\n\n');
}
// PDF：用到时才下载 pdf.js（3.11.174，带校验，被改过一个字节都不会运行）；有字的取字，扫描的转成图片
const AX_PDF = ['https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/', 'https://registry.npmmirror.com/pdfjs-dist/3.11.174/files/', 'https://unpkg.com/pdfjs-dist@3.11.174/'];
const AX_PDFS = ['sha384-OemFRmhjDZwhIKuUld0HJozkF2YErsgDaCL41trxGQZt4/WgnopJQqQl2DvDZ07Z', 'sha384-sS8B4COeBqzQV9DaPpp5cbpF+xz2jPcFbN3L8FL3/dx0RMC6WLUwTUOFm0iFb1lw'];
async function axPdfLib() {
	for (const u of AX_PDF) {
		if (window.pdfjsLib && window.pdfjsLib._w) break;
		try {
			const w = await fetch(u + 'legacy/build/pdf.worker.min.js', { integrity: AX_PDFS[1] }); if (!w.ok) continue;
			const wb = URL.createObjectURL(new Blob([await w.text()], { type: 'text/javascript' }));
			await new Promise((ok, no) => { const s = document.createElement('script'); s.src = u + 'legacy/build/pdf.min.js'; s.integrity = AX_PDFS[0]; s.crossOrigin = 'anonymous'; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('x')); }; document.head.appendChild(s); });
			window.pdfjsLib.GlobalWorkerOptions.workerSrc = wb; window.pdfjsLib._w = u;
		} catch (e) {}
	}
	if (!window.pdfjsLib || !window.pdfjsLib._w) throw new Error('PDF 需要先下载转换工具 当前无法下载 请上传截图');
	return window.pdfjsLib;
}
async function axPdf(f) {
	const L = await axPdfLib(); let d;
	try { d = await L.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false, cMapUrl: L._w + 'cmaps/', cMapPacked: true }).promise; } catch (e) { throw new Error(/password/i.test(e.name + e.message) ? '这份 PDF 有密码 无法打开' : '无法打开这份 PDF'); }
	let t = '';
	for (let i = 1; i <= d.numPages && t.length < AX_LOW; i++) t += '第 ' + i + ' 页\n' + (await (await d.getPage(i)).getTextContent()).items.map((x) => x.str + (x.hasEOL ? '\n' : '')).join('') + '\n';
	if (t.replace(/第 \d+ 页|\s/g, '').length > 20) return { text: t };
	const img = [];
	for (let i = 1; i <= Math.min(6, d.numPages); i++) { const p = await d.getPage(i), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: Math.min(3, 1400 / Math.max(v0.width, v0.height)) }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await p.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; img.push(c.toDataURL('image/jpeg', 0.75)); }
	return { img };
}
// 视频：在这台设备上抽几张画面（最多 8 张）当图片发，声音不发
async function axVideo(f) {
	const v = document.createElement('video'), url = URL.createObjectURL(f), on = (n, ms) => new Promise((ok, no) => { const t = setTimeout(() => no(new Error('无法打开这个视频 请转换为 MP4')), ms); v.addEventListener(n, () => { clearTimeout(t); ok(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); no(new Error('无法打开这个视频 请转换为 MP4')); }, { once: true }); });
	v.muted = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto';
	try {
		const rd = on('loadeddata', 20000); v.src = url; v.load(); try { v.play().then(() => v.pause(), () => {}); } catch (e) {} // iPhone 要播一下才肯读画面
		await rd; v.pause();
		const D = isFinite(v.duration) && v.duration > 0 ? v.duration : 1, n = Math.max(1, Math.min(8, Math.ceil(D / 2))), k = Math.min(1, 1024 / Math.max(v.videoWidth, v.videoHeight)), c = document.createElement('canvas'), out = [];
		if (!v.videoWidth) throw new Error('无法打开这个视频 请转换为 MP4');
		c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
		for (let i = 0; i < n; i++) { const t = D * (i + 0.5) / n; if (Math.abs(v.currentTime - t) > 0.01) { const s = on('seeked', 10000); v.currentTime = t; await s; } c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); out.push(c.toDataURL('image/jpeg', 0.72)); }
		return out;
	} finally { v.removeAttribute('src'); try { v.load(); } catch (e) {} URL.revokeObjectURL(url); }
}
async function axText(f) {
	const b = new Uint8Array(await f.slice(0, 2e6).arrayBuffer());
	if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
	if (b.subarray(0, 8000).includes(0)) throw new Error('不支持这种文件 请使用文本、图片或 PDF');
	try { return new TextDecoder('utf-8', { fatal: f.size <= 2e6 }).decode(b); } catch (e) { try { return new TextDecoder('gb18030').decode(b); } catch (x) { throw new Error('无法识别文件中的文字'); } }
}
async function axJob(a) {
	const f = a.f, ext = (/\.([a-z0-9]+)$/i.exec(f.name || '') || [0, ''])[1].toLowerCase();
	let img = null, text = null;
	if (/^image\//.test(f.type) || /^hei[cf]$/.test(ext)) {
		// 先自己认二维码：认出来就不当附件，出一张卡片，要给 AI 看再点「交给 AI 看图」
		if (!a.keep) { const q = await qrScan(f).catch(() => []); if (a.gone) return; if (q.length) { a.gone = true; AX.att = AX.att.filter((x) => x !== a); axAttDraw(); qrMe(f); const b = kyRow(); q.forEach((t) => qrCard(b, t, f)); return; } }
		img = [await shrinkImg(f, 9e5)];
	}
	else if (/^video\//.test(f.type) || /^(mp4|mov|m4v|webm|mkv|avi|3gp)$/.test(ext)) img = await axVideo(f);
	else if (/^audio\//.test(f.type)) throw new Error('不支持声音 请使用文字');
	else if (ext === 'pdf' || f.type === 'application/pdf') { const r = await axPdf(f); img = r.img || null; text = r.text || null; }
	else if (/^(docx|xlsx|pptx)$/.test(ext)) text = await axOffice(f, ext);
	else if (/^(doc|xls|ppt)$/.test(ext)) throw new Error('不支持旧格式 请另存为 ' + ext + 'x 后上传');
	else text = await axText(f);
	if (a.gone) return;
	if (img) {
		a.k = 'img'; const have = AX.att.reduce((n, x) => n + (x !== a && x.k === 'img' ? Math.max(1, x.need || x.ids.length) : 0), 0); a.need = img.length;
		if (have + img.length > 12) throw new Error('图片和视频画面一次最多 12 张');
		a.src = img; axAttDraw();
		for (const u of img) { if (a.gone) return; a.ids.push((await P('aic_up', { k: 'img', name: a.n, data: u.slice(u.indexOf(',') + 1), cid: AX.cid || undefined }, 60000)).id); a.p = a.ids.length / img.length; axAttDraw(); }
	} else {
		text = text.replace(/\r\n?/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim(); if (!text) throw new Error('没有文字');
		const n = text.length; if (n > AX_LOW) { text = text.slice(0, AX_LOW) + '\n（内容过长 仅读取前 10 万字）'; a.note = '仅读取前 10 万字'; } else a.note = axWan(n) + ' 字';
		a.k = 'txt'; a.ids.push((await P('aic_up', { k: 'txt', name: a.n, data: text, cid: AX.cid || undefined }, 60000)).id);
	}
	a.st = 'ok';
}
function axAdd(files, keep) { // keep：认过二维码、还是要给 AI 看的
	for (const f of [...files]) {
		if (AX.att.length >= 6) { toast('一次最多 6 个', true); break; }
		if (f.size > 1e9 || (f.size > 6e7 && !/^video\//.test(f.type))) { toast('「' + f.name + '」过大', true); continue; }
		const a = { f, n: (f.name || '图片').slice(0, 60), st: 'run', ids: [], src: [], keep, k: /^video\//.test(f.type) ? 'vid' : /^image\//.test(f.type) ? 'img' : 'txt', p: 0, vid: /^video\//.test(f.type) };
		AX.att.push(a);
		// 一个一个来：手机内存小，几张大图一起解码会被系统关掉
		AX.jobs = (AX.jobs || Promise.resolve()).then(() => a.gone ? null : axJob(a)).catch((e) => { a.st = 'bad'; a.e = e.message; }).then(axAttDraw);
	}
	axAttDraw();
}
function axAttDraw() {
	const box = $('axAtt'); if (!box) return;
	box.classList.toggle('hidden', !AX.att.length);
	const h = AX.att.map((a, i) => `<div class="axa ${a.st}">${a.src[0] ? `<img src="${esc(a.src[0])}" alt="">` : `<span class="ic">${axSvg(a.k === 'txt' ? 'file' : 'img', 1.9)}</span>`}<div><b class="ell">${esc(a.n)}</b><small class="ell">${a.st === 'bad' ? esc(a.e) : a.st === 'run' ? '正在处理' : a.vid ? '已提取 ' + a.ids.length + ' 张画面 不含声音' : a.k === 'img' && a.ids.length > 1 ? a.ids.length + ' 页 以图片发送' : a.k === 'img' ? '图片' : esc(a.note || '')}</small></div><button type="button" data-axrm="${i}" aria-label="移除 ${esc(a.n)}">${axSvg('no', 2.4)}</button></div>`).join('');
	if (box._h !== h) { const n0 = box.childElementCount; box._h = h; box.innerHTML = h; if (AX.att.length > n0) for (let i = n0; i < box.children.length; i++) axIn(box.children[i]); box.scrollLeft = 1e5; }
}
function axRm(i) { const a = AX.att[i]; if (!a) return; a.gone = true; AX.att.splice(i, 1); axAttDraw(); a.ids.forEach((id) => P('aic_updel', { id }).catch(() => {})); }
const axPick = (accept, cap, fn) => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; if (cap) i.setAttribute('capture', 'environment'); else i.multiple = !fn; AX.pk = i; i.onchange = () => { AX.pk = null; if (i.files.length) (fn || axAdd)(i.files); }; i.click(); }; // AX.pk：留着它，不然 iPhone 选图的那一会儿可能被回收，选完没反应
const axCam = () => (matchMedia('(pointer:coarse)').matches || (navigator.maxTouchPoints > 0 && innerWidth < 900)) && (!IN_APP || /RouterPanelApp\/(6\.([4-9]|\d\d)|[7-9]|\d\d)/.test(navigator.userAgent)); // 老 App 不认「直接拍照」
async function axPlus() {
	const cam = axCam();
	// 家人不能交给 AI：只能认二维码
	if (!axOwn()) { const v = cam ? await moreSheet({ t: '识别二维码' }, [{ items: [{ v: 'cam', ic: AX_IC.cam, t: '拍照' }, { v: 'img', ic: AX_IC.img, t: '从相册选择' }] }]) : 'img'; if (v === 'cam' || v === 'img') qrPick(v === 'cam'); return; }
	const v = await moreSheet({ t: '添加到对话' }, [{ items: [cam ? { v: 'cam', ic: AX_IC.cam, t: '拍照' } : null, { v: 'img', ic: AX_IC.img, t: '照片和视频', sub: '视频仅分析画面 不分析声音' }, { v: 'file', ic: AX_IC.file, t: '文件', sub: 'PDF Word Excel PPT 文本 日志' }] }]);
	if (v === 'cam') axPick('image/*', true); else if (v === 'img') axPick('image/*,video/*,.heic,.heif'); else if (v === 'file') axPick('');
}
{ // 电脑上直接拖进来
	let n = 0; const on = (e) => axOnp() && AX.view === 'chat' && e.dataTransfer && [...e.dataTransfer.types].includes('Files'), cl = (x) => $('p-aic').classList.toggle('drop', x);
	addEventListener('dragenter', (e) => { if (on(e)) { n++; cl(true); } }); addEventListener('dragleave', (e) => { if (on(e) && --n <= 0) { n = 0; cl(false); } });
	addEventListener('dragover', (e) => { if (on(e)) e.preventDefault(); }); addEventListener('drop', (e) => { if (!on(e)) return; e.preventDefault(); n = 0; cl(false); axAdd(e.dataTransfer.files); });
}

/* ---- 填 API Key（抽屉）---- */
function axKeyH() {
	const p = axPv(AX.pv), had = (AX.d.list || []).find((x) => x.v === p.v);
	return `<div class="axpv">${AX_PV.filter((x) => x.v !== 'gpt').map((x) => `<button type="button" class="${x.v === p.v ? 'on' : ''}" data-pv="${x.v}" aria-pressed="${x.v === p.v}">${esc(x.n)}</button>`).join('')}</div>
	<form class="axf" autocomplete="off">
	${p.v === 'other' ? '<label class="axl">接口地址</label><input class="input" data-f="u" inputmode="url" autocapitalize="off" spellcheck="false" placeholder="https://…/v1">' : ''}
	<label class="axl">API Key${p.v === 'other' ? '（选填）' : ''}</label>
	<div class="axkey"><input class="input" type="password" data-f="key" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${had && had.k4 ? '当前使用 …' + esc(had.k4) : p.v === 'other' ? '家里电脑的服务可留空' : '粘贴到这里'}" aria-label="API Key"><button type="button" class="btn sm" data-eye>显示</button></div>
	<div data-mdl${AX.need || p.v === 'doubao' || p.v === 'other' ? '' : ' class="hidden"'}><label class="axl">模型名${p.v === 'doubao' || AX.need ? '' : '（选填）'}</label><input class="input" data-f="model" autocapitalize="off" spellcheck="false" placeholder="${p.v === 'doubao' ? '火山方舟中开通的模型 ID' : '比如 qwen3:8b'}"></div>
	<button class="btn primary axgo" type="submit">测试并开始</button></form>
	<div class="axhelp"><b>${p.v === 'other' ? '支持的服务' : '获取 Key'}</b>${p.v === 'other' ? '<p>支持 OpenAI 接口格式的服务 如 OpenRouter、硅基流动<br>电脑上运行的 Ollama、LM Studio 填写电脑的地址 如 http://192.168.1.10:11434/v1</p>'
		: `<ol><li>打开 <a href="${p.u}" target="_blank" rel="noopener">${esc(p.n)} 开发者网站</a> 登录</li><li>新建 API Key 复制后粘贴到上方${p.v === 'doubao' ? ' 再输入已开通的模型 ID' : ''}</li><li>按用量付费 需要先在厂家网站充值 ${/^(claude|openai|gemini)$/.test(p.v) ? 'App 会员不包含此服务' : '与 App 中的免费对话无关'}</li></ol>`}
	<b>Key 的保护方式</b><p>加密保存在这台路由器上 备份和 AI 都无法读取<br>建议在厂家网站设置每月花费上限<br>可能泄露时 请在厂家网站删除 Key</p>
	<b>内容发送对象</b><p>对话、图片、文件和路由器查询到的内容（设备名、IP、日志）直接发送给${p.v === 'other' ? '你输入的地址' : ' ' + esc(p.n)} 不经过官网</p></div>`;
}
function axKey(v) {
	if (v) AX.pv = v; AX.need = false;
	modal(`<div class="sheethead"><h3>输入 API Key</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div data-ks>${axKeyH()}</div>`, (m, close) => {
		const k = m.querySelector('[data-ks]'), bind = () => { k.querySelector('.axf').onsubmit = (e) => { e.preventDefault(); if (!axSwap(k, bind)) axSave(k.querySelector('.axf'), close); }; k.querySelector('[data-f="key"]').addEventListener('input', () => axSwap(k, bind)); };
		k.addEventListener('click', (e) => {
			const p = e.target.closest('[data-pv]'), y = e.target.closest('[data-eye]');
			if (p && p.dataset.pv !== AX.pv) { AX.pv = p.dataset.pv; AX.need = false; k.innerHTML = axKeyH(); bind(); }
			if (y) { const i = y.parentElement.querySelector('input'), s = i.type === 'password'; i.type = s ? 'text' : 'password'; y.textContent = s ? '隐藏' : '显示'; }
		});
		bind();
	});
}
const axDone = (r, t) => { AX.d = r; AX.need = false; toast(t); AX.tab = 'chat'; axView(); };
const axMono = (v) => { const p = axPv(v); return `<span class="aimono s" style="--c:${p.c}" aria-hidden="true">${p.m}</span>`; };
// 按开头认这把 Key 是哪家的（用户 18:16：选了 DeepSeek 填了别家的会怎样）：认得出就改选那一家，不把 Key 发给别家。
// DeepSeek、Kimi、千问的都是 sk- 开头、分不出来
const axKind = (k) => /^sk-ant-/.test(k) ? 'claude' : /^AIza/.test(k) ? 'gemini' : /^sk-(proj|svcacct|admin)-/.test(k) ? 'openai' : /^sk-or-/.test(k) ? 'other' : /^[0-9a-f]{32}\.[A-Za-z0-9]{12,}$/.test(k) ? 'glm' : /^(ark-|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$)/.test(k) ? 'doubao' : '';
function axSwap(k, bind) { // k：抽屉里的内容；换了返回 true
	const i = k.querySelector('[data-f="key"]'), v = i.value.trim(), w = axKind(v);
	if (!w || w === AX.pv || AX.pv === 'other') return false;
	AX.pv = w; AX.need = false; k.innerHTML = axKeyH(); bind(); k.querySelector('[data-f="key"]').value = v;
	if (/^sk-or-/.test(v)) k.querySelector('[data-f="u"]').value = 'https://openrouter.ai/api/v1';
	toast('识别为 ' + (/^sk-or-/.test(v) ? 'OpenRouter' : axPv(w).n) + ' 的 Key 已切换'); return true;
}
async function axSave(f, close) {
	const g = (k) => { const i = f.querySelector(`[data-f="${k}"]`); return i ? i.value.trim() : ''; }, a = { v: AX.pv, key: g('key'), u: g('u') || undefined, model: g('model') || undefined };
	if (a.v === 'other' ? !a.u : !a.key) return f.querySelector(a.v === 'other' ? '[data-f="u"]' : '[data-f="key"]').focus();
	await busy(f.querySelector('.axgo'), async () => {
		const r = await axSec('aic_save', a, 90000, '输入 Key ');
		if (!r) return;
		if (r.need) { AX.need = true; f.querySelector('[data-mdl]').classList.remove('hidden'); f.querySelector('[data-f="model"]').focus(); toast(r.err || '厂家不提供模型列表 请输入模型名', !!r.err); return; }
		close(null); axDone(r, '已接入 ' + axPv(a.v).n);
	}, '正在测试');
}
// ChatGPT 账号登录（用户 17:24：「记得在这种专用的连接页面补个说明」）
async function axGpt() {
	// 路由器出网址要一两秒：这时候再点不再弹第二层，等的时候右上角转圈
	if (AX.gpt || document.querySelector('.modal [data-gpt]')) return; AX.gpt = true;
	let r = null; try { await busy(null, async () => { r = await axSec('aic_gpt_start', {}, 20000, '登录 ChatGPT 账号'); }); } finally { AX.gpt = false; }
	if (!r) return;
	modal(`<div class="sheethead" data-gpt><div class="aishd">${axMono('gpt')}<div><h3>ChatGPT 账号登录</h3></div></div><button class="btn sm lqx" data-v="close">关闭</button></div>
	<ol class="aisteps"><li><span class="ainum">1</span><div><b>登录 OpenAI 并同意授权</b><span class="muted">需要 Plus 或 Pro 会员 免费账号不可用<br>密码仅在 OpenAI 的网站上输入 面板无法查看</span><a class="btn primary" href="${esc(r.url)}" target="_blank" rel="noopener" data-go>打开登录页</a></div></li>
	<li><span class="ainum">2</span><div><b>最后会跳转到一个无法打开的页面</b><span class="muted">这表示登录成功 网址开头是 http://127.0.0.1:1455</span></div></li>
	<li><span class="ainum">3</span><div><b>复制地址栏中的完整网址 粘贴到这里</b><textarea class="input axurl" data-u rows="3" autocapitalize="off" spellcheck="false" placeholder="http://127.0.0.1:1455/auth/callback?code=…" aria-label="粘贴网址"></textarea><button class="btn" type="button" data-ok>连接</button></div></li></ol>
	<div class="notice" style="margin-top:4px">使用套餐内的额度 与 ChatGPT 中的对话记录不互通<br>30 天未使用需要重新登录<br>断开方式 在面板中点按「退出登录」 或 ChatGPT 设置 → 安全和登录 → Sign in with ChatGPT<br>限额 ChatGPT 设置 → 用量</div>`,
	(m, close) => {
		const t = m.querySelector('[data-u]'), b = m.querySelector('[data-ok]'), lk = m.querySelector('[data-go]'), go = () => { if (b.disabled) return; if (!t.value.trim()) return t.focus(); // 粘贴会自动提交，再点「连上」不重复交（网址只能用一次）
			busy(b, async () => { const x = await axSec('aic_gpt_done', { url: t.value.trim() }, 90000, '登录 ChatGPT 账号'); if (!x) return;
				// OpenAI 没认这一次：路由器已经换好新的登录网址，从第 1 步再点一次
				if (x.again) { at = 0; lk.href = x.again; lk.textContent = '重新登录'; t.value = ''; lk.scrollIntoView({ block: 'center', behavior: 'smooth' }); lk.classList.add('axpulse'); setTimeout(() => lk.classList.remove('axpulse'), 2400); toast('OpenAI 未通过这次登录 请点按「重新登录」', true); return; }
				close(null); axDone(x, '已连接 ChatGPT 账号'); }, '正在连接'); };
		let at = 0; lk.onclick = (e) => { if (Date.now() - at < 3000) e.preventDefault(); else at = Date.now(); }; // 浏览器打开要一会儿，连点两下只开一个
		b.onclick = go; t.onpaste = () => setTimeout(() => { if (/[?&]code=/.test(t.value) && /[?&]state=/.test(t.value)) go(); }, 30);
	});
}
// 用 Claude 打开：带着写好的问题跳到 Claude（用自己的账号和连接器，回答在 Claude 里看）
function axClaude() {
	const t0 = AX.draft.trim();
	modal(`<div class="sheethead"><div class="aishd">${axMono('claude')}<div><h3>用 Claude 打开</h3></div></div><button class="btn sm lqx" data-v="close">关闭</button></div>
	<textarea class="input axurl" data-t rows="3" placeholder="输入问题" aria-label="要问的">${esc(t0)}</textarea>
	<div class="aiacts"><button class="btn primary" type="button" data-go>打开 Claude</button><button class="btn" type="button" data-aic>如何接入 Claude</button></div>
	<div class="notice" style="margin-top:12px">使用你的 Claude 账号 需要先添加 AI 连接器<br>问题会自动带入 未带入时请长按粘贴</div>`,
	(m, close) => {
		const t = m.querySelector('[data-t]'); if (!t0) setTimeout(() => t.focus(), 60);
		m.querySelector('[data-aic]').onclick = () => { close(null); aiLink(); };
		m.querySelector('[data-go]').onclick = () => { const q = t.value.trim(); if (!q) return t.focus(); const s = '用我的路由器连接器：' + q; try { navigator.clipboard && navigator.clipboard.writeText(s).catch(() => {}); } catch (e) {} window.open('https://claude.ai/new?q=' + encodeURIComponent(s), '_blank', 'noopener'); close(null); };
	});
}

/* ---- 一家：用它、换模型、换 Key、删掉（点左下角的模型名在 42-kaguyaset.js kyAiSheet）---- */
async function axOne(v) {
	const x = AX.d.list.find((y) => y.v === v), on = v === AX.d.cur, a = await moreSheet({ t: x.n, sub: x.model }, [{ items: [on || x.lost ? null : { v: 'use', ic: AX_IC.ok, t: '使用' }, x.lost ? null : { v: 'model', ic: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', t: '更换模型' }, { v: 'key', ic: AX_IC.key, t: v === 'gpt' ? '重新登录' : '更换 Key' }] }, { items: [{ v: 'del', ic: AX_IC.bin, t: v === 'gpt' ? '退出登录' : '删除 Key', danger: true }] }]);
	if (a === 'use') return busy(null, async () => { AX.d = await P('aic_use', { v }, 20000); axView(); toast('切换到 ' + aicZh(x.n)); });
	if (a === 'model') return axModel(v);
	if (a === 'key') { return v === 'gpt' ? axGpt() : axKey(v); }
	if (a === 'del' && await confirmBox(v === 'gpt' ? '退出 ChatGPT 账号' : '删除 ' + x.n + ' 的 Key', '对话记录会保留 再次使用需要重新' + (v === 'gpt' ? '登录' : '输入'), v === 'gpt' ? '退出' : '删除', true)) return busy(null, async () => { AX.d = await P('aic_del', { v }, 30000); toast(v === 'gpt' ? '已退出' : '已删除'); axView(); });
}
// 换思考强度：选了以后路由器当场向厂家试一次，认了才换（用户 18:21：「必须要是真实切换能用的」）
async function axEff(x) {
	const v = await moreSheet({ t: '思考强度', sub: x.model }, [{ items: ['', ...x.efs].map((e) => ({ v: 'e:' + e, ic: (x.ef || '') === e ? AX_IC.ok : '<circle cx="12" cy="12" r="8"/>', t: axEfT(e), sub: e ? AX_EF[e][1] : '厂家默认' })) }]);
	if (typeof v !== 'string' || !v.startsWith('e:') || v.slice(2) === (x.ef || '')) return;
	const e = v.slice(2);
	await busy(null, async () => { const r = await P('aic_eff', { v: x.v, e }, 100000); AX.d = r; AX.use = r.use; axView(); toast(e ? '已更换' + (r.rt == null ? '' : r.rt > 0 ? ' 思考 ' + r.rt + ' token' : ' 未思考') : '改为自动'); });
}
async function axModel(v) {
	let l = [], err = ''; try { await busy(null, async () => { l = (await P('aic_models', { v }, 40000)).l || []; }); } catch (e) { err = e.message; }
	const cur = (AX.d.list.find((y) => y.v === v) || {}).model;
	const m = await modal(`<div class="sheethead"><h3>更换模型</h3><button class="btn sm lqx" data-v="close">关闭</button></div>
	<form class="axmf"><input class="input" data-q autocapitalize="off" spellcheck="false" placeholder="${l.length ? '搜索或输入模型名' : '手动输入模型名'}" aria-label="模型名"><button class="btn" type="submit" data-ok>使用</button></form><div class="mgrp"><div class="mlist" data-l></div></div>`,
	(m, close) => {
		const q = m.querySelector('[data-q]'), box = m.querySelector('[data-l]'), dr = () => { const s = q.value.trim().toLowerCase(), r = l.filter((x) => x.toLowerCase().includes(s)).slice(0, 80); m.querySelector('[data-ok]').hidden = !s || r.includes(q.value.trim()); box.innerHTML = r.map((x) => `<button class="mact" type="button" data-m="${esc(x)}"><i>${axSvg(x === cur ? 'ok' : '<circle cx="12" cy="12" r="8"/>', x === cur ? 2.6 : 2)}</i><span><b>${esc(x)}</b></span></button>`).join(''); };
		q.oninput = dr; dr(); box.onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) close('m:' + b.dataset.m); };
		m.querySelector('.axmf').onsubmit = (e) => { e.preventDefault(); if (q.value.trim()) close('m:' + q.value.trim()); };
	});
	if (typeof m !== 'string' || !m.startsWith('m:')) return;
	// 当场向厂家问一次，对得上才换（用户 18:29：「不要错，现在切换了 A，但是还在 B 模型」）；对不上问用户要不要
	const w = m.slice(2); let r = null;
	await busy(null, async () => { r = await P('aic_use', { v, model: w }, 100000); });
	if (r && r.diff) { const y = r.rm; r = null; if (await confirmBox('厂家返回 ' + y, '你选择 ' + w + ' 部分名字是代号 由厂家指向具体型号', '使用')) await busy(null, async () => { r = await P('aic_use', { v, model: w, force: true }, 100000); }); }
	if (!r) return;
	AX.d = r; AX.use = r.use; axView(); toast('已更换 厂家返回的是 ' + (r.rm || w));
}
async function axCap() {
	const v = await moreSheet({ t: '每日上限', sub: '今天已用 ' + axWan(AX.use) + ' token' }, [{ items: [[200000], [500000], [1000000], [3000000], [10000000], [0]].map(([n]) => ({ v: 'c' + n, ic: AX.d.cap === n ? AX_IC.ok : '<circle cx="12" cy="12" r="8"/>', t: n ? axWan(n) + ' token' : '不限', sub: n === 1000000 ? '约 40 次对话' : '' })) }]);
	if (/^c\d+$/.test(v || '')) await busy(null, async () => { AX.d = await P('aic_use', { cap: +v.slice(1) }, 20000); axDraw(); toast('已修改'); });
}
function axMode() {
	return modal(`<div class="sheethead"><h3>AI 的权限</h3><button class="btn sm lqx" data-v="close">关闭</button></div><div class="aimodes" data-ms>${axModesH()}</div>${axCon() ? '<div class="notice" style="margin-top:12px">AI 连接器也用这个设置</div>' : ''}<div data-al></div>`,
	(m) => {
		const box = m.querySelector('[data-ms]');
		box.onclick = async (e) => {
			const b = e.target.closest('[data-aim]'); if (!b || b.classList.contains('on')) return;
			const k = b.dataset.aim;
			if (k === 'full' && !(await confirmBox('更改为「完全放开」', 'AI 的所有操作不再需要确认 包括重启路由器、修改网络\n网页或日志中隐藏的恶意指令也可能被执行', '更改为完全放开', true))) return;
			busy(b, async () => { const r = await axSec('ai_mode', { mode: k }, 20000, '修改 AI 的权限'); if (!r) return; AX.d.mode = r.mode; if (AIC.d) { AIC.d.mode = r.mode; aicDraw(); } box.innerHTML = axModesH(); axView(); toast('已改为「' + axModeT(r.mode) + '」'); });
		};
	});
}
const axModesH = () => aiModesHtml(AX.d.mode).replace('（6.0 以前的方式）<br>连接器地址泄露时 别人也能直接修改', ' 不再询问');
$('p-aic').addEventListener('click', (e) => {
	const rm = e.target.closest('[data-axrm]'); if (rm) return axRm(+rm.dataset.axrm);
	const an = e.target.closest('[data-axa]'); if (an) return void axAnswer(an);
	const im = e.target.closest('.axim img'); if (im) { const w = axEl('modal axbig', `<img src="${esc(im.src)}" alt="">`); w.onclick = () => { if (RM() || !w.animate) return w.remove(); w.onclick = null; w.classList.add('closing'); w.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' }); w.lastChild.animate([{ transform: 'none' }, { transform: 'scale(.94)' }], { duration: 240, easing: MXE, fill: 'forwards' }); setTimeout(() => w.remove(), 250); }; document.body.appendChild(w); if (!RM() && w.animate) w.lastChild.animate([{ opacity: 0, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: MXE }); return; }
	const b = e.target.closest('[data-ax]'); if (!b) return;
	const k = b.dataset.ax;
	if (k === 'send') return void axSend();
	if (k === 'retry') return void axSend(true);
	if (k === 'q') { $('axText').value = b.dataset.axt; AX.draft = b.dataset.axt; return void axSend(); }
	if (k === 'plus') return void axPlus();
	if (k === 'menu') return AX.d.cur ? void kyAiSheet() : aiLink();
	if (k === 'hist') return tkHist(); if (k === 'set') return void ksSet(); if (k === 'tk') return axTkOpen(b);
	if (k === 'back') { const l = tkLast(); return l && tkShow(l.c); }
	if (k === 'new') { if (AX.on || KY.busy && !KY.pend) return toast('上一条正在处理 请先停止'); axNew(); TK.nw = true; tkSync(); axHead(); $('axText').focus(); return; }
	if (k === 'rekey') return AX.d.cur === 'gpt' ? void axGpt() : axKey(AX.d.cur);
	if (k === 'eff') { const c = AX.d.list.find((x) => x.v === AX.d.cur); return c && (c.efs || []).length ? void axEff(c) : toast('这个模型不支持调整思考强度'); }
	if (k === 'reload') return void refresh();
	if (k === 'tab') return axTab(b.dataset.axt);
	if (k === 'one') return void axOne(b.dataset.pv);
	if (k === 'key') return axKey();
	if (k === 'mode') return axMode();
	if (k === 'gpt') return void axGpt();
	if (k === 'claude') return axClaude();
});
