// 给电脑版的更新说明书签名。私钥从仓库密钥 PC_SIGN_KEY（用户用密码生成器生成的 40 个字符以上的随机串）算出来，不在代码、日志里。
// 公钥由前一步算出来交给打包的机器编进程序（.github/workflows/pc.yml），打包的那台机器碰不到密钥。第一次发布以后把公钥填进 desktop/update.pub，以后密钥换了就会在这里停下。
// node sign.mjs --pub                                                   → 打印公钥
// node sign.mjs <版本> <大小> <sha256> <说明文件> [最低版本] > pc-version.json   → update.pub 里有公钥、又对不上就不签（测试用 PC_SIGN_ANY=1）
// node sign.mjs --check <公钥> <pc-version.json> <安装包> [版本]             → 不要密钥：签名、大小、SHA-256、版本都对才返回 0，打印 SHA-256
import { createECDH, createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto'; import { readFileSync } from 'node:fs';
const die = (m) => { console.error('签名失败：' + m); process.exit(1); }, HEAD = 'openwrt-ai-panel pc update v1\n';
if (process.argv[2] === '--check') {
	const [, , , pub0, jf, ef, want] = process.argv, k = Buffer.from(pub0 || '', 'base64'), no = (m) => { console.error('核对没过：' + m); process.exit(1); }; if (k.length !== 64) no('公钥不对');
	const { info: t, sig: g } = JSON.parse(readFileSync(jf, 'utf8')), key = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: k.subarray(0, 32).toString('base64url'), y: k.subarray(32).toString('base64url') }, format: 'jwk' });
	if (!verify('sha256', Buffer.from(HEAD + t), { key, dsaEncoding: 'ieee-p1363' }, Buffer.from(g, 'base64'))) no('签名对不上这把公钥（PC_SIGN_KEY 换过？换了的话装着旧版的人收不到更新）');
	const j = JSON.parse(t); if (want && j.version !== want.replace(/^v/, '')) no('版本是 ' + j.version);
	if (ef) { const b = readFileSync(ef), h = createHash('sha256').update(b).digest('hex'); if (b.length !== j.size || h !== j.sha256) no('安装包的大小或 SHA-256 对不上'); if (b.subarray(0, 2).toString() !== 'MZ') no('安装包不是 Windows 程序'); }
	console.log(j.sha256); process.exit(0);
}
const raw = String(process.env.PC_SIGN_KEY || '').trim(); if (raw.length < 40) die('没有设置 PC_SIGN_KEY，或者太短（要 40 个字符以上的随机字符串）');
const n = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n, h = BigInt('0x' + createHash('sha512').update('pc-update-key-v1\0' + raw, 'utf8').digest('hex')), d = Buffer.from(((h % (n - 1n)) + 1n).toString(16).padStart(64, '0'), 'hex');
const e = createECDH('prime256v1'); e.setPrivateKey(d); const q = e.getPublicKey().subarray(1), pub = q.toString('base64'), u = (b) => b.toString('base64url');
const [a, size, sha, notes, min] = process.argv.slice(2); if (a === '--pub') { console.log(pub); process.exit(0); }
const had = readFileSync(new URL('../update.pub', import.meta.url), 'utf8').trim(); if (!process.env.PC_SIGN_ANY && had && had !== pub) die('跟 desktop/update.pub 里的公钥对不上');
const ver = String(a || '').replace(/^v/, ''); if (!/^\d+\.\d+\.\d+$/.test(ver) || !(+size > 100000) || !/^[0-9a-f]{64}$/.test(sha || '')) die('参数不对');
const info = JSON.stringify({ version: ver, size: +size, sha256: sha, notes: readFileSync(notes, 'utf8').trim().slice(0, 4000), ...(min ? { min } : {}) });
const sig = sign('sha256', Buffer.from(HEAD + info), { key: createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: u(d), x: u(q.subarray(0, 32)), y: u(q.subarray(32)) }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
console.log(JSON.stringify({ info, sig: sig.toString('base64') }));
