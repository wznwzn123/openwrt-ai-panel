// かぐや 查资料用的网址：天气、新闻标题。路由器一天来拿一次（/api/kysrc），拿不到用自带的那份（src/mcp/56-kynews.uc 的 KYS0，要跟这里一样，测试会核对）。
// 换网址、拿掉一家：改这里，v 加 1，部署官网就行，不用更新面板。
// news：id 编号，n 名字，c 分类（top 要闻 now 最新 world 国际 tech 科技 hk 港台 fin 财经 soc 社会），u RSS 地址（只能 https），h 新闻链接必须在这个域名下，no 标题里有这些字的不要（推广）
// 只取标题、链接、时间，点了去原网站看；用哪几家是用户 12/24 定的，使用条件核对过（私有仓库 docs/1224-待定方案.md 第 7 项）
export const KYSRC = {
	v: 1,
	wx: { f: 'https://api.open-meteo.com/v1/forecast', g: 'https://geocoding-api.open-meteo.com/v1/search' },
	news: [
		{ id: 'cn-top', n: '中国新闻网', c: 'top', u: 'https://www.chinanews.com.cn/rss/importnews.xml', h: 'chinanews.com.cn' },
		{ id: 'cn-now', n: '中国新闻网', c: 'now', u: 'https://www.chinanews.com.cn/rss/scroll-news.xml', h: 'chinanews.com.cn' },
		{ id: 'cn-world', n: '中国新闻网', c: 'world', u: 'https://www.chinanews.com.cn/rss/world.xml', h: 'chinanews.com.cn' },
		{ id: 'cn-fin', n: '中国新闻网', c: 'fin', u: 'https://www.chinanews.com.cn/rss/finance.xml', h: 'chinanews.com.cn' },
		{ id: 'cn-soc', n: '中国新闻网', c: 'soc', u: 'https://www.chinanews.com.cn/rss/society.xml', h: 'chinanews.com.cn' },
		{ id: 'hk-world', n: '香港电台', c: 'world', u: 'https://rthk9.rthk.hk/rthk/news/rss/c_expressnews_cinternational.xml', h: 'rthk.hk' },
		{ id: 'hk-local', n: '香港电台', c: 'hk', u: 'https://rthk9.rthk.hk/rthk/news/rss/c_expressnews_clocal.xml', h: 'rthk.hk' },
		{ id: 'hk-gc', n: '香港电台', c: 'hk', u: 'https://rthk9.rthk.hk/rthk/news/rss/c_expressnews_greaterchina.xml', h: 'rthk.hk' },
		{ id: 'ithome', n: 'IT之家', c: 'tech', u: 'https://www.ithome.com/rss/', h: 'ithome.com', no: '到手价|领券|补贴后|立减|直降|新低|包邮|发车|好价|元起|→|京东|天猫|淘宝|拼多多' },
	],
};
