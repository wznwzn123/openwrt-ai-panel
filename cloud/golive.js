// 7.1.1 先发尝鲜版（用户 12/28 19:56：今天就发，官网今天换成新内容、标测试中），2027 年 1 月 1 日 00:00 转正式版：
// - at 以前首页和电脑版页面带「测试中」的字（页面里 <!--BETA-->…<!--/BETA--> 夹着的），到点按服务器时间自己去掉，不用再部署
// - 电脑版的安装包：正式版里还没有时，用 v + ver 那个尝鲜版里的（hub.js pcInfo）
// - 要推后转正式版：改 at，重新部署
// 到点才露面的官网内容（12/28 起没用，site-old.js 是空的；下次要用再做）：
// - 新官网晚上先部署，at 以前访客看到的还是上一版的页面和常见问题（cloud/site-old.js），到点按服务器时间自己换，不用再部署
// - 发布流程「到点转正式版」也读这里的时间（tools/golive.sh），两边不会对不上
// - 下次再要定时换内容：改 at 和 ver，运行 node tools/site-old.mjs <线上官网那版的代码目录>。不要定时：at 写 0，site-old.js 清成空的（同一个脚本不带参数）
export const GO = { at: Date.parse('2027-01-01T00:00:00+08:00'), ver: '7.1.1' };
export const isLive = (t = Date.now()) => t >= GO.at;
export const betaCut = (h, live = isLive()) => (h.includes('<!--BETA-->') ? (live ? h.replace(/<!--BETA-->[\s\S]*?<!--\/BETA-->/g, '') : h.replace(/<!--\/?BETA-->/g, '')) : h);
// 电脑版（Windows）的下载入口：false 时官网不出现 /pc 页面、首页卡片、页脚链接和两条常见问题（改完要重新 node tools/build-site.mjs）。
export const PC_ON = true;
// 跟新版本有关的缓存：不能跨过零点；零点后 1 小时里读到的还是旧版本，就只留几秒，马上再读
const KEYS = /^(?:router-version|app-version-3|pc-version-1|changelog-1|vlist-1|hot-list|clog-hot-|hot-fb-|hot-nx-)/;
export function goTtl(key, ttl, v, t = Date.now()) {
	if (!GO.at || !KEYS.test(key)) return ttl;
	if (t < GO.at) return Math.min(ttl, Math.floor((GO.at - t) / 1000));
	if (t > GO.at + 3600e3 || /^(?:clog-hot-|hot-fb-|hot-nx-)/.test(key)) return ttl;
	const s = JSON.stringify(v), has = key === 'hot-list' ? s.includes('"hot-' + GO.ver + '-0"') : s.includes('"' + GO.ver + '"') || s.includes('"v' + GO.ver + '"');
	return has ? ttl : Math.min(ttl, 3);
}
