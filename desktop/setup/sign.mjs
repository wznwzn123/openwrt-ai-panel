// 给电脑版的更新说明书签名。私钥从仓库密钥 PC_SIGN_KEY（用户用密码生成器生成的 40 个字符以上的随机串）算出来，不在代码、日志里。
// 公钥在 desktop/update.pub，编进程序。只拿到安装包的大小和 SHA-256 就能签，打包的那台机器碰不到密钥。
// node sign.mjs --pub                                                   → 打印公钥
// node sign.mjs <版本> <大小> <sha256> <说明文件> [最低版本] > pc-version.json   → 跟 update.pub 对不上就不签（测试用 PC_SIGN_ANY=1）
import { createECDH, createHash, createPrivateKey, sign } from 'node:crypto'; import { readFileSync } from 'node:fs';
const die = (m) => { console.error('签名失败：' + m); process.exit(1); }, raw = String(process.env.PC_SIGN_KEY || '').trim(); if (raw.length < 40) die('没有设置 PC_SIGN_KEY，或者太短（要 40 个字符以上的随机字符串）');
const n = 0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551n, h = BigInt('0x' + createHash('sha512').update('pc-update-key-v1\0' + raw, 'utf8').digest('hex')), d = Buffer.from(((h % (n - 1n)) + 1n).toString(16).padStart(64, '0'), 'hex');
const e = createECDH('prime256v1'); e.setPrivateKey(d); const q = e.getPublicKey().subarray(1), pub = q.toString('base64'), u = (b) => b.toString('base64url');
const [a, size, sha, notes, min] = process.argv.slice(2); if (a === '--pub') { console.log(pub); process.exit(0); }
if (!process.env.PC_SIGN_ANY && readFileSync(new URL('../update.pub', import.meta.url), 'utf8').trim() !== pub) die('跟 desktop/update.pub 里的公钥对不上');
const ver = String(a || '').replace(/^v/, ''); if (!/^\d+\.\d+\.\d+$/.test(ver) || !(+size > 100000) || !/^[0-9a-f]{64}$/.test(sha || '')) die('参数不对');
const info = JSON.stringify({ version: ver, size: +size, sha256: sha, notes: readFileSync(notes, 'utf8').trim().slice(0, 4000), ...(min ? { min } : {}) });
const sig = sign('sha256', Buffer.from('openwrt-ai-panel pc update v1\n' + info), { key: createPrivateKey({ key: { kty: 'EC', crv: 'P-256', d: u(d), x: u(q.subarray(0, 32)), y: u(q.subarray(32)) }, format: 'jwk' }), dsaEncoding: 'ieee-p1363' });
console.log(JSON.stringify({ info, sig: sig.toString('base64') }));
