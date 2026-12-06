/* 6.0 第 57、58、60 项：兼容情况上报（匿名，默认开，设置里能关）、尝鲜、修好了通知（实际干活的是 /usr/sbin/cmcp-compat） */
const CP_OFF = ETC + '/compat_off', CP_BW = ETC + '/beta_want', CP_RES = ETC + '/compat_res.json';
const AU_OFF = ETC + '/autoupd_off'; // 6.0 第 86 项：有这个文件 = 关掉「必须更新夜里自动装」
function compat_res() { let r = null; try { r = json(readfile(CP_RES) ?? 'null'); } catch (e) {} return type(r) == 'object' ? r : {}; }
// 尝鲜申请（第 95 项）：beta_want 里是申请时间、留言（邮箱一律用官网账号的，不在路由器上填）
function beta_app() { let a = null; try { a = json(readfile(CP_BW) ?? 'null'); } catch (e) {} return type(a) == 'object' ? a : (stat(CP_BW) ? { at: 0 } : null); }
// 尝鲜的状态：none 没申请；wait 等审核；ok 已通过；no 没通过；rev 被撤销（这两种要重新申请）；err 申请没交上（原因在 why）；sending 刚申请还没报上去
function beta_state() {
	let a = beta_app(), b = compat_res().beta ?? null;
	if (!a) return { want: false, st: 'none' };
	let st = b?.st ?? (b?.ok ? 'ok' : null);
	// 拒绝 / 撤销以后又申请了（申请时间比那次决定晚）：等这次报上去
	if ((st == 'no' || st == 'rev') && (+a.at || 0) * 1000 > (+b?.dec || 0)) st = 'sending';
	if (st == 'err' && (+a.at || 0) > (compat_res().at ?? 0)) st = 'sending';
	return { want: true, st: st ?? 'sending', ok: st == 'ok', ver: b?.ver ?? '', tag: b?.tag ?? '', why: st == 'err' ? (b?.why ?? '') : '', closed: st == 'err' && !!b?.closed, at: +a.at || 0, note: a.note ?? '', mail: b?.mail ?? '', hosted: !!stat(ETC + '/hub.conf') };
}
// 尝鲜申请开着没有（后台能关，用户 12/01 17:00）：面板打开「帮助改进、尝鲜」时问官网，记 5 分钟；问不到按上次的（没问过当开着，官网那边照样挡）
function beta_open(ask) {
	let f = '/tmp/cmcp_beta_open.json', c = cmcp_readj(f, {}), now = time();
	if (!ask || now - (+c.at || 0) < 300) return c.open !== false;
	let o = null;
	try { o = json(trim(sh(sprintf("curl -s -m 5 -A 'router-panel' %s", shq((getenv('CMCP_COMPAT_HUB') || CL.ann_hub()) + '/api/compat/beta'))).out ?? '')); } catch (e) {}
	let open = type(o) == 'object' && o.ok ? o.open !== false : c.open !== false;
	cmcp_writej(f, { at: now, open });
	return open;
}
P.compat_info = function(a) {
	// 等审核时打开面板看一眼：马上问一次官网（每天最多几次，官网也限次）
	if (a?.refresh && stat(CP_BW) && index(['wait', 'sending'], beta_state().st) >= 0) {
		let t = cmcp_readj('/tmp/cmcp_beta_ask.json', {}), now = time();
		if (now - (t.at ?? 0) > 600) { cmcp_writej('/tmp/cmcp_beta_ask.json', { at: now }); sh(sprintf('CMCP_COMPAT_D=%s %s/cmcp-compat send now >/dev/null 2>&1', shq(ETC), SBIN)); }
	}
	let r = compat_res();
	return { on: !stat(CP_OFF), beta: beta_state(), bopen: beta_open(!!a?.refresh), last: r.at ?? 0, hc: P.hot_checks() };
};
P.compat_set = function(a) {
	if (ROLE == 'sub') die('只有主账号能改');
	if (a?.on === false) writefile(CP_OFF, '1'); else sh('rm -f ' + CP_OFF);
	return P.compat_info();
};
// 申请 / 撤回申请 / 退出尝鲜：马上跟官网说一声（等它报完，最多 25 秒，好告诉你交上了没有）
P.beta_set = function(a) {
	if (ROLE == 'sub') die('只有主账号能改');
	if (a?.want === true) {
		let note = substr(trim(replace('' + (a.note ?? ''), /[[:cntrl:]]/g, ' ')), 0, 200);
		writefile(CP_BW, sprintf('%J', { at: time(), note }));
	} else sh('rm -f ' + shq(CP_BW));
	sh(sprintf('CMCP_COMPAT_D=%s %s/cmcp-compat send now >/dev/null 2>&1', shq(ETC), SBIN));
	return P.compat_info();
};
// 申请框打开时：问官网申请用哪个邮箱（官网账号的，打码）；自建版没关联账号时带回关联码，面板拿它去官网登录
P.beta_who = function() {
	if (ROLE == 'sub') die('只有主账号能申请');
	let r = null; try { r = json(trim(sh(sprintf('CMCP_COMPAT_D=%s %s/cmcp-compat who 2>/dev/null', shq(ETC), SBIN)).out ?? '')); } catch (e) {}
	if (type(r) != 'object') die('连不上官网，稍后再试');
	if (r.error) die('' + r.error);
	return r;
};
// 一键更新：有挑中的尝鲜版就告诉面板；在用尝鲜版的能退回正式版
const UPD_CHECK0 = P.update_check;
P.update_check = function(a) {
	let r = UPD_CHECK0(a), b = compat_res().beta ?? null;
	if (!stat(CP_BW)) b = null; // 退出了尝鲜
	if (b?.ok && re_all('' + (b.tag ?? ''), /^v\d+\.\d+\.\d+$/) && ver_newer(b.ver, r.cur ?? '0') && ver_newer(b.ver, r.latest ?? '0')) r.beta = { ver: b.ver, tag: b.tag };
	if (length(r.cur ?? '') && ver_newer(r.cur, r.latest ?? '0')) r.ahead = true; // 现在用的比正式版新（尝鲜版）
	r.auto = !stat(AU_OFF); // 6.0 第 86 项：必须更新夜里自动装（默认开）
	r.seen = '' + (nt_seen().upd ?? ''); // 6.0 第 85 项：哪个新版本已经弹过（记在路由器上，换手机也不再弹）
	// 必须更新装失败过（用户 12/03）：面板在 7 天宽限里能「先用着」，过了只能「再试一次」或「反馈问题」
	if (r.force) { let uf = upd_fail(); if (uf && uf.v == r.latest) r.ufail = { n: uf.n, why: uf.why, left: uf.left, exp: uf.exp }; }
	return r;
};
// 6.0 第 86 项：必须更新（安全修复）每天夜里自动装，默认开；关掉以后只能自己点「一键更新」。只有主账号能改
P.autoupd_set = function(a) {
	if (ROLE == 'sub') die('只有主账号能改');
	if (a?.on === false) writefile(AU_OFF, '1'); else sh('rm -f ' + shq(AU_OFF) + ' ' + shq(ETC + '/autoupd_fail'));
	return { auto: !stat(AU_OFF) };
};
const UPD_START0 = P.update_start;
P.update_start = function(a) {
	if (a?.channel != 'beta' && a?.channel != 'stable' && a?.channel != 'repair') return UPD_START0(a);
	if (a?.confirm != 'UPDATE') die('需要确认');
	if (ROLE == 'sub' && index(PERMS, 'sys') < 0) die('主账号没有给你开「系统操作」权限');
	let arg = a.channel == 'repair' ? 'repair' : 'stable'; // 12/06 修复面板：换回跟现在同一个版本的原版（cmcp-update start repair）
	if (a.channel == 'beta') {
		let b = stat(CP_BW) ? compat_res().beta ?? null : null;
		if (!b?.ok || !re_all('' + (b.tag ?? ''), /^v\d+\.\d+\.\d+$/)) die('这台路由器还没被选为尝鲜用户，或者现在没有尝鲜版');
		arg = 'beta ' + b.tag;
	}
	if (!stat('/usr/sbin/cmcp-update')) die('没能开始更新：路由器上没有 cmcp-update');
	let out = trim(sh('/usr/sbin/cmcp-update start ' + arg + ' 2>/dev/null').out ?? ''), r = null;
	try { r = json(out ? split(out, '\n')[-1] : ''); } catch (e) {}
	if (type(r) != 'object') die('没能开始更新：后台更新程序没有正常回应，稍后再试');
	if (r.busy) die('已经在更新了，等一会儿');
	return { started: true };
};

