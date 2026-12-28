// 到点才露面的官网内容（用户 12/26 定：7.1.1 的 GitHub 发布、官网更新、正式版都要 2027 年 1 月 1 日 00:00 整）
// - 新官网晚上先部署，at 以前访客看到的还是上一版的页面和常见问题（cloud/site-old.js），到点按服务器时间自己换，不用再部署
// - 发布流程「到点公开草稿」也读这里的时间（tools/golive.sh），两边不会对不上
// - 下次再要定时换内容：改 at 和 ver，运行 node tools/site-old.mjs <线上官网那版的代码目录>。不要定时：at 写 0，site-old.js 清成空的（同一个脚本不带参数）
export const GO = { at: Date.parse('2027-01-01T00:00:00+08:00'), ver: '7.1.1' };
export const isLive = (t = Date.now()) => t >= GO.at;
// 电脑版（Windows）的下载入口：false 时官网不出现 /pc 页面、首页卡片、页脚链接和两条常见问题（改完要重新 node tools/build-site.mjs）。12/30 看过装机结果由用户定
export const PC_ON = true;
// 跟新版本有关的缓存：不能跨过零点；零点后 1 小时里读到的还是旧版本，就只留几秒，马上再读
const KEYS = /^(?:router-version|app-version-2|pc-version-1|changelog-1|vlist-1|hot-list|clog-hot-|hot-fb-|hot-nx-)/;
export function goTtl(key, ttl, v, t = Date.now()) {
	if (!GO.at || !KEYS.test(key)) return ttl;
	if (t < GO.at) return Math.min(ttl, Math.floor((GO.at - t) / 1000));
	if (t > GO.at + 3600e3 || /^(?:clog-hot-|hot-fb-|hot-nx-)/.test(key)) return ttl;
	const s = JSON.stringify(v), has = key === 'hot-list' ? s.includes('"hot-' + GO.ver + '-0"') : s.includes('"' + GO.ver + '"') || s.includes('"v' + GO.ver + '"');
	return has ? ttl : Math.min(ttl, 3);
}
