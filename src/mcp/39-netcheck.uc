
/* ---------------- 概览的网络检测共用一份（6.2 第 2 项，用户 12/03 12:2x） ----------------
 * 以前每台开着概览的手机各自测：出口 IP（7 个 curl）、网站（6 个）每分钟，流媒体（20 多个小程序）每 5 分钟，
 * 面板网页服务同时只能处理 6 个请求（init.d/claude-mcp 的 -n 6），两台手机一起开概览就占满，别的页面跟着卡。
 * 现在：面板发一个 netcheck，路由器马上回上次的结果和测了多久（age 秒）；过期的在后台测（只跑一份，90-rpc.uc 的 CMCP_CLI=bg），
 * 手机每 2.5 秒再问一次，测好了就换上新的。
 * - 多久重测：出口 IP、网站 60 秒，流媒体 300 秒（NC_TTL）
 * - 换节点、切模式、改规则 / 分流、重启插件…（nc_bump，见 90-rpc.uc 的 NC_BUMP_P / NC_BUMP_T 和 cmcp-autosw）：旧结果马上作废
 * - 「重新检测」（force）：正在测、而且是换节点以后开始测的那份就等它；不是就测完马上再测一遍（.again）
 * - 测太久算超时（NC_MAX）：锁放掉、结果带 err:'timeout'，面板写「检测超时」加「重试」
 * - 流媒体用的是 OpenClash 自带的检测脚本：没装（或不是正在用的插件，面板那边不显示卡片）就回 none
 * 「IP 检查」弹窗、设置里的单项检测、AI 连接器照旧直接调 P.myip / P.site_check / P.unlock */
const NC_DIR = getenv('CMCP_NC_DIR') || '/tmp/cmcp_nc';
const NC_TTL = { ip: 60, site: 60, unl: 300 };
const NC_MAX = { ip: 60, site: 60, unl: 120 };
const NC_UNL_LUA = OC_SH + '/openclash_streaming_unlock.lua';

function nc_gen() { return trim(readfile(NC_DIR + '/gen') ?? '') || '0'; }
// 路由走法变了（换节点、切模式、改规则…）：旧的检测结果都不算数了
function nc_bump() {
	try { mkdir(NC_DIR); let t = clock(true); writefile(NC_DIR + '/gen', sprintf('%d.%09d', t[0], t[1])); } catch (e) {}
}
// 做成功以后路由走法可能变了、概览的检测结果要作废的：面板接口和 AI 工具（多作废几次没关系，就是多测一次）
const NC_BUMP_P = { set_mode: 1, run_mode: 1, quick: 1, cfg_switch: 1, oc_set: 1, oc_sec: 1, oc_reset: 1, oc_button: 1, px_switch: 1, px_set: 1, px_ctl: 1,
	nk_use: 1, nk_rules_set: 1, nk_sub_update: 1, split_set: 1, split_restart: 1, sub_update: 1, subx_update: 1, provider_update: 1, file_save: 1, wg_set: 1, restore: 1 };
const NC_BUMP_T = { switch_proxy: 1, set_mode: 1, set_custom_rules: 1, restore_custom_rules: 1, restart_openclash: 1, service_control: 1, uci_set: 1, uci_revert: 1 };
function nc_json(f) { try { return json(readfile(f) ?? 'null'); } catch (e) { return null; } }
function nc_key(job, a) {
	if (job != 'unl') return '';
	let ks = [];
	for (let k in (type(a?.services) == 'array' ? a.services : [])) { k = trim('' + k); if (UNLOCK_LABELS[k] && index(ks, k) < 0) push(ks, k); }
	return join(',', sort(ks));
}
// 正在测的那份：{ id, t0, gen, key }；测太久的放掉，记一次超时（上次的结果留着）
function nc_lock(job) {
	let lk = NC_DIR + '/' + job + '.run', st = stat(lk);
	if (!st) return null;
	let L = nc_json(lk + '/info') ?? { id: '', t0: st.mtime, gen: '', key: '' };
	if (time() - (+L.t0 || st.mtime) <= NC_MAX[job]) return L;
	sh('rm -rf ' + shq(lk) + ' ' + shq(NC_DIR + '/' + job + '.again'));
	let c = nc_json(NC_DIR + '/' + job + '.json') ?? {};
	c.err = 'timeout'; c.tried = time(); c.gen = L.gen; c.key = L.key;
	writefile(NC_DIR + '/' + job + '.json', sprintf('%J', c));
	return null;
}
// 起后台测：mkdir 是原子的，几台手机同时来只有一个能起
function nc_start(job, gen, key) {
	let lk = NC_DIR + '/' + job + '.run';
	if (!mkdir(lk)) return false;
	let id = rand_str(10);
	writefile(lk + '/info', sprintf('%J', { id, t0: time(), gen, key }));
	bg(sprintf('unset REQUEST_METHOD CONTENT_LENGTH PATH_INFO QUERY_STRING; CMCP_CLI=bg CMCP_BG=nc_%s CMCP_NC_ID=%s CMCP_NC_DIR=%s sh %s',
		job, id, shq(NC_DIR), shq(getenv('SCRIPT_FILENAME') || '/www-claude-mcp/cgi-bin/mcp')));
	return true;
}