/* ---------- #109 尝鲜「调查问卷」（用户 11/29 弹窗、11/30 00:4x–00:56 定）----------
 * 发补丁时带 1–3 个要点（hot.json 的 checks：{ p: 面板页面名, t: 要点 }），装好后 cmcp-hot 把 hot.json 拷成 hot_checks.json。
 * 只给尝鲜通过的看；面板在用过要点里说的那一页、离开时弹（装好 2 天都没去过就在打开面板时弹），跟公告一样排队；
 * 点「正常 / 不正常」报给官网（cmcp-compat hotchk），有「不正常」官网暂停分批推送；「以后再说」不再自己弹，「帮助改进、尝鲜」里还能点 */
const HC_F = ETC + '/hot_checks.json', HC_ANS = ETC + '/hot_checks_ans.json';
function hc_cur() {
	let h = cmcp_readj(HC_F, null);
	if (type(h) != 'object' || type(h.checks) != 'array') return null;
	let o = {};
	for (let l in split(readfile(ETC + '/version') ?? '', '\n')) { let m = re_all(l, /^([A-Z]+)=(.*)$/); if (m) o[m[1]] = m[2]; }
	if ('' + h.base != (o.VER ?? '') || +h.n != (+(o.HOT ?? 0) || 0) || !(+h.n > 0)) return null; // 换了版本、退回了：不问
	let ck = [];
	for (let x in h.checks) if (type(x) == 'object' && re_all(x.p ?? '', /^[a-z0-9_:-]+$/) && length(x.p) <= 30 && type(x.t) == 'string' && length(x.t) && length(x.t) <= 120) push(ck, { p: x.p, t: x.t });
	if (!length(ck)) return null;
	return { base: '' + h.base, n: +h.n, at: stat(HC_F)?.mtime ?? 0, checks: slice(ck, 0, 3) };
}
P.hot_checks = function(a) {
	if (beta_state().st != 'ok') return { none: true };
	let h = hc_cur();
	if (!h) return { none: true };
	let k = h.base + '-' + h.n, s = cmcp_readj(HC_ANS, {});
	if (type(s) != 'object') s = {};
	return { ...h, done: s.key == k, later: s.later == k, res: s.key == k ? s.res : null };
};
P.hot_check_answer = function(a) {
	if (ROLE == 'sub') die('只有主账号能回答');
	if (beta_state().st != 'ok') die('只有尝鲜通过的路由器能回答');
	let h = hc_cur();
	if (!h || +a?.n != h.n) die('补丁已经换了，不用再回答这个');
	let k = h.base + '-' + h.n;
	if (a?.later === true) { cmcp_writej(HC_ANS, { later: k }); return { ok: true, later: true }; }
	let res = a?.res;
	// 每条：true 正常、false 不正常、null 没用到（那一页这台用不了、还没去过）；至少答一条
	if (type(res) != 'array' || length(res) != length(h.checks) || length(filter(res, (x) => x !== true && x !== false && x !== null)) > 0) die('回答的格式不对');
	if (!length(filter(res, (x) => x !== null))) die('至少选一条「正常」或「不正常」');
	let note = substr(replace(trim('' + (a?.note ?? '')), /[[:cntrl:]]+/g, ' '), 0, 200);
	cmcp_writej(HC_ANS, { key: k, res, note, at: time() });
	bg(sprintf('CMCP_COMPAT_D=%s %s/cmcp-compat hotchk', shq(ETC), SBIN));
	return { ok: true, bad: length(filter(res, (x) => x === false)) };
};

