/* ---------------- 7.1.1 第 39 项 かぐや 的记忆（用户 12/26 看过方案同意，docs/1226-三项方案.md）----------------
 * 只有三样：明说的偏好（设备称呼、常用地区、暂停默认时长）、常做的事（几点做过）、撤销过的操作；加上「自动检查」「操作建议」的开关和忽略过的
 * 跟对话记录同一套：路由器加密以后存官网，每个账号一份（官网 cloud/worker.js 的 mm*），官网解不开，路由器不留。一份整个换，带版本号，两台手机同时改不会互相盖掉（面板 42-kmem.js 重做一遍再存）
 * 自建版、没登录官网账号的、关了「云端加密保存」的：不上传，手机自己留着
 * 这里只收认得的格式，别的一律不要：聊天内容存不进来 */
const KM_MAX = 200, KM_BIG = 48000, KM_MAC = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/;
const km_t = (v) => { let z = aic_int(v); return z > 1500000000 && z < 4100000000 ? z : 0; };
const km_mac = (v) => { let z = lc('' + (v ?? '')); return length(z) == 17 && re_all(z, KM_MAC) ? z : null; };
function km_s(v, V, n) { let s = tk_str(replace('' + (v ?? ''), /[[:cntrl:]<>]/g, ' '), V, 200); return trim(length(s) > n ? aic_u8(s, n) : s); }
function km_one(x, V) {
	if (type(x) != 'object') return null;
	if (x.k == 'p') {
		let o = { k: 'p', t: x.t, at: km_t(x.at) };
		if (x.t == 'dev') { o.w = km_s(x.w, V, 48); o.mac = km_mac(x.mac); return length(o.w) && o.mac ? o : null; }
		if (x.t == 'reg') { o.w = km_s(x.w, V, 24); return length(o.w) ? o : null; }
		if (x.t == 'dur') { o.m = aic_int(x.m); return o.m >= 1 && o.m <= 1440 ? o : null; }
		return null;
	}
	if (x.k == 'h') {
		if (index(['pause', 'node', 'reboot', 'sub'], x.i) < 0) return null;
		let at = filter(map(type(x.at) == 'array' ? slice(x.at, -12) : [], km_t), (t) => t > 0), o = { k: 'h', i: x.i, at };
		if (x.i == 'pause') { o.dev = km_mac(x.dev); if (!o.dev) return null; }
		return length(at) ? o : null;
	}
	if (x.k == 'u') {
		let i = '' + (x.i ?? ''); if (!re_all(i, /^[a-z]{2,10}$/)) return null;
		let o = { k: 'u', i, at: km_t(x.at) }, dev = filter(map(type(x.dev) == 'array' ? slice(x.dev, 0, 8) : [], km_mac), (m) => m != null);
		if (length(dev)) o.dev = dev; if (length(x.v ?? '')) o.v = km_s(x.v, V, 90);
		return o;
	}
	return null;
}
function km_mark(x) { let o = {}, n = 0; if (type(x) == 'object') for (let k in x) if (length(k) <= 60 && re_all(k, /^[a-z0-9:_]+$/) && ++n <= 60) o[k] = km_t(x[k]); return o; }
function km_clean(d) {
	let V = tk_secs(), l = [], z = 0;
	for (let x in type(d?.l) == 'array' ? slice(d.l, 0, 400) : []) { let o = km_one(x, V); if (!o) continue; z += length(sprintf('%J', o)) + 1; if (z > KM_BIG || length(l) >= KM_MAX) break; push(l, o); }
	return { mem: 1, l, off: filter(['mem', 'chk', 'tip', 'off'], (k) => type(d?.off) == 'array' && index(d.off, k) >= 0), ig: km_mark(d?.ig), no: km_mark(d?.no), tip: km_t(d?.tip) };
}
function km_open(uid, b, dir) { // 解不开的（钥匙换过了、被换成别的密文）当成没有
	if (!length(b ?? '')) return null; writefile(dir + '/0.e', b64dec('' + b) ?? '');
	sh(sprintf('%s chopen %s %s %s 2>/dev/null', TK_BKC, shq(TK_KEY), uid, shq(dir)));
	let p = null; try { p = json(readfile(dir + '/0.t') ?? ''); } catch (e) {} return type(p) == 'object' && p.mem == 1 ? p : null;
}
function km_run(f) { let u = tk_uid(); if (!tk_on(u)) return { on: false, u }; let d = tk_dir(), r = null, e = null; try { r = f(u, d); } catch (x) { e = type(x) == 'object' ? x.message : '' + x; } sh('rm -rf ' + shq(d)); return { on: true, u, ...(e != null ? { err: e } : r) }; }
P.mem_get = function() { return km_run((u, d) => { let o = tk_http('GET', u, '?m=1', d); return { v: aic_int(o.v), d: km_open(u, o.d, d) }; }); };
// v：手机上那份是第几版。官网那份更新过就不收（cf），把新的还回去，手机重做一遍再来
P.mem_put = function(a) {
	if (length(sprintf('%J', a?.d ?? null)) > 200000) die('内容过多');
	let c = km_clean(a?.d);
	return { ...km_run((u, d) => {
		tk_key(); writefile(d + '/p', sprintf('%J', c)); let z = sh(sprintf('%s chseal %s %s %s %s 2>&1', TK_BKC, shq(TK_KEY), u, shq(d + '/p'), shq(d + '/s')));
		if (z.code != 0) die('加密失败 ' + trim(z.out ?? ''));
		let o = tk_http('POST', u, '?m=1&v=' + aic_int(a?.v), d, d + '/s');
		return o.cf ? { cf: true, v: aic_int(o.v), d: km_open(u, o.d, d) } : { v: aic_int(o.v) };
	}), c };
};
