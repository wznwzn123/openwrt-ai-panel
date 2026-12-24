
/* ---------------- 6.0 第 19 项：软件中心（搜索、安装、更新） ----------------
 * 自动识别路由器上的软件源和应用商店（用户 11/26：所有软件包和应用商店都要适配）：
 *   opkg：/etc/opkg.conf 和 /etc/opkg/*.conf 里所有 src 行（distfeeds = 固件自带，其他 = 第三方，比如 customfeeds）；
 *   apk：/etc/apk/repositories 和 /etc/apk/repositories.d/*.list；
 *   iStore（luci-app-store 的 is-opkg）：它自己的软件源在 /tmp/is-root/etc/opkg、列表在 /tmp/is-root/tmp/opkg-lists，装和更新用 is-opkg。
 * 每个包标出来自哪里（第三方的、iStore 的在面板里标出来，装之前确认框里也写）。卸载在「应用管理」（第 83 项）。
 * 装之前算空间：要装的包和还没装的依赖加起来，闪存不够就不装。
 * 更新软件源、安装、更新都在后台跑（要几十秒），面板每 2 秒问一次进度；同一时间只跑一个。
 * 系统组件（APP_CORE）不在这里更新：一个个升级系统组件可能把路由器弄坏，要升级固件。
 * 测试用环境变量：CMCP_APPS_ROOT / CMCP_APPS_PM（同应用管理）、CMCP_STORE_DIR（状态目录）、CMCP_STORE_RUN（命令只记下来）、
 *   CMCP_STORE_FREE（剩余空间 KB）、CMCP_STORE_APKLIST（apk list 的输出）、CMCP_STORE_ISTORE（1 = 当成装了 iStore）、
 *   CMCP_STORE_APKQUERY（apk query 的输出）、CMCP_STORE_UNAME（uname -r）
 * #136⑨（12/24）：带驱动的包（kmod）只能用给这个固件编译的，内核对不上的拦住不装，见下面「内核对不对得上」 */
const ST_DIR = getenv('CMCP_STORE_DIR') || '/tmp/cmcp_store', IS_ROOT = APP_ROOT + '/tmp/is-root';
function st_src_lines(f, kind, out) {
	for (let l in split(readfile(f) ?? '', '\n')) { let m = match(l, /^src(\/gz)?[ \t]+([^ \t]+)[ \t]+([^ \t]+)/); if (m) push(out, { name: m[2], url: m[3], kind }); }
}
function st_conf_files(dir) { return sort(filter(require('fs').lsdir(dir) ?? [], (x) => match(x, /\.conf$/))); }
function st_istore() {
	let e = getenv('CMCP_STORE_ISTORE');
	if (e != null) return e == '1';
	return length(trim(sh('command -v is-opkg').out)) > 0;
}
function st_feeds(pm) {
	let f = [];
	if (pm == 'opkg') {
		st_src_lines(APP_ROOT + '/etc/opkg.conf', 'custom', f);
		let D = APP_ROOT + '/etc/opkg';
		if (stat(D + '/distfeeds.conf')) st_src_lines(D + '/distfeeds.conf', 'dist', f);
		for (let c in st_conf_files(D)) if (c != 'distfeeds.conf') st_src_lines(D + '/' + c, 'custom', f);
		if (st_istore()) for (let c in st_conf_files(IS_ROOT + '/etc/opkg')) {
			let g = []; st_src_lines(IS_ROOT + '/etc/opkg/' + c, 'istore', g);
			// iStore 把系统的软件源也拷了一份过去，那些不算 iStore 的
			for (let x in g) { let dup = false; for (let y in f) if (y.url == x.url) dup = true; if (!dup) push(f, x); }
		}
	} else {
		let add = (file, kind) => { for (let l in split(readfile(file) ?? '', '\n')) { l = trim(l); if (length(l) && substr(l, 0, 1) != '#') push(f, { name: replace(replace(l, /\/packages\.adb$/, ''), /^.*\/([^\/]+)$/, '$1'), url: l, kind }); } };
		add(APP_ROOT + '/etc/apk/repositories', 'custom');
		for (let c in sort(filter(require('fs').lsdir(APP_ROOT + '/etc/apk/repositories.d') ?? [], (x) => match(x, /\.list$/)))) add(APP_ROOT + '/etc/apk/repositories.d/' + c, c == 'distfeeds.list' ? 'dist' : 'custom');
	}
	return f;
}
function st_read_list(file) {
	let h = readfile(file, 2) ?? '';
	if (length(h) == 2 && ord(h, 0) == 0x1f && ord(h, 1) == 0x8b) return sh('gzip -dc ' + shq(file) + ' 2>/dev/null || zcat ' + shq(file)).out ?? '';
	return readfile(file) ?? '';
}
function st_lists_dir() {
	let m = match(readfile(APP_ROOT + '/etc/opkg.conf') ?? '', /lists_dir[ \t]+[^ \t]+[ \t]+([^ \t\n]+)/);
	return m ? m[1] : '/var/opkg-lists';
}
/* ---- #136⑨ 内核对不对得上（12/24，用户 12/23 23:14 定：对不上的拦住不装，不带驱动的照常装） ----
 * 真的 opkg、apk 试出来的（内部仓库 docs/1223-软件源内核方案.md）：软件源里的内核比路由器新时，opkg 不拦、报成功，
 * 把内核记录改成新的，驱动装进新内核号的目录用不了，以后换回对的软件源也装不了驱动；apk 会把已经装着的驱动全换掉，重启后都没了。
 * 换了别家软件源、自己编译的固件用官方软件源、快照版固件过一阵再装，都会碰到。
 * 路由器的内核看包记录（opkg 和 apk 就是拿它比的），先看固件自带的那份（/rom）；两份不一样 = 已经被改坏过（moved） */
