/* ---------- 12/06 接入 AI（用户 18:09「现在有一些用户不知道 ai 连接器在哪里怎么办」、21:5x 弹窗定 A 排法）----------
   AI 版、主账号才有（地址在「我的主页 → 敏感信息」，子账号看不到）。设计稿和可点演示：私有仓库 design/ai-connect-1206/
   - 顶上状态卡：已接入几个 AI、各自什么时候用过（路由器在 AI 握手时记下名字，31-ai-guard.uc ai_seen）、AI 的权限
   - 手机 / 电脑 / 编程分类选 AI → 抽屉里看步骤（要填的一行一项，点一下复制）→「去复制地址」到敏感信息（验证后）复制
   - 回来以后状态卡写「等豆包连上」，每 3 秒问一次，连上了打勾
   - 「试试这样问」点一下复制
   菜单名以各家现在的为准（12/06 查的）；超级小爱没核实过只填地址能不能用，先不放（用户 21:5x） */
const AIS = [
	{ k: 'claude', n: 'Claude', g: 'm', m: 'C', c: '#d9774b', tag: '网页中添加后 App 可使用', open: ['打开 claude.ai', 'https://claude.ai/settings/connectors'], steps: [{ t: '浏览器打开 claude.ai', s: 'App 中无法添加 在网页添加后 App 可使用' }, { t: '设置 → 连接器 → 添加自定义连接器', kv: [['名称', '路由器', 1], ['地址', '粘贴'], ['OAuth', '不填']] }, { t: '点按「添加」', s: '对话时点按「+」打开「路由器」' }] },
	{ k: 'gpt', n: 'ChatGPT', g: 'm', m: 'G', c: '#10a37f', tag: '网页中添加 取决于套餐', open: ['打开 chatgpt.com', 'https://chatgpt.com/plugins'], steps: [{ t: '浏览器打开 chatgpt.com 的插件页', s: '点按「+」→ 添加自定义 MCP 服务器' }, { t: '填写以下内容', kv: [['名称', '路由器', 1], ['连接', '粘贴地址'], ['身份验证', '无需身份验证']] }, { t: '勾选「我已了解」→ 创建为插件', s: '取决于你的套餐和工作区权限' }] },
	{ k: 'doubao', n: '豆包', g: 'pc', m: '豆', c: '#3b6cf6', tag: '电脑版', steps: [{ t: '左侧「技能 · 连接器 · 伙伴」', s: '右上角「新建」→「新建自定义连接器」' }, { t: '填写以下内容', kv: [['服务器名称', '路由器', 1], ['传输类型', 'HTTP', 1], ['服务器 URL', '粘贴地址'], ['Headers', '不填']] }, { t: '点按「保存」', s: '对话时把「路由器」打开' }] },
	{ k: 'qwen', n: '千问', g: 'pc', m: '千', c: '#6f4cf5', tag: '千问办公 电脑版', steps: [{ t: '左侧「连接器」→ 右上角「添加」', s: '选择「手动填写配置」' }, { t: '填写以下内容', kv: [['类型', 'Streamable HTTP', 1], ['地址', '粘贴'], ['请求头', '不填']] }, { t: '点按「保存」' }] },
	{ k: 'cherry', n: 'Cherry Studio', g: 'pc', m: 'Ch', c: '#e0457b', tag: '可接 DeepSeek Kimi 智谱', steps: [{ t: '设置 → MCP 服务器 → 添加' }, { t: '填写以下内容', kv: [['类型', '可流式传输的 HTTP', 1], ['URL', '粘贴地址']] }, { t: '保存', s: '对话时打开这个 MCP 服务器' }] },
	{ k: 'cc', n: 'Claude Code', g: 'dev', m: '>_', c: '#d9774b', tag: '终端', cmd: 'claude' },
	{ k: 'kimi', n: 'Kimi Code', g: 'dev', m: '>_', c: '#1f6feb', tag: '终端', cmd: 'kimi' },
	{ k: 'cursor', n: 'Cursor', g: 'dev', m: 'Cu', c: '#6e6e73', tag: 'Tools & MCP', json: 1, steps: [{ t: 'Cursor Settings → Tools & MCP', s: '点 Add Custom MCP' }, { t: '粘贴配置', s: '保存后打开开关' }] },
	{ k: 'trae', n: 'TRAE', g: 'dev', m: 'T', c: '#2f9e6b', tag: '设置 → MCP', json: 1, steps: [{ t: '设置 → MCP → 添加 → 手动添加' }, { t: '粘贴配置', s: '点按「确认」' }] },
	{ k: 'vsc', n: 'VS Code', g: 'dev', m: 'VS', c: '#0a84ff', tag: 'MCP: Add Server', steps: [{ t: '命令面板运行 MCP: Add Server', s: '选 HTTP' }, { t: '粘贴地址', kv: [['名称', 'router', 1]] }] },
];
const AIC_GRP = [['m', '手机'], ['pc', '电脑'], ['dev', '编程']];
const AIC_ASK = [['查看', ['路由器当前状态', '哪些设备在上网 哪台流量最多']], ['代理', ['切换到延迟最低的节点', '将代理切换到全局模式', 'bilibili 不走代理']], ['修改设置', ['每天 4:00 重启一次 OpenClash', '23:00 后禁止孩子的平板使用抖音', '将 Wi-Fi 名字改为 MyHome']]];
const AIC = { tab: 'm', want: null, wait: null, waitAt: 0, d: null, err: '', poll: 0 };
const aicByK = (k) => AIS.find((a) => a.k === k);
// 中文里接英文才空一格：「在 Claude 里」「在千问里」
const aicZh = (s) => String(s).replace(/([㐀-鿿」）])\s+(?=[㐀-鿿「（])/g, '$1');
// AI 握手时报的名字 → 认得出的写成大家熟悉的叫法，认不出的照原样写
function aicName(raw) {
	const s = String(raw || '');
	const R = [[/claude[-_ ]?code/i, 'cc'], [/claude|anthropic/i, 'claude'], [/openai|chatgpt/i, 'gpt'], [/cursor/i, 'cursor'], [/trae/i, 'trae'], [/visual studio code|vscode|vs code/i, 'vsc'], [/cherry/i, 'cherry'], [/kimi/i, 'kimi'], [/doubao|豆包/i, 'doubao'], [/qwen|千问|tongyi/i, 'qwen']];
	for (const [re, k] of R) if (re.test(s)) return aicByK(k);
	return { k: '', n: s.slice(0, 40) || '其他 AI', m: (s.trim()[0] || '?').toUpperCase(), c: '#8e8e93' };
}
function aicMerge(list) {
	const out = [];
	for (const x of list) { const a = aicName(x.n), key = a.k || 'n:' + x.n, e = out.find((y) => y.key === key); if (!e) out.push({ key, n: x.n, t: x.t }); else if (x.t > e.t) { e.t = x.t; e.n = x.n; } }
	return out.sort((a, b) => b.t - a.t);
}
const aicMono = (a, sm) => `<span class="aimono${sm ? ' s' : ''}" style="--c:${a.c}" aria-hidden="true">${esc(a.m)}</span>`;
const aicCmd = (k, url) => k + ' mcp add --transport http router ' + url;
const aicJson = (url) => JSON.stringify({ mcpServers: { router: { url } } }, null, 2);
const aicOk = () => store.get('rp_ai') === '1' && ME_ROLE.role !== 'sub';
function aicStatus() {
	const d = AIC.d, w = AIC.wait && aicByK(AIC.wait);
	if (!d) return `<section class="card aist" data-k="aist">${AIC.err ? `<div class="aierr"><span><b>读取连接记录失败</b><span class="muted">${esc(AIC.err)}</span></span><button class="btn sm" data-aic="retry">重试</button></div>` : `<div class="aihd"><span class="aiic sk"></span><div><b class="sk" style="width:130px;height:18px"></b></div></div>`}</section>`;
	// 12/08：同一个 AI 握手时会报好几个名字（Claude 报「Anthropic/ClaudeAI」「Anthropic/Toolbox」「Anthropic」），认得出是同一个的合成一行，时间取最近的
	const l = aicMerge(d.list || []), n = l.length, got = w && (d.list || []).find((x) => x.t >= AIC.waitAt - 5);
	const ok = n > 0 && !(w && !got);
	const ttl = w && !got ? aicZh('等 ' + w.n + ' 连上') : n ? `已接入 <span data-n="aicn">${n}</span> 个 AI` : '暂无已连接的 AI';
	const sub = w && !got ? '<span class="aiwt"><i></i>添加后自动更新</span>' : n ? esc(aicZh(aicName(l[0].n).n + ' ' + ago(l[0].t * 1000) + '用过')) : '';
	const modeT = { ro: '只读', ask: '危险操作要确认', full: '完全放开' }[d.mode] || '危险操作要确认';
	return `<section class="card aist" data-k="aist">
		<div class="aihd"><span class="aiic${ok ? ' ok' : ''}" data-k="aiic">${ok ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5.5 12.5l4.2 4.2 8.8-9.4"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7V3M15 7V3"/><path d="M6.5 7h11v4a5.5 5.5 0 0 1-11 0z"/><path d="M12 16.5V21"/></svg>'}</span>
			<div><b>${ttl}</b>${sub ? `<span class="muted">${sub}</span>` : ''}</div></div>
		${l.map((x) => { const a = aicName(x.n); return `<div class="kv aicrow" data-k="ac-${esc(x.key)}"><span>${aicMono(a, 1)}${esc(a.n)}</span><span class="muted">${esc(ago(x.t * 1000))}</span></div>`; }).join('')}
		<div class="kv aikey" data-k="aikey"><span>路由器的密钥</span><span class="muted">AI 无法读取</span></div>
		<button class="file" data-aic="perm" data-k="aiperm"><div><b>AI 的权限</b></div><span class="muted">${esc(modeT)} ›</span></button>
	</section>`;
}
function aicTiles() { return AIS.filter((a) => a.g === AIC.tab).map((a) => `<button class="card aitile" data-k="t-${a.k}" data-aic="ai" data-ai="${a.k}">${aicMono(a)}<b>${esc(a.n)}</b><span class="muted">${esc(a.tag)}</span></button>`).join(''); }
function aicDraw() {
	const box = $('aicBody');
	if (!box) return;
	if (!aicOk()) { box.innerHTML = `<section class="card empty">${store.get('rp_ai') !== '1' ? '路由器安装的是纯面板版 没有 AI 连接器' : '仅主账号可以接入 AI'}</section>`; return; }
	if (!box.querySelector('#aicSeg')) {
		box.innerHTML = `<div class="aitwo"><div class="ai-st" id="aicSt">${aicStatus()}</div>
			<div class="ai-pick"><div class="sectitle"><b>选择你使用的 AI</b></div>
				<div class="chips aiseg" id="aicSeg">${AIC_GRP.map(([g, t]) => `<button class="chip${AIC.tab === g ? ' on' : ''}" data-aic="tab" data-g="${g}">${t} ${AIS.filter((a) => a.g === g).length}</button>`).join('')}</div>
				<div class="aitiles" id="aicTiles">${aicTiles()}</div></div>
			<div class="ai-pr"><div class="sectitle"><b>提问示例</b></div>${AIC_ASK.map(([h, l]) => `<section class="card list aiask"><div class="aiaskh muted">${h}</div>${l.map((p) => `<button class="file" data-aic="copy" data-v="${esc(p)}"><div><b>${esc(p)}</b></div><svg class="aicp" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/></svg></button>`).join('')}</section>`).join('')}</div></div>`;
		return;
	}
	$('aicSt').innerHTML = aicStatus();
}
async function loadAic(quiet) {
	if (!aicOk()) { aicDraw(); return; }
	aicDraw();
	try { AIC.d = await P('ai_clients', {}, 15000); AIC.err = ''; }
	catch (e) { AIC.err = e instanceof OfflineError ? '路由器无响应' : e.message; } // 错误写在状态卡里（不再弹页面顶上的那条）
	aicDraw();
	aicPoll();
}
// 等 AI 连上：每 3 秒问一次，连上了打勾、提示；离开这一页或 10 分钟没连上就不问了
function aicPoll() {
	clearTimeout(AIC.poll);
	if (!AIC.wait || page !== 'aic') return;
	const got = AIC.d && (AIC.d.list || []).find((x) => x.t >= AIC.waitAt - 5);
	if (got) { const a = aicName(got.n); AIC.wait = null; toast(aicZh(a.n + ' 已连接')); const ic = document.querySelector('#aicSt .aiic'); if (ic) { ic.classList.remove('draw'); void ic.offsetWidth; ic.classList.add('draw'); } return; }
	if (Date.now() / 1000 - AIC.waitAt > 600) { AIC.wait = null; aicDraw(); return; }
	AIC.poll = setTimeout(async () => { if (page !== 'aic') return; try { AIC.d = await P('ai_clients', {}, 15000); AIC.err = ''; aicDraw(); } catch (e) {} aicPoll(); }, 3000);
}
function aicSteps(a) {
	if (a.cmd) return `<ol class="aisteps"><li><span class="ainum">1</span><div><b>终端里运行</b><code class="aicode">${esc(a.cmd)} mcp add --transport http router <em>地址</em></code></div></li></ol>`;
	return `<ol class="aisteps">${a.steps.map((s, i) => `<li><span class="ainum">${i + 1}</span><div><b>${esc(s.t)}</b>${s.s ? `<span class="muted">${esc(s.s)}</span>` : ''}${s.kv ? `<div class="aikv">${s.kv.map(([l, v, c]) => `<div><span class="muted">${esc(l)}</span>${c ? `<button class="aival" data-aiv="${esc(v)}">${esc(v)}<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="11" height="11" rx="2.5"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/></svg></button>` : `<b>${esc(v)}</b>`}</div>`).join('')}</div>` : ''}</div></li>`).join('')}</ol>`;
}
function aicSheet(k) {
	const a = aicByK(k), what = a.cmd ? '命令' : a.json ? '配置' : '地址';
	modal(`<div class="sheethead"><div class="aishd">${aicMono(a)}<div><h3>${esc(a.n)}</h3><span class="muted">${esc(a.tag)}</span></div></div><button class="btn sm lqx" data-v="close">关闭</button></div>
		${aicSteps(a)}
		<div class="aiacts"><button class="btn primary" data-go>复制${what}</button>${k === 'claude' ? '<button class="btn" type="button" data-cl>带入问题打开</button>' : ''}${a.open ? `<a class="btn" href="${esc(a.open[1])}" target="_blank" rel="noopener">${esc(a.open[0])}</a>` : ''}</div>`,
	(m, close) => {
		m.addEventListener('click', (e) => { const v = e.target.closest('[data-aiv]'); if (v) copyText(v.dataset.aiv); });
		m.querySelector('[data-go]').onclick = () => { close(null); aicToKey(k); };
		const cl = m.querySelector('[data-cl]'); if (cl) cl.onclick = () => { close(null); axClaude(); };
	});
}
// 去敏感信息复制：验证过的直接打开「AI 连接器地址」；没验证的去我的主页，验证完自动打开
function aicToKey(k) {
	AIC.want = k || null;
	if (sudoOn()) { ckeySheet(); return; }
	go('me');
	setTimeout(() => { const t = document.querySelector('#meBox [data-mp="kckey"]') || document.querySelector('#meBox [data-pwf], #meBox .mp-lock'); if (t) { t.scrollIntoView({ block: 'center', behavior: 'smooth' }); if (t.dataset.mp === 'kckey') t.click(); } }, 900);
}
window.addEventListener('cmcp-sudo', () => { if (AIC.want && page === 'me') setTimeout(() => { if (AIC.want && !document.querySelector('.modal')) ckeySheet(); }, 600); });
// 在「AI 连接器地址」里复制以后：从接入 AI 来的回到接入 AI，状态卡改成等它连上
function aicCopied(want) {
	if (!want) return;
	AIC.wait = want; AIC.waitAt = Math.floor(Date.now() / 1000);
	setTimeout(() => { document.querySelectorAll('.modal [data-v="close"]').forEach((b) => b.click()); if (page !== 'aic' || AX.tab !== 'link') aiLink(); else { aicDraw(); aicPoll(); } }, 700);
}
document.addEventListener('click', (e) => {
	const b = e.target.closest('#aicBody [data-aic]');
	if (!b) return;
	const t = b.dataset.aic;
	if (t === 'tab') { if (b.classList.contains('on')) return; AIC.tab = b.dataset.g; $$('#aicSeg .chip').forEach((x) => x.classList.toggle('on', x === b)); setTimeout(() => { const tl = $('aicTiles'); if (tl) tl.innerHTML = aicTiles(); }, 60); return; }
	if (t === 'ai') return aicSheet(b.dataset.ai);
	if (t === 'copy') return copyText(b.dataset.v);
	if (t === 'perm') return axMode(); // 6.4：跟面板里的 AI 对话是同一个设置，在这里就能改
	if (t === 'retry') { AIC.err = ''; aicDraw(); refresh(); }
});
// 第一次打开：AI 版的主账号弹一次居中小卡片（用户 21:5x：这一版更新以后所有人都弹一次，所以用新的键）
function aicIntro(n) {
	if (!aicOk() || store.get('rp_aic1') || !token) return;
	if (popBusy() || tourDue() || page === 'aic' || LK.on) { if ((n || 0) < 6) setTimeout(() => aicIntro((n || 0) + 1), 5000); return; }
	store.set('rp_aic1', '1');
	modal(`<div class="aiintro"><span class="aiic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 7V3M15 7V3"/><path d="M6.5 7h11v4a5.5 5.5 0 0 1-11 0z"/><path d="M12 16.5V21"/></svg></span><h3>AI 助手</h3>
		<p class="muted">在面板中与 AI 对话<br>可排查问题 修改设置<br>修改前先询问</p></div>
		<div class="btngrid" style="margin:14px 0 0"><button class="btn" data-v="close">以后再说</button><button class="btn primary" data-go>查看</button></div>`,
	(m, close) => { m.querySelector('[data-go]').onclick = () => { close(null); go('aic'); }; }, { compact: true });
}
let aicIntroT = 0;
function aicIntroSoon() { if (!aicIntroT && !store.get('rp_aic1')) aicIntroT = setTimeout(() => aicIntro(0), 2500); }
