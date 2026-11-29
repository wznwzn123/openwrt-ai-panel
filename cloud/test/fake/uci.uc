// 测试用的假 uci 模块（ucode 的 require('uci')）：本机编的 ucode 没带 uci 模块，接口程序里用 cursor() 的方法测不了（#113 补测试 11/30）。
// 读写同一个假配置目录（环境变量 CMCP_UCI_DIR），实际读写交给 fake/uci.py（跟 config.json 里的假 uci 命令是同一份文件格式）。
// 只做接口程序用到的：load / get / get_all / foreach / set / reorder / delete / commit / save / changes / revert / unload
const popen = require('fs').popen; // require() 载入的是普通脚本，最后 return 出去（不能用 import / export）
const DIR = getenv('CMCP_UCI_DIR') || '/etc/config';
const PY = getenv('CMCP_UCI_PY') || 'fake/uci.py';
function q(s) { return "'" + replace('' + s, "'", "'\\''") + "'"; }
function run(args) { let p = popen('python3 ' + q(PY) + ' -c ' + q(DIR) + ' ' + args + ' 2>/dev/null', 'r'); let o = p.read('all'); p.close(); return o; }
function dump(cfg) { let o = null; try { o = json(run('dump ' + q(cfg))); } catch (e) {} return type(o) == 'array' ? o : null; }
function find(l, sec) {
	if (!l) return null;
	for (let s in l) if (s['.name'] == sec) return s;
	let m = match('' + sec, /^@([A-Za-z0-9_-]+)\[(-?[0-9]+)\]$/);
	if (m) { let t = filter(l, (s) => s['.type'] == m[1]), i = +m[2]; if (i < 0) i += length(t); return t[i]; }
	return null;
}
function cursor() {
	return {
		load: function(cfg) { return dump(cfg) != null; },
		unload: function() { return true; },
		get: function(cfg, sec, opt) { let s = find(dump(cfg), sec); if (!s) return null; return opt == null ? s['.type'] : s[opt]; },
		get_all: function(cfg, sec) {
			let l = dump(cfg); if (!l) return null;
			if (sec != null) return find(l, sec);
			let o = {}; for (let s in l) o[s['.name']] = s; return o;
		},
		foreach: function(cfg, t, fn) { let l = dump(cfg); if (!l) return false; for (let s in l) if (t == null || s['.type'] == t) { if (fn(s) === false) break; } return true; },
		set: function(cfg, sec, opt, val) {
			if (val == null) { run('set ' + q(cfg + '.' + sec + '=' + opt)); return true; }
			if (type(val) == 'array') { run('delete ' + q(cfg + '.' + sec + '.' + opt)); for (let v in val) run('add_list ' + q(cfg + '.' + sec + '.' + opt + '=' + v)); return true; }
			run('set ' + q(cfg + '.' + sec + '.' + opt + '=' + val)); return true;
		},
		reorder: function(cfg, sec, idx) { run('reorder ' + q(cfg + '.' + sec + '=' + idx)); return true; },
		delete: function(cfg, sec, opt) { run('delete ' + q(cfg + '.' + sec + (opt != null ? '.' + opt : ''))); return true; },
		commit: function() { return true; },
		save: function() { return true; },
		revert: function() { return true; },
		changes: function() { return {}; },
	};
}
return { cursor };
