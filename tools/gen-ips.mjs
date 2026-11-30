// 生成「服务器地址 → 公司 / App」公开表 cloud/ips-data.js（6.1 上网统计，用户 11/30 18:45 弹窗选「按服务器地址认 App」）
// 用法：mkdir /tmp/asn && cd /tmp/asn
//       for a in $(node -e "import('<仓库>/tools/ips-src.mjs').then(m=>console.log([...new Set(m.ORGS.flatMap(o=>o[4]))].join(' ')))"); do
//         curl -sS -o $a.json https://raw.githubusercontent.com/ipverse/as-ip-blocks/master/as/$a/aggregated.json; done
//       node tools/gen-ips.mjs /tmp/asn
// 规则：AS 号 90 天里没公告过的（as-ip-blocks 里没有，下载回来是 404）跳过；一个地址段都没有的公司不放；
// 同一个地址段在两个公司里都有，留给前面那个（ips-src.mjs 的顺序）。
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ORGS } from './ips-src.mjs';

const DIR = process.argv[2];
if (!DIR || !fs.existsSync(DIR)) { console.error('用法：node tools/gen-ips.mjs <下载好的 AS 目录>'); process.exit(1); }
const V4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/, V6 = /^[0-9a-f:]+\/\d{1,3}$/;
const seen = new Set(), out = [], skip = [];
for (const [id, name, en, app, asns] of ORGS) {
	const v4 = [], v6 = [];
	for (const a of asns) {
		let j = null;
		try { j = JSON.parse(fs.readFileSync(path.join(DIR, a + '.json'), 'utf8')); } catch (e) { skip.push(a); continue; }
		for (const p of j?.prefixes?.ipv4 || []) { const m = V4.exec(p); if (m && m.slice(1, 5).every((x) => +x < 256) && +m[5] >= 8 && +m[5] <= 32 && !seen.has(p)) { seen.add(p); v4.push(p); } }
		for (const p0 of j?.prefixes?.ipv6 || []) { const p = p0.toLowerCase(); if (V6.test(p) && +p.split('/')[1] >= 16 && +p.split('/')[1] <= 64 && !seen.has(p)) { seen.add(p); v6.push(p); } }
	}
	if (v4.length || v6.length) out.push([id, name, en, app, v4.join(' '), v6.join(' ')]);
	else console.log('没有地址段，不放：' + name);
}
if (skip.length) console.log('90 天没公告、跳过的 AS：' + skip.join(' '));
const body = JSON.stringify(out);
const v = crypto.createHash('sha1').update(body).digest('hex').slice(0, 10);
fs.writeFileSync(new URL('../cloud/ips-data.js', import.meta.url), `// 生成的文件，不要手改：node tools/gen-ips.mjs（来源 tools/ips-src.mjs + ipverse/as-ip-blocks）
// 地址段来自 https://github.com/ipverse/as-ip-blocks ，CC0（公共领域），按 BGP 公告整理
// 每一项 [编号, 名字, 英文名, 对应的 App 编号（空的只认到公司）, IPv4 段（空格分开）, IPv6 段（空格分开）]
export const IPS_V = '${v}';
export const IPS_AT = '${new Date().toISOString().slice(0, 10)}';
export const IPS_ORGS = ${body.replace(/\],\[/g, '],\n[')};
`);
console.log('公司 ' + out.length + ' 个，IPv4 段 ' + out.reduce((n, o) => n + (o[4] ? o[4].split(' ').length : 0), 0) + ' 个，IPv6 段 ' + out.reduce((n, o) => n + (o[5] ? o[5].split(' ').length : 0), 0) + ' 个，' + body.length + ' 字节，版本 ' + v);