function st_knum(v) { return v == null ? null : replace(v, /[-~].*$/, ''); } // 6.12.108~1-r1、5.15.150-1-abc → 6.12.108、5.15.150
// 驱动自己的版本号：内核号后面可能还跟着驱动的号（kmod-oaf 6.12.108.6.1.2-r1），只取前三段
function st_k3(v) { let m = match(v ?? '', /^[0-9]+\.[0-9]+\.[0-9]+/); return m ? m[0] : st_knum(v); }
function st_krec(f, line, key) {
	let s = '\n' + (readfile(f) ?? ''), i = index(s, '\n' + line + '\n');
	if (i < 0) return null;
	s = substr(s, i + 1, 2000);
	let e = index(s, '\n\n'); if (e > 0) s = substr(s, 0, e);
	return app_kv(s, ':')[key] || null;
}
function st_kernel(pm) {
	let get = (r) => pm == 'apk' ? st_krec(APP_ROOT + r + '/lib/apk/db/installed', 'P:kernel', 'V') : st_krec(APP_ROOT + r + '/usr/lib/opkg/status', 'Package: kernel', 'Version');
	let cur = get(''), rom = get('/rom'), ver = rom ?? cur, un = getenv('CMCP_STORE_UNAME') ?? trim(readfile('/proc/sys/kernel/osrelease') ?? '');
	if (!ver) return null; // 没有内核记录（少见）：不判断，交给 opkg / apk
	// 固件自带的跟现在的不是一个号，而正在跑的是现在这个：内核是另外升过的，以现在的为准
	if (cur && st_knum(cur) != st_knum(ver) && st_knum(cur) == st_knum(un)) ver = cur;
	// 固件里没有自带的记录（ext4 的 x86 固件）：记录跟正在跑的不是一个号，也是改坏了，只是没有东西可以拿来修（#30）。
	// 正在跑的带后缀（6.1.66-flippy）是另外换的内核，驱动都在它自己里面，不算
	if (!rom && re_all(un, /^[0-9]+\.[0-9]+\.[0-9]+$/) && match(ver, /^[0-9]+\.[0-9]+/) && un != st_knum(ver) && un != st_knum(ver) + '.0') return { ver: un, num: un, rec: st_knum(ver), moved: true, norom: true };
	return { ver, num: st_knum(ver), rec: st_knum(cur), moved: !!cur && cur != ver };
}
// apk：每个包的依赖和别名（apk query，3.0 起有；没有这个命令就只按版本号看驱动）
function st_apk_deps(idx, need) {
	let q = getenv('CMCP_STORE_APKQUERY'), o = q ? readfile(q) ?? '' : sh("apk query --available --fields name,version,depends,provides '*' 2>/dev/null").out ?? '', got = false;
	for (let b in split(o, /\n\n+/)) {
		let k = app_kv(b, ':'), n = k.Name;
		if (!n) continue;
		got = true;
		let m = match(k.Depends ?? '', /(^| )kernel=([^ ]+)/);
		if (m) { need[n] ??= []; push(need[n], { v: m[2], feed: null, kind: 'dist' }); }
		if (idx[n] && idx[n].ver == k.Version) { idx[n].deps = app_dep_names(k.Depends); idx[n].prv = k.Provides; }
	}
	if (!got) for (let n in keys(idx)) if (match(n, /^kmod-/)) need[n] = [{ v: st_k3(idx[n].ver), num: 1, feed: null, kind: 'dist' }];
}
// 别名（Provides）→ 哪些包提供它。有的软件源每个包都写（Kwrt 一万多个），只在有对不上的驱动时才整理
function st_prov(I) {
	if (I.prov) return I.prov;
	let P0 = {};
	for (let n in keys(I.idx)) if (I.idx[n].prv) for (let d in app_dep_names(I.idx[n].prv)) if (d != n) { P0[d] ??= []; push(P0[d], n); }
	return I.prov = P0;
}
function st_kok(K, e) { return !K.moved && (e.num ? e.v == K.num : e.v == K.ver); }
// 标出装不了的：I.no[包名] = 要的是哪个内核。从对不上的驱动往回找，谁（还没装、或者要更新）用到它就标上
function st_mark(I, inst) {
	let K = I.K, bad = 0, good = 0, cnt = {}, src = null, kind = {}, Q = [], rev = {};
	I.no = {};
	if (!K) return I;
	for (let n in keys(I.need)) {
		let ok = false, x = I.need[n];
		for (let e in x) if (st_kok(K, e)) ok = true;
		if (ok) { good++; continue; }
		bad++;
		let v = x[0].v; cnt[v] = (cnt[v] ?? 0) + 1; if (!src || cnt[v] > cnt[src]) src = v;
		kind[x[0].kind] = (kind[x[0].kind] ?? 0) + 1;
		if (inst[n] == null) { I.no[n] = v; push(Q, n); }
	}
	I.kern = { bad, good, src, dist: (kind.dist ?? 0) >= (kind.custom ?? 0) + (kind.istore ?? 0) };
	if (!length(Q)) return I;
	st_prov(I);
	for (let n in keys(I.idx)) {
		if (I.idx[n].alt) continue;
		for (let d in I.idx[n].deps) {
			if (inst[d] != null || APP_PROV[d]) continue;
			let t = I.idx[d] ? d : length(I.prov[d] ?? []) == 1 ? I.prov[d][0] : null; // 好几个包都提供的别名：不替它判断
			if (t) { rev[t] ??= []; push(rev[t], n); }
		}
	}
	while (length(Q)) {
		let p = shift(Q);
		for (let n in (rev[p] ?? [])) { if (I.no[n]) continue; I.no[n] = I.no[p]; if (inst[n] == null) push(Q, n); }
	}
	return I;
}
// 为什么装不了（null = 能装）
function st_no(I, n) {
	let v = I.no[n], K = I.K;
	if (!v) return null;
	return '「' + app_title(n) + '」无法安装 ' + (K.moved ? '内核记录不匹配 '+(K.norom ? '升级或重刷固件后恢复' : '请在软件中心修复') : st_knum(v) != K.num ? '需要内核 ' + st_knum(v) + ' 路由器是 ' + K.num : '驱动不适用于这个固件');
}
// opkg：要不要先模拟一遍。驱动在几个软件源里有对得上的也有对不上的（opkg 挑版本高的，不一定是对的那个），或者看不出会装哪个，才要
// （模拟会先下载一遍，小内存的路由器平时不做）；返回 null = 不用，否则是对不上的那个软件源的名字（不知道是空）
function st_unsure(I, inst, n) {
	let K = I.K, mis = false;
	if (!K) return null;
	for (let k in keys(I.need)) { for (let e in I.need[k]) if (!st_kok(K, e)) mis = true; if (mis) break; }
	if (!mis) return null;
	let seen = {}, todo = [n];
	st_prov(I);
	while (length(todo)) {
		let p = shift(todo);
		if (seen[p] || p != n && (inst[p] != null || APP_PROV[p])) continue;
		seen[p] = 1;
		let x = I.idx[p];
		for (let e in (I.need[p] ?? [])) if (!st_kok(K, e)) return e.kind == 'dist' ? '' : e.feed ?? '';
		if (!x) { let v = I.prov[p] ?? []; if (length(v) == 1) push(todo, v[0]); else for (let y in v) if (I.need[y]) return ''; continue; }
		if (x.alt) return '';
		for (let d in x.deps) push(todo, d);
	}
	return null;
}
// 装 / 更新的命令。apk 每次都先模拟（不下载，很快）：会动内核就停下，什么都不改
const ST_KRE = '(Installing|Upgrading|Downgrading|Replacing|Reinstalling|Purging) kernel (on |[(])';
function st_cmd(pm, kind, up, n, sim) {
	let q = shq(n), go, dry;
	if (pm == 'apk') { let o = up ? '--upgrade ' : ''; go = 'apk add ' + o + q; dry = 'apk add --simulate ' + o + q; }
	else { let v = (up ? 'upgrade ' : 'install ') + q; go = (kind == 'istore' ? 'is-opkg ' : 'opkg ') + v; dry = (kind == 'istore' ? 'is-opkg opkg' : 'opkg') + ' --noaction ' + v; }
	if (pm != 'apk' && !sim) return go;
	return 'o=$(' + dry + ' 2>&1); if echo "$o" | grep -Eq ' + shq(ST_KRE) + '; then echo "$o"; exit 1; fi; ' + go;
}
// 从输出认出是不是内核对不上（opkg 的「Not downgrading package kernel」「cannot find dependency kernel (= …)」，apk 的「breaks: …[kernel=…]」）
function st_kwhy(log) {
	return match(log, /(Installing|Upgrading|Downgrading|Replacing|Reinstalling|Purging) kernel (on |\()|Not downgrading package kernel |dependency kernel \(|\tkernel \(= |\[kernel=/) ? '驱动跟路由器的内核不匹配' : null;
}
// 现在的软件源跟固件自带的（/rom）不一样时能换回去
function st_dist_file(pm) { return pm == 'apk' ? '/etc/apk/repositories.d/distfeeds.list' : '/etc/opkg/distfeeds.conf'; }
function st_can_swap(pm) {
	let get = (f) => join('\n', filter(map(split(readfile(f) ?? '', '\n'), (l) => trim(l)), (l) => length(l) && substr(l, 0, 1) != '#'));
	let f = st_dist_file(pm), rom = get(APP_ROOT + '/rom' + f);
	return length(rom) > 0 && rom != get(APP_ROOT + f);
}
// 第 22 项 用：一个驱动要哪个内核；装错的驱动（见下面 store_kfix）
function st_kdep(b) { let m = match(b, /(^|[\n ,])kernel \(= *([^ )]+)/); return m ? m[2] : null; }
// 装着的、给别的内核编译的驱动（内核号不一样的才算，放在别的目录里，一定用不了），软件源里有对得上的
function st_redo(I) {
	let o = [], K = I.K, any = false;
	// 绝大多数路由器没有：先快速扫一眼，不逐个包拆开
	for (let x in slice(split(readfile(APP_ROOT + '/usr/lib/opkg/status') ?? '', 'kernel (= '), 1)) if (st_knum(split(substr(x, 0, 60), ')')[0]) != K.num) { any = true; break; }
	if (any) for (let b in app_blocks('/usr/lib/opkg/status')) {
		if (index(b, 'Package: kmod-') != 0 && index(b, '\nPackage: kmod-') < 0) continue;
		let k = st_kdep(b);
		if (!k || st_knum(k) == K.num) continue;
		let x = app_kv(b, ':'), n = x.Package, ok = false;
		for (let e in (I.need[n] ?? [])) if (st_kok(K, e)) ok = true;
		if (ok && re_n(n, /^[A-Za-z0-9_.+-]+$/, 1, 80)) push(o, { n, k: st_knum(k), v: x.Version });
	}
	return o;
}
// 软件源里有哪些包：{ name: { ver, size, isize, desc, deps, feed, kind } }；同一个包在几个源里都有时，固件自带的优先，其次第三方，最后 iStore
// age：软件源多久没更新（秒，null = 还没更新过）
// need：每个驱动要哪个内核（几个软件源里都有的，每个都记）；K：路由器的内核
function st_index(pm) {
	let idx = {}, age = null, need = {}, K = st_kernel(pm);
	if (pm == 'opkg') {
		let sys = APP_ROOT + st_lists_dir();
		for (let kind in ['dist', 'custom', 'istore']) for (let f in st_feeds(pm)) {
			if (f.kind != kind) continue;
			let file = (kind == 'istore' ? IS_ROOT + '/tmp/opkg-lists' : sys) + '/' + f.name, st = stat(file);
			if (!st) continue;
			let a = time() - st.mtime; if (age == null || a > age) age = a;
			// 软件源列表一般是 gzip 压缩着存的（OpenWrt 的 opkg 都这样，iStore 也是）：先解压（用户 11/27：软件中心一个都不显示）
			for (let b in split(st_read_list(file), /\n\n+/)) {
				let k = app_kv(b, ':'), n = k.Package;
				if (!n) continue;
				if (index(k.Depends ?? '', 'kernel (') >= 0) { let m = match(k.Depends, /(^|[ ,])kernel \(=? *([^ )]+)/); if (m) { need[n] ??= []; push(need[n], { v: m[2], feed: f.name, kind }); } }
				if (idx[n]) continue;
				idx[n] = { ver: k.Version ?? '', size: +(k.Size ?? 0) || 0, isize: +(k['Installed-Size'] ?? 0) || 0, desc: split(k.Description ?? '', '\n')[0], deps: app_dep_names(k.Depends), feed: f.name, kind, prv: k.Provides };
				if (index(k.Depends ?? '', '|') >= 0) idx[n].alt = 1; // 「这个或者那个」：装哪个由 opkg 定，不替它判断
			}
		}
	} else {
		let o = getenv('CMCP_STORE_APKLIST') ? readfile(getenv('CMCP_STORE_APKLIST')) ?? '' : sh('apk list --available 2>/dev/null').out, odd = false;
		for (let l in split(o, '\n')) {
			let m = match(l, /^([A-Za-z0-9_.+-]+)-([0-9][^ ]*-r[0-9]+) /);
			if (!m) continue;
			if (!idx[m[1]]) idx[m[1]] = { ver: m[2], size: 0, isize: 0, desc: '', deps: [], feed: null, kind: 'dist' };
			// apk list 不写依赖：先看内核包和驱动的版本号，有对不上的再问 apk query（列表大，平时不问）
			if (K && (m[1] == 'kernel' ? m[2] != K.ver : substr(m[1], 0, 5) == 'kmod-' && st_k3(m[2]) != K.num)) odd = true;
		}
		if (odd) st_apk_deps(idx, need);
		let t = +trim(readfile(ST_DIR + '/apk_at') ?? '');
		age = t ? time() - t : (length(keys(idx)) ? 0 : null);
	}
	return { idx, age, need, K };
}
function st_free() { let f = getenv('CMCP_STORE_FREE'); if (f) return +f; let m = match(sh('df -k /overlay 2>/dev/null | awk \'NR==2 { print $4 }\'').out, /([0-9]+)/); return m ? +m[1] : null; }
/* #136⑧（12/06）：装、更新、更新软件源没成功时，从 opkg / apk 的输出认出是不是软件源的问题，写清原因
 * （以前只给最后一行「Cannot install package …」）。Kwrt 24.10 的 dl.openwrt.ai 源下线后全是 404：
 *   uclient-fetch「HTTP error 404」、curl 版 opkg「returned error: 404」、apk「remote server returned error」、
 *   opkg「wget returned 8」「curl returned 22」（服务器回了错误，没写几号）；连不上：「wget returned 4」、解析不了域名、超时
 * 认不出返回 null，照旧显示最后一行 */
function st_why(log) {
	if (!length(log)) return null;
	let own = match(log, /(^|\n)CMCP：([^\n]+)/); // 换回软件源那一步自己写的原因
	if (own) return own[2];
	let kw = st_kwhy(log);
	if (kw) return kw;
	let host = null;
	for (let l in split(log, '\n')) {
		let m = match(l, /https?:\/\/([A-Za-z0-9.-]+)/);
		if (!m) continue;
		// 优先报错的那一行里的地址，没有就用最后一个下载地址
		if (match(l, /fail|error|returned|cannot|unable/i)) { host = m[1]; break; }
		host = m[1];
	}
	let at = host ? '（' + host + '）' : '';
	if (match(log, /HTTP error 404|HTTP 404: |error: 404|404 Not Found|HTTP\/[0-9.]+ 404|returned 404/i)) return '软件源已下线' + at;
	if (match(log, /wget returned 8|exited with error 8|curl returned 22|remote server returned error|HTTP error [45][0-9][0-9]|HTTP [45][0-9][0-9]: /i)) return '软件源出错 可能已下线' + at;
	if (match(log, /wget returned [45]\b|curl returned (6|7|28|35)\b|Connection error|Failed to resolve|Could not resolve|Connection refused|timed out|network error|DNS lookup error|DNS: |Failed to send request/i)) return '无法连接软件源' + at;
	let soft = match(log, /(^|\n)CMCP\?([^\n]+)/); // 上面都认不出时才用的
	return soft ? soft[2] : null;
}
function st_state() {
	let s = cmcp_readj(ST_DIR + '/state', null);
	if (type(s) != 'object') return null;
	// 后台任务没了（路由器重启、被杀）但状态还是「进行中」：当成失败
	let rc = trim(readfile(ST_DIR + '/rc') ?? '');
	if (s.st == 'run' && length(rc)) s.st = rc == '0' ? 'ok' : 'fail';
	else if (s.st == 'run' && !getenv('CMCP_STORE_RUN') && time() - (s.at ?? 0) > 10 && (!stat(ST_DIR + '/pid') || !stat('/proc/' + trim(readfile(ST_DIR + '/pid') ?? 'x')))) { s.st = 'fail'; s.msg = '操作中断'; }
	let lg = trim(readfile(ST_DIR + '/log') ?? '');
	s.log = substr(lg, -1500);
	if (s.st == 'fail' && !s.msg) { let w = st_why(substr(lg, -65536)); if (w) s.msg = w; if (w && s.feed && st_kwhy(substr(lg, -65536))) s.msg += '（第三方软件源 ' + s.feed + '）'; }
	return s;
}
function st_busy() { let s = st_state(); if (s && s.st == 'run') die('正在' + (s.what ?? '处理') + ' 请稍后重试'); }
// 后台跑：先写状态，跑完写结果；测试时只把命令记下来
function st_run(what, cmd, name, after, feed) {
	st_busy();
	sh('mkdir -p ' + shq(ST_DIR) + ' && rm -f ' + shq(ST_DIR + '/rc') + ' ' + shq(ST_DIR + '/log'));
	cmcp_writej(ST_DIR + '/state', { st: 'run', what, name, feed, at: time() });
	if (getenv('CMCP_STORE_RUN')) { writefile(getenv('CMCP_STORE_RUN'), cmd + '\n'); return { ok: true, started: true }; }
	let D = shq(ST_DIR);
	bg('sh -c ' + shq(sprintf('echo $$ > %s/pid; ( %s ) > %s/log 2>&1; rc=$?; %s; echo $rc > %s/rc; rm -f %s/pid', D, cmd, D, after ?? 'true', D, D)));
	return { ok: true, started: true };
}
// 按用途分类（用户 11/26 选的）：代理 / 网络 / 存储 / 系统 / 主题 / 其他；按插件名里的关键词认，iStore 的 app-meta-xxx 同样
const ST_CAT = [
	['theme', /^luci-theme-|argon-config|design-config|-theme-config$/],
	['proxy', /openclash|passwall|ssr-plus|ssrplus|vssr|bypass|homeproxy|nikki|mihomo|clash|shadowsocks|v2ray|xray|sing-?box|trojan|helloworld|momo|daed|fchomo|naive|hysteria|tuic|ssr$/],
	['disk', /samba|ksmbd|diskman|hd-?idle|minidlna|dlna|aria2|transmission|qbittorrent|alist|filebrowser|nfs|vsftpd|ftp|webdav|usb|syncthing|rclone|linkease|cifs|kodexplorer|nextcloud|quickstart|disk|mount|raid|unishare|istorepanel/],
	['net', /adguard|smartdns|mosdns|ddns|upnp|wol|wireguard|zerotier|tailscale|frp|nps|natmap|natter|lucky|sqm|mwan|turboacc|nlbw|oaf|appfilter|accesscontrol|arpbind|eqos|qos|adblock|dnsfilter|unblock|openvpn|ipsec|softether|n2n|cloudflared|iperf|speedtest|bandix|timecontrol|parentcontrol|firewall|dnsmasq|dhcp|ipv6|nat|vpn|socat|udpxy|igmp|wifi|wireless|wechatpush|serverchan|pushbot|bark/],
	['sys', /ttyd|terminal|statistics|autoreboot|reboot|cpufreq|cpu-?perf|ramfree|store|package|docker|commands|wizard|attendedsysupgrade|upgrade|watchcat|netdata|uptime|poweroff|cron|log|acme|nginx|uhttpd|advanced|filetransfer|backup|fan|temp|led|vlmcsd|kms|ota/],
];
function st_cat(n) {
	let k = replace(replace(n, /^luci-app-/, ''), /^app-meta-/, '');
	if (match(n, /^luci-theme-/)) return 'theme';
	for (let c in ST_CAT) if (match(k, c[1])) return c[0];
	return 'other';
}
function st_kb(k) { return k >= 1024 ? sprintf('%.1f MB', k / 1024.0) : sprintf('%d KB', k); }
function logger_note(s) { if (!getenv('CMCP_STORE_RUN')) sh('logger -t claude-mcp ' + shq(s)); }
// 装完：清原版后台的菜单缓存（新插件的菜单马上出来），推送结果
function st_after(n, ok) {
	return sprintf('rm -rf /tmp/luci-indexcache* /tmp/luci-modulecache 2>/dev/null; if [ $rc = 0 ]; then %s/cmcp-notify info apps %s "" apps >/dev/null 2>&1; fi',
		SBIN, shq('「' + app_title(n) + '」' + ok));
}
P.store_list = function(a) {
	let pm = app_pm();
	if (!pm) die('没有 opkg 或 apk');
	let I = st_index(pm), inst = {}, q = lc(trim('' + (a?.q ?? ''))), all = !!a?.all;
	for (let x in app_scan().list) inst[x.name] = x.ver;
	st_mark(I, inst);
	let L = [];
	for (let n in keys(I.idx)) {
		let x = I.idx[n], plugin = !!match(n, /^luci-(app|theme)-/) || (x.kind == 'istore' && !!match(n, /^app-meta-/));
		if (!all && !plugin && !length(q)) continue;
		if (match(n, /^luci-i18n-/) || match(n, /^kmod-/) && !length(q)) continue;
		let t = x.kind == 'istore' && match(n, /^app-meta-/) ? (length(x.desc) && length(x.desc) <= 24 ? x.desc : substr(n, 9)) : app_title(n);
		if (length(q) && index(lc(n + ' ' + t + ' ' + x.desc), q) < 0) continue;
		push(L, { name: n, title: t, ver: x.ver, size: x.size, isize: x.isize, desc: x.desc, plugin, cat: st_cat(n), installed: inst[n] ?? null, upd: inst[n] != null && inst[n] != x.ver && !I.no[n] && !match(n, APP_CORE), src: x.kind == 'dist' ? null : x.kind == 'istore' ? 'iStore' : x.feed, no: I.no[n] && inst[n] == null ? 1 : null });
	}
	L = sort(L, (p, r) => (r.plugin - p.plugin) || (p.name < r.name ? -1 : 1));
	let upd = filter(L, (x) => x.upd);
	let F = st_feeds(pm), K = I.kern, kern = null;
	// 大部分驱动都对不上才在最上面提醒；只有个别的（第三方软件源里带的几个）只标那几个
	if (I.K?.moved) kern = { cur: I.K.num, src: I.K.rec, moved: true, swap: false, norom: I.K.norom ? 1 : null, fix: !I.K.norom && ROLE != 'sub' };
	else if (K && K.bad > K.good) kern = { cur: I.K.num, src: st_knum(K.src), moved: false, swap: K.dist && ROLE != 'sub' && st_can_swap(pm) };
	else if (I.K && pm == 'opkg') { let D = st_redo(I); if (length(D)) kern = { cur: I.K.num, src: D[0].k, moved: false, swap: false, redo: length(D), fix: ROLE != 'sub' }; }
	return { kern, pm, age: I.age, feeds: map(F, (f) => ({ name: f.name, kind: f.kind })), istore: pm == 'opkg' && st_istore(), total: length(L), list: slice(L, 0, 300), upd: length(upd), free: st_free(), state: st_state() };
};
P.store_state = function() { return { state: st_state() }; };
P.store_refresh = function() {
	let pm = app_pm();
	if (!pm) die('没有 opkg 或 apk');
	if (pm == 'opkg') return st_run('更新软件源', st_istore() ? 'opkg update; a=$?; is-opkg update; b=$?; [ $a = 0 ] && [ $b = 0 ]' : 'opkg update', null);
	return st_run('更新软件源', 'apk update', null, '[ $rc = 0 ] && date +%s > ' + shq(ST_DIR + '/apk_at'));
};
// 还没装的依赖（软件源里找得到的），连自己一起，算要多少空间（KB）
function st_need(I, inst, n) {
	let seen = {}, todo = [n], kb = 0, cnt = 0;
	while (length(todo) && cnt < 200) {
		let p = shift(todo);
		if (seen[p] || inst[p] != null) continue;
		seen[p] = 1;
		let x = I.idx[p];
		if (!x) continue;
		cnt++;
		kb += x.isize ? x.isize / 1024.0 : x.size * 2.5 / 1024.0;
		for (let d in x.deps) push(todo, d);
	}
	return { kb: +sprintf('%.0f', kb), n: cnt };
}
P.store_install = function(a) {
	if (ROLE == 'sub') die('仅主账号可以安装软件');
	let n = '' + (a?.name ?? '');
	if (!re_n(n, /^[A-Za-z0-9_.+-]+$/, 1, 80)) die('包名无效');
	let pm = app_pm(), I = st_index(pm), inst = {};
	for (let x in app_scan().list) inst[x.name] = x.ver;
	st_mark(I, inst);
	if (inst[n] != null) die('「' + app_title(n) + '」已安装');
	if (!I.idx[n]) die('软件源中没有「' + n + '」');
	let need = st_need(I, inst, n), free = st_free();
	if (free != null && need.kb + 512 > free) die('空间不足 需要 ' + st_kb(need.kb) + ' 剩余 ' + st_kb(free));
	let no = st_no(I, n), sim = st_unsure(I, inst, n);
	if (no) die(no);
	logger_note('面板里安装 ' + n);
	let r = st_run('安装「' + app_title(n) + '」', st_cmd(pm, I.idx[n].kind, false, n, sim != null), n, st_after(n, '已安装'), sim || null);
	r.need = need;
	return r;
};
P.store_upgrade = function(a) {
	if (ROLE == 'sub') die('仅主账号可以更新软件');
	let n = '' + (a?.name ?? '');
	if (!re_n(n, /^[A-Za-z0-9_.+-]+$/, 1, 80)) die('包名无效');
	if (match(n, APP_CORE)) die('「' + app_title(n) + '」是系统组件 请升级固件');
	let pm = app_pm(), I = st_index(pm), cur = null, inst = {};
	for (let x in app_scan().list) { inst[x.name] = x.ver; if (x.name == n) cur = x; }
	st_mark(I, inst);
	if (!cur) die('未安装「' + n + '」');
	if (!I.idx[n] || I.idx[n].ver == cur.ver) die('「' + app_title(n) + '」已是最新版本');
	let no = st_no(I, n), sim = st_unsure(I, inst, n);
	if (no) die(replace(no, '无法安装', '无法更新'));
	logger_note('面板里更新 ' + n);
	return st_run('更新「' + app_title(n) + '」', st_cmd(pm, I.idx[n].kind, true, n, sim != null), n, st_after(n, '已更新'), sim || null);
};
// 恢复固件自带的软件源：先下载固件自带的那几个看内核对不对得上，连不上、对不上都不换；现在的先备份，自己加的第三方源不动
P.store_rom = function() {
	if (ROLE == 'sub') die('仅主账号可以更换软件源');
	let pm = app_pm();
	if (!pm) die('没有 opkg 或 apk');
	let K = st_kernel(pm);
	if (!K || !st_can_swap(pm)) die('当前已是固件自带的软件源');
	let f = st_dist_file(pm), cur = shq(APP_ROOT + f), rom = shq(APP_ROOT + '/rom' + f), D = shq(ST_DIR + '/rom'), nm = pm == 'apk' ? 'distfeeds.list' : 'distfeeds.conf', c;
	let no = 'echo ' + shq('CMCP：固件自带的软件源也不匹配 未更换');
	if (pm == 'opkg') {
		let L = APP_ROOT + st_lists_dir();
		c = 'D=' + D + '; rm -rf "${D:?}"; mkdir -p "$D/l" "$D/none"; { echo "dest root /"; echo "lists_dir ext $D/l"; grep "^arch" ' + shq(APP_ROOT + '/etc/opkg.conf') + '; cat ' + rom + '; } > "$D/c"; '
			+ 'OPKG_CONF_DIR="$D/none" opkg -f "$D/c" update; u=$?; g=0; h=0; for l in "$D"/l/*; do [ -f "$l" ] || continue; h=1; { gzip -dc "$l" 2>/dev/null || cat "$l"; } | tr -d " " | grep -qF ' + shq('kernel(=' + K.ver + ')') + ' && { g=1; break; }; done; rm -rf "${D:?}"; '
			+ '[ $g = 1 ] || { if [ $u != 0 ] && [ $h = 0 ]; then echo ' + shq('CMCP?无法连接固件自带的软件源 未更换') + '; else ' + no + '; fi; exit 1; }; '
			+ '[ -f ' + cur + ' ] && for n in $(awk \'$1 ~ /^src/ { print $2 }\' ' + cur + '); do case "$n" in */*|.*) ;; *) rm -f ' + shq(L) + '/"$n" ' + shq(L) + '/"$n.sig";; esac; done; ';
	} else {
		// 有内核包的看内核包，没有的看驱动的版本号
		let A = 'apk --repositories-file ' + rom;
		c = A + ' update || exit 1; [ -n "$(' + A + ' list --available 2>/dev/null | head -n 1)" ] || { echo ' + shq('CMCP?无法连接固件自带的软件源 未更换') + '; exit 1; }; k=$(' + A + ' list --available kernel 2>/dev/null | grep "^kernel-"); if [ -n "$k" ]; then echo "$k" | grep -qF ' + shq('kernel-' + K.ver + ' ') + '; else ' + A + ' list --available "kmod-*" 2>/dev/null | grep -Eq -e ' + shq('-' + replace(K.num, /\./g, '[.]') + '[-.]') + '; fi || { ' + no + '; exit 1; }; ';
	}
	let B = shq(ETC + '/bak');
	c += 'mkdir -p ' + B + '; [ -f ' + cur + ' ] && { cp -p ' + cur + ' ' + B + '/' + shq(nm + '.' + now_str()) + ' || exit 1; }; cp ' + rom + ' ' + cur + '.cmcp && mv -f ' + cur + '.cmcp ' + cur + ' || exit 1; '
		+ (pm == 'apk' ? 'apk update && date +%s > ' + shq(ST_DIR + '/apk_at') : st_istore() ? 'opkg update; is-opkg update' : 'opkg update') + '; exit 0';
	logger_note('面板里恢复固件自带的软件源');
	return st_run('恢复固件自带的软件源', c, null);
};
/* ---- 第 22 项 内核记录改坏了，点一下修（用户 12/24 22:0x 定：点了才修，先备份，不断网不重启） ----
 * opkg：包记录里 kernel 那一段换成固件自带的（/rom）；自带的驱动被换成别的内核的，记录和文件一起换回来；
 *       另外装的、给别的内核编译的驱动，软件源里有对的就重新装（opkg 当它已经是最新的，不肯换，见 st_redo_run）
 * apk：改坏的时候自带的驱动已经全被换掉了，让 apk 自己换回来（它会把驱动一起换），用现在的软件源，没有这个内核就用固件自带的那份源
 * 正在跑的驱动在内存里，不受影响 */
function st_redo_run(D) {
	let L = join(' ', map(D, (x) => shq(x.n))), F = shq(APP_ROOT + '/usr/lib/opkg/status'), M = shq(ST_DIR + '/redo');
	sh('mkdir -p ' + shq(ST_DIR)); writefile(ST_DIR + '/redo', join('', map(D, (x) => x.n + ' ' + x.v + '\n')));
	logger_note('面板里重新安装驱动 ' + join(' ', map(D, (x) => x.n)));
	// 记录里先写成版本 0，opkg 才肯换成号更小的那个（一次换完，下不到就原样不动）；没换成的版本号改回去
	let ed = 'ed() { n=$(wc -l < ' + F + '); awk -v m=' + M + ' -v z=$1 \'BEGIN { while ((getline l < m) > 0) { split(l, a, " "); o[a[1]] = a[2] } } /^Package: / { k = ($2 in o) ? $2 : "" } k != "" && /^Version: / { if (z) $0 = "Version: 0"; else if ($2 == "0") $0 = "Version: " o[k] } { print }\' ' + F + ' > ' + F + '.cmcp; '
		+ 'if [ "$(wc -l < ' + F + '.cmcp)" = "$n" ] && chmod 644 ' + F + '.cmcp && mv -f ' + F + '.cmcp ' + F + '; then :; else rm -f ' + F + '.cmcp; return 1; fi; }; ';
	return st_run('重新安装驱动', ed + 'ed 1 || exit 1; o=$(opkg --noaction install ' + L + ' 2>&1); if echo "$o" | grep -Eq ' + shq(ST_KRE) + '; then echo "$o"; r=1; else opkg install ' + L + '; r=$?; fi; ed 0; rm -f ' + M + '; exit $r', null);
}
function st_kfix_opkg(K) {
	let F = APP_ROOT + '/usr/lib/opkg/status', ID = '/usr/lib/opkg/info/', rom = {}, out = [], kb = 0, back = [], cp = [];
	for (let b in app_blocks('/rom/usr/lib/opkg/status')) {
		let n = app_kv(b, ':').Package;
		if (n == 'kernel' || n && substr(n, 0, 5) == 'kmod-' && st_kdep(b) == K.ver && stat(APP_ROOT + '/rom' + ID + n + '.list')) rom[n] = b;
	}
	if (!rom.kernel) die('固件没有自带备份 无法修复');
	for (let b in app_blocks('/usr/lib/opkg/status')) {
		let n = app_kv(b, ':').Package, k = n && substr(n, 0, 5) == 'kmod-' ? st_kdep(b) : null;
		if (n == 'kernel') b = rom.kernel;
		else if (k && k != K.ver && rom[n]) { b = rom[n]; push(back, n); }
		push(out, b);
	}
	for (let n in back) for (let f in split(readfile(APP_ROOT + '/rom' + ID + n + '.list') ?? '', '\n')) if (re_all(f, /^\/[^\t]+$/) && index(f, '..') < 0) { let st = stat(APP_ROOT + '/rom' + f); if (st?.type == 'file') { kb += st.size / 1024.0; push(cp, f); } }
	let free = st_free(), txt = join('\n\n', out) + '\n\n', B = ETC + '/bak', t = B + '/opkg-status.' + now_str();
	if (free != null && kb + length(txt) / 1024.0 * 1.3 + 100 > free) die('空间不足 剩余 ' + st_kb(free));
	let c = 'set -e; mkdir -p ' + shq(B) + '; if gzip -c ' + shq(F) + ' > ' + shq(t + '.gz') + ' 2>/dev/null; then :; else rm -f ' + shq(t + '.gz') + '; cp -p ' + shq(F) + ' ' + shq(t) + '; fi; ';
	for (let n in back) {
		// 新装上的文件先删（只删驱动目录里的），再放回自带的
		c += 'if [ -f ' + shq(APP_ROOT + ID + n + '.list') + ' ]; then grep "^/lib/modules/" ' + shq(APP_ROOT + ID + n + '.list') + ' | cut -f1 | while read -r x; do case "$x" in *..*) ;; *) [ -d ' + shq(APP_ROOT) + '"$x" ] || rm -f ' + shq(APP_ROOT) + '"$x";; esac; done; fi; '
			+ 'rm -f ' + shq(APP_ROOT + ID + n) + '.*; cp -p ' + shq(APP_ROOT + '/rom' + ID + n) + '.* ' + shq(APP_ROOT + ID) + '; ';
	}
	for (let f in cp) c += 'mkdir -p ' + shq(replace(APP_ROOT + f, /\/[^\/]*$/, '')) + '; cp -p ' + shq(APP_ROOT + '/rom' + f) + ' ' + shq(APP_ROOT + f) + '; ';
	c += 'rm -f ' + shq(APP_ROOT + ID) + 'kernel.*; for x in ' + shq(APP_ROOT + '/rom' + ID) + 'kernel.*; do if [ -f "$x" ]; then cp -p "$x" ' + shq(APP_ROOT + ID) + '; fi; done; ';
	let r = sh(c);
	if (r.code) die('修复失败 ' + substr(trim(r.out), -200));
	if (writefile(F + '.cmcp', txt) != length(txt) || stat(F + '.cmcp')?.size != length(txt)) { sh('rm -f ' + shq(F + '.cmcp')); die('空间不足 没有修改包记录'); }
	r = sh('chmod 644 ' + shq(F + '.cmcp') + ' && mv -f ' + shq(F + '.cmcp') + ' ' + shq(F) + ' && sync');
	if (r.code) die('修复失败 ' + substr(trim(r.out), -200));
	return length(back);
}
function st_kfix_apk(K) {
	let f = st_dist_file('apk'), rom = APP_ROOT + '/rom' + f, W = shq(APP_ROOT + '/etc/apk/world'), B = shq(ETC + '/bak'), k = shq('kernel=' + K.ver), t = now_str();
	let pin = !!match('\n' + (readfile(APP_ROOT + '/rom/etc/apk/world') ?? ''), /\nkernel=/);
	let has = (a) => a + ' list --available kernel 2>/dev/null | grep -qF ' + shq('kernel-' + K.ver + ' ');
	let c = 'A=apk; ' + has('$A') + ' || { A="apk --repositories-file ' + rom + '"; [ -f ' + shq(rom) + ' ] || exit 1; $A update; ' + has('$A') + ' || { echo ' + shq('CMCP：软件源没有内核 ' + K.num + ' 的包 无法修复') + '; exit 1; }; }; '
		// 先模拟：只能动内核和驱动，要动别的就停下
		+ 'o=$($A add --simulate ' + k + ' 2>&1) || { echo "$o"; exit 1; }; x=$(echo "$o" | grep "^([0-9]*/[0-9]*) " | grep -Ev "^[^ ]+ [A-Za-z]+ (kernel|kmod-[^ ]*) "); '
		+ '[ -z "$x" ] || { echo "$x"; echo ' + shq('CMCP：修复会改动其他软件 已停止') + '; exit 1; }; '
		+ 'mkdir -p ' + B + '; cp -p ' + shq(APP_ROOT + '/lib/apk/db/installed') + ' ' + B + '/' + shq('apk-installed.' + t) + ' && gzip -f ' + B + '/' + shq('apk-installed.' + t) + '; cp -p ' + W + ' ' + B + '/' + shq('apk-world.' + t) + '; '
		// apk 会把 kernel=版本 记进 world：固件出厂没钉的，照原样改回去（不然升级固件以后 apk 用不了）
		+ '$A add ' + k + '; r=$?; ' + (pin ? '' : 'sed "s/^kernel=.*/kernel/" ' + W + ' > ' + shq(ST_DIR + '/world') + ' && cat ' + shq(ST_DIR + '/world') + ' > ' + W + '; rm -f ' + shq(ST_DIR + '/world') + '; ') + 'exit $r';
	return st_run('修复内核记录', c, null);
}
P.store_kfix = function() {
	if (ROLE == 'sub') die('仅主账号可以修复');
	let pm = app_pm();
	if (!pm) die('没有 opkg 或 apk');
	st_busy();
	if (!getenv('CMCP_STORE_RUN') && sh('pidof opkg apk').code == 0) die('正在安装其他软件 请稍后重试');
	let K = st_kernel(pm);
	if (K?.norom) die('固件没有自带备份 无法修复');
	if (!K?.moved && pm == 'apk') die('内核记录正常 无需修复');
	if (K?.moved) logger_note('面板里修复内核记录 ' + K.rec + ' → ' + K.num);
	if (pm == 'apk') return st_kfix_apk(K);
	let fixed = !!K?.moved, back = fixed ? st_kfix_opkg(K) : 0, I = st_index(pm), D = I.K ? st_redo(I) : [];
	if (!fixed && !length(D)) die('内核记录正常 无需修复');
	if (length(D)) { let r = st_redo_run(D); return { ok: true, fixed, back, redo: length(D), started: r.started }; }
	return { ok: true, fixed, back, redo: 0 };
};
// AI 装软件走同一套：内核对不上的不装，会动内核就停下
function st_ai_no(n) {
	let pm = app_pm(), inst = {};
	if (!pm) die('没有 opkg 或 apk');
	let I = st_index(pm);
	for (let x in app_scan().list) inst[x.name] = x.ver;
	st_mark(I, inst);
	let no = inst[n] == null ? st_no(I, n) : null;
	if (no) die(no + '\n不要使用其他方式强制安装 驱动无法使用 还可能损坏已安装的驱动');
	return st_cmd(pm, I.idx[n]?.kind, false, n, st_unsure(I, inst, n) != null);
}
AI_PRE.packages = function(a) {
	if ((a?.action ?? '') == 'install' && re_n(a?.name, /^[A-Za-z0-9_.+-]+$/, 1, 80)) st_ai_no(a.name);
};
const ST_PK0 = T.packages;
T.packages = function(a) {
	if ((a?.action ?? '') != 'install' || !re_n(a?.name, /^[A-Za-z0-9_.+-]+$/, 1, 80)) return ST_PK0(a);
	let pm = app_pm() ?? pkgmgr(), F = getenv('CMCP_STORE_RUN');
	if (!F) sh(pm + ' update >/dev/null 2>&1');
	let cmd = st_ai_no(a.name);
	if (F) { writefile(F, cmd + '\n'); return 'ok'; }
	let r = sh('( ' + cmd + ' )'), out = r.out, w = r.code ? st_why(out) : null;
	if (length(out) > 30000) out = substr(out, 0, 30000) + '\n……（输出过长已截断）';
	return sprintf('[%s] install（退出码 %d）\n%s', pm, r.code, out) + (w ? '\n原因：' + w : '');
};
