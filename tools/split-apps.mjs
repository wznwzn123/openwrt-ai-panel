// 分流内置的 20 个软件的网址（12/23 用户定「20 个一起补」：以前是手写的短名单，漏了 claude.com、fbsbx.com、outlook.com 这些）。
// 改这里，再运行 node tools/split-apps.mjs：写进 src/etc/remote.json 的 split_apps 和 src/mcp/42-split.uc 的 SP_APPS0（两份必须一样，tests 里核对）。
// all：官网软件表（cloud/apps-data.js）里这个编号的全部要；pick：只要表里的这几个（表里几百个国家后缀、仿冒域名，写进规则没用）；add：表里没有、以前就有的。
// 也写 cloud/split-data.js：官网 /api/apps 带上这份，路由器每 7 天拿一次（12/23 用户问「规则集会不会定期自动更新」）。sv 是名单的版本号，内容变了自动往上加，路由器用大的那份。
// 表里没有的 pick 会报错，免得写错字。cn：国内软件（开着「绕过中国大陆」选代理时，只有这些要写进「不绕过」名单）
import fs from 'fs';
import { APPS } from '../cloud/apps-data.js';
const by = Object.fromEntries(APPS.map((a) => [a[0], a[5]])), all = new Set(APPS.flatMap((a) => a[5]));
const w = (s) => s.trim().split(/\s+/).filter(Boolean);
const SRC = [
	['chatgpt', 'ChatGPT', { all: 1 }],
	['claude', 'Claude', { all: 1 }],
	['gemini', 'Gemini', { all: 1 }],
	['youtube', 'YouTube', { pick: 'youtube.com youtu.be yt.be googlevideo.com ytimg.com ggpht.com youtube-nocookie.com youtubei.googleapis.com youtube.googleapis.com youtubeembeddedplayer.googleapis.com yt3.googleusercontent.com youtube-ui.l.google.com wide-youtube.l.google.com youtubekids.com youtubegaming.com youtubeeducation.com withyoutube.com' }],
	['netflix', 'Netflix', { pick: 'netflix.com netflix.net nflxvideo.net nflximg.net nflximg.com nflxext.com nflxso.net nflxsearch.net netflix.ca netflix.com.edgesuite.net fast.com' }],
	['disney', 'Disney+', { pick: 'disneyplus.com disney-plus.net dssott.com bamgrid.com starott.com disneystreaming.com streamingdisney.net disney.com disneynow.com disneyaccount.com disneyplus.bn5x.net' }],
	['spotify', 'Spotify', { all: 1 }],
	['telegram', 'Telegram', { all: 1 }],
	['x', 'X（Twitter）', { all: 1 }],
	['meta', 'Facebook / Instagram / WhatsApp', { pick: 'facebook.com facebook.net fbcdn.net fb.com fb.me fb.gg fb.watch fbsbx.com messenger.com m.me instagram.com cdninstagram.com ig.me threads.net threads.com whatsapp.com whatsapp.net wa.me', add: 'meta.com' }],
	['tiktok', 'TikTok', { all: 1, add: 'byteoversea.com ibytedtos.com' }],
	['github', 'GitHub', { all: 1 }],
	['google', 'Google', { pick: 'google.com googleapis.com gstatic.com googleusercontent.com google.com.hk google.com.tw google.co.jp google.com.sg g.co goo.gl gvt1.com gvt2.com gvt3.com 1e100.net withgoogle.com google.dev android.com chrome.com chromium.org blogger.com blogspot.com appspot.com firebaseio.com googletagmanager.com google-analytics.com recaptcha.net xn--ngstr-lra8j.com', add: 'ggpht.com' }],
	['steam', 'Steam', { pick: 'steampowered.com steamcommunity.com steamstatic.com steamcontent.com steamserver.net steamusercontent.com steam-chat.com steam-api.com steamgames.com steamdeck.com s.team steam.tv valvesoftware.com steamcdn-a.akamaihd.net steamcommunity-a.akamaihd.net steamstore-a.akamaihd.net steamuserimages-a.akamaihd.net steamusercontent-a.akamaihd.net steamvideo-a.akamaihd.net steampipe.akamaized.net steambroadcast.akamaized.net' }],
	['apple', 'Apple', { pick: 'apple.com icloud.com icloud-content.com mzstatic.com cdn-apple.com me.com mac.com itunes.com aaplimg.com appleid.com apple.news apple-mapkit.com apple-dns.net apple.co', add: 'apple-cloudkit.com' }],
	['microsoft', 'Microsoft', { pick: 'microsoft.com live.com live.net office.com office.net office365.com outlook.com microsoftonline.com msftconnecttest.com msftncsi.com windowsupdate.com windows.com windows.net bing.com bing.net msn.com sharepoint.com onedrive.com 1drv.com 1drv.ms skype.com msauth.net msftauth.net msedge.net s-microsoft.com s-msft.com visualstudio.com copilot.com aka.ms' }],
	['bilibili', '哔哩哔哩', { cn: 1, pick: 'bilibili.com bilivideo.com bilivideo.cn hdslb.com biliapi.net biliapi.com biliimg.com b23.tv bilibili.cn bilibili.tv biliintl.com biligame.com bilicdn1.com bilicdn2.com bilicdn3.com bilicdn4.com bilicdn5.com acgvideo.com upos-hz-mirrorakam.akamaized.net' }],
	['douyin', '抖音', { cn: 1, pick: 'douyin.com douyinvod.com douyincdn.com douyinpic.com douyinstatic.com douyinliving.com douyinec.com douyinpay.com iesdouyin.com idouyinvod.com idouyinpic.com idouyinstatic.com idouyinliving.com amemv.com amemv.net amemv.cn', add: 'snssdk.com' }],
	['wechat', '微信', { cn: 1, pick: 'weixin.qq.com wechat.com wx.qq.com servicewechat.com weixinbridge.com wechatpay.com', add: 'qpic.cn qlogo.cn' }],
	['taobao', '淘宝 / 支付宝', { cn: 1, pick: 'taobao.com tmall.com tmall.hk tb.cn tbcdn.cn taobaocdn.com alicdn.com alipay.com alipayobjects.com' }],
];
const bad = [];
export const LIST = SRC.map(([id, name, o]) => {
	const pick = w(o.pick || ''); for (const d of pick) if (!all.has(d)) bad.push(id + ' ' + d);
	const s = new Set([...pick, ...(o.all ? by[id] || (bad.push(id + ' 表里没有'), []) : []), ...w(o.add || '')]);
	const l = [...s];
	return [id, name, l.filter((d) => !l.some((x) => x !== d && d.endsWith('.' + x))), o.cn ? 1 : 0]; // 已经被上级网址包住的不重复写
});
if (process.argv[1] && process.argv[1].endsWith('split-apps.mjs')) {
	if (bad.length) { console.error('官网软件表里没有：\n' + bad.join('\n')); if (!process.argv.includes('--force')) process.exit(1); }
	// 版本号：内容没变就不动，变了用「今天日期 + 01」，同一天再变就加 1
	const F = 'cloud/split-data.js', out = LIST.map((a) => (a[3] ? a : a.slice(0, 3))), old = fs.existsSync(F) ? fs.readFileSync(F, 'utf8') : '';
	const ov = +(/SPLIT_V = (\d+)/.exec(old) || [])[1] || 0, same = old.includes('SPLIT_APPS = ' + JSON.stringify(out) + ';');
	const sv = same ? ov : Math.max(ov + 1, +new Date().toISOString().slice(0, 10).replace(/-/g, '') * 100 + 1);
	fs.writeFileSync(F, '// 生成的文件，不要手改：node tools/split-apps.mjs\n// 分流内置软件的网址，官网 /api/apps 的 b；每一项 [编号, 名字, [网址], 1 = 国内软件]\nexport const SPLIT_V = ' + sv + ';\nexport const SPLIT_APPS = ' + JSON.stringify(out) + ';\n');
	const R = 'src/etc/remote.json', j = JSON.parse(fs.readFileSync(R, 'utf8'));
	j.split_v = sv;
	j.split_apps = out;
	fs.writeFileSync(R, JSON.stringify(j, null, 1) + '\n');
	const U = 'src/mcp/42-split.uc', s = fs.readFileSync(U, 'utf8'), q = (x) => "'" + x + "'";
	const t = 'const SP_APPS_V = ' + sv + ';\nconst SP_APPS0 = [\n' + LIST.map((a) => `\t[${q(a[0])}, ${q(a[1])}, [${a[2].map(q).join(', ')}]${a[3] ? ', 1' : ''}]`).join(',\n') + '];';
	fs.writeFileSync(U, s.replace(/(const SP_APPS_V = \d+;\n)?const SP_APPS0 = \[\n(\t\[.*\],\n)*\t\[.*\]\];/, () => t));
	console.log(LIST.map((a) => a[1] + ' ' + a[2].length).join('  '));
}