/* ---------- #96 开发者给这台推版本（用户 11/27 同意加；11/30 00:4x 弹窗：只推托管版；03:17 弹窗：只能推比现在新的或尝鲜版退回正式版、7 天没确认作废、能附一句说明）----------
 * 后台「路由器」里选一台托管版，推正式版或尝鲜版；路由器在面板查更新时问官网（凭路由器钥匙），有就在面板里弹小卡片「开发者给这台推了 vX」，
 * 主人点「装」才装（cmcp-update 照样验签、不装比现在旧的，退回正式版只能从「在用尝鲜版」退回最新正式版），点「不装」告诉官网。子账号看不到 */
const VP_C = '/tmp/cmcp_vpush.json', VP_GO = ETC + '/vpush_go.json', UPD_ST = getenv('CMCP_ST') || '/tmp/cmcp_update.json';
function vp_ok(p, cur) {
	if (type(p) != 'object' || !re_all('' + (p.id ?? ''), /^[a-z2-9]{8}$/) || !re_all('' + (p.tag ?? ''), /^v[0-9]+\.[0-9]+\.[0-9]+$/) || 'v' + p.ver != p.tag) return null;
	if (p.ch != 'stable' && p.ch != 'beta') return null;
	if (!(+p.exp > 0) || +p.exp < time() * 1000) return null;
	let up = !length(cur ?? '') || ver_newer(p.ver, cur);
	// 比现在旧：只有推的是正式版、现在用的比它新（尝鲜版）才算「退回正式版」
	if (!up && !(p.ch == 'stable' && ver_newer(cur, p.ver))) return null;
	return { id: p.id, ch: p.ch, ver: p.ver, tag: p.tag, note: substr(replace('' + (p.note ?? ''), /[[:cntrl:]]+/g, ' '), 0, 60), exp: +p.exp, up };
}
// 问官网（缓存 10 分钟；点「检查更新」、点装 / 不装时现问）。act：ok / no
function vp_ask(cur, act, id, why) {
	let c = hub_conf(true);
	if (!c) return null;
	let b = { v: cur ?? '' };
	if (act) { b.act = act; b.id = id; }
	if (why) b.why = substr(replace('' + why, /[[:cntrl:]]+/g, ' '), 0, 160);
	let r = null;
	// 连不上官网：记一笔「没有」，10 分钟内不再问（面板查更新不多等）
	try { r = hub_call('/api/dev/vpush', b, 8); } catch (e) { if (act) die(type(e) == 'object' ? e.message : '' + e); cmcp_writej(VP_C, { at: time(), v: cur ?? '', push: null }); return null; }
	let p = vp_ok(r?.push, cur);
	cmcp_writej(VP_C, { at: time(), v: cur ?? '', push: p });
	return p;
}
// 主人点了「装」以后跟一下（全面检查第 9 节，用户 11/30 11:19 弹窗选）：装没成（下载不下来、验签没过、自检没过退回）就告诉官网原因，
// 后台显示「装失败：原因」；装上了（版本到了）官网自己记「已装好」。面板看进度（update_status）和查更新时都会跟
function vp_follow(cur) {
	let g = cmcp_readj(VP_GO, null);
	if (type(g) != 'object') return;
	if ('' + g.ver == (cur ?? '') || time() - (+g.at || 0) > 86400) { unlink(VP_GO); return; }
	let s = cmcp_readj(UPD_ST, null);
	if (type(s) != 'object' || +s.t < (+g.at || 0) - 5) return;
	if (s.state == 'failed' || s.state == 'rolledback') {
		unlink(VP_GO);
		try { vp_ask(cur, 'fail', g.id, (s.state == 'rolledback' ? '装上以后自检没过，已退回原来的版本' : s.msg) ?? '没装成'); } catch (e) {}
	}
}
const UPD_ST0 = P.update_status;
P.update_status = function(a) {
	let s = UPD_ST0(a);
	if (ROLE != 'sub' && stat(VP_GO)) vp_follow(s.cur);
	return s;
};
const UPD_CHECK1 = P.update_check;
P.update_check = function(a) {
	let r = UPD_CHECK1(a);
	if (ROLE == 'sub' || !hub_conf(true)) return r;
	if (stat(VP_GO)) vp_follow(r.cur);
	let c = cmcp_readj(VP_C, null), p = null;
	// 官网刚才连不上（stale）：不再等一次，用上次问到的
	if ((r.stale || (!a?.force && time() - (+c?.at || 0) < 600)) && type(c) == 'object' && c.v == (r.cur ?? '')) p = vp_ok(c.push, r.cur);
	// 12/02：问过但超过 10 分钟了：先用上次问到的，后台再问（swr_bg）
	else if (!a?.force && type(c) == 'object' && c.v == (r.cur ?? '') && time() - (+c.at || 0) < 86400) { p = vp_ok(c.push, r.cur); swr_bg('upd'); }
	// 12/05（用户定「单独推送后台问」）：没问过或超过一天也不当场问（一次要 1–3 秒），后台去问；自己点「检查更新」（force）照旧当场问
	else if (!r.stale && a?.force) p = vp_ask(r.cur);
	else if (!r.stale) swr_bg('upd');
	if (p) r.vpush = p;
	return r;
};
P.vpush_answer = function(a) {
	if (ROLE == 'sub') die('只有主账号能装');
	if (!hub_conf(true)) die('这台路由器没有用托管服务');
	let cur = ver_info().cur, id = '' + (a?.id ?? '');
	if (!re_all(id, /^[a-z2-9]{8}$/)) die('推送编号不对');
	if (a?.ok !== true) { vp_ask(cur, 'no', id); return { ok: true }; }
	let p = vp_ask(cur, 'ok', id);
	if (!p || p.id != id) die('这次推送已经撤回或过期了');
	let ub = getenv('CMCP_UPDATE_BIN') || '/usr/sbin/cmcp-update'; // 测试换成假的
	if (!stat(ub)) die('没能开始更新：路由器上没有 cmcp-update');
	// 比现在新：装指定的这个版本（跟装尝鲜版一样，从官网 /dl/t/版本/ 下载，照样验签、不装旧的）；退回正式版：装最新正式版
	let arg = p.up ? 'beta ' + p.tag : 'stable';
	let out = trim(sh(shq(ub) + ' start ' + arg + ' 2>/dev/null').out ?? ''), r = null;
	try { r = json(out ? split(out, '\n')[-1] : ''); } catch (e) {}
	if (type(r) != 'object') die('没能开始更新：后台更新程序没有正常回应，稍后再试');
	if (r.busy) die('已经在更新了，等一会儿');
	sh('rm -f ' + VP_C);
	cmcp_writej(VP_GO, { id: p.id, ver: p.ver, at: time() });
	return { started: true };
};
