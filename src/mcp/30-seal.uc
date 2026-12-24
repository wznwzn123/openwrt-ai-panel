/* 6.4 加密存密钥（用户 12/23 17:40「那这种密钥跟登录不用加密保护一下吗？」「我怕到时候会泄露了」）
   用户自己的 API Key、ChatGPT 账号的钥匙：ChaCha20（RFC 8439，256 位密钥、每次新的随机数）加密以后再写进 aichat.json。
   解密用的那把单独放在 /usr/share/claude-mcp/.seal（600）：不在「升级系统时保留」的名单里，也不进云端备份和后台导出的备份，
   所以设置备份被别人拿到、或者拷到别的路由器都解不开。代价：刷固件以后这把就没了，要重新填一次 Key。
   挡不住的：能以 root 进这台路由器的人两个文件都看得到 */
const SEAL_K = getenv('CMCP_SEAL_K') || '/usr/share/claude-mcp/.seal', SEAL_M = 'cmcp1|';
let SEAL_V = null;
function seal_rand(n) {
	let f = fs_open('/dev/urandom', 'r'), s = f ? f.read(n) : null;
	if (f) f.close();
	if (s == null || length(s) != n) die('路由器无法生成随机数');
	let o = ''; for (let i = 0; i < n; i++) o += sprintf('%02x', ord(s, i));
	return o;
}
function seal_key(make) { // 十六进制 64 位；没有就建一把（make）
	if (SEAL_V) return SEAL_V;
	let s = trim(readfile(SEAL_K) ?? '');
	if (length(s) == 64 && re_all(s, /^[0-9a-f]+$/)) return (SEAL_V = s);
	if (!make) return null;
	s = seal_rand(32);
	sh('mkdir -p ' + shq(replace(SEAL_K, /\/[^\/]*$/, '')) + '; rm -f ' + shq(SEAL_K) + '; umask 077; : > ' + shq(SEAL_K));
	if (writefile(SEAL_K, s) == null || trim(readfile(SEAL_K) ?? '') != s) die('保存失败 路由器闪存可能已满');
	return (SEAL_V = s);
}
// 32 位小端字的数组
function seal_words(h) { let a = []; for (let i = 0; i < length(h); i += 8) push(a, hex(substr(h, i + 6, 2) + substr(h, i + 4, 2) + substr(h, i + 2, 2) + substr(h, i, 2))); return a; }
const SEAL_Q = [[0, 4, 8, 12], [1, 5, 9, 13], [2, 6, 10, 14], [3, 7, 11, 15], [0, 5, 10, 15], [1, 6, 11, 12], [2, 7, 8, 13], [3, 4, 9, 14]];
function seal_block(s) {
	let x = slice(s), M = 0xffffffff;
	for (let r = 0; r < 10; r++) for (let q in SEAL_Q) {
		let a = x[q[0]], b = x[q[1]], c = x[q[2]], d = x[q[3]], t;
		a = (a + b) & M; t = d ^ a; d = ((t << 16) | (t >> 16)) & M;
		c = (c + d) & M; t = b ^ c; b = ((t << 12) | (t >> 20)) & M;
		a = (a + b) & M; t = d ^ a; d = ((t << 8) | (t >> 24)) & M;
		c = (c + d) & M; t = b ^ c; b = ((t << 7) | (t >> 25)) & M;
		x[q[0]] = a; x[q[1]] = b; x[q[2]] = c; x[q[3]] = d;
	}
	for (let i = 0; i < 16; i++) x[i] = (x[i] + s[i]) & M;
	return x;
}
// 加密、解密是同一个操作：get(i) 给第 i 个字节，put(字节) 收结果
function seal_run(k, n, len, get, put) {
	let s = [0x61707865, 0x3320646e, 0x79622d32, 0x6b206574, ...seal_words(k), 0, ...seal_words(n)], b = null;
	for (let i = 0; i < len; i++) {
		if (i % 64 == 0) { b = seal_block(s); s[12]++; }
		let j = i % 64;
		put(get(i) ^ ((b[j >> 2] >> ((j & 3) * 8)) & 255));
	}
}
function seal_enc(t) {
	t = SEAL_M + t;
	let n = seal_rand(12), o = [];
	seal_run(seal_key(true), n, length(t), (i) => ord(t, i), (c) => push(o, sprintf('%02x', c)));
	return n + join('', o);
}
// 解不开（换了固件、文件是别的路由器的、被改过）返回 null
function seal_dec(h) {
	let k = seal_key(false);
	if (!k || type(h) != 'string' || length(h) < 38 || length(h) % 2 || !re_all(h, /^[0-9a-f]+$/)) return null;
	let o = [];
	seal_run(k, substr(h, 0, 24), (length(h) - 24) / 2, (i) => hex(substr(h, 24 + i * 2, 2)), (c) => push(o, chr(c)));
	let s = join('', o);
	return substr(s, 0, length(SEAL_M)) == SEAL_M ? substr(s, length(SEAL_M)) : null;
}
