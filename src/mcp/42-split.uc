/* ---------------- 6.0 第 69 项：分流——按设备、按软件、按国家和地区，选直连 / 代理 / 某个策略组 ----------------
 * 用户 11/26 定：每个设备 / 软件 / 国家都能选直连、代理（主策略组）或某个策略组；只支持 OpenClash 和 Nikki，别的说清楚不支持；
 * 订阅更新后选的策略组没了：自动改走主策略组并推送（看门狗每分钟查一次，见 split_check）。
 * 顺序：「不走代理」最先，然后设备、软件、国家（同一个连接先按设备算）。
 * OpenClash：生成的规则集放 /etc/openclash/rule_provider/cmcp_sp_*.yaml，自定义规则里放一段（# [cmcp-split] 标记）；
 *   只改了规则集内容时让 OpenClash 重新读规则集，不用重启；多了 / 少了一个去向（要改自定义规则）才要重启，由用户点「现在重启」。
 * Nikki：写进 uci（nikki.mixin.rule=1 + config rule 'cmcp_sp_N'），要重启 Nikki 才生效（用户 11/26 定：先问，点了才重启）。
 * 设备按 IP 认：设了分流的设备自动给固定 IP（dhcp host，cmcp_split=1），去掉分流时删掉自己加的。
 * 用户 11/27 加：能选单个节点（不只是策略组）；自己加网站（site）和软件（capp：名字 + 几个网址）；学习模式（split_learn：记下一台设备几分钟里访问的网站，帮你认出软件用的网址）。
 * 用户 11/28 加（总表 #97）：PassWall 2、PassWall、HomeProxy、SSR Plus+ 也能分流，写法见下面「别的插件」那一段。
 * 测试用：CMCP_SP_KIND（openclash / nikki / none）、CMCP_SP_PROXIES（假的 /proxies 结果文件）、CMCP_SP_DIR、CMCP_SP_CUSTOM、CMCP_SP_CFG、CMCP_SP_RUN */
const SP_F = ETC + '/split.json', SP_DIR = getenv('CMCP_SP_DIR') || '/etc/openclash/rule_provider';
const SP_CUSTOM = getenv('CMCP_SP_CUSTOM') || '/etc/openclash/custom/openclash_custom_rules.list', SP_MARK = '# [cmcp-split]';
// 常用软件：网址后缀（跟着面板更新）；路由器只能按网址认，认不了 App 本身
const SP_APPS_V = 2026122201;
const SP_APPS0 = [
	['chatgpt', 'ChatGPT', ['chat.com', 'sora.com', 'crixet.com', 'openai.com', 'openai.org', 'chatgpt.com', 'chatgpt.site', 'oaistatic.com', 'oaistatsig.com', 'host.livekit.cloud', 'oaiusercontent.com', 'turn.livekit.cloud', 'openaicom.imgix.net', 'chatgpt.livekit.cloud', 'openaiapi-site.azureedge.net', 'openai.com.cdn.cloudflare.net', 'openaiassets.blob.core.windows.net', 'production-openaicom-storage.azureedge.net', 'openaicomproductionae4b.blob.core.windows.net', 'openaicom-api-bdcpf8c6d2e9atf6.z01.azurefd.net']],
	['claude', 'Claude', ['ant.dev', 'clau.de', 'claude.ai', 'claude.app', 'claude.com', 'claude.dev', 'claude.new', 'claude.site', 'antspace.dev', 'anthropic.com', 'anthropic.team', 'claudepages.dev', 'claudestudio.com', 'chatbotclaude.com', 'claudeacademy.com', 'claudemcpclient.com', 'claudemcpcontent.com', 'claudeusercontent.com', 'o1158394.ingest.us.sentry.io', 'servd-anthropic-website.b-cdn.net', 'http-intake.logs.us5.datadoghq.com']],
	['gemini', 'Gemini', ['gemma.ai', 'ai.studio', 'flow.google', 'labs.google', 'opal.google', 'deepmind.com', 'jules.google', 'ai.google.dev', 'gemini.google', 'bard.google.com', 'deepmind.google', 'flow.google.com', 'labs.google.com', 'notebook.google', 'opal.google.com', 'jules.google.com', 'gemini.google.com', 'notebooklm.google', 'antigravity.google', 'gemini.gstatic.com', 'aida.googleapis.com', 'aistudio.google.com', 'generativeai.google', 'notebook.google.com', 'aicode.googleapis.com', 'makersuite.google.com', 'notebooklm.google.com', 'stitch.withgoogle.com', 'antigravity-unleash.goog', 'geller-pa.googleapis.com', 'notebooklm.googleapis.com', 'antigravity.googleapis.com', 'aisandbox-pa.googleapis.com', 'cloudcode-pa.googleapis.com', 'notebooklm-pa.googleapis.com', 'antigravity-pa.googleapis.com', 'labstailwind.pa.googleapis.com', 'cloudaicompanion.googleapis.com', 'geminiweb-pa.clients.google.com', 'robinfrontend-pa.googleapis.com', 'geminiweb-pa.clients6.google.com', 'alkalicore-pa.clients6.google.com', 'appsgenaiserver-pa.googleapis.com', 'daily-cloudcode-pa.googleapis.com', 'generativelanguage.googleapis.com', 'proactivebackend-pa.googleapis.com', 'appsgenaiserver-pa.clients.google.com', 'appsgenaiserver-pa.clients6.google.com', 'alkalimakersuite-pa.clients6.google.com', 'webchannel-alkalimakersuite-pa.clients6.google.com']],
	['youtube', 'YouTube', ['youtube.com', 'youtu.be', 'yt.be', 'googlevideo.com', 'ytimg.com', 'ggpht.com', 'youtube-nocookie.com', 'youtubei.googleapis.com', 'youtube.googleapis.com', 'youtubeembeddedplayer.googleapis.com', 'yt3.googleusercontent.com', 'youtube-ui.l.google.com', 'wide-youtube.l.google.com', 'youtubekids.com', 'youtubegaming.com', 'youtubeeducation.com', 'withyoutube.com']],
	['netflix', 'Netflix', ['netflix.com', 'netflix.net', 'nflxvideo.net', 'nflximg.net', 'nflximg.com', 'nflxext.com', 'nflxso.net', 'nflxsearch.net', 'netflix.ca', 'netflix.com.edgesuite.net', 'fast.com']],
	['disney', 'Disney+', ['disneyplus.com', 'disney-plus.net', 'dssott.com', 'bamgrid.com', 'starott.com', 'disneystreaming.com', 'streamingdisney.net', 'disney.com', 'disneynow.com', 'disneyaccount.com', 'disneyplus.bn5x.net']],
	['spotify', 'Spotify', ['scdn.co', 'pscdn.co', 'spoti.fi', 'spotify.com', 'spotify.link', 'byspotify.com', 'tospotify.com', 'spotify.design', 'spotifycdn.com', 'spotifycdn.net', 'spotifyjobs.com', 'spotifycodes.com', 'lifeatspotify.com', 'spotifycharts.com', 'spotifyforbrands.com', 'spotifyforvendors.com', 'spotify-everywhere.com', 'spotify.map.fastly.net', 'spotify.map.fastlylb.net', 'spotify.com.edgesuite.net', 'audio-ak-spotify-com.akamaized.net', 'heads-ak-spotify-com.akamaized.net', 'audio4-ak-spotify-com.akamaized.net', 'heads4-ak-spotify-com.akamaized.net', 'cdn-spotify-experiments.conductrics.com']],
	['telegram', 'Telegram', ['t.me', 'tx.me', 'tg.dev', 'ton.org', 'graph.org', 'telega.one', 'telegra.ph', 'telesco.pe', 'contest.com', 'telegram.me', 'comments.app', 'fragment.com', 'tdesktop.com', 'telegram.dog', 'telegram.org', 'toncenter.com', 'quiz.directory', 'telegram.space', 'usercontent.dev', 'cdn-telegram.org', 'telegram-cdn.org']],
	['x', 'X（Twitter）', ['t.co', 'x.com', 'pscp.tv', 'vine.co', 'twimg.com', 'twttr.com', 'twttr.net', 'twvid.com', 'twitter.jp', 'twitpic.com', 'twitter.biz', 'twitter.com', 'twtrdns.net', 'periscope.tv', 'tellapart.com', 'tweetdeck.com', 'twitterinc.com', 'twitterstat.us', 'twitteroauth.com', 'twittercommunity.com', 'twitter.map.fastly.net', 'cms-twdigitalassets.com', 'twitterflightschool.com']],
	['meta', 'Facebook / Instagram / WhatsApp', ['facebook.com', 'facebook.net', 'fbcdn.net', 'fb.com', 'fb.me', 'fb.gg', 'fb.watch', 'fbsbx.com', 'messenger.com', 'm.me', 'instagram.com', 'cdninstagram.com', 'ig.me', 'threads.net', 'threads.com', 'whatsapp.com', 'whatsapp.net', 'wa.me', 'meta.com']],
	['tiktok', 'TikTok', ['muscdn.com', 'musical.ly', 'tiktok.com', 'tiktokv.eu', 'tiktokv.us', 'tiktokw.eu', 'tiktokw.us', 'tiktokd.net', 'tiktokd.org', 'tiktokv.com', 'bytedapm.com', 'ttcdn-us.com', 'tiktokcdn.com', 'ttlivecdn.com', 'ttwstatic.com', 'tik-tokapi.com', 'tiktok-row.net', 'tiktokminis.us', 'tiktokshop.com', 'tiktokvapp.com', 'ttoverseaus.net', 'tiktok-minis.com', 'tiktokcdn-eu.com', 'tiktokcdn-us.com', 'tiktokeu-cdn.com', 'tiktokrow-cdn.com', 'tiktokstaticb.com', 'tiktokglobalshopv.com', 'tiktokv.com.edgekey.net', 'tiktokv.com.edgesuite.net', 'tiktokcdn.com.akamaized.net', 'tiktokcdn.com.edgesuite.net', 'roovza.inapps.appsflyersdk.com', 'tiktokcdn-us.com.edgesuite.net', 'p16-tiktokcdn-com.akamaized.net', 'roovza.skadsdk.appsflyersdk.com', 'roovza-launches.appsflyersdk.com', 'roovza.launches.appsflyersdk.com', 'p16-tiktok-dm-sticker-sign-sg.ibyteimg.com', 'byteoversea.com', 'ibytedtos.com']],
	['github', 'GitHub', ['gh.io', 'git.io', 'atom.io', 'ghcr.io', 'ghe.com', 'repo.new', 'github.ai', 'github.io', 'github.com', 'github.dev', 'github.blog', 'github.career', 'githubapp.com', 'myoctocat.com', 'dependabot.com', 'githubnext.com', 'octocaptcha.com', 'github.community', 'githubassets.com', 'githubstatus.com', 'opensource.guide', 'githubpreview.dev', 'githubsupport.com', 'thegithubshop.com', 'githubuniverse.com', 'githubhackathon.com', 'githubusercontent.com', 'github-api.arkoselabs.com', 'github-cloud.s3.amazonaws.com', 'productionresultssa0.blob.core.windows.net', 'productionresultssa1.blob.core.windows.net', 'productionresultssa2.blob.core.windows.net', 'productionresultssa3.blob.core.windows.net', 'productionresultssa4.blob.core.windows.net', 'productionresultssa5.blob.core.windows.net', 'productionresultssa6.blob.core.windows.net', 'productionresultssa7.blob.core.windows.net', 'productionresultssa8.blob.core.windows.net', 'productionresultssa9.blob.core.windows.net', 'productionresultssa10.blob.core.windows.net', 'productionresultssa11.blob.core.windows.net', 'productionresultssa12.blob.core.windows.net', 'productionresultssa13.blob.core.windows.net', 'productionresultssa14.blob.core.windows.net', 'productionresultssa15.blob.core.windows.net', 'productionresultssa16.blob.core.windows.net', 'productionresultssa17.blob.core.windows.net', 'productionresultssa18.blob.core.windows.net', 'productionresultssa19.blob.core.windows.net', 'github-production-user-asset-6210df.s3.amazonaws.com', 'github-production-release-asset-2e65be.s3.amazonaws.com', 'github-production-repository-file-5c1aeb.s3.amazonaws.com', 'github-production-repository-image-32fea6.s3.amazonaws.com', 'github-production-upload-manifest-file-7fdce7.s3.amazonaws.com']],
	['google', 'Google', ['google.com', 'googleapis.com', 'gstatic.com', 'googleusercontent.com', 'google.com.hk', 'google.com.tw', 'google.co.jp', 'google.com.sg', 'g.co', 'goo.gl', 'gvt1.com', 'gvt2.com', 'gvt3.com', '1e100.net', 'withgoogle.com', 'google.dev', 'android.com', 'chrome.com', 'chromium.org', 'blogger.com', 'blogspot.com', 'appspot.com', 'firebaseio.com', 'googletagmanager.com', 'google-analytics.com', 'recaptcha.net', 'xn--ngstr-lra8j.com', 'ggpht.com']],
	['steam', 'Steam', ['steampowered.com', 'steamcommunity.com', 'steamstatic.com', 'steamcontent.com', 'steamserver.net', 'steamusercontent.com', 'steam-chat.com', 'steam-api.com', 'steamgames.com', 'steamdeck.com', 's.team', 'steam.tv', 'valvesoftware.com', 'steamcdn-a.akamaihd.net', 'steamcommunity-a.akamaihd.net', 'steamstore-a.akamaihd.net', 'steamuserimages-a.akamaihd.net', 'steamusercontent-a.akamaihd.net', 'steamvideo-a.akamaihd.net', 'steampipe.akamaized.net', 'steambroadcast.akamaized.net']],
	['apple', 'Apple', ['apple.com', 'icloud.com', 'icloud-content.com', 'mzstatic.com', 'cdn-apple.com', 'me.com', 'mac.com', 'itunes.com', 'aaplimg.com', 'appleid.com', 'apple.news', 'apple-mapkit.com', 'apple-dns.net', 'apple.co', 'apple-cloudkit.com']],
	['microsoft', 'Microsoft', ['microsoft.com', 'live.com', 'live.net', 'office.com', 'office.net', 'office365.com', 'outlook.com', 'microsoftonline.com', 'msftconnecttest.com', 'msftncsi.com', 'windowsupdate.com', 'windows.com', 'windows.net', 'bing.com', 'bing.net', 'msn.com', 'sharepoint.com', 'onedrive.com', '1drv.com', '1drv.ms', 'skype.com', 'msauth.net', 'msftauth.net', 'msedge.net', 's-microsoft.com', 's-msft.com', 'visualstudio.com', 'copilot.com', 'aka.ms']],
	['bilibili', '哔哩哔哩', ['bilibili.com', 'bilivideo.com', 'bilivideo.cn', 'hdslb.com', 'biliapi.net', 'biliapi.com', 'biliimg.com', 'b23.tv', 'bilibili.cn', 'bilibili.tv', 'biliintl.com', 'biligame.com', 'bilicdn1.com', 'bilicdn2.com', 'bilicdn3.com', 'bilicdn4.com', 'bilicdn5.com', 'acgvideo.com', 'upos-hz-mirrorakam.akamaized.net'], 1],
	['douyin', '抖音', ['douyin.com', 'douyinvod.com', 'douyincdn.com', 'douyinpic.com', 'douyinstatic.com', 'douyinliving.com', 'douyinec.com', 'douyinpay.com', 'iesdouyin.com', 'idouyinvod.com', 'idouyinpic.com', 'idouyinstatic.com', 'idouyinliving.com', 'amemv.com', 'amemv.net', 'amemv.cn', 'snssdk.com'], 1],
	['wechat', '微信', ['weixin.qq.com', 'wechat.com', 'wx.qq.com', 'servicewechat.com', 'weixinbridge.com', 'wechatpay.com', 'qpic.cn', 'qlogo.cn'], 1],
	['taobao', '淘宝 / 支付宝', ['taobao.com', 'tmall.com', 'tmall.hk', 'tb.cn', 'tbcdn.cn', 'taobaocdn.com', 'alicdn.com', 'alipay.com', 'alipayobjects.com'], 1]];
// 远程数据（热补丁带来的 /etc/claude-mcp/remote.json 里的 split_apps）有就用它：网址变了、加新软件不用发版本。格式不对就用上面写死的
// 路由器的正则（musl）碰到 {1,80} 这种次数限制特别慢：一次 8 毫秒，改成 + 再看长度只要 0.15 毫秒（用户 11/29 报分流加载慢，在用户路由器上量的）。
// 这个文件里循环里用的正则一律不写 {m,n}，用下面这几个
const sp_w = (s, rx, n) => length(s) && length(s) <= n && !!match(s, rx);
// 网址：每一段 1–63 个字母数字和横线（不以横线开头结尾），至少两段，总长不超过 253；tld：最后一段要字母开头、至少 2 个字
function sp_host_ok(d, tld) {
	if (type(d) != 'string' || !length(d) || length(d) > 253) return false;
	let ps = split(d, '.');
	if (length(ps) < 2) return false;
	for (let x in ps) if (!sp_w(x, /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/, 63)) return false;
	return !tld || (length(ps[length(ps) - 1]) >= 2 && !!match(ps[length(ps) - 1], /^[a-z]/));
}
// 每一项 [编号, 名字, [网址], null, 1 = 国内软件]；格式不对返回 null
const SP_L20 = ETC + '/split_apps.json';
function sp_l20(r) {
	if (type(r) != 'array') return null;
	let out = [];
	for (let a in r) {
		if (type(a) != 'array' || !sp_w('' + a[0], /^[a-z0-9_-]+$/, 30) || !length('' + a[1]) || type(a[2]) != 'array') return null;
		for (let d in a[2]) if (!sp_w('' + d, /^[a-z0-9.-]+$/, 80)) return null;
		push(out, [a[0], substr('' + a[1], 0, 40), a[2], null, a[3] ? 1 : 0]);
	}
	return length(out) ? out : null;
}
// 三份里用版本号大的（12/23）：程序里写死的、热补丁带来的 remote.json、每 7 天从官网拿的 split_apps.json。remote.json 没写版本号的（以前的写法）照旧优先
let SP_A0 = null;
function sp_apps0() {
	if (SP_A0) return SP_A0;
	let best = sp_l20(SP_APPS0), v = SP_APPS_V, r = cmcp_readj(ETC + '/remote.json', null), l = sp_l20(r?.split_apps);
	if (l && (r.split_v == null || +r.split_v > v)) { best = l; v = r.split_v == null ? 9007199254740991 : +r.split_v; }
	let w = cmcp_readj(SP_L20, null);
	if (type(w) == 'object' && +w.v > v) { l = sp_l20(w.l); if (l) best = l; }
	return (SP_A0 = best);
}
// 再加上从官网「网址 → App」表里选过的软件（选的时候把网址存进 split.json 的 appd：表在内存盘里，重启没了也不影响已经设好的分流）
function sp_apps(o) {
	let l = slice(sp_apps0()), have = {};
	for (let a in l) have[a[0]] = 1;
	let ad = type(o?.appd) == 'object' ? o.appd : {};
	for (let id in ad) if (!have[id] && type(ad[id]?.doms) == 'array' && length(ad[id].doms)) push(l, [id, '' + (ad[id].name ?? id), ad[id].doms, true]);
	return l;
}
/* 官网公开的「网址 → App」表（用户 11/28 选「官网放公开表 路由器下载对照」）：GET 官网 /api/apps，放内存盘 /tmp/cmcp_apps.json（约 230 KB，只有一份），
   面板一打开分流就来要，没有或者超过一天就当场下载；7 天没人用看门狗删掉；
   只下载、不上传任何东西（访问记录不出路由器）。识别软件对照、软件页搜索都用它。下载不下来 10 分钟后再试。测试用 CMCP_SP_TBL（文件）、CMCP_SP_HUB（官网地址） */
const SP_TBL = getenv('CMCP_SP_TBL') || '/tmp/cmcp_apps.json';
function sp_tbl_clean(j) {
	if (type(j) != 'object' || type(j.apps) != 'array' || !sp_w('' + (j.v ?? ''), /^[a-f0-9]+$/, 40) || length('' + j.v) < 6) return null;
	let cats = {}, apps = [];
	for (let k in (type(j.cats) == 'object' ? j.cats : {})) if (sp_w(k, /^[a-z]+$/, 10)) cats[k] = substr('' + j.cats[k], 0, 12);
	for (let a in j.apps) {
		if (length(apps) >= 1500) break;
		if (type(a) != 'array' || !sp_w('' + a[0], /^[a-z0-9_]+$/, 30) || type(a[1]) != 'string' || !length(a[1]) || type(a[5]) != 'array' || !cats[a[3]]) continue;
		let ds = filter(slice(a[5], 0, 800), (d) => sp_host_ok(d));
		if (length(ds)) push(apps, [a[0], substr(a[1], 0, 40), substr('' + (a[2] ?? ''), 0, 80), a[3], substr('' + (a[4] ?? ''), 0, 120), ds]);
	}
	return length(apps) ? { v: j.v, cats, apps, bv: +j.bv || 0, b: sp_l20(j.b) } : null;
}
// fetch：没有或者超过一天就下载；now：面板打开分流时要的，不管上次失败没有，马上下载（用户 11/28：打开分流就要马上读到，不能点几次才出来）
// 用过就记一下（.used），看门狗 7 天没人用就删掉（用户 11/28：不要一直占着内存）
function sp_tbl(fetch, now) {
	let st = stat(SP_TBL), o = st ? cmcp_readj(SP_TBL, null) : null, fl = SP_TBL + '.fail';
	if (fetch && (!o || time() - st.mtime > 86400) && (now || time() - (stat(fl)?.mtime ?? 0) > 600)) {
		let hub = getenv('CMCP_SP_HUB') || CL.ann_hub(), tmp = SP_TBL + '.dl';
		sh(sprintf('curl -sf -m 15 -o %s %s', shq(tmp), shq(hub + '/api/apps')));
		let n = sp_tbl_clean(cmcp_readj(tmp, null));
		unlink(tmp);
		// 内置软件的网址（b）另存到闪存：比现在的新才写（12/23）
		if (n?.b && n.bv > SP_APPS_V && n.bv > (+cmcp_readj(SP_L20, {})?.v || 0)) { cmcp_writej(SP_L20, { v: n.bv, l: map(n.b, (a) => [a[0], a[1], a[2], a[4]]) }); SP_A0 = null; }
		if (n) { delete n.b; delete n.bv; cmcp_writej(SP_TBL, n); writefile(SP_TBL + '.v', n.v); o = n; unlink(fl); }
		else writefile(fl, '1');
	}
	if (type(o) != 'object' || type(o.apps) != 'array') return null;
	if (fetch) writefile(SP_TBL + '.used', '');
	return o;
}
// 给面板：整张表（面板按版本存在手机里，版本一样就只回「没变」）
P.split_apps = function(a) {
	let t = sp_tbl(true, true);
	if (!t) return { err: '下载官网的软件表失败 请稍后重试' };
	if (a?.v && a.v == t.v) return { v: t.v, same: true };
	return t;
};
const SP_GEO = [['CN', '中国大陆'], ['HK', '香港'], ['TW', '台湾'], ['JP', '日本'], ['KR', '韩国'], ['SG', '新加坡'], ['US', '美国'], ['GB', '英国'], ['DE', '德国'], ['FR', '法国'], ['CA', '加拿大'], ['AU', '澳大利亚'], ['RU', '俄罗斯'], ['IN', '印度'], ['TH', '泰国'], ['MY', '马来西亚'], ['VN', '越南']];
function sp_read() { let o = cmcp_readj(SP_F, {}); if (type(o) != 'object') o = {}; for (let k in ['dev', 'app', 'geo', 'fam', 'site', 'capp', 'appd']) if (type(o[k]) != 'object') o[k] = {}; return o; }
// 每一条分流的去向：[种类, 编号, 去向]（设备、软件、国家、自己加的网站和软件）
function sp_each(o) { let l = []; for (let k in ['dev', 'app', 'geo', 'site', 'capp']) for (let id in o[k]) { let v = o[k][id]; push(l, [k, id, k == 'dev' || k == 'capp' ? v?.t : v]); } return l; }
// 用的哪个插件：OpenClash、Nikki 看 Clash 接口；PassWall 2、PassWall、HomeProxy、SSR Plus+ 看正在用的（cmcp-proxy active，在跑的优先）
const SP_PXN = { openclash: 'OpenClash', nikki: 'Nikki', passwall2: 'PassWall 2', passwall: 'PassWall', homeproxy: 'HomeProxy', shadowsocksr: 'SSR Plus+' };
const sp_clash = (k) => k == 'openclash' || k == 'nikki';
function sp_kind() {
	let k = getenv('CMCP_SP_KIND');
	if (k != null) return k == 'none' ? null : k;
	let a = px_detect()?.active;
	if (SP_PXN[a] && !sp_clash(a)) return a;
	let c = CL.clash_ctl();
	return c?.id == 'openclash' || c?.id == 'nikki' ? c.id : null;
}
function sp_run(cmd) { let f = getenv('CMCP_SP_RUN'); if (f) { let h = fs_open(f, 'a'); if (h) { h.write(cmd + '\n'); h.close(); } return; } bg(cmd); }
/* ---- 别的插件（用户 11/28 定，总表 #97）：PassWall 2、PassWall、HomeProxy、SSR Plus+ ----
 * 去向记的是节点的名字（跟 Clash 一样）：订阅更新后节点的编号会变，名字一般不变；写的时候再换成编号
 * PassWall / PassWall 2：主节点要是「分流」类型。规则写成 shunt_rules 'cmcp_sp_N'（设备用 source、网址用 domain:、国家用 geoip:），分流节点里 cmcp_sp_N = 去向；
 *   放在所有分流规则最前面（用户 11/28 选：插件自带的「Proxy」这种大规则会先接走）。主节点不是分流类型：先问一次，点了新建分流节点 cmcp_shunt（默认走原来的节点）换上去
 * HomeProxy：路由模式是「自定义路由」时写 routing_rule 'cmcp_sp_N'（也放最前面）；选单个节点用你建过的路由节点，没有就建 cmcp_rn_*。
 *   别的路由模式只能直连 / 代理（要改成自定义路由得连 DNS 一起改，改错了全家断网，不自动改）：设备写 control 的 MAC 列表，网址写 direct_list.txt / proxy_list.txt
 * SSR Plus+：只能直连 / 代理：设备写 access_control 的 lan_bp_ips / lan_fp_ips，网址写 white.list / black.list
 * 列表里面板加了哪些记在 split_px.json，只增删自己加的，你原来就有的不动；这些列表文件不能写注释（HomeProxy 会把每一行都当成网址）
 * 测试用：CMCP_SP_PXDIR（插件文件的根目录，代替 /）、CMCP_SP_INITD（插件启动脚本的目录） */
