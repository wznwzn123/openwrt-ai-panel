// 上网统计「按服务器地址认 App」的来源（6.1，用户 11/30 18:45 弹窗选「按服务器地址认 App」）：
// 每一项 [编号, 中文名, 英文名, 对应的 App 编号（网址表 apps-src.mjs 里的；一个公司好几个 App 或者是云服务的留空，只认到公司）, [AS 号]]
// 地址段来自 ipverse/as-ip-blocks（CC0，每天按 BGP 公告更新、已合并相邻段）。tools/gen-ips.mjs 读这份生成 cloud/ips-data.js。
// 只放自己机房、自己的网络号的公司：大陆的 App 很多放在运营商机房里，地址段认不出来，要靠 DNS 或应用过滤。
// 云服务（腾讯云、阿里云、Azure 这些）上面跑的是别人的服务，所以名字写成「腾讯和腾讯云」，不对应某个 App。
export const ORGS = [
	// 大陆
	['tencent', '腾讯和腾讯云', 'Tencent', '', [45090, 132203, 132591, 133478, 58835, 9390]],
	['alibaba', '阿里巴巴和阿里云', 'Alibaba', '', [37963, 45102, 24429, 134963, 203513, 402205, 402206, 402207]],
	['bytedance', '字节跳动和火山引擎', 'ByteDance', '', [137775, 396986, 137718]],
	['baidu', '百度和百度智能云', 'Baidu', '', [38365, 55967, 45076, 45085, 63728, 63729, 131138, 131139, 131140, 131141, 63288, 133746, 199506]],
	['kuaishou', '快手', 'Kuaishou', 'kuaishou', [55962]],
	['bilibili', '哔哩哔哩', 'Bilibili', 'bilibili', [63828, 140633, 140943]],
	['netease', '网易', 'NetEase', '', [45062, 131659, 137263]],
	['iqiyi', '爱奇艺', 'iQIYI', 'iqiyi', [133865]],
	['youku', '优酷', 'Youku', 'youku', [131233]],
	['sina', '新浪和微博', 'Sina Weibo', '', [37936]],
	['jd', '京东和京东云', 'JD', '', [131486, 137753]],
	['meituan', '美团', 'Meituan', 'meituan', [59025, 63619, 146781]],
	['didi', '滴滴', 'DiDi', 'didi', [139162, 139163, 139164, 139165]],
	['xiaomi', '小米', 'Xiaomi', 'xiaomi', [58836, 58839, 63855, 63915]],
	['qihoo', '360', 'Qihoo 360', '', [55992]],
	['huawei', '华为云', 'Huawei Cloud', '', [55990, 136907, 139124]],
	['kingsoft', '金山云', 'Kingsoft Cloud', '', [59019, 137280, 146791]],
	// 海外
	['apple', '苹果', 'Apple', 'apple', [714, 6185]],
	['google', '谷歌和 YouTube', 'Google', '', [15169, 36040, 43515]],
	['meta', 'Meta', 'Meta', '', [32934]],
	['microsoft', '微软和 Azure', 'Microsoft', '', [8075]],
	['netflix', 'Netflix', 'Netflix', 'netflix', [2906, 40027]],
	['telegram', 'Telegram', 'Telegram', 'telegram', [62041, 59930, 62014, 44907, 211157]],
	['x', 'X（Twitter）', 'X', 'x', [13414, 35995]],
	['tiktok', 'TikTok', 'TikTok', 'tiktok', [138699]],
	['valve', 'Steam', 'Steam', 'steam', [32590]],
	['riot', 'Riot Games', 'Riot Games', 'riot', [6507]],
	['zoom', 'Zoom', 'Zoom', 'zoom', [30103]],
];
