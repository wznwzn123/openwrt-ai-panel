// 第 42 项（用户 12/26 23:29）：从 7.1.1 起补丁不写 V 几，改成版本号最后一位往上加：7.1.1 的第 1 个补丁写 7.1.2，第 9 个写 7.1.10。
// 只改给人看的写法：发布标签（hot-7.1.1-1）、路由器和官网判断用的「基础版本 + 编号」都不动。6.4.0 和更早的照旧写「6.4.0 V4」。
// 7.1.1 先发尝鲜版、再重新打包（用户 12/28 23:06、12/29 23:5x）：尝鲜期间的 3 个补丁打进了正式版安装包（安装包里 HOT=3，tools/pack.sh 读这里），
// 装到第几个都显示 7.1.1，正式版以后的第 1 个补丁（编号 4）写 7.1.2。以后别的版本也这样发，就在 HOT_IN 里加一行
// 能倒着换算，是因为 7.1.1 以后的正式版最后一位一定是 0（7.2.0 起，release.yml、app-release.yml 核对）。
// 一样的换算另外还有三份：src/panel/39-system.js、src/lib/lib.uc、cloud/admin/src/utils/hotver.ts，改了要一起改（cloud/test/test_hotver.mjs 核对）
export const HOT_IN = { '7.1.1': 3 };
const seg = (v) => String(v || '').replace(/^v/, '').split('.').map((x) => +x || 0);
// 安装包里已经带了前几个补丁（没有就是 0）
export const hotIn = (v) => HOT_IN[String(v || '').replace(/^v/, '')] || 0;
export const hotNew = (v) => { const [a, b, c] = seg(v); return a !== 7 ? a > 7 : b !== 1 ? b > 1 : c >= 1; };
// 7.1.1 + 1、2、3 → 7.1.1；7.1.1 + 4 → 7.1.2；7.2.0 + 1 → 7.2.1；6.4.0 + 4 → 6.4.0 V4；没有补丁就是版本本身
export function hotVer(base, n) {
	const b = String(base || '').replace(/^v/, ''), k = Math.floor(+n) || 0;
	if (k <= 0) return b;
	if (!hotNew(b)) return b + ' V' + k;
	const s = seg(b), i = hotIn(b); return s[0] + '.' + s[1] + '.' + ((s[2] || 0) + (k > i ? k - i : 0));
}
// 单独说第几个补丁：V4、v7.1.2；0 = 正式版原样：V0、v7.1.1 正式版；打进安装包的那几个：v7.1.1 补丁 1
export const hotOne = (base, n) => (hotNew(base) ? 'v' + hotVer(base, n) + (+n > hotIn(base) ? '' : +n > 0 ? ' 补丁 ' + +n : ' 正式版') : 'V' + (+n || 0));
// 倒过来：7.1.2 → { ver: 7.1.1, hot: 4 }；7.1.1 → { ver: 7.1.1, hot: 0 }；6.4.0 V4、6.4.0-4 → { ver: 6.4.0, hot: 4 }；认不出是 null
export function hotOf(t) {
	const m = /^v?(\d{1,3})\.(\d{1,3})\.(\d{1,4})(?:\s*(?:[Vv]|-)\s*(\d{1,4}))?$/.exec(String(t || '').trim());
	if (!m) return null;
	const a = +m[1], b = +m[2], c = +m[3], v = a + '.' + b + '.' + c;
	if (m[4] != null || !hotNew(v)) return { ver: v, hot: +(m[4] || 0) };
	const z = a === 7 && b === 1 ? 1 : 0, r = a + '.' + b + '.' + z;
	return { ver: r, hot: c > z ? c - z + hotIn(r) : 0 };
}