P.netcheck = function(a) {
	let jobs = filter(type(a?.jobs) == 'array' ? a.jobs : ['ip', 'site', 'unl'], (j) => NC_TTL[j] != null);
	mkdir(NC_DIR);
	let gen = nc_gen(), out = {};
	for (let j in jobs) {
		if (j == 'unl') {
			if (!stat(NC_UNL_LUA)) { out.unl = { none: true }; continue; }
			// 流媒体检测是「代理设置」权限（26-backup.uc FAM_GROUPS）：没这个权限的家人连缓存也不给
			if (NEED_DEV && DEV && !fam_allowed('unlock', a)) { out.unl = { deny: fam_deny_msg('unlock', a) }; continue; }
		}
		let key = nc_key(j, a);
		if (j == 'unl' && !length(key)) { out.unl = { err: '没有可检测的服务' }; continue; }
		let L = nc_lock(j), c = nc_json(NC_DIR + '/' + j + '.json'); // 先看锁（测太久的会记成超时），再读结果
		if (c && c.key != key) c = null; // 测的服务不一样（换了面板版本）：不拿来用
		// 上次测完（测出来、出错、超时都算）到现在没过 NC_TTL、期间也没换节点：不用再测。出错的也等到点（不然面板每问一次就重测一次）
		let fresh = c && c.gen == gen && time() - (+(c.tried ?? c.at) || 0) < NC_TTL[j];
		if (L) {
			// 正在测：换节点以前开始的、或者测的东西不一样，测完马上再测一遍
			if ((a?.force && L.gen != gen) || L.key != key) writefile(NC_DIR + '/' + j + '.again', key);
		} else if (a?.force || !fresh) L = nc_start(j, gen, key) ? { t0: time() } : nc_lock(j);
		out[j] = {
			res: c?.res ?? null,
			age: c?.at ? time() - +c.at : null,
			run: !!L,
			err: c?.err ?? null,
		};
	}
	return out;
};

// 后台那一半（90-rpc.uc 的 CMCP_CLI=bg，CMCP_BG=nc_ip / nc_site / nc_unl）
function nc_run(job) {
	let lk = NC_DIR + '/' + job + '.run', me = getenv('CMCP_NC_ID') ?? '';
	for (let round = 0; round < 2; round++) {
		let L = nc_json(lk + '/info');
		if (!L || L.id != me) return; // 锁已经被当成超时放掉、又有新的一份在测：别动人家的
		let res = null, err = null;
		try {
			if (job == 'ip') res = P.myip();
			else if (job == 'site') res = P.site_check({});
			else res = P.unlock({ services: split(L.key, ',') });
		} catch (e) { err = type(e) == 'object' ? e.message : '' + e; }
		L = nc_json(lk + '/info');
		if (!L || L.id != me) return; // 测太久被放掉了：结果不写（超时已经记了）
		let f = NC_DIR + '/' + job + '.json', old = nc_json(f);
		if (!old || (+old.t0 || 0) <= +L.t0) writefile(f + '.tmp', sprintf('%J', { at: err ? old?.at ?? null : time(), tried: time(), t0: L.t0, gen: L.gen, key: L.key, res: err ? old?.res ?? null : res, err })) && rename(f + '.tmp', f);
		// 测的时候又换了节点、或者有人点了「重新检测」：马上再测一遍（最多再一遍）
		let again = readfile(NC_DIR + '/' + job + '.again'), g = nc_gen();
		if (round == 0 && (again != null || g != L.gen)) {
			unlink(NC_DIR + '/' + job + '.again');
			writefile(lk + '/info', sprintf('%J', { id: me, t0: time(), gen: g, key: again != null && length(again) ? again : L.key }));
			continue;
		}
		break;
	}
	let L = nc_json(lk + '/info');
	if (L && L.id == me) sh('rm -rf ' + shq(lk));
}