const SP_R = getenv('CMCP_SP_PXDIR') ?? '';
const sp_lab = (s, k) => '' + (s?.[k] || s?.['.name'] || '');
function sp_pw(kind) {
	let secs = uci_load(kind) ?? [], g = null, by = {}, nodes = [];
	for (let s in secs) {
		if (s['.type'] == 'global') { if (!g) g = s; }
		else if (s['.type'] == 'nodes') { by[s['.name']] = s; push(nodes, s); }
	}
	// 新版 PassWall 的主节点叫 node，老版叫 tcp_node
	let opt = g && g.node == null && g.tcp_node != null ? 'tcp_node' : 'node', mid = g?.[opt], mn = by[mid];
	return { secs, g, by, nodes, opt, mid, main: mn, shunt: mn?.protocol == '_shunt' };
}
// 老版本的 PassWall 分流规则没有「来源」：不能按设备分。看装着的生成配置的程序里有没有读 source（找不到这个文件当成能）
function sp_pw_src(kind, st) {
	let f = SP_R + '/usr/lib/lua/luci/' + kind + '/' + (lc('' + (st.main?.type ?? '')) == 'sing-box' ? 'util_sing-box.lua' : 'util_xray.lua'), s = readfile(f);
	return s == null || index(s, 'e.source') >= 0;
}
function sp_hp() {
	let secs = uci_load('homeproxy') ?? [], by = {}, nodes = [], rns = [], rules = [];
	for (let s in secs) {
		by[s['.name']] = s;
		let t = s['.type'];
		if (t == 'node') push(nodes, s); else if (t == 'routing_node') push(rns, s); else if (t == 'routing_rule') push(rules, s);
	}
	let mode = by.config?.routing_mode ?? 'bypass_mainland_china';
	return { secs, by, nodes, rns, rules, custom: mode == 'custom', ctl: by.control ?? {}, dout: by.routing?.default_outbound };
}
function sp_ssr() {
	let secs = uci_load('shadowsocksr') ?? [], by = {}, g = null, ac = null;
	for (let s in secs) { by[s['.name']] = s; if (s['.type'] == 'global' && !g) g = s; if (s['.type'] == 'access_control' && !ac) ac = s; }
	return { secs, by, g, ac };
}
// 这个插件能做到什么：node 能选单个节点、dev 能按设备、geo 能按国家、two 只有直连 / 代理（lim 是给你看的原因）、need 要先换成分流节点
function sp_cap(kind) {
	if (sp_clash(kind)) return { node: true, dev: true, geo: true };
	if (kind == 'passwall' || kind == 'passwall2') {
		let st = sp_pw(kind);
		return { node: true, dev: st.shunt ? sp_pw_src(kind, st) : true, geo: true, need: st.shunt ? null : 'shunt', cur: st.main ? sp_lab(st.main, 'remarks') : '' };
	}
	if (kind == 'homeproxy') {
		let h = sp_hp();
		return h.custom ? { node: true, dev: true, geo: false } : { node: false, dev: true, geo: false, two: true, lo: h.ctl.lan_proxy_mode == 'listed_only', lim: 'HomeProxy 当前的路由模式仅支持直连或代理\n如需选择节点 请在 HomeProxy 中将路由模式改为「自定义路由」' };
	}
	if (kind == 'shadowsocksr') return { node: false, dev: true, geo: false, two: true, lim: 'SSR Plus+ 仅支持直连或代理' };
	return {};
}
// 「绕过中国大陆」开着没有（用户 11/29 00:0x 定的清单）：开着时大陆 IP 的连接不进插件，分流选代理对它们不生效。
// fix：ocpass = 软件、网站的网址写进 OpenClash 的「不绕过」名单（DNS 经过 dnsmasq 才有用：用防火墙转发 DNS 的 OpenClash 不看这个名单）；
//      pwproxy = 写进 PassWall 的代理列表（排在中国列表前面，要开着「使用代理列表」）；list = HomeProxy、SSR Plus+ 本来就写进它们的代理列表；null = 修不了（Nikki）
// 不管哪种：自己查 DNS 的 App（微博这类）连大陆 IP 的那部分照样直连（网址名单靠路由器的 DNS 才认得出 IP）
function sp_byp(kind) {
	let e = getenv('CMCP_SP_BYP');
	if (e != null) { try { return json(e); } catch (er) { return { on: false }; } }
	let g = (k) => '' + (uci_get(k) ?? '');
	if (kind == 'openclash') return g('openclash.config.china_ip_route') == '1' ? { on: true, fix: g('openclash.config.enable_redirect_dns') != '2' ? 'ocpass' : null } : { on: false };
	if (kind == 'nikki') return g('nikki.proxy.bypass_china_mainland_ip') == '1' || g('nikki.proxy.bypass_china_mainland_ip6') == '1' ? { on: true, fix: null } : { on: false };
	if (kind == 'passwall') return g('passwall.@global[0].chn_list') == 'direct' ? { on: true, fix: g('passwall.@global[0].use_proxy_list') == '0' ? null : 'pwproxy' } : { on: false };
	if (kind == 'homeproxy') return g('homeproxy.config.routing_mode') == 'bypass_mainland_china' ? { on: true, fix: 'list' } : { on: false };
	if (kind == 'shadowsocksr') return g('shadowsocksr.@global[0].run_mode') == 'router' ? { on: true, fix: 'list' } : { on: false };
	return { on: false };
}
// 能选的去向：groups（PassWall 的负载均衡、自动选择节点，HomeProxy 的路由节点）、nodes（单个节点）、main（「代理」走的那个，没有 = null）
function sp_px_list(kind) {
	let gs = [], ns = [], seen = {}, mg0 = null;
	let nd = (n) => { if (length(n) && !seen[n]) { seen[n] = 1; push(ns, { n, d: 0, reg: CL.node_meta(n).reg }); } };
	if (kind == 'passwall' || kind == 'passwall2') {
		let st = sp_pw(kind);
		for (let s in st.nodes) {
			let p = '' + (s.protocol ?? ''), n = sp_lab(s, 'remarks');
			if (seen[n] || p == '_shunt' || p == '_iface') continue;
			if (p == '_balancing' || p == '_urltest') { seen[n] = 1; push(gs, n); } else if (!match(p, /^_/)) nd(n);
		}
		let m = st.by[st.shunt ? st.main.default_node : st.mid];
		mg0 = m && m.protocol != '_shunt' ? sp_lab(m, 'remarks') : null;
	} else if (kind == 'homeproxy') {
		let h = sp_hp();
		if (h.custom) {
			for (let r in h.rns) { let n = sp_lab(r, 'label'); if (r.enabled == '1' && !match(r['.name'], /^cmcp_rn_/) && !seen[n]) { seen[n] = 1; push(gs, n); } }
			for (let s in h.nodes) nd(sp_lab(s, 'label'));
			let r = h.by[h.dout];
			mg0 = r?.['.type'] == 'routing_node' ? sp_lab(r, 'label') : null;
		} else {
			let mn = h.by.config?.main_node;
			mg0 = mn && mn != 'nil' ? (mn == 'urltest' ? '自动选择' : sp_lab(h.by[mn] ?? { '.name': mn }, 'label')) : null;
		}
	} else if (kind == 'shadowsocksr') {
		let x = sp_ssr(), gsv = x.g?.global_server;
		mg0 = gsv && gsv != 'nil' ? sp_lab(x.by[gsv] ?? { '.name': gsv }, 'alias') : null;
	}
	return { groups: gs, nodes: slice(ns, 0, 500), main: mg0 };
}
// 现在有哪些策略组（null = 读不到：插件没在跑）
// 一次请求里只问一次（split_set 校验、写规则、再 split_get，以前要问 /proxies 四五次，节点多时很慢：用户 11/29 报分流加载慢）
let SP_PXC = null, SP_PVC = null;
function sp_proxies() {
	if (SP_PXC) return SP_PXC.v;
	let f = getenv('CMCP_SP_PROXIES'), v = null;
	if (f) v = cmcp_readj(f, null)?.proxies;
	else try { v = api('GET', '/proxies', null, 5)?.proxies; } catch (e) {}
	SP_PXC = { v };
	return v;
}
function sp_groups() {
	let k = sp_kind();
	if (k && !sp_clash(k)) return sp_px_list(k).groups;
	let p = sp_proxies();
	if (type(p) != 'object') return null;
	let order = p.GLOBAL?.all ?? keys(p), out = [];
	for (let n in order) if (n != 'GLOBAL' && index(n, ',') < 0 && n == trim(n) && re_all(p[n]?.type ?? '', /^(Selector|URLTest|Fallback|LoadBalance|Relay)$/)) push(out, n);
	return out;
}
// 订阅合集（proxy-providers）里的节点：规则里不能直接写它们（OpenClash 会跳过这条自定义规则，Nikki 会起不来），不让单独选、也不当候选。
// 读不到（老内核没有这个接口）当成没有。测试用 CMCP_SP_PROVIDERS（假的 /providers/proxies 结果）
// 订阅合集（proxy-providers）里的节点名：/providers/proxies 很大（用户路由器上 950 KB，取 + 解析要 0.5 秒，11/29 量的），
// 节点名单（/proxies 的名字）没变就用上次算的，10 分钟过期；存在 /var/run（只有 root 能写）。测试用 CMCP_SP_PVF 指定缓存文件
const SP_PVF = getenv('CMCP_SP_PVF') || ((getenv('CMCP_SP_PROXIES') || getenv('CMCP_SP_PROVIDERS')) ? null : '/var/run/cmcp_sp_prov.json');
function sp_prov_nodes() {
	if (SP_PVC) return SP_PVC;
	let f = getenv('CMCP_SP_PROVIDERS'), r = null, out = {};
	let p = SP_PVF ? sp_proxies() : null, sig = type(p) == 'object' ? join('\n', sort(keys(p))) : null;
	if (sig) {
		let c = cmcp_readj(SP_PVF, null);
		if (type(c) == 'object' && c.sig == sig && type(c.names) == 'object' && time() - (+c.at || 0) < 600 && +c.at <= time()) { SP_PVC = c.names; return SP_PVC; }
	}
	if (f) r = cmcp_readj(f, null);
	// 12/02：只要节点名，先去掉测速历史再解析（1.1 MB 的订阅整个解析要几十 MB，每 10 分钟一次）
	else try { r = api('GET', '/providers/proxies', null, 5, PV_SLIM); } catch (e) {}
	for (let k in (type(r?.providers) == 'object' ? r.providers : {})) {
		let pv = r.providers[k];
		if (k == 'default' || pv?.vehicleType == 'Compatible') continue;
		for (let x in (type(pv?.proxies) == 'array' ? pv.proxies : [])) if (x?.name) out[x.name] = 1;
	}
	// 取到了才记（取不到下次再取）
	if (sig && type(r?.providers) == 'object') { writefile(SP_PVF + '.tmp', sprintf('%J', { sig, at: time(), names: out })); rename(SP_PVF + '.tmp', SP_PVF); }
	SP_PVC = out;
	return out;
}
// 单个节点（用户 11/27：能选机场里的节点）：不是策略组、不是直连 / 拒绝这些内置的。名字里有逗号的写不进规则，不列。带延迟和地区（按地区分组显示）
function sp_nodes() {
	let k = sp_kind();
	if (k && !sp_clash(k)) return sp_px_list(k).nodes;
	let p = sp_proxies();
	if (type(p) != 'object') return null;
	let order = p.GLOBAL?.all ?? keys(p), out = [], seen = {}, pvn = sp_prov_nodes();
	// 正则放在循环外面：函数里的正则每执行一次重新编译一次（11/29，节点多时每个都编两次）
	let RT = /^(Selector|URLTest|Fallback|LoadBalance|Relay|Direct|Reject|RejectDrop|Pass|Compatible|Dns)$/i, RN = /^(DIRECT|REJECT|REJECT-DROP|PASS|COMPATIBLE)$/;
	for (let n in order) {
		let x = p[n];
		if (seen[n] || n == 'GLOBAL' || index(n, ',') >= 0 || n != trim(n) || type(x) != 'object') continue; // 逗号、两头有空格的名字写进规则后内核认不出来
		if (re_all(x.type ?? '', RT) || re_all(n, RN)) continue;
		seen[n] = 1;
		let h = type(x.history) == 'array' ? x.history : [], d = length(h) ? +(h[length(h) - 1]?.delay ?? 0) : 0;
		push(out, { n, d: d > 0 ? d : 0, reg: CL.node_meta(n).reg, ...(pvn[n] ? { p: 1 } : {}) });
		if (length(out) >= 500) break;
	}
	return out;
}
// 能选的去向（策略组 + 节点）现在还在不在；读不到（插件没在跑）返回 null
function sp_names() {
	let g = sp_groups(); if (g == null) return null;
	let l = slice(g); for (let x in (sp_nodes() ?? [])) push(l, x.n);
	return l;
}
// 家里局域网的名字（.lan 这些）不是网址：DNS 查不到时手机会自动补 .lan 再查一次，识别软件把 claude.ai.lan 当成了网址（12/23 用户路由器上加成了 ai.lan）
const SP_LAN = /(^|\.)(lan|local|localdomain|home|internal|arpa)$/;
// 网址：去掉 http://、路径、端口、开头的 www. 和 *.；只收像样的域名
function sp_dom(d) {
	d = lc(trim('' + (d ?? '')));
	d = replace(d, /^[a-z]+:\/\//, ''); d = replace(d, /[\/?#:].*$/, ''); d = replace(d, /^(\*\.|\.)+/, ''); d = replace(d, /^www\./, '');
	return sp_host_ok(d, true) && !match(d, SP_LAN) ? d : null;
}
// 双引号里的 \U0001F1F9、\u53f0、\xNN（有的订阅和 OpenClash 自己这样写表情和中文）
function sp_uesc(t) {
	if (index(t, '\\') < 0) return t;
	return replace(t, /\\(U([0-9A-Fa-f]{8})|u([0-9A-Fa-f]{4})|(["\\\/]))/g, (m, a, b, c, e) => e ? e : uchr(hex(b || c)));
}
// 插件没在跑时：从配置文件里读策略组的名字（订阅更新后起不来，就靠这个发现组没了）
function sp_cfg_groups(kind) {
	if (kind && !sp_clash(kind)) return sp_px_list(kind).groups;
	let f = getenv('CMCP_SP_CFG') ?? (kind == 'nikki' ? '/etc/nikki/run/config.yaml' : uci_get('openclash.config.config_path'));
	let s = f ? readfile(f) : null;
	if (!s) return null;
	let out = [], inside = false;
	for (let l in split(s, '\n')) {
		if (match(l, /^proxy-groups:/)) { inside = true; continue; }
		if (!inside) continue;
		if (match(l, /^[A-Za-z]/)) break;
		let x = match(l, /^[ \t]*-[ \t]*\{?[ \t]*name:[ \t]*("([^"]*)"|'([^']*)'|([^,}]+))/);
		if (x) push(out, trim(x[2] != null ? sp_uesc(x[2]) : x[3] ?? x[4] ?? ''));
	}
	return out;
}
// 主策略组：节点自动切换选的那个；没选过或者组没了，跟节点自动换一样自动认（兜底规则一路跟到选着节点的「手动选择」组）；
// 插件没在跑（问不到接口）时用配置文件里第一个组
function sp_main(groups) {
	let k = sp_kind();
	if (k && !sp_clash(k)) return sp_px_list(k).main;
	let a = cmcp_readj(ETC + '/autosw.json', {})?.group, p = sp_proxies();
	if (a && index(groups ?? [], a) >= 0 && (!p || p[a]?.type == 'Selector')) return a;
	if (type(p) == 'object') { let m = CL.main_group(p, a); if (m && index(groups ?? [], m) >= 0) return m; }
	for (let n in (groups ?? [])) if (!p || p[n]?.type == 'Selector') return n;
	return null;
}
// 同地区同名：名字去掉编号后一样（用户 11/28：「台湾03 专线 3x」只换「台湾01 专线 3x」「台湾02 专线 3x」）。
// 倍率（3x、×2、2倍）不算编号，倍率不同不算同名；名字里只剩编号不一样的才算
function sp_fam(n) {
	// 倍率先换成字母（0→a … 9→j），后面把剩下的数字（编号）都换成 #
	// 11/28 机场命名测试查出来：「×」是多字节字符，放进 [] 里 musl / glibc 都按字节认，会把编号认成倍率（「香港 01 ×3」和「香港 02 ×3」不算同名）——先换成 x；
	// 「倍率:0.5」要先认（不然「01 倍率」的 01 会被当成倍率）；「Box 3」这种字母后面的 x 不是倍率
	let mk = (v) => '<R' + replace('' + (+v), /[0-9]/g, (c) => chr(97 + +c)) + '>';
	let r = replace('' + n, /×/g, 'x');
	r = replace(r, /倍率[ ]*(:|：)?[ ]*([0-9]+(\.[0-9]+)?)/g, (m, c, v) => mk(v));
	r = replace(r, /(^|[^A-Za-z])[xX][ ]*([0-9]+(\.[0-9]+)?)/g, (m, p, v) => p + mk(v));
	r = replace(r, /([0-9]+(\.[0-9]+)?)[ ]*([xX]([^A-Za-z]|$)|倍)/g, (m, v, d, s, t) => mk(v) + (t ?? ''));
	return replace(r, /[0-9]+/g, '#');
}
// 候选（用户 11/28：先同名、再同地区，同地区都挂了不换）：{ s: 同名的, r: 同地区别的节点 }，各最多 8 个；names 里的策略组不算（认不出地区）
function sp_sibs(n, names) {
	let f = sp_fam(n), reg = CL.node_meta(n).reg, out = { s: [], r: [] };
	for (let x in names) {
		if (x == n) continue;
		if (f != '' + n && sp_fam(x) == f) { if (length(out.s) < 8) push(out.s, x); }
		else if (reg && reg != '?' && CL.node_meta(x).reg == reg && length(out.r) < 8) push(out.r, x);
	}
	return out;
}
const sp_sib_all = (sb) => type(sb) == 'object' ? [...(sb.s ?? []), ...(sb.r ?? [])] : (type(sb) == 'array' ? sb : []);
function sp_target(t, mg) { return t == 'DIRECT' ? 'DIRECT' : t == 'PROXY' ? mg : t; }
// MAC → IP：固定 IP 优先，然后是 DHCP 分配记录
function sp_ipmap() {
	let m = {};
	try { let lm = lease_map(); for (let ip in lm) if (lm[ip]?.mac) m[lm[ip].mac] = ip; } catch (e) {}
	for (let s in (uci_load('dhcp') ?? [])) if (s['.type'] == 'host' && s.ip) for (let x in as_list(s.mac)) m[lc(x)] = s.ip;
	return m;
}
// MAC → 这台设备现在的公网 IPv6（11/28 适配：手机多半用 IPv6 上网，只写 IPv4 的设备规则管不到它）。只要全球地址（2 和 3 开头），每台最多 8 个；测试用 CMCP_SP_NEIGH6
function sp_ip6map() {
	let f = getenv('CMCP_SP_NEIGH6'), out = f ? (readfile(f) ?? '') : (sh('ip -6 neigh show 2>/dev/null').out ?? ''), m = {};
	for (let l in split(out, '\n')) {
		let x = mac17(match(l, /^([23][0-9a-fA-F:]+) .*lladdr ([0-9a-fA-F:]+)/), 2);
		if (!x || match(l, /FAILED|INCOMPLETE/)) continue;
		let mac = lc(x[2]);
		m[mac] ??= [];
		if (length(m[mac]) < 8 && index(m[mac], lc(x[1])) < 0) push(m[mac], lc(x[1]));
	}
	for (let k in m) m[k] = sort(m[k]);
	return m;
}
// 按「设备 → 软件 → 国家」、每种按去向分好的规则。
// 软件和网站（12/23 改）：同一个网址写了两遍的只留先加的（网站 > 自己加的软件 > 软件）；范围小的排在范围大的前面——
// 以前按去向合成一组、谁先出现谁在前，ChatGPT 和 Google 选 A、Gemini 选 B 时 google.com 跟着 ChatGPT 排到了 Gemini 前面，gemini.google.com 走了 A。
// lv：这个网址外面还包着几层去向不一样的网址；没有这种情况的都是 0，规则跟以前一模一样（升级后不用重启插件）
function sp_rules(o, mg) {
	let out = [], all = [], T = {}, L = {}, oc = sp_kind() == 'openclash';
	// 先记下所有条目，再分组：节点连不上（o.nd）时它的条目改放进换到的同名节点那一组，分组和名字不变（只换规则集内容，不用重启 OpenClash）
	let add = (k, t, line) => push(all, { k, t, line, lv: 0 });
	// 家里局域网的名字不写，但占着它去向的那一组（空的）：以前加错的 .lan 去掉以后别的规则不挪位置，升级完不用重启 OpenClash
	let addd = (t, dm) => { if (T[dm] != null) return; if (match(dm, SP_LAN)) return oc && add('a', t, null); T[dm] = sp_target(t, mg) ?? ''; push(all, { k: 'a', t, line: 'DOMAIN-SUFFIX,' + dm, lv: 0, dm }); };
	// 设备现在的固定 IP 优先（改了局域网网段，固定 IP 跟着搬了），没有再用设的时候记下的
	let ipm = length(o.dev ?? {}) ? sp_ipmap() : {};
	// IPv6：只给 OpenClash 加（地址变了每分钟检查时只换规则集内容，不用重启）；Nikki 改规则要重启，地址又常变，不加
	let ip6 = oc && (length(o.dev ?? {}) || length(o.fam ?? {})) ? sp_ip6map() : {};
	for (let mac in o.dev) {
		let d = o.dev[mac], ip = ipm[mac] || d?.ip;
		if (ip) { if (d) d.ip = ip; add('d', d.t, 'SRC-IP-CIDR,' + ip + '/32'); }
		for (let a in (ip6[mac] ?? [])) add('d', d.t, 'SRC-IP-CIDR,' + a + '/128');
	}
	// 按家人一键不走代理（用户 11/25）：他名下的设备（包括以后认领的）都直连；单独给某台设备设过的按设备的来
	if (length(o.fam)) {
		// 先占好「设备 → 直连」这一组（可以是空的）：以后家人多了设备只换规则集内容，不用重启 OpenClash
		add('d', 'DIRECT', null);
		let own = own_load(), ip = sp_ipmap();
		for (let mac in own) if (own[mac]?.ok && o.fam[own[mac].uid] && !o.dev[mac]) {
			if (ip[mac]) add('d', 'DIRECT', 'SRC-IP-CIDR,' + ip[mac] + '/32');
			for (let a in (ip6[mac] ?? [])) add('d', 'DIRECT', 'SRC-IP-CIDR,' + a + '/128');
		}
	}
	for (let dm in o.site) if (o.site[dm]) addd(o.site[dm], dm);
	for (let id in o.capp) { let c = o.capp[id]; if (c?.t) for (let dm in (c.doms ?? [])) addd(c.t, dm); }
	for (let a in sp_apps(o)) if (o.app[a[0]]) for (let dm in a[2]) addd(o.app[a[0]], dm);
	for (let g in SP_GEO) if (o.geo[g[0]]) add('g', o.geo[g[0]], 'GEOIP,' + g[0]);
	// 往外一层层找最近的那个也设了的网址：去向一样就不用再写，不一样就排到它前面
	let lvl, mx = 0;
	lvl = (d) => {
		if (L[d]) return L[d];
		let r = { lv: 0, dup: false }, p = d, i;
		while ((i = index(p, '.')) >= 0) {
			p = substr(p, i + 1);
			if (T[p] == null) continue;
			let q = lvl(p);
			r = T[p] == T[d] ? { lv: q.lv, dup: true } : { lv: q.lv + 1, dup: false };
			break;
		}
		return (L[d] = r);
	};
	for (let e in all) if (e.dm) { let r = lvl(e.dm); e.lv = r.lv; e.dup = r.dup; if (r.lv > mx) mx = r.lv; }
	all = filter(all, (e) => !e.dup);
	let grp = (e, to) => { if (!to) return null; for (let x in out) if (x.kind == e.k && x.lv == e.lv && x.to == to) return x; let g = { kind: e.k, lv: e.lv, to, lines: [] }; push(out, g); return g; };
	let mk = (l) => {
		for (let e in l) grp(e, sp_target(e.t, mg));
		// 选了单个节点的那一类，先占好同地区同名节点（去掉编号后一样）的组（可以是空的）：节点连不上时条目挪过去只换内容，不用重启 OpenClash（用户 11/28）
		// 只给 OpenClash 占：它会跳过写了不存在节点的自定义规则（订阅里同名节点没了也起得来）；Nikki 换节点本来就要重启，不占
		if (oc) for (let e in l) if (index(o.nk ?? [], e.t) >= 0) for (let sb in sp_sib_all((o.sib ?? {})[e.t])) grp(e, sb);
	};
	mk(filter(all, (e) => e.k == 'd'));
	for (let v = mx; v >= 0; v--) mk(filter(all, (e) => e.k == 'a' && e.lv == v));
	mk(filter(all, (e) => e.k == 'g'));
	for (let e in all) if (e.line) { let nd = (o.nd ?? {})[e.t], g = grp(e, type(nd) == 'object' && nd.to ? nd.to : sp_target(e.t, mg)); if (g) push(g.lines, e.line); }
	let n = 0;
	for (let g in out) g.name = sprintf('cmcp_sp_%s%d', g.kind, n++);
	return out;
}
// OpenClash：自定义规则里自己那一段 + 规则集文件。返回要不要重启；内容变了的规则集记在 SP_CHG（只让 OpenClash 重新读这几个）
let SP_CHG = [], SP_NE = {};
// 自定义规则「rules:」那一段的结束位置（下一个顶格的键之前）；有 MATCH 就放在它前面
function sp_oc_insert(s, rl) {
	let ls = split(s, '\n'), i = 0, n = length(ls);
	while (i < n && !re_all(ls[i], /^rules:[ \t]*$/)) i++;
	if (i >= n) return s;
	let at = i + 1;
	for (let j = i + 1; j < n; j++) {
		let l = ls[j];
		if (match(l, /^[A-Za-z_-]+:/)) break;               // 下一个顶格的键
		if (match(l, /^[ \t]*-[ \t]*['"]?MATCH,/)) { at = j; break; }
		if (match(l, /^[ \t]*-/)) at = j + 1;
	}
	return join('\n', [...slice(ls, 0, at), ...split(replace(rl, /\n$/, ''), '\n'), ...slice(ls, at)]);
}
// 分流那段在不在你自己写的规则前面（自定义规则「优先匹配」框里，分流的行后面还有不是面板加的规则）
function sp_oc_order_bad() {
	let ls = split(readfile(SP_CUSTOM) ?? '', '\n'), inr = false, seen = false;
	for (let l in ls) {
		if (re_all(l, /^rules:[ \t]*$/)) { inr = true; continue; }
		if (match(l, /^[A-Za-z_-]+:/)) { inr = false; continue; }
		if (!inr || !match(l, /^[ \t]*-/)) continue;
		if (index(l, SP_MARK) >= 0) seen = true;
		else if (seen && index(l, '[cmcp-') < 0 && !match(l, /MATCH,/)) return true;
	}
	return false;
}
// 去掉自定义规则里分流那几行。规则集声明（rule-providers 里）有 4 行：名字那行带标记，下面 3 行缩进更深；一起去掉
function sp_oc_strip(s) {
	let skip = 0;
	return join('\n', filter(split(s, '\n'), (l) => {
		if (skip > 0) { if (match(l, /^[ \t][ \t][ \t][ \t][ \t]*(type|behavior|path):/)) { skip--; return false; } skip = 0; }
		if (index(l, SP_MARK) >= 0) { skip = match(l, /^[ \t]+cmcp_sp_/) ? 3 : 0; return false; }
		return true;
	}));
}
// 自定义规则里的一行。节点名带「空格#」「: 」的要加引号，不然 YAML 当成注释或者键值：「香港 #1」变成「香港」，「香港: 01」让整份自定义规则都读不了（12/23）
function sp_oc_ln(g) {
	let r = 'RULE-SET,' + g.name + ',' + g.to;
	return '- ' + (match(g.to, /( #|: |:$)/) ? "'" + replace(r, /'/g, "''") + "'" : r) + ' ' + SP_MARK;
}
// 规则集文件：只写变了的，记在 SP_CHG
function sp_oc_files(rules) {
	mkdir(SP_DIR);
	let old = split(trim(sh('ls ' + shq(SP_DIR) + ' 2>/dev/null').out ?? ''), '\n'), want = {};
	SP_CHG = []; SP_NE = {};
	for (let g in rules) if (length(g.lines)) SP_NE[g.name] = 1;
	for (let g in rules) want[g.name + '.yaml'] = '# 由路由器面板「分流」自动生成，不要手动修改\n' + (length(g.lines) ? 'payload:\n' + join('', map(g.lines, (l) => '  - ' + l + '\n')) : 'payload: []\n');
	for (let f in old) if (re_all(f, /^cmcp_sp_[dag][0-9]+\.yaml$/) && !want[f]) unlink(SP_DIR + '/' + f);
	for (let f in want) if (readfile(SP_DIR + '/' + f) != want[f]) { writefile(SP_DIR + '/' + f, want[f]); push(SP_CHG, replace(f, /\.yaml$/, '')); }
}
// 让 OpenClash 马上重新读变了的规则集（不断网）。返回 false：有内容的那一组它还没有（刚加的，还没重启过），要重启才生效
function sp_oc_reload() {
	let bad = false;
	if (getenv('CMCP_SP_PROXIES')) { // 测试：重新读了哪些写进文件；CMCP_SP_MISS = 跑着的配置里没有的那几组
		if (getenv('CMCP_SP_RELOAD')) writefile(getenv('CMCP_SP_RELOAD'), join('\n', SP_CHG));
		for (let n in split(getenv('CMCP_SP_MISS') ?? '', ',')) if (index(SP_CHG, n) >= 0 && SP_NE[n]) bad = true;
		if (getenv('CMCP_SP_HCFG')) { let s = readfile(getenv('CMCP_SP_HCFG')) ?? ''; for (let n in SP_CHG) if (SP_NE[n] && index(s, n + ':') < 0) bad = true; }
		return !bad;
	}
	for (let n in SP_CHG) try { api('PUT', '/providers/rules/' + n, null, 10); } catch (e) { if (SP_NE[n]) bad = true; }
	if (bad) try { api('GET', '/version', null, 5); } catch (e) { return true; } // 没在跑：下次启动自己会读
	return !bad;
}
// 自定义规则里分流那几行跟应该写的一不一样（只看自己的行，不管你把别的规则加在前面还是后面）
function sp_oc_cmp(rules) {
	let ls = split(readfile(SP_CUSTOM) ?? '', '\n'), cur = filter(ls, (l) => index(l, SP_MARK) >= 0 && match(l, /^- '?RULE-SET,cmcp_sp_/));
	return { have: length(cur), same: join('\n', cur) == join('\n', map(rules, sp_oc_ln)) && length(filter(ls, (l) => index(l, SP_MARK) >= 0 && match(l, /^[ \t]+cmcp_sp_[a-z0-9]+:/))) == length(rules) };
}
// 自定义规则里现在写着的那几组：[{ name, kind, to, n 编号 }]；有一行认不出就返回 null（整段重写）
function sp_oc_cur() {
	let out = [];
	for (let l in split(readfile(SP_CUSTOM) ?? '', '\n')) {
		if (index(l, SP_MARK) < 0 || !match(l, /^- '?RULE-SET,cmcp_sp_/)) continue;
		let r = trim(substr(l, 2, length(l) - 2 - length(SP_MARK)));
		if (substr(r, 0, 1) == "'") r = replace(substr(r, 1, length(r) - 2), /''/g, "'");
		let a = split(r, ','), nm = a[1] ?? '', to = join(',', slice(a, 2));
		if (!re_all(nm, /^cmcp_sp_[dag][0-9]+$/) || sp_oc_ln({ name: nm, to }) != l) return null;
		push(out, { name: nm, kind: substr(nm, 8, 1), to, n: +substr(nm, 9) });
	}
	return out;
}
/* 能不挪就不挪（用户 12/23 14:2x「为什么要重启，我没改东西啊」）：以前每次都从 0 重新编号，删掉一个软件，后面的组全往前挪一位，就要重启 OpenClash。
   现在一个名字只对一个去向，编号只往上加（split.json 的 nx），不回头用：跑着的 OpenClash 里这个名字指的一定还是这个去向，随时能重新读，不会走错。
   已经写着的组留在原来的位置，没用到的留空；要加的排到同一类的最后面。返回 { rules, add: 加了有内容的组（要重启才生效）, nx }。
   空的组（先占好的同地区节点、家人直连）加进去不用重启，真要用到时 sp_oc_reload 会发现跑着的里面还没有。
   范围小的优先（lv 有好几层）时先后不能乱：现在的位置排不出来就整段换新的名字重写。drop：没用到的组去掉（马上要重启时用） */
function sp_oc_lay(o, rules, drop) {
	let cur = sp_oc_cur(), nx = +(o.nx ?? 0), lvs = {}, used = {}, miss = [], lo = 0, hi = -1, lv = null;
	for (let c in (cur ?? [])) if (c.n >= nx) nx = c.n + 1;
	// 旧版本写的、还没重启：同一个名字在跑着的配置里可能是别的去向，全部换新名字
	let fresh = cur == null || (o.pending && o.nx == null);
	if (o.pending && o.nx == null && nx < 500) nx = 500; // 旧版本每次都从 0 编号，跑着的里面可能有更大的编号：跳开
	if (nx > 9000) { nx = 0; fresh = true; }
	for (let g in rules) if (g.kind == 'a') lvs[g.lv] = 1;
	let multi = length(keys(lvs)) > 1;
	if (!fresh) for (let g in rules) {
		if (g.kind == 'a' && multi && g.lv !== lv) { lo = hi + 1; lv = g.lv; }
		let at = -1;
		for (let i = 0; i < length(cur); i++) if (!used[i] && cur[i].kind == g.kind && cur[i].to == g.to && (g.kind != 'a' || i >= lo)) { at = i; break; }
		if (at < 0) { if (!multi || length(g.lines)) push(miss, g); continue; }
		used[at] = g;
		if (g.kind == 'a' && at > hi) hi = at;
	}
	if (multi && length(filter(miss, (g) => g.kind == 'a'))) fresh = true;
	let mk = (g) => ({ name: sprintf('cmcp_sp_%s%d', g.kind, nx++), kind: g.kind, to: g.to, lines: g.lines }), out = [];
	if (fresh) out = map(rules, mk);
	else {
		miss = map(miss, mk);
		for (let k in ['d', 'a', 'g']) {
			for (let i = 0; i < length(cur); i++) if (cur[i].kind == k && (used[i] || !drop)) push(out, { name: cur[i].name, kind: k, to: cur[i].to, lines: used[i]?.lines ?? [] });
			for (let g in miss) if (g.kind == k) push(out, g);
		}
	}
	return { rules: out, add: length(filter(fresh ? out : miss, (g) => length(g.lines))) > 0, nx };
}
function sp_oc_write(rules) {
	sp_oc_files(rules);
	let s = readfile(SP_CUSTOM);
	if (s == null) s = 'rules:\n';
	s = sp_oc_strip(s);
	let rl = join('', map(rules, (g) => sp_oc_ln(g) + '\n'));
	let pv = join('', map(rules, (g) => sprintf('  %s: %s\n    type: file\n    behavior: classical\n    path: ./rule_provider/%s.yaml\n', g.name, SP_MARK, g.name)));
	if (length(rules)) {
		if (!match(s, /(^|\n)rules:[ \t]*(\n|$)/)) die('自定义规则文件中没有「rules:」行 未修改');
		// 放在你自己写的规则后面（用户 11/28：覆写里自己写的优先），MATCH 前面；「不走代理」那行照样最先
		s = sp_oc_insert(s, rl);
		if (match(s, /(^|\n)rule-providers:[ \t]*\n/)) s = replace(s, /(^|\n)rule-providers:[ \t]*\n/, (m, p1) => p1 + 'rule-providers:\n' + pv);
		else s = 'rule-providers:\n' + pv + s;
	}
	let before = readfile(SP_CUSTOM);
	if (s == before) return false;
	if (before != null && !getenv('CMCP_SP_KIND')) oc_backup_file('custom', SP_CUSTOM);
	writefile(SP_CUSTOM + '.cmcp_tmp', s);
	rename(SP_CUSTOM + '.cmcp_tmp', SP_CUSTOM);
	if (!getenv('CMCP_SP_KIND')) { let c = ucur(); if (c.get('openclash', 'config', 'enable_custom_clash_rules') != '1') { c.set('openclash', 'config', 'enable_custom_clash_rules', '1'); c.commit('openclash'); } }
	return true;
}
// 一次改很多条 uci：写成文件交给 uci batch。以前拼成一条命令，Nikki 里网址超过 475 个左右就超过 128 KB，保存失败（12/23）；batch 里某一行失败不报错，写完要自己核对
function sp_ubatch(cmds, cfg) {
	let f = '/tmp/cmcp_uci.' + rand_str(8), U = conf().uci;
	writefile(f, join('\n', cmds) + '\ncommit ' + cfg + '\n');
	let r = sh(sprintf('%s batch < %s', U, shq(f)));
	unlink(f);
	return r;
}
// Nikki：uci 里的规则（会放到所有规则最前面）。返回要不要重启。keep：每分钟检查时用，你后来加的规则排到了后面不管（撞了才挪，split_check 里另外处理）
function sp_nk_write(rules, keep) {
	let U = conf().uci, cur = uci_load('nikki') ?? [], cmds = [], old = [], nw = [];
	for (let s in cur) if (s['.type'] == 'rule' && match(s['.name'], /^cmcp_sp_/)) push(old, sprintf('%s|%s|%s', s.type, s.matcher, s.node));
	for (let g in rules) for (let l in g.lines) { let p = split(l, ','); push(nw, sprintf('%s|%s|%s', p[0], join(',', slice(p, 1)), g.to)); }
	// 用户 11/28：你自己的规则优先——我们的要排在你所有规则后面；你后来又加了规则（排到我们后面）就重写一次
	let seenMine = false, bad = false;
	for (let s in cur) if (s['.type'] == 'rule') { if (match(s['.name'], /^cmcp_sp_/)) seenMine = true; else if (seenMine) bad = true; }
	if ((!bad || keep) && join('\n', old) == join('\n', nw)) return false;
	for (let s in cur) if (s['.type'] == 'rule' && match(s['.name'], /^cmcp_sp_/)) push(cmds, 'delete ' + shq('nikki.' + s['.name']));
	let i = 0;
	for (let x in nw) {
		let p = split(x, '|'), id = 'nikki.cmcp_sp_' + i++;
		push(cmds, 'set ' + shq(id + '=rule'), 'set ' + shq(id + '.enabled=1'), 'set ' + shq(id + '.type=' + p[0]), 'set ' + shq(id + '.matcher=' + p[1]), 'set ' + shq(id + '.node=' + p[2]));
		if (p[0] == 'GEOIP' || p[0] == 'SRC-IP-CIDR') push(cmds, 'set ' + shq(id + '.no_resolve=0'));
	}
	if (length(nw)) push(cmds, 'set ' + shq('nikki.mixin.rule=1'));
	let r = sp_ubatch(cmds, 'nikki'), ok = 0;
	for (let s in (uci_load('nikki') ?? [])) if (s['.type'] == 'rule' && match(s['.name'], /^cmcp_sp_/) && length(s.node ?? '')) ok++;
	if (r.code != 0 || ok != length(nw)) { sh(U + ' revert nikki'); die('保存失败 ' + (trim(r.out ?? '') || '仅写入 ' + ok + ' 条')); }
	return true;
}
/* 你在覆写里自己写的规则（用户 11/28：自动认出来、显示在分流里；跟分流撞了按你写的走；点「交给分流管」才搬过来）
   OpenClash：自定义规则两个框（上面「优先匹配」= f1，下面「候补匹配」= f2）里不是面板加的那些行；Nikki：uci 里不是面板加的 rule。
   每条 { k: 编号（f1:行号 / f2:行号 / nk:段名）, ty, v, t: 去向, tag: 行尾「# [名字]」, src, pri: 比分流优先（f1 和 Nikki 是，f2 排在订阅规则后面不是） } */
const SP_CUSTOM2 = getenv('CMCP_SP_CUSTOM2') || '/etc/openclash/custom/openclash_custom_rules_2.list';
function sp_own_parse(l) {
	let m = re_all(l, /^[ \t]*-[ \t]*['"]?([A-Z][A-Z0-9-]*),([^,'"#]+),([^,'"#]+)(,no-resolve)?['"]?[ \t]*(#.*)?$/);
	if (!m) return null;
	let tag = match(m[5] ?? '', /#[ \t]*\[([^\]]+)\]/); if (tag && length(tag[1]) > 30) tag = null;
	return { ty: m[1], v: trim(m[2]), t: trim(m[3]), tag: tag ? trim(tag[1]) : '' };
}
function sp_own(kind) {
	let out = [];
	if (kind == 'openclash') {
		for (let fx in [['f1', SP_CUSTOM], ['f2', SP_CUSTOM2]]) {
			let ls = split(readfile(fx[1]) ?? '', '\n'), inr = false;
			for (let i = 0; i < length(ls) && length(out) < 300; i++) {
				let l = ls[i];
				if (re_all(l, /^rules:[ \t]*$/)) { inr = true; continue; }
				if (match(l, /^[A-Za-z_-]+:/)) { inr = false; continue; }
				if (!inr || index(l, '[cmcp-') >= 0 || match(l, /^[ \t]*#/)) continue;
				let r = sp_own_parse(l);
				// 编号用规则内容（不用行号：中间文件被改过、行号会变）
				if (r && r.ty != 'MATCH') push(out, { k: fx[0] + ':' + r.ty + ',' + r.v + ',' + r.t, ...r, src: fx[0], pri: fx[0] == 'f1' });
			}
		}
	} else if (kind == 'nikki') {
		for (let x in (uci_load('nikki') ?? [])) if (x['.type'] == 'rule' && !match(x['.name'], /^cmcp_sp_/) && x.enabled != '0' && x.type && x.matcher && x.node && length(out) < 300)
			push(out, { k: 'nk:' + x['.name'], ty: x.type, v: x.matcher, t: x.node, tag: '', src: 'nk', pri: true });
	}
	return out;
}
// 分流的一条设置跟你自己写的撞没撞：网址一样、或者你写的包住了它（全撞），或者它包住了你写的（部分撞）；设备看固定 IP
function sp_dcov(a, b) { return a == b || substr(a, -length(b) - 1) == '.' + b; } // a 在 b 里面
function sp_conflicts(o, own) {
	let ov = {}, doms = [], ips = {};
	for (let x in own) if (x.pri) {
		if (x.ty == 'DOMAIN-SUFFIX' || x.ty == 'DOMAIN') push(doms, x);
		else if (x.ty == 'SRC-IP-CIDR' && match(x.v, /\/32$/)) ips[replace(x.v, /\/32$/, '')] = x;
	}
	let chk = (key, ds) => {
		for (let d in ds) for (let x in doms) {
			let full = sp_dcov(d, x.v), part = !full && x.ty == 'DOMAIN-SUFFIX' && sp_dcov(x.v, d);
			if (full || part) { let e = ov[key]; if (!e || (full && e.part)) ov[key] = { t: x.t, v: x.v, part: !full }; }
		}
	};
	for (let d in o.site) if (o.site[d]) chk('site:' + d, [d]);
	for (let id in o.capp) if (o.capp[id]?.t) chk('capp:' + id, o.capp[id].doms ?? []);
	for (let a in sp_apps(o)) if (o.app[a[0]]) chk('app:' + a[0], a[2]);
	for (let mac in o.dev) { let ip = o.dev[mac]?.ip; if (ip && ips[ip]) ov['dev:' + mac] = { t: ips[ip].t, v: ip, part: false }; }
	return ov;
}
// 写规则；返回 { restart: 要不要重启插件 }
// 选了具体策略组的才让看门狗每分钟查（split.grp）
function sp_mark(o) {
	let any = false;
	// 设了任何分流都每分钟查一次：规则被整份覆盖了要补回（11/27 全面检查第 13 条），选的策略组 / 节点没了要改走主策略组
	for (let x in sp_each(o)) if (x[2]) any = true;
	if (length(o.fam)) any = true; // 家人新认领的设备、IP 变了，看门狗每分钟补上
	if (any) writefile(ETC + '/split.grp', '1'); else unlink(ETC + '/split.grp');
}
/* ---- 别的插件：写规则、备份、重启后检查（说明见上面「别的插件」那一段） ---- */
const SP_PXS = ETC + '/split_px.json', SP_BAK = ETC + '/split_bak', SP_PURGED = ETC + '/split.purged'; // split.purged：卸载时清掉了写进插件的规则（见 sp_purge）
let SP_SJ0 = null; // 这次改之前的 split.json（备份用：分流设置要跟插件设置一起退回）
function sp_pxs() { let o = cmcp_readj(SP_PXS, {}); return type(o) == 'object' ? o : {}; }
function sp_uci(cmds, cfg) {
	if (!length(cmds)) return;
	// 分成几段，每段不超过 60 KB（一条命令最长 128 KB）；中间失败就放弃这次的改动
	let U = conf().uci, part = [], n = 0, run = () => {
		if (!length(part)) return;
		let r = sh(join(' && ', part));
		if (r.code != 0) { sh(U + ' revert ' + cfg); die('保存失败 ' + trim(r.err ?? r.out ?? '')); }
		part = []; n = 0;
	};
	for (let c in cmds) { c = U + ' ' + c; if (n + length(c) > 60000) run(); push(part, c); n += length(c) + 4; }
	push(part, U + ' commit ' + cfg);
	run();
}
// 要备份的文件：插件的 uci 配置，HomeProxy、SSR Plus+ 还有网址列表
function sp_bak_files(kind) {
	let l = [[ucdir() + '/' + kind, 'cfg']];
	if (kind == 'homeproxy') push(l, [SP_R + '/etc/homeproxy/resources/direct_list.txt', 'dl'], [SP_R + '/etc/homeproxy/resources/proxy_list.txt', 'pl']);
	if (kind == 'shadowsocksr') push(l, [SP_R + '/etc/ssrplus/white.list', 'wl'], [SP_R + '/etc/ssrplus/black.list', 'bl']);
	return l;
}
// 改插件设置前备份。还没重启的改动只备份一次：起不来时放回去的是最后一次能用的设置
// 同一次请求里只备份一次（split_prep 先改主节点再写规则：第二次备份会把改过的当成原来的）
let SP_BAKD = {};
function sp_bak(kind) {
	if (SP_BAKD[kind]) return;
	SP_BAKD[kind] = true;
	let b = SP_BAK + '/' + kind, sj = SP_SJ0 ?? readfile(SP_F), pend = false;
	try { pend = !!json(sj ?? '{}')?.pending; } catch (e) {}
	if (pend && stat(b + '/.ok')) return;
	mkdir(SP_BAK); mkdir(b);
	for (let f in [...sp_bak_files(kind), [SP_PXS, 'px']]) { let x = readfile(f[0]); if (x != null) writefile(b + '/' + f[1], x); else unlink(b + '/' + f[1]); }
	if (sj != null) writefile(b + '/split', sj); else unlink(b + '/split');
	writefile(b + '/.ok', '' + time());
}
// 重启插件。别的插件：重启前在跑、30 秒内没起来，就放回备份（插件设置和分流设置）再重启、推送
function sp_restart_cmd(kind) {
	if (kind == 'nikki') return '/etc/init.d/nikki restart';
	if (kind == 'openclash') return '/etc/init.d/openclash restart';
	let b = SP_BAK + '/' + kind, init = (getenv('CMCP_SP_INITD') ?? '/etc/init.d') + '/' + kind, px = SBIN + '/cmcp-proxy', nm = SP_PXN[kind] ?? kind, cp = [];
	for (let f in [...sp_bak_files(kind), [SP_PXS, 'px'], [SP_F, 'split']]) push(cp, sprintf('if [ -f %s ]; then cp %s %s; else rm -f %s; fi', shq(b + '/' + f[1]), shq(b + '/' + f[1]), shq(f[0]), shq(f[0])));
	return sprintf('was=0; %s running %s && was=1; %s restart >/dev/null 2>&1; ', px, kind, shq(init)) +
		sprintf('if [ $was = 1 ] && [ -f %s ]; then i=0; while [ $i -lt 30 ]; do sleep 1; i=$((i+1)); %s running %s && break; done; ', shq(b + '/.ok'), px, kind) +
		sprintf('if ! %s running %s; then %s; %s restart >/dev/null 2>&1; %s/cmcp-notify warn split %s %s split >/dev/null 2>&1; fi; fi; rm -rf %s',
			px, kind, join('; ', cp), shq(init), SBIN, shq(nm + ' 修改分流后启动失败 已恢复原来的设置'), shq('重启后 30 秒内未启动 插件和分流设置已恢复到修改前并重新启动'), shq(b));
}
// 列表里面板加的：只删自己加过、现在不要的；你原来就有的不动。返回 [新列表, 面板加的]
function sp_trk(mine, cur, want) {
	mine ??= [];
	let out = filter(cur, (x) => !(index(mine, x) >= 0 && index(want, x) < 0)), nm = [];
	for (let x in want) { if (index(out, x) < 0) { push(out, x); push(nm, x); } else if (index(mine, x) >= 0) push(nm, x); }
	return [out, nm];
}
// 网址列表文件：一行一个；保留原来的行（包括注释），删掉的去掉、新加的放最后
function sp_list_read(f) {
	let s = readfile(f), ls = s == null ? [] : split(replace(s, /\r/g, ''), '\n');
	if (length(ls) && ls[length(ls) - 1] == '') pop(ls);
	return ls;
}
const sp_list_cur = (ls) => filter(map(ls, (l) => trim(l)), (l) => length(l) && !match(l, /^#/));
// 「绕过中国大陆」开着时选了代理的软件、网站的网址：写进 OpenClash 的「不绕过」名单 / PassWall 的代理列表（用户 11/29 00:0x 定）。
// 写成一段：开头结尾各一行注释（卸载时按这两行删），中间的网址记在 split_px.json，下次只删自己写过的，你自己写的行不动
const SP_BLK0 = '# [cmcp-split] 路由器面板「分流」加的：开着绕过中国大陆时选了代理的软件和网站，不要改这一段', SP_BLK1 = '# [cmcp-split] 到这里';
const SP_OCPASS = getenv('CMCP_SP_OCPASS') || '/etc/openclash/custom/openclash_custom_chnroute_pass.list';
function sp_pw_rules() { return stat(SP_R + '/etc/passwall/rules') ? SP_R + '/etc/passwall/rules' : SP_R + '/usr/share/passwall/rules'; }
/* OpenClash 的「不绕过」名单只写国内的（12/23）：OpenClash 会把名单里的网址再加进 fake-ip-filter，逼着查真实 IP。国外网址本来拿的是假 IP、一定进 OpenClash，写进去没用，
   反而路由器的 DNS 一坏它们先坏（12/22 用户的 Claude 就是这样断的：claude.ai 是真实 IP，没设分流的 google.com、netflix.com 照样是假 IP）。
   哪些是国内的：.cn 结尾；内置软件写死的（a[4]）；其他的问一次国内 DNS，看 IP 在不在 OpenClash 的大陆 IP 表里，记在 split_cn.json（30 天）。查不出来的照旧写。
   测试用 CMCP_SP_CNT（{ 网址: 1 国内 / 0 国外 }，没列的算查不出来） */
const SP_CNF = ETC + '/split_cn.json';
function sp_cn_ask(doms) {
	let out = {}, f = getenv('CMCP_SP_CNT');
	if (f) { let m = cmcp_readj(f, {}); for (let d in doms) out[d] = m[d]; return out; }
	if (!length(doms) || getenv('CMCP_SP_KIND')) return out;
	let t = '/tmp/cmcp_cn.' + rand_str(8), c = 'mkdir ' + t + '; if ipset -n list china_ip_route >/dev/null 2>&1; then T() { ipset -q test china_ip_route "$1"; }; else T() { nft get element inet $S "{ $1 }"; }; if nft list set inet fw4 china_ip_route >/dev/null 2>&1; then S="fw4 china_ip_route"; elif nft list set inet nikki china_ip >/dev/null 2>&1; then S="nikki china_ip"; else exit 0; fi; fi; ' +
		'q() { for h in "$1" "www.$1"; do i=$(nslookup "$h" 223.5.5.5 2>/dev/null | awk \'/^Name/{f=1} f && /^Address/{x=$NF; if (x ~ /^[0-9.]+$/) {print x; exit}}\'); [ -n "$i" ] && { T "$i" >/dev/null 2>&1 && echo 1 > ' + t + '/$2 || echo 0 > ' + t + '/$2; return; }; done; }; ';
	for (let i = 0; i < length(doms); i++) c += sprintf('q %s %d & ', shq(doms[i]), i);
	// 最多等 6 秒，没问到的下次再问
	sh(c + 'n=0; while [ $n -lt 6 ] && [ "$(ls ' + t + ' | wc -l)" -lt ' + length(doms) + ' ]; do sleep 1; n=$((n+1)); done');
	for (let i = 0; i < length(doms); i++) { let x = trim(readfile(t + '/' + i) ?? ''); if (x == '1' || x == '0') out[doms[i]] = +x; }
	sh('rm -rf ' + shq(t));
	return out;
}
// l：[[编号, [网址]]]；返回 { 编号: 要不要写 }
function sp_cn(l) {
	let c = cmcp_readj(SP_CNF, {}), now = time(), out = {}, ask = [], chg = false;
	if (type(c) != 'object') c = {};
	let pick = (ds) => slice(sort(filter(ds, (d) => !match(d, SP_LAN)), (a, b) => length(split(a, '.')) - length(split(b, '.')) || length(a) - length(b)), 0, 3);
	for (let x in l) {
		if (length(filter(x[1], (d) => match(d, /\.cn$/)))) { out[x[0]] = true; continue; }
		let h = c[x[0]];
		if (type(h) == 'array' && now - h[1] < (h[0] == null ? 86400 : 30 * 86400) && h[1] <= now) { out[x[0]] = h[0] !== 0; continue; }
		for (let d in pick(x[1])) if (index(ask, d) < 0 && length(ask) < 40) push(ask, d);
	}
	let r = length(ask) ? sp_cn_ask(ask) : {};
	for (let x in l) if (out[x[0]] == null) {
		let v = null;
		for (let d in pick(x[1])) if (r[d] === 1) v = 1; else if (r[d] === 0 && v == null) v = 0;
		c[x[0]] = [v, now]; chg = true; out[x[0]] = v !== 0;
	}
	if (chg) { for (let k in keys(c)) if (now - (+c[k]?.[1] || 0) > 60 * 86400) delete c[k]; cmcp_writej(SP_CNF, c); }
	return out;
}
// 开着「绕过中国大陆」时，确定没有大陆网址的（用户 12/23 选「只给有大陆网址的写」：Claude、ChatGPT 这些也标着「可能受绕过大陆影响」，跟它们没关系）。只看问过的结果，这里不问 DNS；没问到的照旧标
function sp_fgn(o) {
	let c = cmcp_readj(SP_CNF, {}), out = [];
	if (type(c) != 'object') c = {};
	let t = (k, ck, ds) => { if (type(c[ck]) == 'array' && c[ck][0] === 0 && !length(filter(ds, (d) => match(d, /\.cn$/)))) push(out, k); };
	for (let a in sp_apps(o)) if (a[4] == null) t('app:' + a[0], 'app:' + a[0], a[2]); else if (!a[4]) push(out, 'app:' + a[0]);
	for (let d in o.site) t('site:' + d, 'site:' + d, [d]);
	for (let id in o.capp) { let ds = o.capp[id]?.doms ?? []; t('capp:' + id, 'capp:' + id + ':' + length(ds), ds); }
	return out;
}
// cn：只要国内的（OpenClash）
function sp_byp_doms(o, cn) {
	let l = [], ok = null;
	if (cn) {
		let ask = [], doms = {};
		for (let d in o.site) if (o.site[d] && o.site[d] != 'DIRECT') { doms['site:' + d] = [d]; push(ask, ['site:' + d, [d]]); }
		for (let id in o.capp) { let c = o.capp[id]; if (c?.t && c.t != 'DIRECT') { doms['capp:' + id] = c.doms ?? []; push(ask, ['capp:' + id + ':' + length(c.doms ?? []), c.doms ?? []]); } }
		ok = {};
		for (let a in sp_apps(o)) if (o.app[a[0]] && o.app[a[0]] != 'DIRECT') { if (a[4] != null) { if (a[4]) for (let d in a[2]) ok[d] = 1; } else { doms['app:' + a[0]] = a[2]; push(ask, ['app:' + a[0], a[2]]); } }
		let r = sp_cn(ask);
		for (let x in ask) if (r[x[0]]) for (let d in x[1]) ok[d] = 1;
	}
	for (let g in sp_rules(o, 'PROXY')) if (g.kind == 'a' && g.to != 'DIRECT') for (let x in g.lines) { let v = replace(x, /^DOMAIN-SUFFIX,/, ''); if ((!ok || ok[v]) && index(l, v) < 0) push(l, v); }
	return slice(sort(l), 0, 3000);
}
// 返回改了没有：1 = 加了新的（要重启插件才生效），2 = 只是去掉了几条（等下次重启，不用催）。key：split_px.json 里记这个文件写过哪些
function sp_blk_write(f, doms, key, bak) {
	let pxs = sp_pxs(), mine = pxs.blk?.[key] ?? [], ls = sp_list_read(f);
	if (!stat(f) && !length(doms)) return false;
	let keep = filter(ls, (l) => { let t = trim(l); return t != SP_BLK0 && t != SP_BLK1 && index(mine, t) < 0; });
	while (length(keep) && trim(keep[length(keep) - 1]) == '') pop(keep);
	let out = length(doms) ? [...keep, SP_BLK0, ...doms, SP_BLK1] : keep;
	if (join('\n', out) == join('\n', ls)) return false;
	if (bak) bak(f);
	writefile(f + '.cmcp_tmp', join('\n', out) + (length(out) ? '\n' : ''));
	rename(f + '.cmcp_tmp', f);
	pxs.blk ??= {}; pxs.blk[key] = doms; cmcp_writej(SP_PXS, pxs);
	return length(filter(doms, (d) => index(mine, d) < 0)) ? 1 : 2;
}
// OpenClash：IPv4、IPv6 两个名单都写（china_ip6_route 关着时 IPv6 那个不用，写上不影响）
// 返回 { c: 1 加了新的 / 2 只是去掉 / 0 没变, doms }
function sp_oc_pass(o, kind) {
	let b = sp_byp(kind), doms = b.on && b.fix == 'ocpass' ? sp_byp_doms(o, true) : [], bk = getenv('CMCP_SP_KIND') ? null : (f) => oc_backup_file('chnroute', f), c = 0;
	for (let f in [SP_OCPASS, replace(SP_OCPASS, 'chnroute_pass', 'chnroute6_pass')]) { let r = sp_blk_write(f, doms, f, bk); if (r && c != 1) c = r; }
	return { c, doms };
}
/* 「不绕过」名单马上生效（用户 12/23 16:27「能不能不管怎么样都不用重启」）：OpenClash 启动时按这个名单写一份 dnsmasq 配置，把查到的 IP 加进防火墙的 china_ip_route_pass 集合
   （不管名单空不空，集合和引用它的规则都在）。这里把我们那几个网址加进同一份 dnsmasq 配置，只重启 dnsmasq（不到 1 秒）；OpenClash 下次启动自己会重写这份配置。
   dnsmasq 起不来马上放回原样。返回 true = 跑着的已经都有了。测试：CMCP_SP_PASSL（那份 dnsmasq 配置）、CMCP_SP_PASSF（写成哪种：ipset / nft / 空 = 没有集合）、CMCP_SPL_DNSRS、CMCP_SPL_DNSOK */
const SP_DNSOK = 'p1=$(pidof dnsmasq); sleep 1; p2=$(pidof dnsmasq); [ -n "$p1" ] && [ "$p1" = "$p2" ] && ! nslookup cmcp-check.lan 127.0.0.1 2>&1 | grep -qiE "timed out|no servers|refused|connect" && echo 1';
function sp_pass_live(doms, auto) {
	let bad = getenv('CMCP_SP_PASSX') || '/tmp/cmcp_sppass_bad', bt = auto ? stat(bad)?.mtime : null;
	let f = getenv('CMCP_SP_PASSL') ?? (getenv('CMCP_SP_KIND') ? '' : trim(sh('ls /tmp/dnsmasq*.d/dnsmasq_openclash_chnroute_pass.conf 2>/dev/null | head -n 1').out ?? '')), s = f ? readfile(f) : null;
	if (s == null) return !length(doms);
	if (!length(filter(doms, (d) => index(s, '/' + d + '/') < 0))) return true;
	if (bt && time() - bt < 3600) return false; // 刚试过 dnsmasq 起不来：一小时内每分钟检查不再试
	let ls = split(s, '\n'), keep = [], mine = false;
	for (let l in ls) { if (l == SP_BLK0) { mine = true; continue; } if (l == SP_BLK1) { mine = false; continue; } if (!mine) push(keep, l); }
	while (length(keep) && !length(trim(keep[length(keep) - 1]))) pop(keep);
	let base = join('\n', keep) + '\n', need = filter(doms, (d) => index(base, '/' + d + '/') < 0), out = keep;
	if (length(need)) {
		let k = getenv('CMCP_SP_PASSF') ?? trim(sh("if nft list set inet fw4 china_ip_route_pass >/dev/null 2>&1 && dnsmasq --version | grep -q ' nftset'; then echo nft; nft list set inet fw4 china_ip6_route_pass >/dev/null 2>&1 && echo 6; elif ipset -n list china_ip_route_pass >/dev/null 2>&1; then echo ipset; ipset -n list china_ip6_route_pass >/dev/null 2>&1 && echo 6; fi").out ?? '');
		if (!length(k)) return false;
		let six = index(k, '6') >= 0, to = index(k, 'nft') == 0 ? '4#inet#fw4#china_ip_route_pass' + (six ? ',6#inet#fw4#china_ip6_route_pass' : '') : 'china_ip_route_pass' + (six ? ',china_ip6_route_pass' : ''), ty = index(k, 'nft') == 0 ? 'nftset' : 'ipset';
		out = [...keep, SP_BLK0, ...map(need, (d) => ty + '=/' + d + '/' + to), SP_BLK1];
	}
	let t = join('\n', out) + '\n';
	let rs = () => sh(getenv('CMCP_SPL_DNSRS') || '/etc/init.d/dnsmasq restart >/dev/null 2>&1'), up = () => length(trim(sh(getenv('CMCP_SPL_DNSOK') || SP_DNSOK).out ?? '')) > 0;
	writefile(f, t); rs();
	if (!up() && !up() && !up()) { writefile(f, s); rs(); writefile(bad, 'x'); return false; }
	// 顺便查一遍，把 IP 先放进集合（不用等手机下次查）
	if (length(need) && !getenv('CMCP_SP_KIND')) sp_run('for d in ' + join(' ', map(slice(need, 0, 20), shq)) + '; do nslookup "$d" 127.0.0.1; nslookup "www.$d" 127.0.0.1; done >/dev/null 2>&1');
	return true;
}
// PassWall / PassWall 2：返回要不要重启
function sp_pw_id(st, t) { for (let s in st.nodes) if (s.protocol != '_shunt' && sp_lab(s, 'remarks') == t) return s['.name']; return null; }
function sp_pw_write(kind, rules) {
	let st = sp_pw(kind), sid = st.mid, grp = st.main?.shunt_group, want = [], i = 0;
	for (let g in rules) {
		let src = [], dom = [], ip = [];
		for (let l in g.lines) {
			let p = split(l, ','), v = join(',', slice(p, 1));
			if (p[0] == 'SRC-IP-CIDR') { if (re_all(v, /^\d+\.\d+\.\d+\.\d+\/32$/)) push(src, replace(v, /\/32$/, '')); }
			else if (p[0] == 'DOMAIN-SUFFIX') push(dom, 'domain:' + v);
			else if (p[0] == 'GEOIP') push(ip, 'geoip:' + lc(v));
		}
		if (!length(src) && !length(dom) && !length(ip)) continue;
		let to = g.to == 'DIRECT' ? '_direct' : g.to == 'PROXY' ? '_default' : sp_pw_id(st, g.to);
		if (to) push(want, { n: 'cmcp_sp_' + i++, src: join(' ', sort(src)), dom: join('\n', dom), ip: join('\n', ip), to });
	}
	let pxs = sp_pxs(), sig = sprintf('%J', [sid, grp, want]), mine = [], front = true, other = false;
	for (let s in st.secs) if (s['.type'] == 'shunt_rules') { if (match(s['.name'], /^cmcp_sp_/)) { push(mine, s['.name']); if (other) front = false; } else other = true; }
	let opts = filter(keys(st.main ?? {}), (k) => match(k, /^cmcp_sp_/));
	// 跟上次写的一样、段都在、排在最前面、分流节点里的去向对得上：不用改
	// 什么都没设过、也没有以前写的：不用动（也不用备份、不用重启）
	if (!length(want) && !length(mine) && !length(opts)) return false;
	let same = pxs[kind]?.sig == sig && front && join(',', mine) == join(',', map(want, (w) => w.n)) && length(opts) == length(want);
	for (let w in want) if (st.main?.[w.n] != w.to) same = false;
	if (same) return false;
	sp_bak(kind);
	let cmds = map(mine, (n) => 'delete ' + shq(kind + '.' + n));
	for (let k in opts) push(cmds, 'delete ' + shq(kind + '.' + sid + '.' + k));
	sp_uci(cmds, kind);
	cmds = [];
	for (let w in want) {
		let id = kind + '.' + w.n;
		push(cmds, 'set ' + shq(id + '=shunt_rules'), 'set ' + shq(id + '.remarks=' + w.n), 'set ' + shq(id + '.network=tcp,udp'));
		if (grp) push(cmds, 'set ' + shq(id + '.group=' + grp));
		if (length(w.src)) push(cmds, 'set ' + shq(id + '.source=' + w.src));
		if (length(w.dom)) push(cmds, 'set ' + shq(id + '.domain_list=' + w.dom));
		if (length(w.ip)) push(cmds, 'set ' + shq(id + '.ip_list=' + w.ip));
		push(cmds, 'set ' + shq(kind + '.' + sid + '.' + w.n + '=' + w.to));
	}
	// 分流规则变了 PassWall 要清一下它的 IP 集合（跟它自己的页面保存时一样）
	if (length(want) || length(mine)) push(cmds, 'set ' + shq(kind + '.@global[0].flush_set=1'));
	sp_uci(cmds, kind);
	// 挪到第一条分流规则的位置
	let secs = uci_load(kind) ?? [], at = -1;
	for (let j = 0; j < length(secs); j++) if (secs[j]['.type'] == 'shunt_rules' && !match(secs[j]['.name'], /^cmcp_sp_/)) { at = j; break; }
	if (at >= 0) sp_uci(map(want, (w, j) => 'reorder ' + shq(kind + '.' + w.n + '=' + (at + j))), kind);
	pxs[kind] = { sig }; cmcp_writej(SP_PXS, pxs);
	return true;
}
// HomeProxy「自定义路由」：返回要不要重启
function sp_hp_write(rules) {
	let h = sp_hp(), want = [], rn = {}, i = 0;
	let out_of = (t) => {
		if (t == 'DIRECT') return 'direct-out';
		if (t == 'PROXY') return h.by[h.dout]?.['.type'] == 'routing_node' ? h.dout : null;
		for (let r in h.rns) if (r.enabled == '1' && !match(r['.name'], /^cmcp_rn_/) && sp_lab(r, 'label') == t) return r['.name'];
		let nd = null;
		for (let s in h.nodes) if (sp_lab(s, 'label') == t) { nd = s['.name']; break; }
		if (!nd) return null;
		// 你建过指向这个节点的路由节点就用你的（HomeProxy 不让两个路由节点用同一个节点）
		for (let r in h.rns) if (r.enabled == '1' && r.node == nd && !match(r['.name'], /^cmcp_rn_/)) return r['.name'];
		let id = 'cmcp_rn_' + replace(nd, /[^A-Za-z0-9_]/g, '_');
		rn[id] = { node: nd, label: '分流 ' + t };
		return id;
	};
	for (let g in rules) {
		let src = [], dom = [];
		for (let l in g.lines) { let p = split(l, ','), v = join(',', slice(p, 1)); if (p[0] == 'SRC-IP-CIDR') push(src, v); else if (p[0] == 'DOMAIN-SUFFIX') push(dom, v); }
		if (!length(src) && !length(dom)) continue;
		let ob = out_of(g.to);
		if (ob) push(want, { n: 'cmcp_sp_' + i++, src: sort(src), dom, ob });
	}
	let pxs = sp_pxs(), sig = sprintf('%J', [want, rn]), mine = [], myrn = [], front = true, other = false;
	for (let s in h.rules) { if (match(s['.name'], /^cmcp_sp_/)) { push(mine, s['.name']); if (other) front = false; } else other = true; }
	for (let r in h.rns) if (match(r['.name'], /^cmcp_rn_/)) push(myrn, r['.name']);
	if (!length(want) && !length(mine) && !length(myrn)) return false;
	if (pxs.homeproxy?.sig == sig && front && join(',', mine) == join(',', map(want, (w) => w.n)) && join(',', sort(myrn)) == join(',', sort(keys(rn)))) return false;
	sp_bak('homeproxy');
	sp_uci(map([...mine, ...myrn], (n) => 'delete ' + shq('homeproxy.' + n)), 'homeproxy');
	let cmds = [];
	for (let id in rn) push(cmds, 'set ' + shq('homeproxy.' + id + '=routing_node'), 'set ' + shq('homeproxy.' + id + '.label=' + rn[id].label), 'set ' + shq('homeproxy.' + id + '.enabled=1'), 'set ' + shq('homeproxy.' + id + '.node=' + rn[id].node));
	for (let w in want) {
		let id = 'homeproxy.' + w.n;
		push(cmds, 'set ' + shq(id + '=routing_rule'), 'set ' + shq(id + '.label=' + w.n), 'set ' + shq(id + '.enabled=1'), 'set ' + shq(id + '.mode=default'), 'set ' + shq(id + '.action=route'), 'set ' + shq(id + '.outbound=' + w.ob));
		for (let d in w.dom) push(cmds, 'add_list ' + shq(id + '.domain_suffix=' + d));
		for (let x in w.src) push(cmds, 'add_list ' + shq(id + '.source_ip_cidr=' + x));
	}
	sp_uci(cmds, 'homeproxy');
	let secs = uci_load('homeproxy') ?? [], at = -1;
	for (let j = 0; j < length(secs); j++) if (secs[j]['.type'] == 'routing_rule' && !match(secs[j]['.name'], /^cmcp_sp_/)) { at = j; break; }
	if (at >= 0) sp_uci(map(want, (w, j) => 'reorder ' + shq('homeproxy.' + w.n + '=' + (at + j))), 'homeproxy');
	pxs.homeproxy = { sig }; cmcp_writej(SP_PXS, pxs);
	return true;
}
// 只有直连 / 代理（SSR Plus+、HomeProxy 别的路由模式）：设备、网址分成直连和代理两份，写进插件自己的列表。返回要不要重启
function sp_two_write(o, kind) {
	let dD = [], dP = [], wD = [], wP = [], ipm = sp_ipmap(), hp = kind == 'homeproxy';
	// 以前在别的插件里选的节点、策略组：算代理（看门狗会把它改成「代理」并推送）
	let dv = (mac, ip, t) => { let v = hp ? mac : (ipm[mac] || ip); if (!v) return; let l = t == 'DIRECT' ? dD : dP; if (index(dD, v) < 0 && index(dP, v) < 0) push(l, v); };
	for (let mac in o.dev) if (o.dev[mac]?.t) dv(mac, o.dev[mac].ip, o.dev[mac].t);
	if (length(o.fam)) { let own = own_load(); for (let mac in own) if (own[mac]?.ok && o.fam[own[mac].uid] && !o.dev[mac]) dv(mac, null, 'DIRECT'); }
	// 同一个网址在两边都设了：先设的那个算（网站、自己加的软件、软件，跟规则的顺序一样）
	let dm = (d, t) => { if (index(wD, d) < 0 && index(wP, d) < 0) push(t == 'DIRECT' ? wD : wP, d); };
	for (let d in o.site) if (o.site[d]) dm(d, o.site[d]);
	for (let id in o.capp) { let c = o.capp[id]; if (c?.t) for (let d in (c.doms ?? [])) dm(d, c.t); }
	for (let a in sp_apps(o)) if (o.app[a[0]]) for (let d in a[2]) dm(d, o.app[a[0]]);
	let pxs = sp_pxs(), pk = pxs[kind] ?? {}, cmds = [], files = [], cfg = kind, sec = null, lists = [];
	if (hp) {
		let h = sp_hp(), lp = h.ctl.lan_proxy_mode ?? 'disabled';
		sec = 'control';
		// 「只代理列出的设备」：没列出的本来就直连，代理的加进代理列表；别的模式：直连的加进直连列表（要改成「列出的不代理」，跟原来一样都走代理），代理的加进全局代理列表
		if (lp == 'listed_only') push(lists, ['lan_proxy_mac_addrs', dP]);
		else {
			push(lists, ['lan_direct_mac_addrs', dD], ['lan_global_proxy_mac_addrs', dP]);
			if (lp == 'disabled' && length(dD)) { pk.mode0 = 'disabled'; push(cmds, 'set ' + shq('homeproxy.control.lan_proxy_mode=except_listed')); }
			else if (!length(dD) && pk.mode0 && lp == 'except_listed') { push(cmds, 'set ' + shq('homeproxy.control.lan_proxy_mode=' + pk.mode0)); delete pk.mode0; }
		}
		push(files, ['dl', SP_R + '/etc/homeproxy/resources/direct_list.txt', wD], ['pl', SP_R + '/etc/homeproxy/resources/proxy_list.txt', wP]);
		for (let l in lists) l[2] = as_list(h.ctl[l[0]]);
	} else {
		let x = sp_ssr();
		if (!x.ac) die('读取 SSR Plus+ 的访问控制设置失败');
		sec = x.ac['.name'];
		push(lists, ['lan_bp_ips', dD, as_list(x.ac.lan_bp_ips)], ['lan_fp_ips', dP, as_list(x.ac.lan_fp_ips)]);
		push(files, ['wl', SP_R + '/etc/ssrplus/white.list', wD], ['bl', SP_R + '/etc/ssrplus/black.list', wP]);
	}
	// 先算好要改什么，有改动再备份、写
	let fw = [];
	for (let l in lists) {
		let r = sp_trk(pk[l[0]], l[2], l[1]);
		pk[l[0]] = r[1];
		// 原来没有这个列表就不删（真 uci 删不存在的选项会失败，保存整个失败：HomeProxy、SSR Plus+ 第一次加设备就是这样，12/03 查到）
		if (join(' ', r[0]) != join(' ', l[2])) { if (length(l[2])) push(cmds, 'delete ' + shq(cfg + '.' + sec + '.' + l[0])); for (let v in r[0]) push(cmds, 'add_list ' + shq(cfg + '.' + sec + '.' + l[0] + '=' + v)); }
	}
	for (let f in files) {
		let ls = sp_list_read(f[1]), cur = sp_list_cur(ls), r = sp_trk(pk[f[0]], cur, f[2]);
		pk[f[0]] = r[1];
		let rm = filter(cur, (x) => index(r[0], x) < 0), add = filter(r[0], (x) => index(cur, x) < 0);
		if (length(rm) || length(add)) push(fw, [f[1], [...filter(ls, (l) => index(rm, trim(l)) < 0), ...add]]);
	}
	pxs[kind] = pk;
	if (!length(cmds) && !length(fw)) { cmcp_writej(SP_PXS, pxs); return false; }
	sp_bak(kind);
	if (length(cmds)) sp_uci(cmds, cfg);
	for (let f in fw) { writefile(f[0] + '.cmcp_tmp', join('\n', f[1]) + (length(f[1]) ? '\n' : '')); rename(f[0] + '.cmcp_tmp', f[0]); }
	cmcp_writej(SP_PXS, pxs);
	return true;
}
function sp_px_write(o, kind) {
	let cap = sp_cap(kind);
	if (cap.need) return false; // 主节点还不是分流类型：先不写，分流页上让你先换
	if (cap.two) return sp_two_write(o, kind);
	let rules = filter(sp_rules(o, 'PROXY'), (g) => (cap.geo || g.kind != 'g') && (cap.dev || g.kind != 'd'));
	if (kind == 'homeproxy') return sp_hp_write(rules);
	let need = sp_pw_write(kind, rules);
	// PassWall 开着「中国列表直连」：选了代理的网址也写进它的代理列表（排在中国列表前面）
	if (kind == 'passwall') { let b = sp_byp(kind); if (sp_blk_write(sp_pw_rules() + '/proxy_host', b.on && b.fix == 'pwproxy' ? sp_byp_doms(o) : [], 'pw_proxy_host', (f) => sp_bak(kind))) need = true; }
	return need;
}
// 标「重启后生效」，记下时间：以后看到插件在这之后重启过（从别的地方重启的）就自己去掉（12/23）
// why：等的不是分流规则（覆写、「不走代理」、「不绕过」名单），分流直接生效了也不能去掉这个提示
function sp_pend(o, why) { o.pending = true; o.pat = time(); if (why) o.pw = 1; cmcp_writej(SP_F, o); }
// 插件这次运行了多少秒（没在跑、看不出来返回 null）。测试用 CMCP_SP_AGE
function sp_age(kind) {
	let e = getenv('CMCP_SP_AGE');
	if (e != null) return length(e) ? +e : null;
	if (getenv('CMCP_SP_KIND')) return null;
	let g = { openclash: 'pidof clash', nikki: 'pidof mihomo', passwall: "ps w | grep '/tmp/etc/passwall/' | grep -v grep | awk '{print $1}'", passwall2: "ps w | grep '/tmp/etc/passwall2/' | grep -v grep | awk '{print $1}'", homeproxy: "ps w | grep 'sing-box.*homeproxy' | grep -v grep | awk '{print $1}'", shadowsocksr: "ps w | grep '/var/etc/ssrplus' | grep -v grep | awk '{print $1}'" }[kind];
	if (!g) return null;
	let r = trim(sh('p=$(' + g + ' | tr " " "\\n" | head -n 1); [ -n "$p" ] && awk -v u="$(cut -d" " -f1 /proc/uptime)" \'{sub(/.*\\) /, ""); print int(u - $20 / 100)}\' /proc/$p/stat').out ?? '');
	return re_all(r, /^[0-9]+$/) ? +r : null;
}
// 改完以后插件从头到尾重启过一遍：提示去掉。插件启动要先花一会儿生成配置，才改完不到 25 秒的不算
function sp_pend_gc(o, kind) {
	if (!o.pending) return false;
	if (!o.pat) { o.pat = time(); cmcp_writej(SP_F, o); return false; }
	let a = sp_age(kind);
	if (a == null || time() - a <= o.pat + 25) return false;
	delete o.pending; delete o.pat; delete o.pw; delete o.hn; delete o.hd; delete o.why; cmcp_writej(SP_F, o);
	return true;
}
// 「代理」写成哪个组：keep（每分钟检查）时上次写的那个还在就不换——主策略组会跟着你选的节点变，跟着换就要一直重启
function sp_mg(o, kind, keep) {
	let groups = sp_groups() ?? sp_cfg_groups(kind);
	return keep && o.mg && index(groups ?? [], o.mg) >= 0 ? o.mg : sp_main(groups);
}
/* 不重启就生效（用户 12/23 14:35「它就不能不用重启就能立马生效」）：把分流那几行改进正在跑的那份配置，让内核自己重新读一遍（PUT /configs，Nikki 的「快速重载」也是这样）。
   真内核上试过（tools/1223/hot-real.py）：0.1 秒左右，在用的连接不断，TUN 网卡、假 IP、选的节点、模式都不变；写错了它不收，接着用原来的。
   看不准的时候不动，跟以前一样提示重启：刚启动不到 1 分钟、配置文件启动后又被改过（正在更新订阅、重新生成到一半）、剩的内存不够、格式认不出来 */
const SP_HOTX = getenv('CMCP_SP_HOTX') || '/tmp/cmcp_sphot_bad';
let SP_HOTW = null;  // 这次为什么没直接换成：start 刚启动、busy 配置正在更新、mem 内存不够（这三种过一会儿自己会再试）、off 没在跑、bad 认不出来或内核不收
let SP_HDROP = [];   // 「交给分流管」搬走的你自己写的规则（类型,内容,去向）：正在跑的配置里也要去掉
// 正在跑的内核启动时读的那份配置文件，看不准返回 null。测试用 CMCP_SP_HCFG（文件）
function sp_hot_file(kind, o) {
	let f = getenv('CMCP_SP_HCFG'), a = sp_age(kind);
	SP_HOTW = 'bad';
	if (getenv('CMCP_SP_KIND') && !f) return null;
	if (a == null) { SP_HOTW = 'off'; return null; }
	if (a < 60) { SP_HOTW = 'start'; return null; }
	if (!f) {
		let l = split(sh('p=$(pidof ' + (kind == 'nikki' ? 'mihomo' : 'clash') + " | tr ' ' '\\n' | head -n 1); [ -n \"$p\" ] && tr '\\0' '\\n' < /proc/$p/cmdline").out ?? '', '\n'), i = index(l, '-f'), d = index(l, '-d');
		f = i >= 0 ? l[i + 1] : d >= 0 ? l[d + 1] + '/config.yaml' : null;
	}
	if (!f || substr(f, 0, 1) != '/') return null;
	// 交换区（zram）算一半
	let st = stat(f), mt = readfile('/proc/meminfo') ?? '', mi = getenv('CMCP_SP_HMEM') ?? match(mt, /MemAvailable:\s+(\d+)/)?.[1];
	if (mi != null && !getenv('CMCP_SP_HMEM')) mi = +mi + (+(match(mt, /SwapFree:\s+(\d+)/)?.[1] ?? 0)) / 2;
	if (!st || st.size < 20 || st.size > 8388608) return null;
	// 只认它启动时读的那一份，或者上次自己改好的那一份
	if (!(o.hf?.f == f && o.hf?.m == st.mtime && o.hf?.s == st.size) && st.mtime > time() - a + 20) { SP_HOTW = 'busy'; return null; }
	if (mi != null && +mi < 24000 + st.size / 50) { SP_HOTW = 'mem'; return null; }
	return { f, size: st.size };
}
// 配置里的一行规则还原成原文：「- "RULE-SET,x,\U0001F1F9…"」→「RULE-SET,x,🇹…」
function sp_hot_raw(l) {
	let t = trim(replace(l, /^[ \t]*-[ \t]+/, '')), q = substr(t, 0, 1);
	if (q == '"' || q == "'") { // 自定义规则里引号后面还可以有注释
		let e = rindex(t, q);
		t = substr(t, 1, (e > 0 ? e : length(t)) - 1);
		t = q == '"' ? sp_uesc(t) : replace(t, /''/g, "'");
	} else t = replace(t, /[ \t]+#.*$/, '');
	return replace(t, /,no-resolve$/, '');
}
/* 改那份配置，返回新的内容；格式认不出来返回 null。
   add：现在该有的几行；OpenClash 的旧行按名字认（cmcp_sp_*），Nikki 的没有名字，要整段跟 old（现在跑着的那几行）对得上；own：你自己写的（排在分流前面） */
function sp_hot_edit(s, kind, rules, add, old, own, top) {
	let ls = split(s, '\n'), n = length(ls), oc = kind == 'openclash', ri = -1, pi = -1, re = n;
	for (let i = 0; i < n; i++) {
		let c = ord(ls[i], 0);
		if (c == null || c == 32 || c == 45 || c == 35 || c == 9) continue; // 空行、缩进、「- 」、注释
		if (ri >= 0 && re == n && i > ri) re = i;
		if (re_all(ls[i], /^rules:[ \t\r]*$/)) { if (ri >= 0) return null; ri = i; }
		if (substr(ls[i], 0, 15) == 'rule-providers:') { if (pi >= 0) return null; pi = i; }
	}
	if (ri < 0) return null;
	// 规则一条一条拆开：长的会折成好几行（下一行缩进更深）
	let its = [], ind = null;
	for (let i = ri + 1; i < re; i++) {
		let m = match(ls[i], /^([ \t]*)-[ \t]/);
		if (m && (ind == null || m[1] == ind)) { ind = m[1]; push(its, { l: [ls[i]] }); }
		else if (!length(its)) { if (length(trim(ls[i]))) return null; }
		else push(its[length(its) - 1].l, ls[i]);
	}
	ind ??= '  ';
	let raw = (x) => (x.r ??= sp_hot_raw(length(x.l) > 1 ? join(' ', map(x.l, (l, i) => i ? trim(l) : l)) : x.l[0]));
	let at = -1, keep = [];
	if (oc) {
		for (let x in its) { if (match(x.l[0], /^[ \t]*-[ \t]+["']?RULE-SET,cmcp_sp_[dag][0-9]+,/)) { if (at < 0) at = length(keep); } else push(keep, x); }
		// 排在你自己写的后面：以前写进去的在哪就从哪往后让；没写过就从最上面找
		let k = {}, j = at;
		for (let w in own) k[w] = 1;
		if (j < 0) { j = 0; for (let i = 0; i < length(keep) && i < 30; i++) if (k[raw(keep[i])]) { j = i; break; } }
		while (j < length(keep) && k[raw(keep[j])]) j++;
		at = j;
	} else if (length(old)) {
		for (let i = 0; at < 0 && i + length(old) <= length(its); i++) { let j = 0; while (j < length(old) && raw(its[i + j]) == old[j]) j++; if (j == length(old)) at = i; }
		if (at < 0) return null;
		keep = [...slice(its, 0, at), ...slice(its, at + length(old))];
	} else {
		for (let i = 0; i < length(own); i++) if (!its[i] || raw(its[i]) != own[i]) return null;
		at = length(own); keep = its;
	}
	for (let d in SP_HDROP) {
		let i = 0;
		while (i < length(keep) && raw(keep[i]) != d) i++;
		if (i >= length(keep)) return null;
		keep = [...slice(keep, 0, i), ...slice(keep, i + 1)];
		if (i < at) at--;
	}
	// 「不走代理」、访客挡家里地址这两行（自定义规则里有、跑着的没有）：放在最前面
	let pvt = [];
	for (let i = length(top ?? []) - 1; i >= 0; i--) {
		let g = top[i], r = 'RULE-SET,' + g.name + ',' + g.to, has = false;
		for (let x in keep) if (raw(x) == r) { has = true; break; }
		if (has) continue;
		keep = [{ l: [ind + '- ' + r] }, ...keep]; at++;
		if (index(s, '\n  ' + g.name + ':') < 0) pvt = [g, ...pvt];
	}
	let out = slice(ls, 0, ri + 1), q = (t) => ind + "- '" + replace(t, /'/g, "''") + "'";
	for (let i = 0; i <= length(keep); i++) {
		if (i == at) for (let t in add) push(out, q(t));
		if (i < length(keep)) for (let l in keep[i].l) push(out, l);
	}
	for (let i = re; i < n; i++) push(out, ls[i]);
	if (!oc) return join('\n', out);
	// 规则集声明
	let pv = [], skip = -1, res = [], hit = 0, p2 = pi < 0 ? null : trim(substr(ls[pi], 15)), pin = null;
	if (pi >= 0 && length(p2) && p2 != '{}') return null;
	for (let l in out) {
		if (!hit) { if (substr(l, 0, 15) != 'rule-providers:') { push(res, l); continue; } push(res, 'rule-providers:'); hit = length(res); continue; }
		if (skip != -2) {
			let m = match(l, /^([ \t]*)[^ \t]/), d = m ? length(m[1]) : 99;
			if (!d) skip = -2; // 出了这一段
			else {
				pin ??= m[1];
				if (skip >= 0 && d > skip) continue;
				skip = -1;
				if (match(l, /^[ \t]+["']?cmcp_sp_[dag][0-9]+["']?:/)) { skip = d; continue; }
			}
		}
		push(res, l);
	}
	pin ??= '  ';
	for (let g in [...pvt, ...rules]) push(pv, pin + g.name + ':', pin + '  type: file', pin + '  behavior: classical', pin + '  path: ./rule_provider/' + g.name + '.yaml');
	if (!hit) { if (length(pv)) { while (length(res) && !length(trim(res[length(res) - 1]))) pop(res); push(res, 'rule-providers:', ...pv, ''); } return join('\n', res); }
	return join('\n', [...slice(res, 0, hit), ...pv, ...slice(res, hit)]);
}
// 顶层的一项换成 v（没有就加在最前面）
function sp_hot_top(s, k, v) {
	let i = substr(s, 0, length(k) + 1) == k + ':' ? 0 : index(s, '\n' + k + ':');
	if (i < 0) return substr(s, 0, 3) == '---' ? s : k + ': ' + v + '\n' + s;
	if (i) i++;
	let e = index(substr(s, i), '\n');
	return substr(s, 0, i) + k + ': ' + v + (e < 0 ? '' : substr(s, i + e));
}
function sp_hot_put(t) {
	if (getenv('CMCP_SP_PROXIES')) { let f = getenv('CMCP_SP_HOUT'); if (f) writefile(f, t); return +(getenv('CMCP_SP_HCODE') ?? 204); } // 测试
	let ctl = controller(), f = '/tmp/cmcp_hot.' + rand_str(8);
	sh('umask 077; : > ' + shq(f));
	writefile(f, sprintf('%J', { payload: t }));
	let r = sh(sprintf("curl -s --noproxy '*' -m 40 -X PUT %s -H 'Content-Type: application/json' -H 'Expect:' --data-binary @%s -o %s.o -w '%%{http_code}' %s", length(ctl.secret) ? '-H ' + shq('Authorization: Bearer ' + ctl.secret) : '', shq(f), shq(f), shq(ctl.base + '/configs?force=false')));
	let c = +trim(r.out ?? '') || 0;
	if (c != 204) writefile(SP_HOTX, c + ' ' + substr(readfile(f + '.o') ?? '', 0, 300));
	unlink(f); unlink(f + '.o');
	return c;
}
// 返回 true：已经生效；false：没成，要重启。auto：每分钟检查自己来的（刚失败过，10 分钟内不再试）
function sp_hot(kind, o, rules, old, auto) {
	if (!sp_clash(kind)) return false;
	if (auto) { let b = stat(SP_HOTX); if (b && time() - b.mtime < 600) return false; }
	let h = sp_hot_file(kind, o);
	if (!h) return false;
	let s = readfile(h.f), own = [], add = [], oc = kind == 'openclash';
	if (!s || length(s) != h.size) return false;
	if (oc) {
		// 自定义规则里不是分流的（你自己写的、「不走代理」那几行）都排在分流前面
		let inr = false;
		for (let l in split(readfile(SP_CUSTOM) ?? '', '\n')) {
			if (match(l, /^[A-Za-z_-]+:/)) { inr = !!match(l, /^rules:/); continue; }
			if (inr && match(l, /^[ \t]*-[ \t]/) && index(l, SP_MARK) < 0) push(own, sp_hot_raw(l));
		}
		// OpenClash 启动时会跳过去向不存在的规则，这里也跳过（不然内核整份都不收）
		let nm = sp_names(), pvn = sp_prov_nodes(), has = { DIRECT: 1, REJECT: 1, 'REJECT-DROP': 1, PASS: 1, GLOBAL: 1 };
		if (nm == null) return false;
		for (let x in nm) if (!pvn[x]) has[x] = 1;
		for (let g in rules) if (has[g.to]) push(add, 'RULE-SET,' + g.name + ',' + g.to);
	} else {
		if (old == null) return false;
		own = map(sp_own(kind), (x) => x.ty + ',' + x.v + ',' + x.t);
		for (let g in rules) for (let l in g.lines) push(add, l + ',' + g.to);
	}
	let cs = oc ? readfile(SP_CUSTOM) ?? '' : '', top = filter([{ name: 'cmcp_guard', to: 'REJECT' }, { name: 'cmcp_blacklist', to: 'DIRECT' }], (g) => !!match(cs, regexp('(^|\n)- RULE-SET,' + g.name + ',' + g.to + ' ')) && stat(SP_DIR + '/' + g.name + '.yaml'));
	SP_HOTW = 'bad';
	let t = sp_hot_edit(s, kind, rules, add, old, own, top);
	if (t == null) return false;
	if (t == s) return 'same';
	let sel = null, c0 = null, test = !!getenv('CMCP_SP_PROXIES'), t2 = t;
	if (!test) try {
		// 模式、日志等级可能临时改过，照现在的写进去，不然会变回文件里的
		c0 = api('GET', '/configs', null, 5);
		for (let k in ['mode', 'log-level']) if (length(c0?.[k] ?? '')) t2 = sp_hot_top(t2, k, lc(c0[k]));
		// 没开「记住选的节点」的，读完要自己选回来
		if (!match(s, /\n[ \t]+store-selected:[ \t]*true/)) sel = api('GET', '/proxies', null, 10)?.proxies;
	} catch (e) { return false; }
	if (sp_hot_put(t2) != 204) { if (test) writefile(SP_HOTX, 'x'); return false; }
	unlink(SP_HOTX);
	if (!test) try {
		if (sel) {
			let nw = api('GET', '/proxies', null, 10)?.proxies ?? {};
			for (let n in sel) if (sel[n]?.type == 'Selector' && nw[n] && nw[n].now != sel[n].now) try { api('PUT', '/proxies/' + urlenc(n), { name: sel[n].now }, 5); } catch (e) {}
		}
		let c1 = api('GET', '/configs', null, 5);
		if (c1?.mode != c0.mode || !!c1?.tun?.enable != !!c0?.tun?.enable) { sp_hot_put(s); return false; }
		if (oc) { let p = api('GET', '/providers/rules', null, 10)?.providers ?? {}; for (let g in rules) if (!p[g.name]) return false; }
	} catch (e) { return false; }
	// 那份文件也写成一样的：内核自己崩了重新拉起来时读的是它
	let tmp = h.f + '.cmcp_tmp';
	sh('cp -p ' + shq(h.f) + ' ' + shq(tmp));
	writefile(tmp, t);
	if (stat(tmp)?.size == length(t) && rename(tmp, h.f)) { let st = stat(h.f); o.hf = { f: h.f, m: st.mtime, s: st.size }; }
	else unlink(tmp);
	return true;
}
// 直接生效以后，「重启后生效」还要不要留着：有别的东西也在等重启（o.pw），「不绕过」名单、你自己写的规则跑着的还没有，就留着
function sp_hot_done(o, kind) {
	if (!o.pending || o.pw) return;
	if (kind == 'openclash') {
		let s = readfile(o.hf?.f ?? getenv('CMCP_SP_HCFG') ?? '') ?? '', ps = readfile(SP_OCPASS) ?? '', a = index(ps, SP_BLK0), z = index(ps, SP_BLK1), lv = null;
		for (let x in sp_own(kind)) if (index(s, x.ty + ',' + x.v + ',') < 0) return;
		if (a >= 0 && z > a) for (let d in split(substr(ps, a, z - a), '\n')) {
			if (!length(trim(d)) || substr(d, 0, 1) == '#') continue;
			lv ??= getenv('CMCP_SP_KIND') ? readfile(getenv('CMCP_SP_PASSL') ?? '') ?? '' : sh('cat /tmp/dnsmasq*.d/dnsmasq_openclash_chnroute_pass.conf 2>/dev/null').out ?? '';
			if (index(lv, '/' + trim(d) + '/') < 0) return;
		}
	}
	delete o.pending; delete o.pat; delete o.hn; delete o.hd; delete o.why;
}
/* 改完把走错线路的旧连接断掉（用户 12/23 16:41「分流改动 Gemini 没效果」：规则马上生效了，可是 Gemini App 手上那条连接是改之前开的，几个小时不断，一直走原来的线路。
   以前改完要重启，旧连接跟着全断，没这个问题）。只断现在该走的线路跟实际不一样的，App 自己马上重连；别的软件的不动。
   按设备、网址认；没有网址的（只有 IP）、国家地区那几条认不出来，不动；「不走代理」、你自己写的规则管着的不动。
   old：Nikki 改之前写着的那几行（它的规则没有名字，改回跟随全局的靠这个认）。测试：CMCP_SP_CONNS（连接列表）、CMCP_SP_CUT（断了哪些） */
let SP_NOCUT = false; // 节点恢复自动换回：正在用的不打断，下次连再走原来的
function sp_idx(l) {
	let r = { d: {}, s: {}, g: false };
	for (let i = 0; i < length(l); i++) {
		let p = split(l[i][0], ','), k = p[0] == 'SRC-IP-CIDR' ? 's' : p[0] == 'DOMAIN-SUFFIX' ? 'd' : null, v = k == 's' ? replace(lc(p[1]), /\/(32|128)$/, '') : p[1];
		if (p[0] == 'GEOIP') r.g = true;
		if (k && !r[k][v]) r[k][v] = [i, l[i][1]];
	}
	return r;
}
function sp_where(ix, h, ip) {
	let b = ix.s[lc(ip ?? '')], p = lc(h ?? ''), i;
	while (length(p)) { let x = ix.d[p]; if (x && (!b || x[0] < b[0])) b = x; i = index(p, '.'); if (i < 0) break; p = substr(p, i + 1); }
	return b ? b[1] : null;
}
function sp_cut(o, kind, rules, old) {
	let tf = getenv('CMCP_SP_CONNS');
	if (SP_NOCUT || !sp_clash(kind) || (getenv('CMCP_SP_PROXIES') && !tf)) return 0;
	try {
		let l = [], ol = [], own = {}, ids = [], cs = (tf ? cmcp_readj(tf, {}) : api('GET', '/connections', null, 8))?.connections ?? [];
		for (let g in rules) for (let x in g.lines) push(l, [x, g.to]);
		for (let x in (old ?? [])) { let p = split(x, ','); push(ol, [p[0] + ',' + p[1], join(',', slice(p, 2))]); }
		for (let x in sp_own(kind)) if (x.pri) own[lc(replace(x.ty, /-/g, '')) + ',' + x.v] = 1;
		let nw = sp_idx(l), od = sp_idx(ol);
		for (let c in cs) {
			let m = c.metadata ?? {}, h = m.host || m.sniffHost, ch = c.chains ?? [], at = ch[length(ch) - 1], pl = '' + (c.rulePayload ?? ''), mine = index(pl, 'cmcp_sp_') == 0;
			if (!length(c.rule ?? '') || !length(ch) || (index(pl, 'cmcp_') == 0 && !mine) || own[lc(c.rule) + ',' + pl]) continue;
			let w = sp_where(nw, h, m.sourceIP);
			if (w == null) { let b = kind == 'nikki' ? sp_where(od, h, m.sourceIP) : null; if (!(mine && (h || !nw.g)) && !(b != null && b == at)) continue; }
			else if (w == at) continue;
			if (length(ids) < 300) push(ids, c.id);
		}
		if (tf) { writefile(getenv('CMCP_SP_CUT') ?? '/dev/null', join('\n', ids)); return length(ids); }
		if (!length(ids)) return 0;
		let ctl = controller();
		sh("curl -s --noproxy '*' -m 15 -X DELETE " + (length(ctl.secret) ? '-H ' + shq('Authorization: Bearer ' + ctl.secret) + ' ' : '') + join(' ', map(ids, (x) => shq(ctl.base + '/connections/' + urlenc(x)))) + ' >/dev/null');
		return length(ids);
	} catch (e) { return 0; }
}
function sp_apply(o, kind, keep) {
	sp_mark(o);
	let kd0 = o.kd, mg0 = o.mg, pd0 = !!o.pending;
	o.kd = kind;
	SP_HOTW = null;
	// 「交给分流管」搬走的那几条上次没换成：接着换
	if (o.pending && type(o.hd) == 'array' && !length(SP_HDROP)) SP_HDROP = o.hd;
	if (!sp_clash(kind)) {
		let have = sp_cap(kind).two || length(filter(uci_load(kind) ?? [], (x) => match(x['.name'], /^cmcp_sp_/))), need = sp_px_write(o, kind);
		if (need) sp_pend(o); else if (o.kd != kd0) cmcp_writej(SP_F, o);
		return { restart: need, chg: need ? (have ? 'old' : 'gone') : null };
	}
	let mg = sp_mg(o, kind, keep), rules = sp_rules(o, mg), need = false, chg = null, dirty = false, hot = false, run = null, ch = false;
	o.mg = mg;
	if (kind == 'nikki') {
		let have = length(filter(uci_load('nikki') ?? [], (x) => x['.type'] == 'rule' && match(x['.name'], /^cmcp_sp_/)));
		// 现在跑着的是哪几行：没在等重启就是改之前写着的
		run = o.pending ? o.hn : map(filter(uci_load('nikki') ?? [], (x) => x['.type'] == 'rule' && match(x['.name'], /^cmcp_sp_/)), (x) => x.type + ',' + x.matcher + ',' + x.node);
		need = sp_nk_write(rules, keep);
		if (need) chg = have ? 'old' : 'gone';
		if ((need || (o.pending && run != null && !o.pw) || length(SP_HDROP)) && (hot = !!sp_hot(kind, o, rules, run, keep))) { need = false; dirty = true; sp_hot_done(o, kind); }
		else if (need && !o.pending) o.hn = run;
	} else {
		let bad = !keep && sp_oc_order_bad(), l = sp_oc_lay(o, rules), c = sp_oc_cmp(l.rules);
		// 每分钟检查：自己那几行没变就只换规则集内容，不碰自定义规则文件
		if (keep && c.same) sp_oc_files(l.rules); else need = sp_oc_write(l.rules) && (l.add || bad || !c.have);
		// 没加新去向：规则集马上重新读，不用重启
		ch = length(SP_CHG) > 0;
		if (!need && !sp_oc_reload()) need = true;
		if (need) chg = c.have ? 'old' : 'gone';
		// 分流全去掉了：上面已经让它读成空的，那几行也去掉，不用重启。没用到的攒太多也清一次
		else if (!length(rules) || length(l.rules) - length(rules) > 80) { l = { rules: sp_oc_lay(o, rules, true).rules, nx: l.nx }; sp_oc_write(l.rules); if (sp_hot(kind, o, l.rules, null, keep) === true) dirty = true; }
		if (o.nx != l.nx) { o.nx = l.nx; dirty = true; }
		// 要加新的一组、要换先后：直接改正在跑的配置，不用重启。返回 'same' = 文件里已经是这样、跑着的却没有，这种还是要重启
		let good = !need;
		if (need || (o.pending && !o.pw) || length(SP_HDROP)) {
			let r = sp_hot(kind, o, l.rules, null, keep);
			if (r === true || (r == 'same' && !need)) { hot = r === true; need = false; dirty = true; good = true; delete o.hd; }
			else { good = false; if (o.pending && o.why != SP_HOTW) { o.why = SP_HOTW; dirty = true; } }
		}
		// 「不绕过」名单：直接加进正在用的 dnsmasq 配置，换不了才要重启
		let ps = sp_oc_pass(o, kind);
		if ((ps.c == 1 || (o.pending && length(ps.doms))) && !sp_pass_live(ps.doms, keep) && ps.c == 1) { need = true; hot = false; SP_HOTW = 'bad'; }
		if (good && !need) sp_hot_done(o, kind);
	}
	if (need) { o.why = SP_HOTW; sp_pend(o); } else if (dirty || (!o.pending && pd0) || o.kd != kd0 || o.mg != mg0) cmcp_writej(SP_F, o);
	SP_HDROP = [];
	if (!need && (hot || ch)) sp_cut(o, kind, rules, run);
	return { restart: need, chg, hot };
}
// 马上要重启 OpenClash 了：顺便把没用到的空组、指向已经没了的组和节点的去掉
function sp_oc_tidy(kind) {
	if (kind != 'openclash') return;
	let o = sp_read(), l = sp_oc_lay(o, sp_rules(o, sp_mg(o, kind, true)), true);
	if (sp_oc_cmp(l.rules).same) return;
	try { sp_oc_write(l.rules); } catch (e) { return; }
	if (o.nx != l.nx) { o.nx = l.nx; cmcp_writej(SP_F, o); }
}
function sp_pin(mac, ip) {
	for (let s in (uci_load('dhcp') ?? [])) if (s['.type'] == 'host' && index(lc(join(' ', as_list(s.mac))), mac) >= 0) return s.ip ?? ip;
	if (!re_all(ip ?? '', /^\d+\.\d+\.\d+\.\d+$/)) die('设备没有 IP 请连接网络后再设置');
	let U = conf().uci, id = 'dhcp.cmcp_sp_' + replace(mac, /:/g, '');
	let r = sh(sprintf('%s set %s && %s set %s && %s set %s && %s set %s && %s commit dhcp', U, shq(id + '=host'), U, shq(id + '.mac=' + mac), U, shq(id + '.ip=' + ip), U, shq(id + '.cmcp_split=1'), U));
	if (r.code != 0) die('固定 IP 失败');
	sp_run('/etc/init.d/dnsmasq reload');
	return ip;
}
function sp_unpin(mac) {
	for (let s in (uci_load('dhcp') ?? [])) if (s['.type'] == 'host' && s.cmcp_split == '1' && lc(s.mac ?? '') == mac) {
		sh(sprintf('%s delete %s && %s commit dhcp', conf().uci, shq('dhcp.' + s['.name']), conf().uci));
		sp_run('/etc/init.d/dnsmasq reload');
	}
}
// 节点通不通（谷歌、Cloudflare 两个网址任何一个通就算通，跟节点自动换一样）。测试用 CMCP_SP_DELAY（{ 节点: 延迟 }）
let SP_DL = {};
// 一次测好几个（12/23：以前一个一个测，选了 3 个节点每分钟检查要 2–3 秒，大半在等）
function sp_delays(ns) {
	if (getenv('CMCP_SP_DELAY')) return;
	ns = filter(ns, (n, i) => n && SP_DL[n] == null && index(ns, n) == i);
	if (length(ns) < 2) return;
	let c = controller(), t = '/tmp/cmcp_dl.' + rand_str(8), q = 'mkdir ' + t + '; ', h = length(c.secret) ? ' -H ' + shq('Authorization: Bearer ' + c.secret) : '';
	for (let i = 0; i < length(ns); i++) q += sprintf("curl -s --noproxy '*' -m 6%s -o %s/%d %s & ", h, t, i, shq(c.base + '/proxies/' + urlenc(ns[i]) + '/delay?timeout=3000&url=' + urlenc('https://www.gstatic.com/generate_204')));
	sh(q + 'wait');
	// 只记测通的；没测通的 sp_delay 会再用另一个网址测一次
	for (let i = 0; i < length(ns); i++) { let d = +cmcp_readj(t + '/' + i, {})?.delay || 0; if (d > 0) SP_DL[ns[i]] = d; }
	sh('rm -rf ' + shq(t));
}
function sp_delay(n) {
	let f = getenv('CMCP_SP_DELAY');
	if (f) return +(cmcp_readj(f, {})[n] ?? 0);
	if (SP_DL[n] != null) return SP_DL[n];
	SP_DL[n] = 0;
	for (let u in ['https://www.gstatic.com/generate_204', 'http://cp.cloudflare.com/generate_204']) {
		let d = 0; try { d = +(api('GET', '/proxies/' + urlenc(n) + '/delay?timeout=3000&url=' + urlenc(u), null, 8)?.delay ?? 0); } catch (e) {}
		if (d > 0) return (SP_DL[n] = d);
	}
	return 0;
}
const SP_NS = '/tmp/cmcp_spnode.json';
const sp_wait = (c) => c <= 1 ? 600 : c == 2 ? 1800 : 7200;
// 连不上、先走别的节点的那些（o.nd），给面板看：left = 已经通了，还要等几秒换回（null = 还没通）
function sp_nd_view(o) {
	let r = {}, st = cmcp_readj(getenv('CMCP_SP_NS') ?? SP_NS, {}), now = time();
	for (let n in keys(o.nd ?? {})) {
		let x = o.nd[n], ok = type(st) == 'object' ? +st[n]?.ok || 0 : 0;
		r[n] = type(x) == 'object' ? { at: x.at, to: x.to, left: x.to && ok ? max(0, sp_wait(+(o.fl ?? {})[n]?.c || 1) - (now - ok)) : null } : x;
	}
	return r;
}
// 顶上的提示怎么写：start、busy、mem = 过一会儿自己会生效；别的要重启。配置更新了 10 分钟还没好的，也写要重启
function sp_why(o) { return (o.why == 'start' || o.why == 'busy') && time() - (+o.pat || 0) < 600 || o.why == 'mem' ? o.why : null; }
P.split_get = function(a) {
	let kind = sp_kind(), o = sp_read();
	if (!kind) return { kind: null };
	// 选代理之前问一下这几个网址有没有大陆的（没有就不弹确认框）
	if (type(a?.cn) == 'array') { let l = []; for (let x in slice(a.cn, 0, 200)) { let d = sp_dom(x); if (d) push(l, d); } return { cn: length(l) ? sp_cn([['q:' + join(',', slice(sort(l), 0, 5)) + ':' + length(l), l]])['q:' + join(',', slice(sort(l), 0, 5)) + ':' + length(l)] : true }; }
	sp_pend_gc(o, kind);
	let cap = sp_cap(kind);
	// 选的节点 / 策略组没了（o.orig）：还没重新选、没点 × 的才列（用户 12/23）
	let gl = [], gi = {};
	for (let k in (o.orig ?? {})) {
		let x = o.orig[k];
		if (x.ak || time() - x.at > 7 * 86400) continue;
		let id = x.t + '|' + x.to;
		if (!gi[id]) push(gl, (gi[id] = { g: x.t, at: x.at, node: !!x.node, to: x.to, n: 0 }));
		gi[id].n++;
	}
	let groups = sp_groups(), live = groups != null, nodes = live ? sp_nodes() ?? [] : [];
	groups ??= sp_cfg_groups(kind) ?? [];
	let devs = [];
	DEV_LITE = true;
	try { devs = P.devices().devices ?? []; } catch (e) {}
	DEV_LITE = false;
	// 选的单个节点：现在通不通、挂了会换到哪个（跟特色功能「节点自动切换」一样给个预告；用 OpenClash / Nikki 记的最近一次延迟，不另外测）
	let pv = [], used = {};
	for (let x in sp_each(o)) if (index(o.nk ?? [], x[2]) >= 0) used[x[2]] = 1;
	if (live && sp_clash(kind)) {
		let dm = {}, nm = map(filter(nodes, (x) => !x.p), (x) => x.n), sk = node_skip_get();
		for (let x in nodes) dm[x.n] = x.d;
		for (let n in keys(used)) {
			let best = null;
			let sb = sp_sibs(n, nm);
			for (let tier in [sb.s, sb.r]) { for (let x in tier) if (dm[x] > 0 && index(sk, x) < 0 && (!best || dm[x] < dm[best])) best = x; if (best) break; }
			push(pv, { n, d: dm[n] ?? 0, sibs: length(sb.s) + length(sb.r), to: best, td: best ? dm[best] : 0, same: !!best && index(sb.s, best) >= 0 });
		}
	}
	let own = sp_own(kind), byp = sp_byp(kind);
	return {
		kind, pxn: SP_PXN[kind] ?? kind, cap, byp, fgn: byp?.on ? sp_fgn(o) : [], live, groups, main: sp_main(groups), pending: !!o.pending, why: o.pending ? sp_why(o) : null, moved: gl, nd: sp_nd_view(o), pv, swl: o.swl ?? [], own, ov: sp_conflicts(o, own),
		dev: o.dev, app: o.app, geo: o.geo, fam: o.fam, site: o.site, capp: o.capp, nodes, skip: node_skip_get(),
		apps: map(sp_apps(o), (a) => ({ id: a[0], name: a[1], doms: a[2], ...(a[3] ? { tbl: true } : {}) })), av: trim(readfile(SP_TBL + '.v') ?? '') || null, geos: map(SP_GEO, (g) => ({ id: g[0], name: g[1] })),
		devices: map(filter(devs, (d) => d.mac), (d) => ({ mac: d.mac, name: d.name ?? d.hostname ?? '', ip: d.ip, online: !!d.online }))
	};
};
// 「交给分流管」（用户 11/28）：把覆写里你自己写的几条搬进分流——从原来的地方删掉（先备份），在分流里加上同样的去向。
// 带「# [名字]」的按名字合成一个软件；其他网址加成网站；SRC-IP-CIDR 认得出是哪台设备的加成设备。关键词、IP 段这些分流管不了，留着不动
P.split_own_move = function(a) {
	let kind = sp_kind();
	if (!sp_clash(kind)) die('仅 OpenClash 和 Nikki 支持将覆写中的规则改由分流管理');
	let want = type(a?.keys) == 'array' ? a.keys : [], own = sp_own(kind), o = sp_read(), moved = [], skip = [];
	let groups = sp_groups() ?? sp_cfg_groups(kind) ?? [], nodes = sp_nodes() ?? [], ipm = sp_ipmap(), mac_of = {};
	for (let m in ipm) mac_of[ipm[m]] = m;
	let tgt = (t) => {
		if (t == 'DIRECT') return 'DIRECT';
		if (index(groups, t) >= 0) return t;
		for (let n in nodes) if (n.n == t && !n.p) { o.nk ??= []; if (index(o.nk, t) < 0) push(o.nk, t); return t; }
		return null;
	};
	let apps = {};
	for (let x in own) {
		if (index(want, x.k) < 0) continue;
		let t = tgt(x.t), d = (x.ty == 'DOMAIN-SUFFIX' || x.ty == 'DOMAIN') ? sp_dom(x.v) : null;
		if (!t) { push(skip, x.v + ' 去向「' + x.t + '」不能在分流中选择'); continue; }
		if (d && length(x.tag)) { let id = x.tag + '|' + t; apps[id] ??= { name: substr(x.tag, 0, 20), t, doms: [] }; if (index(apps[id].doms, d) < 0) push(apps[id].doms, d); push(moved, x); }
		else if (d) { o.site[d] = t; push(moved, x); }
		else if (x.ty == 'SRC-IP-CIDR' && re_all(x.v, /^\d+\.\d+\.\d+\.\d+\/32$/) && mac_of[replace(x.v, /\/32$/, '')]) {
			let ip = replace(x.v, /\/32$/, ''), mac = mac_of[ip];
			o.dev[mac] = { t, ip, name: '' }; push(moved, x);
		}
		else push(skip, x.v + ' ' + x.ty + ' 分流不支持这种写法');
	}
	if (!length(moved)) die(length(skip) ? skip[0] : '没有可迁移的规则');
	for (let id in apps) {
		let c = apps[id], hit = null;
		for (let k in o.capp) if (o.capp[k]?.name == c.name && o.capp[k]?.t == c.t) hit = k;
		if (hit) { for (let d in c.doms) if (index(o.capp[hit].doms, d) < 0) push(o.capp[hit].doms, d); }
		else { if (length(keys(o.capp)) >= 50) die('最多添加 50 个软件'); o.capp['c' + rand_str(8)] = c; }
	}
	// 从原来的地方删掉：OpenClash 两个自定义规则文件按行号删（先备份），Nikki 删 uci 段
	for (let fx in [['f1', SP_CUSTOM], ['f2', SP_CUSTOM2]]) {
		let rm = {};
		for (let x in moved) if (x.src == fx[0]) rm[x.k] = 1;
		if (!length(keys(rm))) continue;
		let before = readfile(fx[1]);
		if (before == null) continue;
		if (!getenv('CMCP_SP_KIND')) oc_backup_file('custom', fx[1]);
		let ls = split(before, '\n'), out = [];
		for (let l in ls) { let r = index(l, '[cmcp-') < 0 ? sp_own_parse(l) : null; if (!(r && rm[fx[0] + ':' + r.ty + ',' + r.v + ',' + r.t])) push(out, l); }
		writefile(fx[1] + '.cmcp_tmp', join('\n', out)); rename(fx[1] + '.cmcp_tmp', fx[1]);
	}
	let del = map(filter(moved, (x) => x.src == 'nk'), (x) => 'delete ' + shq('nikki.' + substr(x.k, 3)));
	if (length(del)) { let U = conf().uci, r = sh(join(' && ', map(del, (c) => U + ' ' + c)) + ' && ' + U + ' commit nikki'); if (r.code != 0) die('保存失败 ' + trim(r.err ?? r.out ?? '')); }
	cmcp_writej(SP_F, o);
	// 覆写改了：正在跑的配置里也去掉那几条，成了就不用重启
	let hd = SP_HDROP = map(moved, (x) => x.ty + ',' + x.v + ',' + x.t), ar = sp_apply(o, kind);
	o = sp_read(); if (!ar.hot) { o.hd = hd; o.why ??= SP_HOTW; sp_pend(o); }
	let g = P.split_get();
	g.restart = !ar.hot || g.pending; g.movedN = length(moved); g.skip = skip;
	return g;
};
// a: { dev: { mac, ip, name, t } } / { app: { id, t } } / { geo: { id, t } }；t 为空 = 跟随全局（去掉）；DIRECT / PROXY / 策略组名
// 别的插件选「代理」但没有能走的节点时的说法
function sp_noproxy(kind) {
	if (kind == 'passwall' || kind == 'passwall2') return '分流节点的默认节点是直连 请选择具体节点 或在 ' + SP_PXN[kind] + ' 中为分流节点选择默认节点';
	if (kind == 'homeproxy') return sp_hp().custom ? 'HomeProxy 的默认出站是直连 请选择具体节点' : 'HomeProxy 未选择主节点';
	if (kind == 'shadowsocksr') return 'SSR Plus+ 未选择服务器';
	return '未找到主策略组 请先开启 ' + (kind == 'nikki' ? 'Nikki' : 'OpenClash');
}
// 设置先存、规则后写：写不进去（自定义规则文件里没有 rules: 这种）就把设置放回去，不然页面上显示设好了、实际没生效，之后每次改都失败（12/23）
function sp_apply_safe(o, kind) {
	try { return sp_apply(o, kind); }
	catch (e) { if (SP_SJ0 != null) writefile(SP_F, SP_SJ0); else unlink(SP_F); die(e.message ?? '' + e); }
}
P.split_set = function(a) {
	let kind = sp_kind();
	if (!kind) die('没有正在使用的代理插件');
	let cap = sp_cap(kind), nm = SP_PXN[kind] ?? kind;
	if (cap.need) die('请先将 ' + nm + ' 的主节点更换为分流节点');
	SP_SJ0 = readfile(SP_F);
	// 顶上「节点没了」的提示点了 ×：不再显示，换回原来的订阅照样自动换回
	if (a?.ack) { let z = sp_read(); for (let k in (z.orig ?? {})) z.orig[k].ak = 1; cmcp_writej(SP_F, z); return P.split_get(); }
	// 「现在换回」（用户 12/23）：反复断的节点最长要等 2 小时才自动换回，这里不等了。先测一次，通才换；这个节点的等待时间和当天推送条数都从头算
	if (a?.back != null) {
		let n = '' + a.back;
		if (!sp_read().nd?.[n]?.to) die('已切回');
		if (!(sp_delay(n) > 0)) die('「' + n + '」仍无法连接 暂不切回');
		let z = sp_read(), c = z.nd?.[n], NF = getenv('CMCP_SP_NS') ?? SP_NS, st = cmcp_readj(NF, {}); // 测要几秒，测完重新读一遍设置
		if (!c?.to) die('已切回');
		SP_SJ0 = readfile(SP_F);
		delete z.nd[n]; if (z.fl) delete z.fl[n];
		z.swl = slice([{ at: time(), a: c.to, b: n }, ...(z.swl ?? [])], 0, 10);
		cmcp_writej(SP_F, z);
		let r = sp_apply_safe(z, kind);
		if (type(st) == 'object') { st[n] = { f: 0, ok: 0 }; cmcp_writej(NF, st); }
		let g = P.split_get(); g.restart = r.restart || g.pending;
		return g;
	}
	let o = sp_read(), x = a?.dev ?? a?.app ?? a?.geo ?? a?.site ?? a?.capp, t = x?.t ? '' + x.t : null;
	if ((a?.dev || a?.fam) && !cap.dev) die('这个版本的 ' + nm + ' 不支持按设备分流 请升级 ' + nm + ' 后再设置');
	if (a?.geo && t && !cap.geo) die(nm + ' 不支持按国家和地区分流');
	if (cap.two && t && t != 'DIRECT' && t != 'PROXY') die(split(cap.lim, '\n')[0]);
	// 开着「绕过中国大陆」时中国大陆选代理：大陆 IP 根本不进插件，选了也不生效（用户 11/29 00:0x 定：直接禁止）
	if (a?.geo && x?.id == 'CN' && t && t != 'DIRECT' && sp_byp(kind).on) die('已开启「绕过中国大陆」 中国大陆选择代理不生效\n如需走代理 请先在 ' + nm + ' 中关闭');
	if (a?.fam) {
		let uid = '' + (a.fam.uid ?? '');
		if (!sp_w(uid, /^[A-Za-z0-9_-]+$/, 64)) die('选择一位家人');
		if (a.fam.on) o.fam[uid] = 'DIRECT'; else delete o.fam[uid];
		cmcp_writej(SP_F, o);
		let r = sp_apply_safe(o, kind), g = P.split_get();
		g.restart = r.restart || g.pending;
		return g;
	}
	if (!x) die('不支持的操作');
	let ck = a.dev ? 'dev:' + lc(trim('' + (x.mac ?? ''))) : a.app ? 'app:' + x.id : a.geo ? 'geo:' + x.id : a.capp ? 'capp:' + x.id : 'site:' + (sp_dom(x.d) ?? '');
	if (a.capp && !('t' in x)) ck = null; // 只改名字和网址：不算重新选
	if (t && t != 'DIRECT' && t != 'PROXY') {
		let g = sp_groups() ?? sp_cfg_groups(kind) ?? [], nd = sp_nodes();
		if (index(g, t) < 0 && !length(filter(nd ?? [], (y) => y.n == t))) die(nd == null ? '选择节点前请先开启 ' + (kind == 'nikki' ? 'Nikki' : 'OpenClash') : (sp_clash(kind) ? '策略组或节点不存在 ' : '节点不存在 ') + t);
		if (index(g, t) < 0 && length(filter(nd ?? [], (y) => y.n == t && y.p))) die('「' + t + '」在订阅合集中 规则不能直接使用 请选择它所在的策略组');
		if (index(g, t) < 0) { o.nk ??= []; if (index(o.nk, t) < 0) push(o.nk, t); o.nk = slice(o.nk, -100); }
	}
	if (t == 'PROXY' && !sp_main(sp_groups() ?? sp_cfg_groups(kind))) die(sp_noproxy(kind));
	if (a.dev) {
		let mac = lc(trim('' + (x.mac ?? '')));
		if (!re_all(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/)) die('选择一台设备');
		if (t) { let ip = sp_pin(mac, x.ip); o.dev[mac] = { t, ip, name: substr('' + (x.name ?? ''), 0, 40) }; }
		else if (o.dev[mac]) { delete o.dev[mac]; sp_unpin(mac); }
	} else if (a.site) {
		let d = sp_dom(x.d), old = x.old ? sp_dom(x.old) : null;
		if (!d) die(match(lc(trim('' + (x.d ?? ''))), SP_LAN) ? '这是家里局域网的名字 不经过代理插件' : '网址格式为 example.com');
		if (old && old != d) delete o.site[old];
		if (t) { if (!o.site[d] && length(keys(o.site)) >= 200) die('最多 200 个网站'); o.site[d] = t; } else delete o.site[d];
	} else if (a.capp) {
		let id = '' + (x.id ?? '');
		if (x.del) { if (!o.capp[id]) die('软件已不存在'); delete o.capp[id]; }
		else {
			if (length(id) && !o.capp[id]) die('软件已不存在');
			if (!length(id)) { if (length(keys(o.capp)) >= 50) die('最多添加 50 个软件'); id = 'c' + rand_str(8); }
			let name = substr(trim('' + (x.name ?? o.capp[id]?.name ?? '')), 0, 20);
			if (!length(name)) die('输入软件名');
			let doms = type(x.doms) == 'array' ? x.doms : (o.capp[id]?.doms ?? []), ok = [];
			for (let dm in doms) { let v = sp_dom(dm); if (!v) die('网址不正确 ' + substr('' + dm, 0, 60)); if (index(ok, v) < 0) push(ok, v); }
			if (!length(ok)) die('至少输入一个网址');
			if (length(ok) > 50) die('一个软件最多 50 个网址');
			o.capp[id] = { name, doms: ok, t: ('t' in x) ? t : (o.capp[id]?.t ?? null) };
		}
	} else if (a.app) {
		let ok = false; for (let p in sp_apps0()) if (p[0] == x.id) ok = true;
		// 官网表里的软件（用户 11/28）：选的时候把名字和网址存下来；改回跟随全局就删掉
		if (!ok && t) {
			let tb = sp_tbl(true), hit = null;
			for (let p in (tb?.apps ?? [])) if (p[0] == x.id) hit = p;
			if (hit && hit[3] != 'sys') { o.appd[x.id] = { name: hit[1], doms: slice(hit[5], 0, 600) }; ok = true; }
			else if (o.appd[x.id]) ok = true;
		}
		if (!ok && !t && (o.app[x.id] || o.appd[x.id])) ok = true;
		if (!ok) die('软件不存在');
		if (t) o.app[x.id] = t; else { delete o.app[x.id]; delete o.appd[x.id]; }
	} else {
		let ok = false; for (let p in SP_GEO) if (p[0] == x.id) ok = true;
		if (!ok) die('国家或地区不存在');
		if (t) o.geo[x.id] = t; else delete o.geo[x.id];
	}
	// 重新选过了：「没了」的记录去掉（提示跟着消失，也不会再自动换回去）
	if (o.orig) for (let k in keys(o.orig)) { let i = index(k, ':'), c = o[substr(k, 0, i)]?.[substr(k, i + 1)]; if ((type(c) == 'object' ? c.t : c) != o.orig[k].to || k == ck) delete o.orig[k]; }
	cmcp_writej(SP_F, o);
	let r = sp_apply_safe(o, kind);
	let g = P.split_get();
	g.restart = r.restart || g.pending;
	return g;
};
/* 学习模式（用户 11/27）：选一台设备，3 分钟里它访问了哪些网站（从 OpenClash / Nikki 的连接里看），帮你认出软件用的网址。
   仅主账号可以用（能看到别人访问了哪些网站，不放进任何家人权限）；记录只在内存里（/tmp），不上传 */
const SP_LEARN = getenv('CMCP_SPL_F') || '/tmp/cmcp_sp_learn.json', SP_LEARN_SECS = 180;
// 识别软件读哪些：Clash 日志（clash）、DNS 记录（dns）、两个都读（clash+dns：OpenClash 的 DNS 经过 dnsmasq 转给它，直连国内的软件也能看到网址，用户 11/28 13:1x）。
// OpenClash 用防火墙转发 DNS（enable_redirect_dns=2）、Nikki（默认防火墙劫持 53 端口）时 dnsmasq 看不到查询，不动它
function sp_learn_mode(k) {
	if (!sp_clash(k)) return 'dns';
	let e = getenv('CMCP_SP_REDIR');
	return k == 'openclash' && (e != null ? e : uci_get('openclash.config.enable_redirect_dns')) != '2' ? 'clash+dns' : 'clash';
}
P.split_learn = function(a) {
	let act = '' + (a?.act ?? 'get');
	if (act == 'start') {
		if (!sp_kind()) die('没有正在使用的代理插件');
		let ip = trim('' + (a?.ip ?? '')), mac = lc(trim('' + (a?.mac ?? '')));
		if (length(ip) && !re_all(ip, /^\d+\.\d+\.\d+\.\d+$/)) ip = '';
		// 用户 11/28：按 MAC 认设备（IPv4、IPv6 都算）；老面板只带 IP，按 IP 找 MAC
		if (!re_all(mac, /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/)) { mac = ''; if (ip) { let m = sp_ipmap(); for (let k in m) if (m[k] == ip) mac = k; } }
		if (!mac && !ip) die('设备没有 IP 请连接网络后再识别');
		// 记不到 DNS 又没有应用过滤（OAF）的不让开始，免得白等 3 分钟（用户 11/29 00:0x 清单第 7 条）。查不了（老的识别程序）就照常开始
		let mode = sp_learn_mode(sp_kind());
		if (mode == 'dns') {
			let ck = null;
			try { ck = json(sh(SBIN + '/cmcp-splearn check 2>/dev/null').out ?? ''); } catch (e) {}
			if (type(ck) == 'object' && ck.dns === false && !ck.oaf) die('路由器无法识别 dnsmasq 已设为不记录查询（' + (ck.why ?? '配置文件') + ' 中的 log-facility=/dev/null） 且未安装应用过滤（OAF）\n请在「网站」中手动添加网址');
		}
		// 每次识别一个编号：上一次还在跑的发现编号变了就自己停（不会跟这次的混在一起）
		let rid = rand_str(10);
		// 用 OpenClash / Nikki 的读它们的日志；别的插件让 dnsmasq 记这几分钟的 DNS 查询（用户 11/28：开始和结束各重启一次 dnsmasq）
		cmcp_writej(SP_LEARN, { rid, ip, mac, name: substr('' + (a?.name ?? ''), 0, 40), at: time(), until: time() + SP_LEARN_SECS, hosts: {}, dips: {}, nohost: 0, run: true, mode });
		sp_run(mac ? sprintf('%s/cmcp-splearn %s %d %s %s', SBIN, shq(mac), SP_LEARN_SECS, shq(rid), shq(ip)) : sprintf('%s/cmcp-splearn %s %d %s', SBIN, shq(ip), SP_LEARN_SECS, shq(rid)));
		return P.split_learn({ act: 'get' });
	}
	if (act == 'stop') { let o = cmcp_readj(SP_LEARN, null); if (type(o) == 'object') { o.run = false; o.until = time(); cmcp_writej(SP_LEARN, o); } }
	let o = cmcp_readj(SP_LEARN, null);
	if (type(o) != 'object') return { run: false };
	let hl = [], dl = [];
	for (let h in (type(o.hosts) == 'object' ? o.hosts : {})) push(hl, [h, +o.hosts[h] || 0]);
	hl = slice(sort(hl, (x, y) => y[1] - x[1]), 0, 400);
	for (let d in (type(o.dips) == 'object' ? o.dips : {})) push(dl, [d, +o.dips[d] || 0]);
	dl = slice(sort(dl, (x, y) => y[1] - x[1]), 0, 100);
	return { ip: o.ip, mac: o.mac ?? '', name: o.name ?? '', at: o.at, until: o.until, run: !!o.run && act != 'stop' && time() < (+o.until || 0) + 15, hosts: hl, dips: dl, nohost: +o.nohost || 0, err: o.err ?? null, mode: o.mode ?? 'clash', oaf: !!o.oaf, byp: o.byp ?? null };
};
// 识别软件时为了记 DNS 查询改过的 dnsmasq 设置、临时关掉的「绕过中国大陆」（spl_bypass.json）：识别程序意外停了没来得及放回（被杀掉、断电重启），
// 看门狗每分钟在这里放回去，免得一直记、一直不绕过
const SP_DNSON = getenv('CMCP_SPL_DNSON') || ETC + '/spl_dns.json', SP_BYP = getenv('CMCP_SPL_BYP') || ETC + '/spl_bypass.json';
function sp_learn_gc() {
	if (!stat(SP_DNSON) && !stat(SP_BYP)) return;
	let o = cmcp_readj(SP_LEARN, null);
	if (type(o) == 'object' && o.run && time() < (+o.until || 0) + 60) return;
	sp_run(SBIN + '/cmcp-splearn dnsoff');
}
// 用户点「现在重启」
// 局域网网段改了并保留（风险 8、43）：「不走代理」和按设备分流的规则按设备新的固定 IP 重写
push(NG_KEPT, function(what) {
	if (index(what, '局域网') < 0) return;
	let k = sp_kind();
	if (!k) return;
	try { if (k == 'openclash' && length(bl_load())) { bl_write_ruleset(bl_load()); bl_apply(null); } } catch (e) {}
	let o = sp_read();
	if (length(keys(o.dev ?? {}))) sp_apply(o, k);
});
// 「不走代理」第一次启用：不重启，直接加进正在跑的配置（23-forms.uc 的 HOT_HOOK）
push(HOT_HOOK, function() {
	if (sp_kind() != 'openclash') return false;
	let o = sp_read(), any = length(filter(sp_each(o), (x) => !!x[2])) > 0 || length(o.fam) > 0, l = any ? sp_oc_lay(o, sp_rules(o, sp_mg(o, 'openclash', true))).rules : [];
	if (!sp_oc_cmp(l).same) return false;
	let r = sp_hot('openclash', o, l);
	if (r === true) cmcp_writej(SP_F, o);
	return !!r;
});
P.split_restart = function() {
	let kind = sp_kind(), o = sp_read();
	if (!kind) die('没有正在使用的代理插件');
	sp_oc_tidy(kind); o = sp_read();
	delete o.pending; delete o.pat; delete o.pw; delete o.hn; delete o.hd; delete o.why; cmcp_writej(SP_F, o);
	oc_mark();
	sp_run(sp_restart_cmd(kind));
	return { ok: true };
};
// PassWall / PassWall 2 主节点不是分流类型（用户 11/28：先问一次，点了才改，原来的设置备份）：新建分流节点 cmcp_shunt，默认走你现在的节点，换成主节点
P.split_prep = function() {
	let kind = sp_kind();
	if (kind != 'passwall' && kind != 'passwall2') die('无需更换');
	let st = sp_pw(kind), nm = SP_PXN[kind];
	if (st.shunt) return P.split_get();
	if (!st.main) die(nm + ' 未选择节点 请先在原版页面中选择节点');
	// 分流节点用 Xray 还是 sing-box：跟你现在的节点一样，不是这两种就看装了哪个
	let ty = st.main.type;
	if (ty != 'Xray' && ty != 'sing-box') ty = stat(SP_R + '/usr/bin/xray') ? 'Xray' : stat(SP_R + '/usr/bin/sing-box') ? 'sing-box' : null;
	if (!ty) die('分流节点需要 Xray 或 sing-box 请先在 ' + nm + ' 中安装');
	SP_SJ0 = readfile(SP_F);
	sp_bak(kind);
	let id = kind + '.cmcp_shunt';
	sp_uci(['set ' + shq(id + '=nodes'), 'set ' + shq(id + '.remarks=分流（路由器面板）'), 'set ' + shq(id + '.type=' + ty), 'set ' + shq(id + '.protocol=_shunt'),
		'set ' + shq(id + '.default_node=' + st.mid), 'set ' + shq(id + '.domainStrategy=IPOnDemand'), 'set ' + shq(kind + '.@global[0].' + st.opt + '=cmcp_shunt')], kind);
	let o = sp_read();
	sp_pend(o);
	sp_apply(o, kind);
	let g = P.split_get();
	g.restart = true;
	return g;
};
// OpenClash：自定义规则里分流那一段没了（AI 整份覆盖、还原备份、原版后台里改了）：按现在的设置补回去。
// 返回 'gone'（整段都没了，补回）、'old'（还在，写法或去向跟现在该写的不一样，悄悄补齐）、false（没动）
function sp_keep() {
	if (sp_kind() != 'openclash') return false;
	let o = sp_read();
	if (readfile(SP_CUSTOM) == null || !length(sp_each(o)) && !length(o.fam)) return false;
	let l = sp_oc_lay(o, sp_rules(o, sp_mg(o, 'openclash', true))), c = sp_oc_cmp(l.rules);
	if (c.same) return false;
	let w = sp_oc_write(l.rules);
	if (o.nx != l.nx) { o.nx = l.nx; cmcp_writej(SP_F, o); }
	return w ? (c.have ? 'old' : 'gone') : false;
}
// AI 整份覆盖 / 还原自定义规则时顺手补上（它本来就要重启 OpenClash，不用多重启一次）
push(RULES_KEEP, (p) => p == SP_CUSTOM && sp_keep() ? '分流' : null);
// 挑一个通的：同名的里有通的就挑延迟最低的，没有再看同地区的；excl 是刚试过不通的
function sp_pick(sb, excl) {
	let sk = node_skip_get(); // 「挂了不换到这些节点」（用户 11/29）
	for (let tier in [sb?.s ?? [], sb?.r ?? []]) {
		let best = null, bd = 0;
		sp_delays(filter(tier, (x) => x != excl && index(sk, x) < 0));
		for (let x in tier) { if (x == excl || index(sk, x) >= 0) continue; let d = sp_delay(x); if (d > 0 && (!best || d < bd)) { best = x; bd = d; } }
		if (best) return best;
	}
	return null;
}
// 分流里选的单个节点（11/27 全面检查第 14 条；用户 11/28 改：先同名、再同地区，同地区都挂了不换）：连续 3 分钟不通，换到同名里通的那个，没有再换同地区的，并推送；
// 换过去的那个也要连续 3 分钟不通才再换一个；同地区的都不通就先不换，有通的再换过去。
// 用户 12/23「它会一直换，给它加个限制」：以前换过去的只要一次没测通就算坏，切回本来就断着的原节点，一分钟后又切回来，每次推两条。
//   原节点恢复后等多久换回：10 分钟；一天内又断，30 分钟；再断，2 小时。同一个节点一天最多推 3 条
// 记在 split.json 的 nd（节点 → { at: 什么时候挪走的, to: 换到哪个，null = 没有能换的 }）、sib（节点 → 同名节点）、fl（节点 → { c: 一天内断了几次, at, d: 哪天, p: 推了几条 }）；
// 每分钟的计数放内存盘 /tmp/cmcp_spnode.json（_n = 节点名单，没变就不重新算同名节点）
function sp_node_watch(o, kind, want, names) {
	let nodes = filter(want, (t) => index(o.nk ?? [], t) >= 0 && index(names, t) >= 0);
	o.nd ??= {}; o.sib ??= {}; o.fl ??= {};
	let NF = getenv('CMCP_SP_NS') ?? SP_NS, st = cmcp_readj(NF, {}), now = time(), ev = [], keep = {}, chg = false, dirty = false;
	if (type(st) != 'object') st = {};
	for (let n in keys(o.nd)) if (index(nodes, n) < 0) { delete o.nd[n]; chg = true; }   // 不再选这个节点了（改了设置、节点没了）
	for (let n in keys(o.nd)) if (type(o.nd[n]) != 'object') { o.nd[n] = { at: +o.nd[n] || now, to: null }; chg = true; } // 6.0 V8 以前记的是「改走主策略组」
	for (let n in keys(o.fl)) if (now - (+o.fl[n]?.at || 0) > 86400) { delete o.fl[n]; dirty = true; } // 一天没断过：从头算
	// 同名节点跟着订阅变：变了要重写规则（OpenClash 先占好它们的组）
	for (let n in keys(o.sib)) if (index(nodes, n) < 0) { delete o.sib[n]; chg = true; }
	// 候选只要节点，不要策略组。节点名单没变、都算过了就不再算（每个名字要过好几个正则，几百个节点很慢）
	let nl = join('\n', names);
	if (length(nodes) && (st._n != nl || length(filter(nodes, (n) => !o.sib[n])))) {
		let gs = sp_groups() ?? [], pvn = sp_prov_nodes(), nm = filter(names, (x) => index(gs, x) < 0 && !pvn[x]); // 订阅合集里的节点不能写进规则，不当候选
		for (let n in nodes) { let sb = sp_sibs(n, nm); if (sprintf('%J', sb) != sprintf('%J', o.sib[n] ?? [])) { o.sib[n] = sb; chg = true; } }
	}
	let old = length(filter(keys(st), (k) => k != '_n'));
	if (!length(nodes) && !old && !chg && !dirty) return;
	if (length(nodes)) keep._n = nl;
	// 测要几秒：这期间在面板上改了分流的，这一分钟不管，下一分钟按新的来（不然会拿旧设置盖掉刚改的）
	let raw = readfile(SP_F);
	sp_delays([...nodes, ...map(filter(nodes, (n) => o.nd[n]?.to), (n) => o.nd[n].to)]);
	if (readfile(SP_F) != raw) return;
	// 断了一次：记次数
	let hit = (n) => { let f = o.fl[n] ?? { c: 0 }; f.c = (+f.c || 0) + 1; f.at = now; o.fl[n] = f; dirty = true; };
	for (let n in nodes) {
		let x = st[n] ?? { f: 0, ok: 0 }, d = sp_delay(n), cur = o.nd[n];
		if (cur) {
			if (d > 0) {
				if (!x.ok) x.ok = now;
				// 没有能换的（to 是空的）：流量一直走它，好了马上算恢复
				if (!cur.to || now - x.ok >= sp_wait(+o.fl[n]?.c || 1)) { let was = cur.to; delete o.nd[n]; push(ev, ['back', n, was, !was && !cur.said]); x = { f: 0, ok: 0 }; }
			} else {
				x.ok = 0;
				if (cur.to) {
					// 换过去的也要连续 3 次不通才再换；同地区别的也都不通就留在这个（换回原节点也没用，它也断着）
					x.tf = sp_delay(cur.to) > 0 ? 0 : (+x.tf || 0) + 1;
					if (x.tf >= 3) { let pk = sp_pick(o.sib[n], cur.to); if (pk) { push(ev, ['to', n, pk, cur.to]); cur.to = pk; x.tf = 0; } else if (x.tf == 3) push(ev, ['none', n]); }
				} else {
					// 还没有能换的：每分钟再挑一次；3 分钟还没有才说（以前先说「连不上先不换」，一分钟后又说「已换到」）
					let pk = sp_pick(o.sib[n], null);
					x.nn = (+x.nn || 0) + 1;
					if (pk) { cur.to = pk; push(ev, ['to', n, pk, null]); x.nn = 0; } else if (x.nn == 2) { cur.said = 1; dirty = true; push(ev, ['none', n]); }
				}
			}
		} else if (d > 0) x.f = 0;
		else if (++x.f >= 3) { let pk = sp_pick(o.sib[n], null); hit(n); o.nd[n] = { at: now, to: pk }; if (pk) push(ev, ['to', n, pk, null]); else dirty = true; x = { f: 0, ok: 0 }; }
		keep[n] = x;
	}
	cmcp_writej(NF, keep);
	if (chg || dirty || length(ev)) cmcp_writej(SP_F, o);
	// 规则要变的：去向变了（换到同名节点、换回来），或者同名节点变了
	let moved = length(filter(ev, (e) => e[0] == 'to' || e[0] == 'back' && e[2]));
	if (moved || chg) {
		SP_NOCUT = !length(filter(ev, (e) => e[0] == 'to'));
		// OpenClash 只换规则集内容（同名节点的组事先占好了）；第一次用（还没占好）或者 Nikki 要重启插件，节点已经不通了，重启比一直不通好
		let r = sp_apply(o, kind, true);
		SP_NOCUT = false;
		// 跑着的配置里还没有要挪过去的那一组时先直接改正在跑的配置（sp_hot），不成才重启；Nikki 之前写好了还没重启的也要重启
		if ((r.restart || (kind == 'nikki' && sp_read().pending)) && moved) { sp_oc_tidy(kind); oc_mark('分流自动切换节点'); sp_run(kind == 'nikki' ? '/etc/init.d/nikki restart' : '/etc/init.d/openclash restart'); let z = sp_read(); delete z.pending; delete z.pat; delete z.pw; delete z.hn; delete z.hd; delete z.why; cmcp_writej(SP_F, z); }
	}
	if (!length(ev)) return;
	// 最近切换（最多 10 条，跟特色功能的「最近切换」一样）：换到同名节点、换回原节点
	let z = sp_read(), day = '' + (now + 28800) / 86400; // 不用 int()：30-plugin-switch.uc 里有个同名的；整数相除本来就是整数
	z.swl ??= []; z.fl ??= {};
	// 不用 unshift：OpenWrt 22.03 的 ucode 往空数组前面插会没反应（12/23）
	for (let e in ev) if (e[0] == 'to') z.swl = [{ at: now, a: e[3] || e[1], b: e[2] }, ...z.swl]; else if (e[0] == 'back' && e[2]) z.swl = [{ at: now, a: e[2], b: e[1] }, ...z.swl];
	z.swl = slice(z.swl, 0, 10);
	for (let e in ev) {
		if (e[0] == 'back' && e[3]) continue; // 断了一两分钟、没换也没说过：不推
		let f = z.fl[e[1]] ?? { c: 1, at: now };
		if (f.d != day) { f.d = day; f.p = 0; }
		f.p = (+f.p || 0) + 1; z.fl[e[1]] = f;
		if (f.p > 3) continue;
		let end = f.p == 3 ? '节点今天反复断开 后续不再提醒 可在「分流」中查看' : '', w = sp_wait(+f.c || 1), wt = w >= 3600 ? w / 3600 + ' 小时' : w / 60 + ' 分钟';
		let msg = (l, a, b) => { try { sh(sprintf('%s/cmcp-notify %s split %s %s split >/dev/null 2>&1', SBIN, a, shq(b), shq(l + end))); } catch (er) {} };
		if (e[0] == 'to') msg('选「' + e[1] + '」的设备、网站和软件暂时走「' + e[2] + '」 「' + e[1] + '」恢复 ' + wt + '后自动切回', 'warn', '分流 节点「' + (e[3] || e[1]) + '」无法连接 已切换到「' + e[2] + '」');
		else if (e[0] == 'none') msg(length(sp_sib_all(o.sib[e[1]])) ? '同地区的节点也无法连接 暂不切换 有可用节点时自动切换' : '没有同地区的节点 暂不切换', 'warn', '分流 节点「' + e[1] + '」无法连接');
		else msg('选择它的设备、网站和软件已切回这个节点', 'ok', '分流 节点「' + e[1] + '」已恢复');
	}
	cmcp_writej(SP_F, z);
}
// 手机的随机 MAC 换了（11/28 适配）：设了分流的设备不在线，又来了一台用同一个名字、随机 MAC（第二位是 2 6 A E）、没设分流的设备——多半是同一台换了地址，推送提醒去给它也设上。
// 不自动搬（家里好几台都叫 iPhone 的会搬错）。同一个新地址 7 天只推一次；测试用 CMCP_SP_MACW
function sp_mac_watch(o) {
	if (!length(o.dev ?? {})) return;
	let wf = getenv('CMCP_SP_MACW') || '/tmp/cmcp_spmac.json', w = cmcp_readj(wf, {}), now = time(), wch = false, och = false, lm = {};
	if (type(w) != 'object') w = {};
	try { lm = lease_map(); } catch (e) {}
	let byMac = {};
	for (let ip in lm) if (lm[ip]?.mac) byMac[lm[ip].mac] = lm[ip];
	for (let mac in o.dev) {
		let host = lc(trim('' + (byMac[mac]?.orig ?? o.dev[mac]?.host ?? '')));
		if (byMac[mac] && length(host)) { if (o.dev[mac].host != byMac[mac].orig) { o.dev[mac].host = byMac[mac].orig; och = true; } }
		if (!length(host) || host == '*' || byMac[mac]) continue;
		for (let nm in byMac) {
			let x = byMac[nm];
			if (nm == mac || o.dev[nm] || w[nm] || lc(x.orig ?? '') != host || !match(nm, /^.[26ae]/)) continue;
			w[nm] = now; wch = true;
			try { sh(sprintf('%s/cmcp-notify warn split %s %s %s >/dev/null 2>&1', SBIN, shq('「' + (o.dev[mac].name || x.orig) + '」可能更换了 MAC 地址'), shq('新设备（' + nm + '）使用相同的名字「' + x.orig + '」 分流无法管理它 请在「分流 → 设备」中同时设置'), shq('spmac-' + nm))); } catch (e) {}
		}
	}
	for (let k in keys(w)) if (now - w[k] > 7 * 86400) { delete w[k]; wch = true; }
	if (wch) cmcp_writej(wf, w);
	if (och) { let z = sp_read(); for (let m in o.dev) if (z.dev[m] && o.dev[m].host) z.dev[m].host = o.dev[m].host; cmcp_writej(SP_F, z); }
}
// 推一条分流的通知
function sp_msg(l, a, b) { try { sh(sprintf('%s/cmcp-notify %s split %s %s split >/dev/null 2>&1', SBIN, l, shq(a), shq(b))); } catch (e) {} }
function sp_setv(o, x, t) { if (x[0] == 'dev' || x[0] == 'capp') o[x[0]][x[1]].t = t; else o[x[0]][x[1]] = t; }
// 选的节点没了：从现在的订阅里找同地区的（同类型同倍率 → 同类型 → 同地区），先挑测得通的；认不出地区、同地区一个都没有返回 null（改走主策略组）
// 用户 12/23：以前一律走主策略组，用户的主策略组是香港，选台湾的 Claude 就用不了
function sp_region(n, kind) {
	let m = CL.node_meta(n), sk = node_skip_get(), l = [];
	if (!m.reg || m.reg == '?') return null;
	for (let x in (sp_nodes() ?? [])) {
		if (x.p || index(sk, x.n) >= 0) continue;
		let y = CL.node_meta(x.n);
		if (y.info || y.reg != m.reg) continue;
		push(l, { n: x.n, tr: y.kind == m.kind ? (y.mult == m.mult ? 0 : 1) : 2, d: x.d > 0 ? x.d : 99999 });
	}
	if (!length(l)) return null;
	l = sort(l, (a, b) => a.tr - b.tr || a.d - b.d);
	if (!sp_clash(kind)) return l[0].n;
	let t = slice(l, 0, 8);
	sp_delays(map(t, (x) => x.n));
	for (let x in t) if (sp_delay(x.n) > 0) return x.n;
	return l[0].n;
}
// 每一条分流选的去向还在不在。没了：节点先换同地区的，没有就走主策略组，原来选的记在 o.orig（「种类:编号」→ { t: 原来选的, node, to: 现在走的, at, ak: 提示点过 × }）；
// 原来选的又回来了（换回原来的订阅）：自动换回去；你重新选过了就不管。返回 { gone: [没了的], chg, msg: [[等级, 标题, 正文]] }
function sp_gone(o, kind, names, live) {
	let has = {}, ev = {}, bk = {}, chg = false, seen = {}, cap = sp_cap(kind), two = !!cap.two;
	for (let n in names) has[n] = 1;
	o.orig ??= {}; o.nk ??= [];
	for (let x in sp_each(o)) {
		let k = x[0] + ':' + x[1], cur = x[2], og = o.orig[k];
		seen[k] = 1;
		if (og && cur != og.to) { delete o.orig[k]; og = null; chg = true; }
		if (og && has[og.t] && !two) {
			sp_setv(o, x, og.t); delete o.orig[k]; chg = true; bk[og.t] = 1;
			if (og.node && index(o.nk, og.t) < 0) push(o.nk, og.t);
			continue;
		}
		if (!cur || cur == 'DIRECT' || cur == 'PROXY' || has[cur]) continue;
		let node = index(o.nk, cur) >= 0;
		if (!live && node && sp_clash(kind)) continue; // 插件没在跑：节点是订阅里的，读不到，先不算没了
		if (!ev[cur]) ev[cur] = { node, to: (node && !two ? sp_region(cur, kind) : null) ?? 'PROXY' };
		let to = ev[cur].to;
		sp_setv(o, x, to); chg = true;
		if (to != 'PROXY' && index(o.nk, to) < 0) push(o.nk, to);
		o.orig[k] = { t: og ? og.t : cur, node: og ? og.node : node, to, at: time() };
	}
	for (let k in keys(o.orig)) if (!seen[k]) { delete o.orig[k]; chg = true; }
	let gone = keys(ev), msg = [];
	o.nk = filter(o.nk, (t) => index(gone, t) < 0);
	if (length(gone)) {
		let gn = filter(gone, (t) => ev[t].node), what = !sp_clash(kind) || length(gn) == length(gone) ? '节点' : length(gn) ? '策略组和节点' : '策略组';
		let ln = map(filter(gone, (t) => ev[t].to != 'PROXY'), (t) => '「' + t + '」暂时走同地区的「' + ev[t].to + '」'), px = filter(gone, (t) => ev[t].to == 'PROXY');
		if (length(px)) push(ln, (length(px) == length(gone) ? '选择它的设备、网站和软件' : '选「' + join('」「', px) + '」的') + '已改为' + (sp_clash(kind) ? '主策略组' : '代理'));
		push(msg, two ? ['warn', '分流 「' + join('」「', gone) + '」暂时不能选择', SP_PXN[kind] + ' 当前仅支持直连或代理 选择它的设备、网站和软件已改走代理']
			: ['warn', '分流 ' + what + '「' + join('」「', gone) + '」已不存在', '订阅更新后已不存在 ' + join(' ', ln) + ' 切回原来的订阅后自动恢复']);
	}
	if (length(bk)) push(msg, ['ok', '分流 已切回「' + join('」「', keys(bk)) + '」', '订阅中已恢复 选择它的设备、网站和软件已切回']);
	return { gone, chg, msg };
}
// PassWall、HomeProxy 更新订阅后节点的编号会变（名字没变）：规则还指着旧编号，插件会起不来或者不走这个节点（12/23）
function sp_px_bad(kind) {
	if (kind == 'passwall' || kind == 'passwall2') { let st = sp_pw(kind); for (let k in keys(st.main ?? {})) if (match(k, /^cmcp_sp_/) && !match('' + st.main[k], /^_/) && !st.by[st.main[k]]) return true; }
	else if (kind == 'homeproxy') { let h = sp_hp(); for (let r in h.rns) if (match(r['.name'], /^cmcp_rn_/) && !h.by[r.node]) return true; }
	return false;
}
// 现在写在插件里的「代理」指的是哪个组（o.mg 是 12/23 才开始记的，以前装的从写好的规则里认）：去掉直连、你选过的、同名节点，剩一个就是它
function sp_mg_old(o, kind) {
	if (o.mg) return o.mg;
	let w = [], ex = { DIRECT: 1 };
	for (let x in sp_each(o)) if (x[2]) ex[x[2]] = 1;
	for (let n in (o.sib ?? {})) for (let x in sp_sib_all(o.sib[n])) ex[x] = 1;
	if (kind == 'nikki') { for (let s in (uci_load('nikki') ?? [])) if (s['.type'] == 'rule' && match(s['.name'], /^cmcp_sp_/) && s.node && !ex[s.node] && index(w, s.node) < 0) push(w, s.node); }
	else for (let l in split(readfile(SP_CUSTOM) ?? '', '\n')) {
		let m = index(l, SP_MARK) >= 0 ? match(l, /^- '?RULE-SET,cmcp_sp_[a-z0-9]+,(.*[^' ])'? # \[cmcp-split\]/) : null;
		if (m && !ex[m[1]] && index(w, m[1]) < 0) push(w, m[1]);
	}
	return length(w) == 1 ? w[0] : null;
}
/* 换订阅后，DNS 和你自己写的规则里写的策略组不在了：推一条，说清楚是哪一行（用户 12/23；12/22 用户的国外 DNS 写着 #Final，换订阅后没有这个组，国外网址全部解析失败）。
   节点名单变了或者过了 1 小时才查；同一处只推一次（记在 split_ref.json），改好了再坏会再推。测试用 CMCP_SP_RCFG（运行的配置文件）、CMCP_SP_REFT（临时文件） */
const SP_REF = ETC + '/split_ref.json';
function sp_refs_dns(names) {
	let f = getenv('CMCP_SP_RCFG'), out = [];
	if (!f) f = sp_kind() == 'nikki' ? '/etc/nikki/run/config.yaml' : '/etc/openclash/' + replace(uci_get('openclash.config.config_path') ?? '', /.*\//, '');
	let s = readfile(f), i = s ? (substr(s, 0, 4) == 'dns:' ? 0 : index(s, '\ndns:')) : -1;
	if (i < 0) return out;
	let first = true;
	for (let l in split(substr(s, i ? i + 1 : 0, 200000), '\n')) {
		if (first) { first = false; continue; }
		if (match(l, /^[A-Za-z]/)) break;
		// 「- https://1.1.1.1/dns-query#组名&h3=true」；# 后面带 = 的是参数，RULES 是按规则走
		let m = re_all(l, /^[ \t]*-[ \t]*["']?((https|tls|quic|tcp|udp):\/\/[^"'# ]+|[0-9.:\[\]]+)#([^"']+)["']?[ \t]*$/);
		if (!m) continue;
		for (let g in split(sp_uesc(m[3]), '&')) {
			g = trim(g);
			if (!length(g) || index(g, '=') >= 0 || g == 'RULES' || g == 'DIRECT' || g == 'GLOBAL' || index(names, g) >= 0 || (!match(g, /\//) && stat('/sys/class/net/' + g))) continue;
			push(out, { k: 'dns|' + m[1] + '|' + g, g, v: m[1] + '#' + g });
		}
	}
	return out;
}
function sp_refchk(kind, names) {
	let tf = getenv('CMCP_SP_REFT') ?? '/tmp/cmcp_spref.json', t = cmcp_readj(tf, {}), sig = join('\n', names), now = time();
	if (t.sig == sig && now - (+t.at || 0) < 3600) return;
	cmcp_writej(tf, { sig, at: now });
	let bi = { DIRECT: 1, REJECT: 1, 'REJECT-DROP': 1, PASS: 1, COMPATIBLE: 1, GLOBAL: 1 }, old = cmcp_readj(SP_REF, {}), cur = {}, nd = [], nr = {};
	if (type(old) != 'object') old = {};
	for (let x in sp_refs_dns(names)) { cur[x.k] = 1; if (!old[x.k]) push(nd, x); }
	for (let x in sp_own(kind)) if (!bi[x.t] && index(names, x.t) < 0) { let k = 'rule|' + x.t; cur[k] = 1; if (!old[k]) { nr[x.t] ??= []; push(nr[x.t], x.ty + ',' + x.v + ',' + x.t); } }
	if (sprintf('%J', sort(keys(old))) != sprintf('%J', sort(keys(cur)))) cmcp_writej(SP_REF, cur);
	if (length(nd)) sp_msg('warn', 'DNS 使用了不存在的策略组「' + nd[0].g + '」', '国外网址将解析失败 更换订阅后这个组已不存在 请在「覆写设置」中将 #' + nd[0].g + ' 改为现有的组或删除\n' + join('\n', map(slice(nd, 0, 5), (x) => x.v)));
	for (let g in nr) sp_msg('warn', '自定义的 ' + length(nr[g]) + ' 条规则指向不存在的策略组「' + g + '」', (kind == 'nikki' ? 'Nikki 将无法启动' : 'OpenClash 会跳过这几条') + '\n请在「覆写设置」中改为现有的组\n' + join('\n', slice(nr[g], 0, 5)));
}
// 内置软件和从官网表里选的软件，网址跟着官网更新（用户 12/23 问「规则集会不会定期自动更新」）：每 7 天从官网拿一次表（只下载），拿不到第二天再试。
// 面板打开分流时也会拿（一天一次），表的版本变了这里跟着换。返回换了没有
function sp_tbl_sync(o) {
	if (!length(filter(keys(o.app), (id) => o.app[id])) || (getenv('CMCP_SP_KIND') && !getenv('CMCP_SP_TBL'))) return false;
	let chg = false, now = time();
	if (now - (+o.avt || 0) > 7 * 86400 || +o.avt > now) {
		let had = stat(SP_TBL), t = sp_tbl(true);
		o.avt = t ? now : now - 6 * 86400; chg = true;
		if (!t || length(o.appd)) {
			let by = {};
			for (let a in (t?.apps ?? [])) by[a[0]] = a;
			for (let id in o.appd) if (by[id]) { o.appd[id].name = by[id][1]; o.appd[id].doms = slice(by[id][5], 0, 600); }
			if (t) o.av = t.v;
		}
		// 平时不占内存：不是面板正在用的就删掉
		if (t && !had) for (let x in ['', '.v', '.used']) unlink(SP_TBL + x);
	} else if (length(o.appd)) {
		let v = trim(readfile(SP_TBL + '.v') ?? '');
		if (length(v) && v != o.av) {
			let t = sp_tbl(false);
			if (t) { for (let a in t.apps) if (o.appd[a[0]]) { o.appd[a[0]].name = a[1]; o.appd[a[0]].doms = slice(a[5], 0, 600); } o.av = t.v; chg = true; }
		}
	}
	return chg;
}
// 看门狗每分钟调一次（没设分流的，装了 OpenClash / Nikki 的半小时一次，只查 DNS 和规则里写的组还在不在）
P.split_check = function() {
	sp_learn_gc();
	let kind = sp_kind(), o = sp_read();
	if (!kind) return { ok: true };
	// 普通卸载清掉了写进插件的规则、分流设置留着（split.purged）：重装后按设置重新写回去，标「还没生效」，等你在分流页点「现在重启」
	if (stat(SP_PURGED)) {
		unlink(SP_PURGED);
		if (sp_clash(kind) || !sp_cap(kind).need) { sp_apply(o, kind); o = sp_read(); }
	}
	if (!sp_clash(kind) && sp_cap(kind).need) return { ok: true }; // PassWall 主节点还不是分流类型：分流没写进去，不用查
	// Nikki：「不走代理」名单跟它的访问控制对不上（还原了备份、原版页面里删了）就补上（48-nikki.uc 的 nk_black_sync，对得上什么也不做）
	if (kind == 'nikki') for (let f in BL_HOOK) try { f(false); } catch (e) {}
	let fixed = kind == 'openclash' && SP_CUSTOM == BL_CUSTOM && bl_keep() ? ['不走代理'] : [], any = length(filter(sp_each(o), (x) => !!x[2])) > 0 || length(o.fam) > 0;
	sp_pend_gc(o, kind);
	if ('moved' in o) { delete o.moved; cmcp_writej(SP_F, o); } // 12/23 以前的「没了」记录：现在记在 orig 里，按每一条分流算
	// 插件在跑时看策略组和节点；没在跑时只能从配置文件里看策略组（节点是订阅里的，读不到就先不动）
	let names = sp_names(), live = names != null, ret = { ok: true }, rs = false;
	if (!live) names = sp_cfg_groups(kind);
	if (names != null && !length(names)) names = null; // 配置文件正在重新生成、读到一半：这一分钟先不查
	if (any) {
		if (names != null) {
			let old = sp_mg_old(o, kind), px = length(filter(sp_each(o), (x) => x[2] == 'PROXY')) > 0, r = sp_gone(o, kind, names, live);
			if (r.chg) cmcp_writej(SP_F, o);
			for (let m in r.msg) sp_msg(...m);
			if (length(r.msg)) rs = true;
			if (length(r.gone)) ret.moved = r.gone;
			// 选「代理」的：以前写的主策略组没了（换订阅后改名了），OpenClash 会悄悄跳过这几条规则，Nikki 会起不来（12/23）
			if (px && sp_clash(kind) && old && index(names, old) < 0) {
				let g = sp_main(sp_groups() ?? sp_cfg_groups(kind));
				if (g) { rs = true; sp_msg('warn', '分流 主策略组「' + old + '」已不存在', '选择「代理」的设备、网站和软件已改走「' + g + '」'); }
			}
		}
		if (sp_px_bad(kind)) rs = true;
		if (sp_tbl_sync(o)) cmcp_writej(SP_F, o);
		// 按现在的设置核对一遍：没变什么都不写。家人的设备变了（新认领、IP 变了）、设备的 IPv6 地址变了、软件的网址更新了：OpenClash 只换规则集内容，马上生效；
		// Nikki 和别的插件要重启才生效，标「还没生效」留给你点。规则没了（换了代理插件、还原了配置、被整份覆盖）也在这里补回来
		let kd = o.kd, a = {};
		try { a = sp_apply(o, kind, true); } catch (e) {}
		o = sp_read();
		// 直接生效了、或者只换了规则集内容：不用重启
		if (rs && live && sp_clash(kind) && a.restart === false && !o.pending) rs = false;
		if (a.chg == 'gone' && !rs) {
			if (kd && kd != kind) sp_msg('info', '分流已写入 ' + (SP_PXN[kind] ?? kind), '代理插件已更换 原来的分流设置继续使用 ' + (a.hot ? '' : '重启 ' + (SP_PXN[kind] ?? kind) + ' 后生效 请在「分流」中点按「现在重启」'));
			else if (a.hot) sp_msg('info', '「分流」的规则被修改 已恢复', (kind == 'openclash' ? 'OpenClash 的自定义规则被整体修改' : (SP_PXN[kind] ?? kind) + ' 的配置被修改') + ' 面板添加的规则丢失 恢复后已生效 无需重启');
			else push(fixed, '分流');
		}
	}
	// 自定义规则被原版后台或别的东西整份改掉了，「不走代理」「分流」那几段补回去；要重启才生效，标「还没生效」并推送（不自动重启）
	if (length(fixed)) {
		o = sp_read();
		// 直接加进正在跑的配置（跑着的里面本来就有的也算），不成才要重启
		let l = kind == 'openclash' && live && !rs ? sp_oc_lay(o, sp_rules(o, sp_mg(o, kind, true))).rules : null, r = l && sp_oc_cmp(l).same ? sp_hot(kind, o, l, null, true) : false;
		if (r) { if (r === true) cmcp_writej(SP_F, o); sp_msg('info', '「' + join('」「', fixed) + '」的规则被修改 已恢复', 'OpenClash 的自定义规则被整体修改 面板添加的规则丢失 恢复后已生效 无需重启'); }
		else sp_pend(o, !any);
		if (!rs && !r) sp_msg('warn', '「' + join('」「', fixed) + '」的规则被修改 已恢复', (kind == 'openclash' ? 'OpenClash 的自定义规则被整体修改' : (SP_PXN[kind] ?? kind) + ' 的配置被修改') + ' 面板添加的规则丢失 重启后生效 请在「分流」中点按「现在重启」');
	}
	if (kind == 'openclash') {
		// 6.0 V9 以前分流那段放在你自己写的规则前面：跟你写的撞了才挪到后面（你写的优先，用户 11/28），标「还没生效」并推送，不自动重启
		o = sp_read();
		if (sp_oc_order_bad() && length(keys(sp_conflicts(o, sp_own(kind))))) {
			let r = sp_apply(o, kind);
			sp_msg('info', '分流 已改为优先使用覆写中的规则', '分流与覆写中的规则冲突时 以覆写为准 ' + (r.restart ? '重启 OpenClash 后生效 请在「分流」中点按「现在重启」' : ''));
		}
	}
	// Nikki：你后来加的规则排到了面板的后面、又跟分流撞了：面板的挪到最后（你写的优先），要重启 Nikki 才生效，标「还没生效」并推送
	if (kind == 'nikki') {
		let seenMine = false, bad = false;
		for (let x in (uci_load('nikki') ?? [])) if (x['.type'] == 'rule') { if (match(x['.name'], /^cmcp_sp_/)) seenMine = true; else if (seenMine) bad = true; }
		o = sp_read();
		if (bad && length(keys(sp_conflicts(o, sp_own(kind))))) {
			let r = sp_apply(o, kind);
			sp_msg('info', '分流 已改为优先使用自定义规则', '分流与 Nikki 中的规则冲突时 以 Nikki 为准 ' + (r.restart ? '重启 Nikki 后生效 请在「分流」中点按「现在重启」' : ''));
		}
	}
	// 去向变了要马上重启插件（跟以前一样）；10 分钟里最多自动重启 3 次，再多就标「还没生效」留给你点，免得一直断网
	if (rs) {
		o = sp_read();
		let now = time(), l = filter(type(o.rsat) == 'array' ? o.rsat : [], (t) => t <= now && now - t < 600);
		if (length(l) < 3) { sp_oc_tidy(kind); o = sp_read(); push(l, now); delete o.pending; delete o.pat; delete o.pw; delete o.hn; delete o.hd; delete o.why; o.rsat = l; cmcp_writej(SP_F, o); oc_mark('分流自动更新'); sp_run(sp_restart_cmd(kind)); }
		else sp_pend(o);
	}
	// 选了代理的里面哪些有大陆网址：没问过的问一次（记 30 天），列表里只给有的标出来
	if (any) try { let b = sp_byp(kind); if (b.on && b.fix != 'ocpass') sp_byp_doms(o, true); } catch (e) {}
	if (live && sp_clash(kind)) sp_refchk(kind, names);
	o = sp_read();
	if (!any) { if (length(o.nd) || length(o.orig) || length(o.sib)) { for (let k in ['nd', 'orig', 'sib', 'fl']) delete o[k]; cmcp_writej(SP_F, o); } return ret; }
	sp_mac_watch(o);
	let want = [];
	for (let x in sp_each(o)) { let t = x[2]; if (t && t != 'DIRECT' && t != 'PROXY' && index(want, t) < 0) push(want, t); }
	if (!length(want)) { if (length(keys(o.nd ?? {}))) { o.nd = {}; cmcp_writej(SP_F, o); } return ret; }
	if (live && sp_clash(kind) && !rs) sp_node_watch(sp_read(), kind, want, names);
	return ret;
};

/* ---- 卸载时清掉分流写进插件的东西（用户 11/29 定：只删面板加的；删完先问一次要不要重启插件，回车默认不重启）----
 * uninstall.sh 用 CMCP_CLI=split_purge 直接运行接口程序（不经过网页服务：网页服务一定会设 REQUEST_METHOD，外面传不进这个变量）。
 * 装着的插件都清（以前换过插件的也会有）：
 *   OpenClash：自定义规则里带 # [cmcp-split] 的行、规则集文件 cmcp_sp_*.yaml、「不绕过」名单里那一段
 *   Nikki：cmcp_sp_* 规则
 *   PassWall / PassWall 2：cmcp_sp_* 分流规则、分流节点里的 cmcp_sp_* 选项、代理列表那一段、面板建的分流节点 cmcp_shunt（是主节点就先换回它的默认节点，也就是换之前你用的）
 *   HomeProxy：cmcp_sp_* 路由规则、cmcp_rn_* 路由节点、访问控制和网址列表里面板加的（split_px.json 记着），面板改过的「局域网代理模式」改回去
 *   SSR Plus+：访问控制和网址列表里面板加的
 * 面板建的节点（cmcp_shunt、cmcp_rn_*）你后来在别处用上了、或者在里面加了自己的规则：留着，说一声。
 * purge（--purge）：连分流给设备加的固定 IP（dhcp host cmcp_split=1）一起删；普通卸载留着（用户 11/29：重装后分流接着用），并留下 split.purged，重装后 split_check 按设置重新写回去。
 * 返回 { done: [清了的插件名], kept: [说明], pin: 删了几个固定 IP, restart: [要重启才生效、现在在跑的插件], rname } */
// 名单文件里面板写的那一段（开头结尾两行注释）：结尾那行找不到就只删两行注释和记着的网址，不往后删
function sp_blk_strip(f, mine) {
	let ls = sp_list_read(f);
	if (!length(ls)) return false;
	let a = -1, b = -1;
	for (let i = 0; i < length(ls); i++) { let t = trim(ls[i]); if (t == SP_BLK0 && a < 0) a = i; else if (t == SP_BLK1 && a >= 0 && b < 0) b = i; }
	let out = a >= 0 && b > a ? [...slice(ls, 0, a), ...slice(ls, b + 1)] : filter(ls, (l) => { let t = trim(l); return t != SP_BLK0 && t != SP_BLK1 && index(mine ?? [], t) < 0; });
	while (length(out) && trim(out[length(out) - 1]) == '') pop(out);
	if (join('\n', out) == join('\n', ls)) return false;
	writefile(f + '.cmcp_tmp', join('\n', out) + (length(out) ? '\n' : ''));
	rename(f + '.cmcp_tmp', f);
	return true;
}
// 别的地方有没有用这个段名（选项的值等于它，或者列表里有它）
// skip(段, 选项名) 返回 true 的不算（比如马上要改掉的主节点那一项）
function sp_refs(secs, name, skip) {
	for (let x in secs) {
		if (x['.name'] == name) continue;
		for (let k in keys(x)) { if (substr(k, 0, 1) == '.' || (skip && skip(x, k))) continue; let v = x[k]; if (v == name || (type(v) == 'array' && index(v, name) >= 0)) return true; }
	}
	return false;
}
function sp_purge(purge) {
	let done = [], kept = [], chg = {}, pin = 0, pxs = sp_pxs(), nm = (k) => SP_PXN[k] ?? k;
	let mark = (k) => { if (!chg[k]) { chg[k] = true; push(done, nm(k)); } };
	// OpenClash
	let s = readfile(SP_CUSTOM);
	if (s != null) { let t = sp_oc_strip(s); if (t != s) { if (!getenv('CMCP_SP_KIND')) oc_backup_file('custom', SP_CUSTOM); writefile(SP_CUSTOM + '.cmcp_tmp', t); rename(SP_CUSTOM + '.cmcp_tmp', SP_CUSTOM); mark('openclash'); } }
	for (let f in split(trim(sh('ls ' + shq(SP_DIR) + ' 2>/dev/null').out ?? ''), '\n')) if (re_all(f, /^cmcp_sp_[dag][0-9]+\.yaml$/)) unlink(SP_DIR + '/' + f);
	for (let f in [SP_OCPASS, replace(SP_OCPASS, 'chnroute_pass', 'chnroute6_pass')]) if (sp_blk_strip(f, pxs.blk?.[f])) mark('openclash');
	// Nikki
	let cmds = [];
	for (let x in (uci_load('nikki') ?? [])) if (x['.type'] == 'rule' && match(x['.name'], /^cmcp_sp_/)) push(cmds, 'delete ' + shq('nikki.' + x['.name']));
	if (length(cmds)) { sp_uci(cmds, 'nikki'); mark('nikki'); }
	// PassWall / PassWall 2
	for (let kind in ['passwall', 'passwall2']) {
		if (!length(uci_load(kind) ?? [])) continue;
		let st = sp_pw(kind), rl = [], c2 = [];
		for (let x in st.secs) if (x['.type'] == 'shunt_rules' && match(x['.name'], /^cmcp_sp_/)) push(rl, 'delete ' + shq(kind + '.' + x['.name']));
		for (let x in st.nodes) for (let k in keys(x)) if (match(k, /^cmcp_sp_/)) push(c2, 'delete ' + shq(kind + '.' + x['.name'] + '.' + k));
		let sn = st.by.cmcp_shunt;
		if (sn) {
			// 你在面板建的分流节点里加了自己的规则（选项名是你的分流规则）：留着
			let mine = {}; for (let x in st.secs) if (x['.type'] == 'shunt_rules' && !match(x['.name'], /^cmcp_sp_/)) mine[x['.name']] = true;
			let own = length(filter(keys(sn), (k) => mine[k]));
			let isMain = st.mid == 'cmcp_shunt', dn = sn.default_node, back = isMain && dn && st.by[dn] && dn != 'cmcp_shunt';
			let other = sp_refs(st.secs, 'cmcp_shunt', (x, k) => x['.type'] == 'global' && k == st.opt); // 老版 PassWall 的 udp_node 也指着它：算在别处用着
			if (own || other || (isMain && !back)) push(kept, nm(kind) + ' 的「分流（路由器面板）」节点' + (own ? '包含自定义规则' : other ? '正在其他位置使用' : '没有可切回的默认节点') + ' 已保留');
			else { if (isMain) push(c2, 'set ' + shq(kind + '.@global[0].' + st.opt + '=' + dn)); push(c2, 'delete ' + shq(kind + '.cmcp_shunt')); }
		}
		if (length(rl)) push(rl, 'set ' + shq(kind + '.@global[0].flush_set=1'));
		if (length(rl) || length(c2)) { sp_uci([...rl, ...c2], kind); mark(kind); }
		if (kind == 'passwall' && sp_blk_strip(sp_pw_rules() + '/proxy_host', pxs.blk?.pw_proxy_host)) mark(kind);
	}
	// HomeProxy、SSR Plus+：面板加进列表的（split_px.json 记着）
	let lists = (kind, cfg, sec, cur, names) => {
		let pk = pxs[kind] ?? {}, c = [];
		for (let l in names) {
			let m = pk[l] ?? [], v = as_list(cur[l]), out = filter(v, (x) => index(m, x) < 0);
			if (length(out) != length(v)) { push(c, 'delete ' + shq(cfg + '.' + sec + '.' + l)); for (let x in out) push(c, 'add_list ' + shq(cfg + '.' + sec + '.' + l + '=' + x)); }
		}
		return c;
	};
	let files = (kind, fl) => { let pk = pxs[kind] ?? {}, any = false; for (let f in fl) { let m = pk[f[0]] ?? []; if (!length(m)) continue; let ls = sp_list_read(f[1]), out = filter(ls, (l) => index(m, trim(l)) < 0); if (length(out) != length(ls)) { writefile(f[1] + '.cmcp_tmp', join('\n', out) + (length(out) ? '\n' : '')); rename(f[1] + '.cmcp_tmp', f[1]); any = true; } } return any; };
	if (length(uci_load('homeproxy') ?? [])) {
		let h = sp_hp(), c = [];
		for (let r in h.rules) if (match(r['.name'], /^cmcp_sp_/)) push(c, 'delete ' + shq('homeproxy.' + r['.name']));
		for (let r in h.rns) if (match(r['.name'], /^cmcp_rn_/)) {
			if (sp_refs(h.secs, r['.name'], (x, k) => x['.type'] == 'routing_rule' && match(x['.name'], /^cmcp_sp_/))) push(kept, 'HomeProxy 的路由节点「' + sp_lab(r, 'label') + '」正在其他位置使用 已保留');
			else push(c, 'delete ' + shq('homeproxy.' + r['.name']));
		}
		if (h.by.control) {
			for (let x in lists('homeproxy', 'homeproxy', 'control', h.ctl, ['lan_direct_mac_addrs', 'lan_global_proxy_mac_addrs', 'lan_proxy_mac_addrs'])) push(c, x);
			let m0 = pxs.homeproxy?.mode0, left = filter(as_list(h.ctl.lan_direct_mac_addrs), (x) => index(pxs.homeproxy?.lan_direct_mac_addrs ?? [], x) < 0);
			if (m0 && h.ctl.lan_proxy_mode == 'except_listed' && !length(left)) push(c, 'set ' + shq('homeproxy.control.lan_proxy_mode=' + m0));
		}
		if (length(c)) { sp_uci(c, 'homeproxy'); mark('homeproxy'); }
		if (files('homeproxy', [['dl', SP_R + '/etc/homeproxy/resources/direct_list.txt'], ['pl', SP_R + '/etc/homeproxy/resources/proxy_list.txt']])) mark('homeproxy');
	}
	if (length(uci_load('shadowsocksr') ?? [])) {
		let x = sp_ssr(), c = x.ac ? lists('shadowsocksr', 'shadowsocksr', x.ac['.name'], x.ac, ['lan_bp_ips', 'lan_fp_ips']) : [];
		if (length(c)) { sp_uci(c, 'shadowsocksr'); mark('shadowsocksr'); }
		if (files('shadowsocksr', [['wl', SP_R + '/etc/ssrplus/white.list'], ['bl', SP_R + '/etc/ssrplus/black.list']])) mark('shadowsocksr');
	}
	// 固定 IP：只有彻底删除时才删（普通卸载留着，重装后分流还对得上设备）
	if (purge) {
		let c = [];
		for (let x in (uci_load('dhcp') ?? [])) if (x['.type'] == 'host' && x.cmcp_split == '1') push(c, 'delete ' + shq('dhcp.' + x['.name']));
		if (length(c)) { sp_uci(c, 'dhcp'); sp_run('/etc/init.d/dnsmasq reload'); pin = length(c); }
	}
	// 记的东西清掉：面板加过什么、改之前的备份（不然以后重启插件起不来时会把面板的规则放回去）
	unlink(SP_PXS); sh('rm -rf ' + shq(SP_BAK));
	let o = sp_read(); delete o.pending; delete o.nd;
	if (!purge && (length(sp_each(o)) || length(o.fam))) { cmcp_writej(SP_F, o); writefile(SP_PURGED, '' + time()); }
	// 要重启才生效的：改过、现在在跑的
	let rs = [], run = getenv('CMCP_SP_RUNNING');
	for (let k in keys(chg)) if (k != 'dhcp' && (run != null ? index(split(run, ' '), k) >= 0 : sh(sprintf('%s/cmcp-proxy running %s', SBIN, shq(k))).code == 0)) push(rs, k);
	return { done, kept, pin, restart: rs, rname: join('、', map(rs, nm)) };
}
// 远程开关（remote.json 的 off：页面名列表）：出了问题的功能先关掉，等热补丁修好再开。大家都能读（view 组）
P.remote_flags = function() {
	let off = cmcp_readj(ETC + '/remote.json', null)?.off;
	return { off: type(off) == 'array' ? filter(map(slice(off, 0, 50), (x) => '' + x), (x) => sp_w(x, /^[a-z0-9_]+$/, 20)) : [] };
};
