/* ---------- かぐや 听懂话（用户 12/23 23:36「请用你最大的努力去教他，这样就省得让用户自己去教。我们上线他就能直接用」） ----------
   一句话在手机上认，不经过路由器和官网，不用 AI。这里只管「听懂」：给一句话和现在的情况，说出要做什么；真正去做在 42-kaguya.js。
   kgParse(话, ctx) → { st, acts: [{ i, dev, t, node, … }], alts: [i, …] }
     st：do 听懂了 · pick 好几个对得上，让他点 · ask 缺东西（哪台、哪个节点） · guess 拿不准，alts 是最像的几个 · ai 要动脑子的，交给 AI · none 完全不懂
   ctx：{ devs: [{ mac, name, kind }], me, nodes: [名字], last: 上一件事, pend: 正在问的事, taught: [{ say: [], acts: [] }], now: 毫秒 }
   规矩：拿不准就不做；「怎么重启」「重启过吗」「别重启」都不是叫她重启；会断网的听懂了也照样要点确认。
   表都是普通文字，加说法改 KG_I 的 x（例句）和 kgRule；正则不要用 (?<= )，老手机浏览器整段脚本会跑不起来。测试 tests/panel/kgnlu.js */
// k：r 看 · t 测 · d 日常（能撤回） · c 要点确认 · p 打开那一页 · m 聊天本身。n 名字，p 哪一页，x 例句（听不懂时按例句找最像的，「能说什么」也用它）
const KG_I = {
	who: { k: 'r', n: '谁在用流量', p: 'conn', x: ['谁在用流量', '谁占网速', '哪台设备在下载', '现在谁用得最多'] },
	devs: { k: 'r', n: '在线设备', p: 'dev', x: ['有几台设备在线', '谁在家', '连了哪些设备', '在线设备'] },
	newdev: { k: 'r', n: '有没有陌生设备', p: 'dev', x: ['有没有人蹭网', '有没有陌生设备', '最近有新设备吗'] },
	devinfo: { k: 'r', n: '查看某台设备', p: 'dev', x: ['平板在线吗', '电视的 IP 是多少', '平板今天用了多少流量'] },
	devuse: { k: 'r', n: '某台设备的使用情况', p: 'usage', x: ['平板在看什么', '孩子今天玩了什么', '平板用了多久'] },
	traf: { k: 'r', n: '今天用了多少流量', p: 'traf', x: ['今天用了多少流量', '这个月流量', '昨天谁用得最多'] },
	stat: { k: 'r', n: '网络正常吗', p: 'home', x: ['网络正常吗', '现在什么情况', '路由器怎么样'] },
	node: { k: 'r', n: '当前节点', p: 'proxy', x: ['现在用的哪个节点', '当前节点'] },
	nodes: { k: 'r', n: '有哪些节点', p: 'proxy', x: ['有哪些节点', '节点列表'] },
	pxstat: { k: 'r', n: '代理开着吗', p: 'home', x: ['代理开着吗', 'OpenClash 在运行吗', '现在是什么模式'] },
	guestpw: { k: 'r', n: '访客密码', p: 'wifi', x: ['访客密码是多少', '访客 Wi-Fi 二维码', '客人怎么连网'] },
	wifipw: { k: 'p', n: 'Wi-Fi 密码', p: 'wifi', x: ['Wi-Fi 密码是多少', 'Wi-Fi 叫什么'] },
	// 7.1.1 第 34 项：在对话里弹表单（42-kyform.js）；上网计划、定时用原来的 plan、sched
	wifiset: { k: 'p', n: '修改 Wi-Fi', p: 'wifi', x: ['改 Wi-Fi 密码', '改 Wi-Fi 名字'] },
	guestset: { k: 'p', n: '访客 Wi-Fi 密码', p: 'wifi', x: ['改访客密码', '访客密码改成固定的'] },
	split: { k: 'p', n: '设置分流', p: 'split', x: ['让 Netflix 走香港', '这个网站走直连'] },
	paused: { k: 'r', n: '哪些设备被暂停', p: 'dev', x: ['哪些设备被暂停了', '平板暂停了吗'] },
	outage: { k: 'r', n: '最近断网记录', p: 'wd', x: ['最近断过网吗', '昨晚断线了吗', '断线记录'] },
	hw: { k: 'r', n: '温度、内存、负载', p: 'home', x: ['路由器温度', '内存还剩多少', 'CPU 高不高', '空间还剩多少'] },
	uptime: { k: 'r', n: '开机多久了', p: 'home', x: ['路由器开机多久了', '上次什么时候重启的'] },
	info: { k: 'r', n: '路由器型号和版本', p: 'me', x: ['路由器什么型号', '面板是什么版本'] },
	myip: { k: 'r', n: '出口 IP', p: 'home', x: ['我的 IP 是多少', '出口 IP 在哪', '公网 IP'] },
	subinfo: { k: 'r', n: '订阅剩余流量', p: 'subs', x: ['订阅还剩多少流量', '订阅什么时候到期'] },
	todo: { k: 'r', n: '待处理事项', p: 'home', x: ['有什么要处理的吗', '有没有新通知'] },
	speed: { k: 't', n: '测试网速', p: 'speed', x: ['测一下网速', '测速', '网速多少'] },
	delay: { k: 't', n: '测试节点延迟', p: 'proxy', x: ['测一下节点', '节点延迟多少', '哪个节点最快'] },
	site: { k: 't', n: '网站能否打开', p: 'home', x: ['Google 能打开吗', '测一下 YouTube', 'ChatGPT 能用吗'] },
	weather: { k: 't', n: '天气', p: 'aic', x: ['今天天气怎么样', '明天会下雨吗'] },
	news: { k: 't', n: '新闻', p: 'aic', x: ['今天有什么新闻', '国际新闻', '科技新闻'] },
	wiki: { k: 't', n: '搜索百科', p: 'aic', x: ['百科一下光猫', '什么是 IPv6'] },
	qr: { k: 't', n: '识别二维码', p: 'aic', x: ['认一下二维码', '扫一扫'] },
	slow: { k: 't', n: '网速为什么慢', p: 'ndiag', x: ['网好卡', '网速慢怎么回事', '电视看视频老卡', '打游戏延迟高'] },
	down: { k: 't', n: '为什么无法上网', p: 'ndiag', x: ['上不了网', '网断了', '平板连不上网'] },
	nosite: { k: 't', n: '网站为什么无法打开', p: 'ndiag', x: ['Google 打不开', 'YouTube 看不了'] },
	pause: { k: 'd', n: '暂停上网', p: 'dev', need: 'dev', x: ['暂停平板上网', '平板停半小时', '不让平板上网', '把电视断网'] },
	resume: { k: 'd', n: '恢复上网', p: 'dev', need: 'dev', x: ['恢复平板上网', '让平板上网', '平板不用停了'] },
	limit: { k: 'd', n: '限速', p: 'dev', need: 'dev', x: ['平板限速 10M', '给电视限速'] },
	unlimit: { k: 'd', n: '取消限速', p: 'dev', need: 'dev', x: ['取消平板限速', '平板不限速了'] },
	bypass: { k: 'd', n: '不走代理', p: 'black', need: 'dev', x: ['电视不走代理', '让电脑直连'] },
	unbypass: { k: 'd', n: '恢复走代理', p: 'black', need: 'dev', x: ['电视恢复走代理', '让电视走代理'] },
	rename: { k: 'd', n: '重命名设备', p: 'dev', need: 'dev', x: ['把这台改名叫客厅电视'] },
	best: { k: 'd', n: '切换到最快的节点', p: 'proxy', x: ['换最快的节点', '换个快一点的节点', '换个节点'] },
	tonode: { k: 'd', n: '切换到指定节点', p: 'proxy', need: 'node', x: ['换到香港节点', '用日本的节点', '切到台湾'] },
	mode: { k: 'd', n: '切换代理模式', p: 'home', need: 'mode', x: ['换成规则模式', '切到全局', '改成直连模式'] },
	conns: { k: 'd', n: '断开所有连接', p: 'conn', x: ['断开所有连接', '清一下连接'] },
	dns: { k: 'd', n: '清空 DNS 缓存', p: 'home', x: ['清 DNS 缓存', '刷新 DNS'] },
	sub: { k: 'd', n: '更新订阅', p: 'subs', x: ['更新订阅', '刷新一下节点列表'] },
	subadd: { k: 'p', n: '添加订阅', p: 'subs', x: ['添加订阅', '导入订阅链接'] }, // 6.7 第 33 项，在对话里弹表单（42-kysub.js）
	subed: { k: 'p', n: '更换订阅地址', p: 'subs', x: ['更换订阅地址', '订阅链接换一下'] },
	guest: { k: 'd', n: '开启访客 Wi-Fi', p: 'wifi', x: ['打开访客 Wi-Fi', '来客人了', '朋友来家里要连网'] },
	unguest: { k: 'd', n: '关闭访客 Wi-Fi', p: 'wifi', x: ['关掉访客 Wi-Fi', '客人走了'] },
	ledoff: { k: 'd', n: '关闭指示灯', p: 'svcsw', x: ['关掉指示灯', '灯太亮了', '关灯'] },
	ledon: { k: 'd', n: '开启指示灯', p: 'svcsw', x: ['打开指示灯', '开灯'] },
	reboot: { k: 'c', n: '重启路由器', p: 'more', x: ['重启路由器', '重启一下'] },
	pxre: { k: 'c', n: '重启代理插件', p: 'home', x: ['重启 OpenClash', '重启代理'] },
	pxoff: { k: 'c', n: '停止代理', p: 'home', x: ['关掉代理', '停止 OpenClash'] },
	pxon: { k: 'd', n: '启动代理', p: 'home', x: ['打开代理', '启动 OpenClash'] },
	lay: { k: 'd', n: '调整面板布局', p: 'main', x: ['在线设备放最上面', '分流置顶', '恢复默认布局'] },
	look: { k: 'd', n: '切换深色和浅色', p: 'more', x: ['换成深色', '换成浅色'] },
	app: { k: 'p', n: '禁用某个 App', p: 'oaf', x: ['不让平板玩游戏', '禁用抖音', '屏蔽王者荣耀'] },
	plan: { k: 'p', n: '孩子上网计划', p: 'dev', x: ['平板每天晚上 10 点断网', '设置上网时间'] },
	sched: { k: 'p', n: '定时重启、定时关 Wi-Fi', p: 'auto', x: ['每天凌晨重启路由器', '晚上自动关 Wi-Fi'] },
	upd: { k: 'p', n: '检查更新', p: 'more', x: ['检查更新', '更新面板'] },
	off: { k: 'p', n: '关机', p: 'more', x: ['关掉路由器', '路由器关机'] },
	go: { k: 'p', n: '打开某个页面', x: ['打开设备页面', '去软件中心'] },
	later: { k: 'm', n: '稍后执行' },
	undo: { k: 'm', n: '撤回', x: ['撤回', '撤回刚才暂停平板', '改回来'] },
	stop: { k: 'm', n: '取消', x: ['取消', '算了', '不用了'] },
	redo: { k: 'm', n: '再次执行', x: ['再来一次', '再测一次'] },
	fix: { k: 'm', n: '修改上一项', x: ['不对 是电视', '改成一小时', '再加半小时'] },
	yes: { k: 'm', n: '确定' }, no: { k: 'm', n: '不要' }, pickn: { k: 'm', n: '选第几个' },
	teach: { k: 'm', n: '添加自定义的句子', x: ['以后我说睡觉了就关灯', '教你一句'] }, forget: { k: 'm', n: '删除自定义的句子', x: ['忘掉睡觉了这句'] }, save: { k: 'm', n: '保存刚才的操作', x: ['把刚才做的存成我要睡了'] },
	help: { k: 'm', n: '可以说什么', x: ['你能做什么', '怎么用'] }, web: { k: 'm', n: '联网搜索', x: ['搜一下路由器怎么选', '百度一下'] }, chat: { k: 'm', n: '闲聊' }, care: { k: 'm', n: '难过的话' }, hi: { k: 'm', n: '打招呼' }, thx: { k: 'm', n: '谢谢' }, bye: { k: 'm', n: '再见' }, bot: { k: 'm', n: '你是谁' }, bad: { k: 'm', n: '说她笨' }, clock: { k: 'm', n: '几点了' }, cant: { k: 'm', n: '路由器做不到的' }, keep: { k: 'm', n: '不动' },
};
const KG_PG = [['proc', /进程/], ['set', /插件设置/], ['store', /软件中心|装(?:个|一个)?插件|安装插件/], ['apps', /应用管理|插件管理|卸载/], ['split', /分流/], ['subs', /订阅/], ['rules', /规则(?!模式)/], ['black', /不走代理/], ['cfg', /配置文件/], ['ow', /覆写/], ['log', /(?:openclash|代理|插件).*日志/], ['slog', /系统日志|日志/], ['proxy', /节点/], ['usage', /上网统计|上网记录|浏览记录/], ['traf', /流量统计|流量/], ['speed', /测速/], ['wd', /断线记录|掉线记录|通知/], ['auto', /特色功能|自动任务|定时任务/], ['proc', /进程/], ['mon', /实时监控|监控(?=页|面板|$)/], ['conn', /连接/], ['pf', /端口(?:转发|映射)|映射/], ['wan', /上网设置|宽带|拨号|pppoe|dns设置/], ['wisp', /中继|桥接/], ['lanset', /局域网|路由器地址|网关|网段/], ['ndiag', /网络诊断|诊断/], ['oaf', /应用过滤|家长控制/], ['wifi', /wifi/], ['fwup', /固件|刷机|恢复出厂|出厂设置/], ['svcsw', /常用服务|文件共享|samba|ftp|ssh/], ['aic', /ai/], ['me', /我的主页|主页|账号|家人/], ['more', /系统操作|备份|还原/], ['term', /终端|命令行/], ['files', /文件管理/], ['home', /概览|首页/], ['dev', /设备/]];
const KG_TYPE = [['tablet', /平板|ipad|学习机/], ['phone', /手机|iphone|安卓机/], ['stb', /机顶盒|电视盒子?/], ['proj', /投影[仪机]?/], ['tv', /电视/], ['laptop', /笔记本|macbook/], ['desk', /台式机/], ['pc', /电脑|主机|pc/], ['console', /游戏机|switch|ps[45]|xbox|任天堂/], ['camera', /摄像头|监控|猫眼|门铃/], ['speaker', /音箱|小爱同学|小爱|小度|天猫精灵|homepod/], ['printer', /打印机/], ['watch', /手表|手环/], ['iot', /空调|灯泡|台灯|插座|扫地机(?:器人)?|冰箱|洗衣机|热水器|净化器|窗帘/]];
const KG_BR = [['a', /苹果/, /iphone|ipad|mac|apple/], ['r', /红米/, /redmi/], ['x', /小米/, /xiaomi|^mi[-\d]|redmi/], ['h', /华为/, /huawei|matepad|matebook/], ['o', /荣耀/, /honor/], ['s', /三星/, /samsung|galaxy/], ['1', /一加/, /oneplus/], ['l', /联想/, /lenovo|thinkpad/], ['d', /戴尔/, /dell/], ['p', /惠普/, /hp/], ['e', /真我/, /realme/], ['n', /任天堂/, /switch|nintendo/], ['y', /索尼/, /ps[45]|sony|playstation/], ['i', /小爱(?:同学)?/, /xiaoai|小爱/]];
const KG_KIDG = /孩子|小孩|宝宝|小朋友|[小大二]宝/, KG_KID = /孩子|小孩|儿子|女儿|宝宝|小朋友|弟弟|妹妹|小宝|大宝|二宝/, KG_KIN = /孩子|小孩|儿子|女儿|宝宝|小朋友|弟弟|妹妹|哥哥|姐姐|老婆|老公|媳妇|爸爸?|妈妈?|爷爷|奶奶|外公|外婆|姥姥|姥爷|室友/;
const KG_SITE = [['google', 'Google', /google/], ['youtube', 'YouTube', /youtube/], ['netflix', 'Netflix', /netflix/], ['chatgpt', 'ChatGPT', /chatgpt/], ['claude', 'Claude', /claude|克劳德/], ['gemini', 'Gemini', /gemini/], ['github', 'GitHub', /github/], ['telegram', 'Telegram', /telegram/], ['twitter', 'X', /twitter/], ['instagram', 'Instagram', /instagram/], ['facebook', 'Facebook', /facebook/], ['tiktok', 'TikTok', /tiktok/], ['disney', 'Disney+', /disney|迪士尼/], ['spotify', 'Spotify', /spotify/], ['steam', 'Steam', /steam/], ['baidu', '百度', /百度/], ['taobao', '淘宝', /淘宝/], ['bili', '哔哩哔哩', /哔哩/], ['wechat', '微信', /微信/]];
const KG_APP = /抖音|快手|王者荣耀|王者|和平精英|吃鸡|原神|蛋仔派对?|我的世界|迷你世界|短视频|小红书|微博|游戏(?!机)|手游|qq|微信|淘宝|拼多多|哔哩|tiktok|youtube|roblox|爱奇艺|腾讯视频|优酷|看视频|看动画片?|刷视频/;
const KG_REG = [['香港', /香港|hk|hongkong|港(?=节点|区|线|的|$)/], ['台湾', /台湾|tw|taiwan|台(?=节点|区|线|$)/], ['日本', /日本|jp|japan|东京|大阪/], ['新加坡', /新加坡|sg|singapore|狮城/], ['美国', /美国|us|america|洛杉矶|圣何塞|西雅图|纽约/], ['韩国', /韩国|kr|korea|首尔/], ['英国', /英国|uk|伦敦/], ['德国', /德国|de(?![a-z])|法兰克福/], ['法国', /法国|巴黎/], ['加拿大', /加拿大/], ['澳大利亚', /澳大利亚|澳洲|悉尼/], ['马来西亚', /马来西亚|大马/], ['泰国', /泰国/], ['越南', /越南/], ['印度', /印度(?!尼)/], ['土耳其', /土耳其/], ['俄罗斯', /俄罗斯/], ['荷兰', /荷兰/], ['菲律宾', /菲律宾/], ['印尼', /印尼|印度尼西亚/]];
const KG_HOMO = 'ban斑班搬扳般颁板版扮拌伴瓣半办绊邦帮梆榜膀绑棒磅蚌镑傍谤 bei杯碑悲卑北辈背贝钡倍狈备惫焙被 ben奔苯本笨崩绷甭泵蹦迸 bi逼鼻比鄙笔彼碧蓖蔽毕毙毖币庇痹闭敝弊必壁臂避陛 ce厕策侧册测车扯撤掣彻澈 ci吃痴持池迟弛驰耻齿侈尺赤翅斥炽疵茨磁雌辞慈瓷词此刺赐次伺 cun春椿醇唇淳纯蠢村存寸 da搭达答瘩打大 dai呆歹傣戴带殆代贷袋待逮怠 dao刀捣蹈倒岛祷导到稻悼道盗 den蹬灯登等瞪凳邓 dian颠掂滇碘点典靛垫电佃甸店惦奠淀殿 din丁盯叮钉顶鼎锭定订 dou兜抖斗陡豆逗痘都 du督毒犊独读堵睹赌杜镀肚度渡妒 duan端短锻段断缎 fan藩帆番翻樊矾钒繁凡烦反返范贩犯饭泛坊芳方肪房防妨仿访纺放 fen芬酚吩氛分纷坟焚汾粉奋份忿愤粪丰封枫蜂峰锋风疯烽逢冯缝讽奉凤 fu佛夫敷肤孵扶拂辐幅氟符伏俘服浮涪福袱弗甫抚辅俯釜斧腑府腐赴副覆赋复傅付阜父腹负富讣附妇缚咐 gan干甘杆柑竿肝赶感秆敢赣冈刚钢缸肛纲岗港杠 ge哥歌搁戈鸽胳疙割革葛格阁隔铬个各咯 gen根跟耕更庚羹埂耿梗 gu辜菇咕箍估沽孤姑鼓古蛊骨谷股故顾固雇 guan棺关官冠观管馆罐惯灌贯光广逛 gui瑰规圭硅归龟闺轨鬼诡癸桂柜跪贵刽傀 guo锅郭国果裹过 hai骸孩海氦亥害骇还 han酣憨邯韩含涵寒函喊罕翰撼捍旱憾悍焊汗汉夯杭航 hao壕嚎豪毫郝好耗号浩貉 huan欢环桓缓换患唤痪豢焕涣宦幻荒慌黄磺蝗簧皇凰惶煌晃幌恍谎 hui灰挥辉徽恢蛔回毁悔慧卉惠晦贿秽会烩汇讳诲绘 huo豁活伙火获或惑霍货祸 ji击圾基机畸稽积箕肌饥迹激讥鸡姬绩缉吉极棘辑籍集及急疾汲即嫉级挤几脊己蓟技冀季伎祭剂悸济寄寂计记既忌际妓继纪藉 jia嘉枷夹佳家加荚颊贾甲钾假稼价架驾嫁茄 jie揭接皆秸街阶截劫节杰捷睫竭洁结解姐戒芥界借介疥诫届 ju桔鞠拘狙疽居驹菊局咀矩举沮聚拒据巨具距踞锯俱句惧炬剧 kai开揩楷凯慨 ke坷苛柯棵磕颗科壳咳可渴克刻客课 kuai块筷侩快 li厘梨犁黎篱狸离漓理李里鲤礼莉荔吏栗丽厉励砾历利傈例俐痢立粒沥隶力璃哩 lian联莲连镰廉怜涟帘敛脸链恋炼练粮凉梁粱良两辆量晾亮谅 liu溜琉榴硫馏留刘瘤流柳六 lu芦卢颅庐炉掳卤虏鲁麓碌露路赂鹿潞禄录陆戮 luo萝螺罗逻锣箩骡裸落洛骆络 ma妈麻玛码蚂马骂嘛吗 mei玫枚梅酶霉煤没眉媒镁每美昧寐妹媚 mi眯醚靡糜迷谜弥米秘觅泌蜜密幂 mo摸摹蘑模膜磨摩魔抹末莫墨默沫漠寞陌 nao挠脑恼闹淖 nei馁内 pin拼频贫品聘乒坪苹萍平凭瓶评屏 po泊坡泼颇婆破魄迫粕 qi期欺栖戚妻七凄漆柒沏其棋奇歧畦崎脐齐旗祈祁骑起岂乞企启契砌器气迄弃汽泣讫 qian牵扦钎铅千迁签仟谦乾黔钱钳前潜遣浅谴堑嵌欠歉枪呛腔羌墙蔷强抢 qie切且怯窃 qu趋区蛆曲躯屈驱渠取娶龋趣去 quan圈颧权醛泉全痊拳犬券劝 ren壬仁人忍韧任认刃妊纫扔仍 ri日 san三叁伞散桑嗓丧珊苫杉山删煽衫闪陕擅赡膳善汕扇缮墒伤商赏晌上尚裳 se瑟色涩奢赊蛇舌舍赦摄射慑涉社设 si匙师失狮施湿诗尸虱十石拾时食蚀实识史矢使屎驶始式示士世柿事拭誓逝势是嗜噬适仕侍释饰氏市恃室视试斯撕嘶思私司丝死肆寺嗣四似饲巳 sou收手首守寿授售受瘦兽搜艘擞嗽 su蔬枢梳殊抒输叔舒淑疏书赎孰熟薯暑曙署蜀黍鼠属术述树束戍竖墅庶数漱恕苏酥俗素速粟僳塑溯宿诉肃 tai胎苔抬台泰酞太态汰 tin厅听烃汀廷停亭庭挺艇 wan豌弯湾玩顽丸烷完碗挽晚皖惋宛婉万腕汪王亡枉网往旺望忘妄 wen瘟温蚊文闻纹吻稳紊问嗡翁瓮 xi昔熙析西硒矽晰嘻吸锡牺稀息希悉膝夕惜熄烯溪汐犀檄袭席习媳喜铣洗系隙戏细 xian掀锨先仙鲜纤咸贤衔舷闲涎弦嫌显险现献县腺馅羡宪陷限线相厢镶香箱襄湘乡翔祥详想响享项巷橡像向象 xiao萧硝霄哮嚣销消宵淆晓小孝校肖啸笑效 xin薪芯锌欣辛新忻心信衅星腥猩惺兴刑型形邢行醒幸杏性姓 yan焉咽阉烟淹盐严研蜒岩延言颜阎炎沿奄掩眼衍演艳堰燕厌砚雁唁彦焰宴谚验殃央鸯秧杨扬佯疡羊洋阳氧仰痒养样漾 yin茵荫因殷音阴姻吟银淫寅饮尹引隐印英樱婴鹰应缨莹萤营荧蝇迎赢盈影颖硬映 you幽优悠忧尤由邮铀犹油游酉有友右佑釉诱又幼 yue曰约越跃岳粤月悦阅 zai栽哉灾宰载再在摘斋宅窄债寨仔 zan长咱攒暂赞赃脏葬瞻毡詹粘沾盏斩崭展蘸栈占战站湛绽樟章彰漳张掌涨杖丈帐账仗胀瘴障 ze责择则泽遮折哲蛰辙者锗蔗这浙着 zi芝枝支吱蜘知肢脂汁之织职直植殖执值侄址指止趾只旨纸志挚掷至致置帜峙制智秩稚质炙痔滞治窒兹咨资姿滋淄孜紫籽滓子自渍字 zon中盅忠钟衷终种肿重仲众鬃棕踪宗综总纵 zui锥追赘坠缀嘴醉最罪';
const KG_T2S = '愛爱敗败辦办幫帮寶宝報报備备筆笔閉闭邊边編编變变別别賓宾並并撥拨測测場场長长廠厂暢畅稱称喫吃遲迟衝冲蟲虫寵宠儲储處处傳传聰聪蔥葱從从叢丛錯错帶带單单當当導导盜盗燈灯點点電电調调頂顶訂订丟丢東东動动獨独斷断對对額额兒儿爾尔發发煩烦飯饭訪访飛飞廢废費费瘋疯復复負负婦妇該该幹干趕赶剛刚個个給给夠够掛挂關关規规歸归龜龟閨闺國国過过韓韩號号紅红後后戶户華华畫画劃划話话懷怀壞坏環环還还緩缓換换輝辉會会匯汇機机雞鸡級级幾几計计記记際际繼继監监堅坚間间檢检減减見见將将講讲腳脚節节結结緊紧進进經经淨净據据劇剧覺觉決决絕绝開开課课塊块寬宽況况來来藍蓝蘭兰覽览爛烂勞劳離离裏里禮礼厲厉倆俩聯联連连簾帘臉脸兩两鄰邻鈴铃靈灵錄录慮虑濾滤綠绿倫伦羅罗絡络媽妈碼码馬马嗎吗賣卖滿满貓猫麼么沒没門门們们滅灭腦脑鬧闹內内紐纽盤盘頻频蘋苹啓启氣气棄弃牆墙搶抢橋桥親亲請请區区卻却確确讓让繞绕熱热認认榮荣軟软掃扫刪删閃闪紹绍攝摄設设聲声聖圣師师獅狮詩诗時时實实識识適适視视試试輸输書书屬属數数誰谁順顺說说蘇苏訴诉隨随縮缩鎖锁臺台態态燙烫騰腾題题體体條条廳厅聽听統统頭头圖图託托灣湾萬万網网爲为維维溫温聞闻穩稳問问蝸蜗無无務务誤误習习戲戏顯显現现線线響响銷销寫写謝谢兇凶須须許许續续選选學学訊讯亞亚樣样爺爷頁页業业儀仪藝艺譯译異异隱隐應应喲哟優优猶犹遊游於于餘余與与語语員员遠远約约閱阅雲云運运載载暫暂贊赞擇择則则佔占戰战賬账這这診诊幀帧執执鍾钟終终種种腫肿驟骤專专轉转裝装狀状準准蹤踪總总裡里啟启為为著着説说閲阅隻只週周甚什閒闲祇只';
const KG_FIX = [
	[/wi[\s-]*fi|wlan|无线网络?|无线信号|歪fai|歪fi|wify/g, 'wifi'], [/open[\s-]*clash|小猫咪?(?=插件|软件|$)/g, 'openclash'], [/chat\s*gpt|open\s*ai|\bgpt\b/g, 'chatgpt'], [/you\s*tube|油管|\bytb\b/g, 'youtube'], [/谷歌|咕歌|gugle|\bgoogle\b/g, 'google'], [/奈飞|网飞|netfilx/g, 'netflix'], [/哔哩哔哩|b站|bilibili/g, '哔哩'], [/脸书|\bfb\b/g, 'facebook'], [/推特|\bx\b(?=能|打|上)/g, 'twitter'], [/电报|\btg\b|小飞机/g, 'telegram'], [/\bins\b|\big\b/g, 'instagram'], [/海外抖音|国际版?抖音|抖音国际版|tik\s*tok/g, 'tiktok'],
	[/i\s*pad/g, 'ipad'], [/i\s*phone|苹果手机/g, 'iphone'], [/mac\s*book/g, 'macbook'], [/smart\s*tv|智慧屏|智能电视|电视机|电视盒子?|\btv\b/g, '电视'], [/平板电脑|平版电?脑?|\bpad\b/g, '平板'], [/游戏主机/g, '游戏机'], [/手提电脑|笔记本电脑|笔电|\blaptop\b/g, '笔记本'], [/桌机|桌面电脑|台式电脑|台式(?!机)/g, '台式机'], [/\bphone\b/g, '手机'],
	[/延时|时延|ping值|\bping\b/g, '延迟'], [/结点|节电|结电/g, '节点'], [/(换|切|改|挑|选|用|哪|这|那|条|个|的|^)(?:线路|服务器|条?线)(?=$|换|吗|呢|切|最|快|不|好|\s|太|慢|延|挂)/g, '$1节点'], [/重新启动|重新开机|重启动|重开机|重开(?=一下|$)|再启动|\breboot\b|\brestart\b|从新?(?:启动|开机)|重新开/g, '重启'], [/(重启|撤回|取消|测速|撤销)(?:一下|一次|一遍|下)(?=.)/g, '$1'], [/客人网络?|客人的?(?=wifi|密码)|来宾|\bguest\b|访客网络?|客用/g, '访客'], [/主路由(?!器)|\brouter\b|路由(?!器|表|追踪)/g, '路由器'],
	[/(^|[^关停断])掉网(?![络页站速])/g, '$1掉线'], [/(?:别|不要)(?:停|断|限|关|开)得?太(?:久|长|多|狠|低|死)了?/g, ' '], [/网路/g, '网络'], [/装置/g, '设备'], [/讯号/g, '信号'], [/影片/g, '视频'], [/连线/g, '连接'], [/带宽/g, '网速'], [/宽带速度/g, '网速'], [/速度测试|网速测试|测试(?:一?下)?(?:网速|网络速度|速度|网)$|(?:测|跑)(?:一?下|一?个|一?测)?(?:速度|网速|速)|speed\s*test/g, '测速'],
	[/钟头|\bhours?\b/g, '小时'], [/([\d一二两三四五六七八九十半])个?钟(?!头|表|情|点|声|[\d一二三四五六七八九十])/g, '$1小时'], [/^((?:都|已经|快)?(?:早上|晚上|下午|中午)?[\d一二两三四五六七八九十]{1,3}点(?:半|多|钟)?(?:了|啦|多了))(?=\s|,|，)/, '太晚了'], [/([\d一二两三四五六七八九十])\s*(?:mins?|minutes?|分)(?!钟|流|享|之|秒|\d|[一二三四五六七八九十])/g, '$1分钟'], [/(\d)\s*h\b/g, '$1小时'], [/礼拜/g, '星期'], [/咋样/g, '怎么样'], [/咋个|咋地|咋|肿么/g, '怎么'], [/啥子?|神马/g, '什么'], [/木有|没得/g, '没有'], [/俩(?!个)/g, '两个'], [/仨/g, '三个'], [/娃娃|娃儿?/g, '孩子'], [/崽崽?/g, '孩子'],
	[/(?:跟|像)?(?:断电|停电|掉线|断线|坏掉|坏)了?(?:似的|一样的?)(?=.)/g, ''], [/谢啦/g, '谢谢'], [/测完速/g, '测速 '], [/测速再/g, '测速 再'], [/干嘛/g, '干什么'], [/还好吗|好着吗|好使吗/g, '怎么样'], [/能不能/g, '能否'], [/可不可以/g, '可否'], [/(断|停|关|开)(?:一下|一?个|下)(?=网)/g, '$1'], [/回复(?=上?网|平板|手机|电视|电脑|孩子)/g, '恢复'], [/\bled灯?\b|led灯?|呼吸灯|信号灯|状态灯|面板灯|(?:小|蓝|绿|红|那个?)灯/g, '指示灯'], [/\u68af\u5b50|\u79d1\u5b66\u4e0a\u7f51|\u7ffb\u5899|\u9b54\u6cd5|\bvpn\b|\bproxy\b|\bclash\b|\bnikki\b|\bpasswall2?\b|\bhomeproxy\b|\bmihomo\b/g, '代理'], [/蹭网的?|偷网|盗网/g, '蹭网'], [/多少兆|几兆/g, '多少'], [/大姐姐/g, '姐姐'], [/\u7ffb\u4e0d(?:\u4e86|\u8fc7\u53bb?|\u51fa\u53bb?|\u52a8)\u5899/g, '代理连不上'],
	[/\b(?:the|a|my|please|are|of|to)\b/g, ' '], [/turn off|shut down|disable/g, '关掉'], [/turn on|enable/g, '打开'], [/\bpause\b/g, '暂停'], [/\bresume\b/g, '恢复'], [/\bundo\b|\bctrl\s*z\b/g, '撤回'], [/\bcancel\b/g, '取消'], [/\bpassword\b/g, '密码'], [/\bslow\b/g, '慢'], [/\bdevices?\b/g, '设备'], [/\bonline\b/g, '在线'], [/\bnodes?\b/g, '节点'], [/who(?:'s| is)? using/g, '谁在用'],
];
/* ---- 小工具 ---- */
const kgT2S = (() => { let m = null; return (s) => { if (!m) { m = {}; for (let i = 0; i + 1 < KG_T2S.length; i += 2) m[KG_T2S[i]] = KG_T2S[i + 1]; } let o = ''; for (const c of s) o += m[c] || c; return o; }; })();
function kgNorm(s) {
	s = String(s || ''); try { s = s.normalize('NFKC'); } catch (e) {}
	s = kgT2S(s.toLowerCase()).replace(/[“”"'‘’「」『』《》【】()[\]{}<>*_~`^|\\]/g, '').replace(/[!！?？…]+/g, ' ? '.trim()).replace(/[🙏👍👌😊😂🤣😭❤️]/gu, '');
	for (const f of KG_FIX) s = s.replace(f[0], f[1]);
	return s.replace(/(\d)\s+(?=[\u4e00-\u9fa5a-z])/g, '$1').replace(/\s+/g, ' ').trim();
}
const KG_DG = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function kgNum(s) {
	if (/^[\d.]+$/.test(s)) return +s;
	let t = 0, n = 0;
	for (const c of s) { if (c === '百') { t += (n || 1) * 100; n = 0; } else if (c === '十') { t += (n || 1) * 10; n = 0; } else n = KG_DG[c]; }
	return t + n;
}
const KG_N = '(?:\\d+(?:\\.\\d+)?|[零一二两三四五六七八九十百]+)';
const KG_RT = {
	inf: /一直|永远|永久|长期/, d1: new RegExp('(' + KG_N + ')个?半小时'), d2: new RegExp('(' + KG_N + ')个?小时(?:零?(' + KG_N + ')分钟|半)?'), d3: /半个?小时|半个?钟/, d4: new RegExp('(' + KG_N + ')分钟'), d5: new RegExp('(' + KG_N + ')刻钟?'), d6: new RegExp('(' + KG_N + ')天'), d7: /一小会儿?|一会儿?|(?:歇|停|休息)会儿?|片刻/,
	at: new RegExp('(直到|等到|到|至|截止到?)?(今天|明天|后天|今晚|明晚|明早|今早|当天)?的?(凌晨|早上|早晨|清晨|上午|中午|下午|傍晚|晚上|夜里|半夜|晚)?(?:的)?(' + KG_N + ')(?:点钟?|:|时(?!候|间))(?:(半)|(一|三)刻|(' + KG_N + ')分?)?(?:整)?'),
	dy: /(直到|等到|到|至)?(今晚|今天晚上|今天|明早|明天早上|明天上午|明天|明晚|睡觉前|天亮|中午|晚上|早上)(?:之前|以前|为止|再)?/,
};
const kgHm = (d) => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
// 一句话里的时间：{ min } 多久 / { to, hm, day } 到几点 / { inf }；at = 前面没写「到」（可能是「10 点开始」）；r = 去掉时间以后的话
function kgTime(s, now) {
	let m;
	if ((m = KG_RT.at.exec(s)) && !/^\d+$/.test(m[4] === '' ? 'x' : '')) {
		let h = kgNum(m[4]), mi = m[5] ? 30 : m[6] ? (m[6] === '一' ? 15 : 45) : m[7] ? kgNum(m[7]) : 0; let pd = m[3] || '', dy = m[2] || ''; if (!pd && !dy) { const o = s.replace(m[0], ' '); if (/明天|明儿/.test(o)) dy = '明天'; if (h < 12) pd = /今晚|晚上/.test(o) ? '晚' : /放学|下午|傍晚|下班/.test(o) ? '下午' : ''; }
		if (h <= 24 && mi < 60) {
			const b = new Date(now), mk = (hh, add) => { const d = new Date(b); d.setHours(hh, mi, 0, 0); d.setDate(d.getDate() + add); return d; };
			const pm = /下午|傍晚|晚上|夜里|晚/.test(pd) || /今晚|明晚/.test(dy), am = /凌晨|早|清晨|上午/.test(pd + dy); let add = /明/.test(dy) ? 1 : dy === '后天' ? 2 : 0, d;
			if (pm && h < 12 && !(/夜里|晚/.test(pd + dy) && h < 5)) h += 12; if (pd === '半夜' && h === 12) h = 24;
			if (pd === '中午' && h < 3) h += 12;
			d = mk(h, add);
			if (!pm && !am && pd !== '中午' && h < 12 && !dy) { const c = [mk(h, 0), mk(h + 12, 0), mk(h, 1)].filter((x) => x.getTime() > now + 6e4); d = c[0]; }
			else if (!dy && d.getTime() <= now) d = mk(h, 1);
			else if (dy && d.getTime() <= now && h < 5) d = mk(h, add + 1);
			return { t: { to: d.getTime(), hm: kgHm(d), day: Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(b).setHours(0, 0, 0, 0)) / 864e5) }, at: !m[1], r: s.replace(m[0], ' ') };
		}
	}
	const D = (n, def) => ({ t: def ? { min: n, def: 1 } : { min: Math.round(n) }, r: s.replace(m[0], /歇|停|休息/.test(m[0]) ? m[0][0] === '停' ? '停' : '休息' : ' ') });
	if ((m = KG_RT.d1.exec(s))) return D((kgNum(m[1]) + 0.5) * 60);
	if ((m = KG_RT.d2.exec(s))) return D(kgNum(m[1]) * 60 + (m[2] ? kgNum(m[2]) : /半$/.test(m[0]) ? 30 : 0));
	if ((m = KG_RT.d3.exec(s))) return D(30);
	if ((m = KG_RT.d4.exec(s))) return D(kgNum(m[1]));
	if ((m = KG_RT.d5.exec(s))) return D(kgNum(m[1]) * 15);
	if ((m = KG_RT.d6.exec(s)) && !/第.天|几天/.test(s)) return D(kgNum(m[1]) * 1440);
	if ((m = KG_RT.d7.exec(s))) return D(30, 1);
	if ((m = KG_RT.inf.exec(s))) return { t: { inf: 1 }, r: s.replace(m[0], ' ') };
	if ((m = KG_RT.dy.exec(s))) {
		const b = new Date(now), d = new Date(b), w = m[2]; let u = !!m[1];
		if (/中午|晚上|早上/.test(w) && !u) return { r: s };
		if (/今晚|今天晚上|天亮/.test(w)) { d.setHours(6, 0, 0, 0); if (b.getHours() >= 6) d.setDate(d.getDate() + 1); if (u && w !== '天亮') { d.setTime(b.getTime()); d.setHours(20, 0, 0, 0); if (d <= b) d.setDate(d.getDate() + 1); } }
		else if (w === '今天') { d.setHours(24, 0, 0, 0); if (u) return { r: s }; } else if (w === '睡觉前') return { r: s };
		else if (/明/.test(w)) { d.setDate(d.getDate() + 1); if (w === '明晚') d.setHours(20, 0, 0, 0); else d.setHours(7, 0, 0, 0); }
		else { d.setHours(w === '中午' ? 12 : w === '晚上' ? 20 : 7, 0, 0, 0); if (d <= b) d.setDate(d.getDate() + 1); }
		return { t: { to: d.getTime(), hm: kgHm(d), day: Math.round((new Date(d).setHours(0, 0, 0, 0) - new Date(b).setHours(0, 0, 0, 0)) / 864e5), def: 1 }, day: 1, r: s.replace(m[0], ' ') };
	}
	return { r: s };
}
// 网速：10M、10 兆、5mb/s、500k → Mbps
function kgRate(s) {
	const m = /(\d+(?:\.\d+)?|[一二两三四五六七八九十百]+)\s*(mb\/s|mbps|兆每秒|m\/s|kb\/s|k|m|兆|mb)/.exec(s); if (!m) return null;
	let n = kgNum(m[1]); if (/mb\/s|m\/s|兆每秒/.test(m[2])) n *= 8; if (m[2] === 'kb/s') n = n * 8 / 1000; else if (m[2] === 'k') n /= 1000;
	return { v: +n.toFixed(2), up: /上传|上行/.test(s), dn: /下载|下行/.test(s), r: s.replace(m[0], ' ') };
}
const kgType = (s) => { for (const t of KG_TYPE) { const m = t[1].exec(s); if (m) return { k: t[0], w: m[0], i: m.index }; } return null; };
const KG_KG = [/妈/, /爸/, /老婆|媳妇|爱人|太太/, /老公|先生/, /儿子/, /女儿|闺女/, /爷爷/, /奶奶/, /外公|姥爷/, /外婆|姥姥/, /哥/, /姐/, /弟/, /妹/];
const kgKindOk = (k, d) => k === d || (k === 'pc' && d === 'laptop') || (k === 'desk' && d === 'pc');
const KG_NOISE = /路由器|wifi|访客|网络|设备|上网|代理|节点|的|家里?|那台|那个|台|个/g;
function kgLcs(a, b) { let best = ''; for (let i = 0; i < a.length; i++) for (let j = i + best.length + 1; j <= a.length; j++) { const x = a.slice(i, j); if (b.indexOf(x) < 0) break; if (x.trim().length === x.length) best = x; } return best; }
// 「华为手机」「二楼的电视」「老王的电脑」：前面说了是哪种、谁的，家里名字又对不上，就问，不拿唯一那台顶上
const KG_QF = /(?:苹果|安卓|华为|荣耀|小米|红米|三星|oppo|vivo|一加|真我|魅族|中兴|努比亚|诺基亚|谷歌|联想|戴尔|惠普|华硕|宏碁|微软|海信|tcl|创维|康佳|长虹|索尼|松下|夏普|佳能|爱普生|[黑白红蓝绿金银灰粉紫黄]色?|老?旧|新|备用|工作|公司|客厅|卧室|主卧|次卧|客房|书房|厨房|餐厅|阳台|车库|院子|儿童房|房间|[一二三四五]楼|楼上|楼下|隔壁|客人|邻居|朋友|同事|同学|房东|租客|保姆|阿姨|叔叔|舅舅|姑姑|亲戚|老人|孙子|孙女)的?(?:那[台部个]|这[台部个])?$/;
const KG_QV = /^(?:帮我|给我|麻烦|请|你|能否|可否|可以|现在|马上|立刻|先|再|也|就|把|给|让|将|对|叫|别|不要?|不让|不许|停止|暂停|停掉|停了?|断网|断开|断掉|断|关掉|关了?|恢复|放开|放行|解除|取消|限制|限速|禁止|禁用|禁|踢掉|踢|拉黑|封掉|封|掐断|掐|查一?下?|看一?下?|了|下|一下|掉|不是|是|错了?|应该|[这那][个台部]?|我说的?|说的?|选|要|改成|换成|还有|也|只|[两几三四]?[台个部]|每[天晚]|[今明][天晚]|晚上|早上)+/, KG_QO = /^(?:我|咱|咱们|我们|我家|我们家|家|家里|他|她|它|你|自己|那|这|那台|这台|那个|这个|个|台|别人|人家|所有|全部|每个|每台|其他|其它|别|另外)?$/;
let KG_QK = null; const kgQf = (c) => { const t = kgType(c); if (!t || !t.i) return ''; const p = c.slice(0, t.i), m = KG_QF.exec(p), d = /([^的,，。!?]{1,8})的$/.exec(p); if (m) return m[0].replace(/的?(?:[那这][台部个])?$/, ''); if (!d) { let z = p.replace(/^.*(?:[\s,，。!?]|把|给|让|将)/, ''); for (let i = 0, y = ''; i < 6 && y !== z; i++) { y = z; z = z.replace(KG_QV, '').replace(KG_QK || (KG_QK = new RegExp('^(?:' + KG_KNOWN.source + ')')), ''); } return z.length > 1 && z.length < 6 ? z : ''; } const x = d[1].replace(/^.*(?:把|给|让|将)/, '').replace(KG_QV, ''); return KG_QO.test(x) || x.length > 4 ? '' : x; };
const KG_AND = /和|跟|与|以及|还有|、|,|\band\b|&/;
// 这一段说的是哪台：{ l: 对得上的, loose: 名字没全对上, q: 他说的, w: 用掉的字 }
function kgOne(s, ctx, all) {
	const ty = kgType(s); let L = (ctx.devs || []).map((d) => { const n = kgNorm(d.name); return { d, n: n.replace(/\s/g, ''), k: d.kind }; }), sc = [];
	const c = s.replace(/\s/g, ''), core = (ty ? c.replace(ty.w, ' ') : c).replace(KG_NOISE, ' ');
	for (const x of L) {
		const xt = kgType(x.n), nm = (xt ? x.n.replace(xt.w, ' ') : x.n).replace(KG_NOISE, ' ');
		if (x.n.length > 1 && c.indexOf(x.n) >= 0 && !/^(路由器|设备|网络)$/.test(x.n)) { sc.push({ x, v: 50 + x.n.length, w: x.n, gen: !nm.trim() }); continue; }
		const tm = ty && (kgKindOk(ty.k, x.k) || (xt && xt.w === ty.w) || (xt && kgKindOk(ty.k, xt.k)));
		if (ty && !tm) continue;
		let w = kgLcs(nm, core).trim(); if (/^[a-z0-9]+$/.test(w) && w.length < 3) w = ''; if (w.length < 2) for (const b of KG_BR) if (b[1].test(core) && b[2].test(x.n)) { w = b[1].exec(core)[0]; break; } const kid = (KG_KID.test(core) && KG_KID.test(nm) && (KG_KIDG.test(core) || KG_KIDG.test(nm)) || KG_KG.some((g) => g.test(core) && g.test(nm))) && w.length < 2;
		const v = (tm ? 1 : 0) + (w.length >= 2 ? w.length * 2 : 0) + (kid ? 3 : 0) + (ty && x.n.indexOf(ty.w) >= 0 && /^[a-z]/.test(ty.w) ? 0.5 : 0);
		if (v >= 1) sc.push({ x, v, w: (ty ? ty.w : '') + ' ' + w, kid });
	}
	if (!sc.length) { const q = ty ? kgQf(c) : ''; return { l: [], q: ty ? q + ty.w : '', ty, w: ty ? q + ' ' + ty.w : '' }; }
	const mx = Math.max.apply(null, sc.map((z) => z.v)), top = all ? sc : sc.filter((z) => z.v === mx), kin = KG_KIN.exec(core); let qf = ''; const nameHit = top.some((z) => /\S\S/.test(z.w.replace(ty ? ty.w : '', '')) || z.kid || (z.v >= 50 && !z.gen)), loose = !nameHit && !!(kin || (qf = kgQf(c)));
	return { l: top.map((z) => z.x.d), ty, w: sc.map((z) => z.w).join(' ') + ' ' + (ty ? ty.w : '') + (kin && nameHit ? ' ' + kin[0] : '') + ' ' + qf, loose, kin: kin ? kin[0] : qf };
}
const KG_ALLW = /所有的?(?:设备|人)?|全部的?(?:设备)?|全家人?|大家|每一?台|全都|统统|^都(?=恢复|停|断|暂停)/;
// 整句里的设备：{ g: [[对得上的几台], …], all, ex, me, ref, q }
function kgDevs(s, ctx) {
	const o = { g: [], w: '', q: '' }; let m;
	if ((m = /除了?(.+?)(?:以外|之外|外)?的?(?:,|都|全|所有|其他的?|别的|剩下的?)(?:的?设备)?/.exec(s))) {
		const e = /我的?手机|我(?:自己)?的?$|这台|本机/.test(m[1]) ? { l: (ctx.devs || []).filter((d) => d.mac === ctx.me) } : kgOne(m[1], ctx, /所有|都/.test(m[1]));
		if (e.l.length) { o.ex = e.l; o.all = true; o.w = m[0]; o.r = s.replace(m[0], ' '); o.g = (ctx.devs || []).filter((d) => !e.l.some((z) => z.mac === d.mac)).map((d) => [d]); return o; }
	}
	if ((m = /我(?:自己)?的?(?:这台|这个)?手机|我这台|这台(?:手机|设备|机器)?|本机|我自己/.exec(s)) && ctx.me && !/这台(?:电视|平板|电脑)/.test(s)) { const d = (ctx.devs || []).filter((x) => x.mac === ctx.me); if (d.length) { o.me = true; o.g.push(d); o.w += m[0]; s = s.replace(m[0], ' '); } }
	let ty = kgType(s); const plural = /都(?=恢复|停|断|暂停|关|限|禁|别|不|给|开|走|可以|能|让|踢|直连|取消|解|放|封|一起)|两[台个]|[几三四]台|所有|全部|每[一台个]/.test(s), al = KG_ALLW.exec(s);
	if (al && !ty && !KG_KIN.test(s)) { o.all = true; o.w += ' ' + al[0]; o.g = (ctx.devs || []).map((d) => [d]); return o; }
	let seg = s.split(KG_AND).filter((x) => x.trim());
	// 「平板电视都停」：没有「和」但说了两样
	seg = [].concat.apply([], seg.map((x) => { const t1 = kgType(x); if (!t1) return [x]; const rest = x.slice(t1.i + t1.w.length), t2 = kgType(rest), t0 = kgType(x.slice(0, t1.i)); if (t2 && t2.w !== t1.w && !/的$/.test(rest.slice(0, t2.i))) return [x.slice(0, t1.i + t1.w.length), rest]; if (t0 && t0.w !== t1.w) return [x.slice(0, t1.i), x.slice(t1.i)]; return [x]; }));
	for (const x of seg) {
		const r = kgOne(x, ctx, plural && !!kgType(x)); o.w += ' ' + r.w;
		if (r.l.length) { if (r.loose) { const g = r.l.slice(); g.lo = r.kin; g.pl = plural; o.g.push(g); } else if (plural && r.ty) { const nm = kgOne(x, ctx); if (nm.l.length && nm.l.length < r.l.length && nm.l.length === 1) o.g.push(nm.l); else r.l.forEach((d) => o.g.push([d])); } else o.g.push(r.l); } else if (r.q) o.q += (o.q ? '」「' : '') + r.q;
	}
	const seen = {}; o.g = o.g.filter((l) => { if (l.length > 1 || l.lo) return true; if (seen[l[0].mac]) return false; seen[l[0].mac] = 1; return true; });
	return o;
}
function kgNode(s, ctx) {
	const N = (ctx.nodes || []).map((n) => ({ n, z: kgNorm(n).replace(/[\u{1F1E6}-\u{1F1FF}\s]/gu, '') })), c = s.replace(/\s/g, ''); let rg = null, w = '';
	for (const r of KG_REG) { const m = r[1].exec(c); if (m && (/[\u4e00-\u9fa5]/.test(m[0]) || new RegExp('(?:^|[^a-z])' + m[0] + '(?![a-z])').test(s))) { rg = r; w = m[0]; break; } }
	let l = N.filter((x) => x.z.length > 2 && c.indexOf(x.z) >= 0); if (l.length) return { l: l.map((x) => x.n), w: l[0].z, rg: rg && rg[0], full: 1 };
	if (rg) { l = N.filter((x) => rg[1].test(x.z)); const no = /(\d+)(?:号)?/.exec(c.slice(c.indexOf(w) + w.length)); if (no) { const e = l.filter((x) => new RegExp('(?:^|\\D)0*' + (+no[1]) + '(?!\\d)').test(x.z)); if (e.length) { l = e; w += no[0]; } }
		const k = /家宽|专线|原生|游戏|高速|直连|中转/.exec(c); if (k) { const e = l.filter((x) => x.z.indexOf(k[0]) >= 0); if (e.length) { l = e; w += ' ' + k[0]; } }
		return { l: l.map((x) => x.n), w, rg: rg[0] }; }
	return { l: [], w: '' };
}
/* ---- 一小句是什么意思 ---- */
const KG_FILL = /^(?:那个?|嗯+|呃+|额|哎+|诶|喂|嘿|かぐや|辉夜|小夜|请问?|麻烦(?:你|您)?|劳烦|拜托|可以|能否|可否|你能|能|帮(?:我|忙|我们|俺)?(?:一下)?|给我|替我|我想要?|我要|我需要|想要?|快点?|赶紧|马上|立刻|现在|顺便|先|就|再帮我|然后|接着|你|您|咱)+/, KG_TAIL = /(?:一下|吧|啊|呀|哦|喔|噢|呢|啦|咯|嘛|呗|哈|谢谢你?|谢了|拜托了?|好吗|行吗|行不行|可以吗|好不好|可以不|行不|ok吗|哟|唄|\?|\.|。|~|!| )+$/;
const KG_STOPV = /别(?:再)?(?:上网|连网|玩)|不要(?:再)?(?:上网|连网|玩)|暂停|停掉|停了|停用|停上|停一|停$|停(?=\s|平板|手机|电视|电脑)|断网|断开|断掉|断了|切断|禁网|禁止|禁用|限制上网|限制.{0,6}上网$|禁(?=\s|抖|快|王|和|原|游|微|小|q)|禁掉|封掉|封了|封$|屏蔽|踢掉|踢下线|踢出去?|踢了|拉黑|掐断|掐了|掐掉|别给|不给|别让|不想让|不让|不许|不准|不给|不能|不要让|没收|休息|下线|关网|关掉.*网|把.*网关|关(?:掉|了)$|锁/;
const KG_RESV = /恢复|解除|解封|解禁|放开|放行|放出来|开网|通网|可以(?:玩|用|看)了|能(?:玩|用)了|^放.*(?:上网|连网)|打开.*网|允许|可以(?:上网|用网)|能上网了|^(?:让|给|叫|把)[^禁不别]*联网$|恢复正常|继续上网|(?:取消|结束|不用|别|不要|不(?=再|停|断|禁|暂停))[^,]{0,6}(?:暂停|停了?|断网|禁网|禁|休息)|让.*(?:上网|连网|用网)|给.*(?:上网|开网|连网)/;
const KG_PX = /代理|openclash|插件/, KG_BAD = /没(?:有)?生效|不生效|卡|慢|转圈|缓冲|不流畅|不稳|延迟(?:很|太|好|有点)?高|高延迟|掉线|掉帧|龟速|太差|很差|好差|烂|加载不出|半天/;
const KG_NONET = /(?:上|连|用)不(?:了|上|到|通)(?!.{0,3}(?:google|youtube|netflix|chatgpt|外网|国外))|没(?:有)?网|断网了|网断了|网没了|没信号|网络?断了|不能上网|不能联网|没法上网|无法上网|无网络|(?:^|[^通])不通|上不去网|网挂了|没反应/;
const KG_NOSITE = /打不开|进不去|看不了|用不了|上不了|上不去|登不上|登不了|刷不出|访问不了|不能用|不能看|不能上|无法访问|挂了|连不上|没法用|没法看/;
function kgRule(c, F, ctx) {
	const h = (re) => re.test(c), dv = F.dv, hasDev = dv.g.length > 0 || dv.q || dv.all, px = h(KG_PX), site = F.site, D = (i, x) => Object.assign({ i }, x || {});
	if (F.later && (h(KG_STOPV) || h(/重启|关|开|换|切|断|恢复|停|测|清|更新|走/)) && !F.q && !F.rep) return D('later', { t: F.t, w: h(/重启/) ? 'reboot' : h(/灯/) ? 'ledoff' : h(/wifi/) ? 'wifi' : hasDev || KG_KIN.test(c) ? 'plan' : '' });
	if (!F.how) { const f = kgForm(F.raw, ctx); if (f) return D(f.i, f); } // 好几句话里的一句（7.1.1 第 34 项）
	if (h(/^(?:先)?(?:不用|别|不要|不必|不)(?:再)?(?:重启|测|换|更新|切|清|查|改)(?:.{0,6})?了$/)) return D('stop', {});
	if (F.neg === 'no') return D('keep');
	// 有人难过、想不开：放最前面，认真回，不开玩笑
	if (/不想活|活不下去|想死(?!机)|想自杀|自杀|自残|伤害自己|想不开|结束(?:自己的?)?生命|活着(?:好|真)?(?:累|没意思|没意义)|撑不下去/.test(F.raw)) return D('care', { hard: 1 });
	if (/(?:我)?(?:好|很|太|真|有点|特别)?(?:难过|伤心|想哭|崩溃|抑郁|焦虑|绝望|孤独|孤单|委屈)(?:了|啊|呀)*$/.test(F.raw) && !hasDev) return D('care');
	{ const nw = kgNews(kgNorm(F.raw).replace(/\s+/g, '')); if (nw && nw.c !== 'find') return D('news', nw); }
	// 上网搜
	{ const w = /^(?:帮我|给我|你|请|麻烦|能否|可以)*(?:上网|联网|在网上|去网上|网上|用?(?:百度|google|必应|bing|浏览器))?(?:搜索|搜一搜|搜一?下|搜搜|搜|查一?下资料|百度一下|百度)[:： ]*(.*)$/.exec(F.raw); if (w && !/^(?:动作|设备|蓝牙|wifi|信号|附近)/.test(w[1]) && !h(/能|可以|打开|打不开|吗$/)) return D('web', { q: w[1].replace(/(?:吧|谢谢|好吗)$/, '').trim() }); }
	// 闲聊：t 是哪一类，回什么在 42-kaguya.js
	for (const t of KG_CHAT) if (!hasDev && !site && !F.app && F.raw.length < 16 && t[1].test(F.raw.replace(/[?？\s]/g, ''))) return D('chat', { t2: t[0] });
	// 聊天本身
	if (/^(?:你好|您好|哈喽|hello|hi)[呀啊哇哦 ]*$/.test(F.raw)) return D('hi');
	if (h(/^(?:你好[呀啊哇]?|您好|hi|hello|哈喽|哈啰|嗨|在吗|在不在|早|早上好|早安|中午好|下午好|晚上好|こんにちは|おはよう|こんばんは|你在吗)$/)) return D('hi');
	if (h(/^(?:谢谢|谢啦|谢了|非常感谢|多谢|感谢|辛苦了?|thanks?|thank you|thx|3q|ありがとう|好棒|真棒|厉害|不错|真聪明|好聪明|爱你|牛|太好了|很好|做得好|干得好|谢啦|辛苦啦|你真棒|棒棒哒?|赞)+/) && c.length < 9) return D('thx');
	if (h(/^(?:再见|拜拜|bye|回头见|走了)$/)) return D('bye');
	const hr = (re) => re.test(F.raw);
	if (hr(/(?:你(?:到底|究竟)?是谁|你叫什么|你是什么|是不是ai|是ai吗|你是机器人|自我介绍|你谁|是真人|是人还是|^(?:你)?叫什么名字?$)/) && !h(/wifi|访客/)) return D('bot');
	if (h(/笨|傻|蠢|没用|垃圾|废物|智障|听不懂人话|什么都不会|气死/) && !hasDev && c.length < 12) return D('bad');
	if (h(/^(?:现在)?(?:几点|什么时间|今天几号|今天星期几)/)) return D('clock');
	if (h(/天气|下雨|下雪|多少度外面|讲(?:个|一个)?(?:笑话|故事)|[唱放]首?歌|写(?:一?首|个)?(?:诗|作文|文章|代码)|翻译|算一?下|股票|彩票|新闻|导航|外卖|打电话|发短信|闹钟/)) return D('cant');
	if (hr(/(?:你)?(?:能|会|可以)(?:让你)?(?:做|干|帮我做|帮忙做)?(?:些)?什么|有(?:什么|哪些)功能|能说什么|怎么用(?:你|啊|$)|(?:什么|啥)本事|聊什么|^(?:帮助|说明书|使用说明|教程|help|菜单|指令|命令|说明|功能|有什么用)$|可以说什么|(?:会|能)说?哪些/) && !hasDev && !site) return D('help');
	// 教、忘、存
	let m;
	if ((m = /^(?:教你(?:一句)?|教她|记住|以后|从现在起|下次|我(?:一)?说|听到我?说?)[,:： ]*(?:我(?:一)?说|听到|当我说|只要我说)?[,: ]*(.+?)(?:就是|就(?=关|开|暂|停|测|换|切|断|限|恢|打|把|重|更|清)|等于|意思是|的意思是)(.+)$/.exec(F.raw)) || (m = /^(?:我说)?(.{2,16}?)(?:就是|等于|的意思就?是|意思是)(.+)$/.exec(F.raw))) if (!/^(?:这|那|他|你|我|网|现在|原因|问题|怎么|为什么|不)$/.test(m[1])) return D('teach', { say: m[1].replace(/^(?:我说|听到)/, '').replace(/[,: ]+$/, ''), what: m[2] });
	if (h(/^教(?:你|她)?(?:一句|说话|新的)?(?:话)?$|教一句|我(?:来|想|要)?教你/)) return D('teach', {});
	if ((m = /^(?:忘掉|忘了|忘记|删掉|删除|不要记)(.+?)(?:这句话?|这个?说法|的说法)?$/.exec(F.raw)) && !hasDev) return D('forget', { say: m[1] });
	if ((m = /(?:把)?(?:刚才|刚刚|上面|这些?|之前)(?:做的?|几步|的操作|这些|那些|几步|那几步|的)*(?:都)?(?:存|保存|记|记录)(?:起来|下来)?(?:成|叫|为|下来叫?|做|住叫?)?(.*)$/.exec(F.raw))) return D('save', { say: (m[1] || '').replace(/^(?:一句话|快捷)?[,: ]*/, '') });
	// 撤回、取消、接上一句
	if (h(/撤回|撤销|撤掉|撤了|手滑|不小心|误点|误操作|恢复到(?:刚才|之前|原来|上一步)|还原(?!出厂|备份)|改回(?:来|去)?|换回(?:来|去)|变回(?:来|去)?|恢复(?:原样|原来|成原来|到之前|之前)|回到(?:之前|刚才|原来)|退回|后悔|反悔|不该|弄错了|搞错了|点错了|按错了|调回(?:来|去)|切回(?:来|去)|还是原来/)) return D('undo', { all: h(/全部|所有|全都|都撤|都改回|都还原|统统|刚才(?:改|做)的/), of: F.of });
	if (!F.t && h(/^(?:算了|取消|停|停止|停下来?|别弄了|别做了|别搞了|打住|不弄了|不做了|不用了|不要了|没事了?|当我没说|停停停?|stop|先别|等等|等一下|慢着|不改了|不换了|不测了|别测了|不用测了|取消吧|取消掉|放弃)+$/)) return D('stop', {});
	if (h(/^(?:取消|不要|不用|别|停止|停掉|中断)(?:刚才|刚刚|上一个|那个|这个|正在做|正在|当前)?的?(?:操作|任务|步骤|动作|事|测速|检查|测试|更新|测|查|做|弄|执行)了?$/)) return D('stop', { of: F.of });
	if (h(/^(?:再(?:来|做|测测?|试试?|查查?|看看?|跑|弄)(?:一)?(?:次|遍|下)?|重新?(?:试|来|测|做|跑|查)(?:一次|一遍|一下)?|再(?:来|试)|还是不行|again|继续)$/)) return D('redo');
	if (ctx.last && F.t && h(/^(?:再|多|延长|加|续|继续)?(?:加|多|停|给|延长|续|暂停|玩|用)?\s*(?:时间)?(?:吧)?$|^(?:再|多|延长|加|续).{0,4}$/) && h(/再|多|延长|加|续/)) return D('fix', { add: h(/少|减|缩短/) ? -1 : 1, t: F.t });
	if (ctx.last && (m = /^(?:不对|不是|错了|说错了|不|搞错)[, ]*(?:是|应该是|我说的是|要|换成|改成)?\s*(.*)$/.exec(c)) && (F.t || hasDev || F.nd.l.length) && !/不(?:要|让|许|准|给|能|走|用|限)/.test(m[1])) return D('fix', { t: F.t, dev: 1, nd: 1 });
	if (ctx.last && h(/^(?:改成|改为|换成|改到|变成|调成|应该是|我说的是|是|改|调)\s*/) && (F.t || (hasDev && !dv.q && !h(/代理|直连/))) && !h(/模式|密码|名字/)) return D('fix', { t: F.t, dev: 1 });
	if (ctx.last && ctx.last.i === 'limit' && F.rate && !hasDev) return D('fix', { rate: F.rate });
	if (ctx.last && hasDev && dv.g.length && h(/^(?:还有|也|和)?.{0,14}(?:也是|也一样|也要|同样|一样处理|也(?:停|断|暂停|关|限)(?:了|掉)?\s*|也来)$/) && !h(KG_RESV)) return D('fix', { also: 1, t: F.t });
	if ((m = /^第?([一二三四五六七八\d])(?:个|台|号|条)?$/.exec(c)) && (ctx.pend || /第/.test(c))) return D('pickn', { n: kgNum(m[1]) });
	if (ctx.pend && h(/^(?:都|全都?|全部|两个都|两台都|都要|所有|全选)(?:停|要|是|选|可以)?(?:了)?$/)) return D('pickn', { all: 1 });
	if (ctx.pend && /^(?:嗯|好|行|可以|ok|是|对|弄|搞|办|做|吧|的|呀|啊|哦|就|这么|这样|那|去|来|没问题|同意|准了|要|停|关|换|重启|干|冲|[,\s])+$/.test(F.raw) && !/不|别/.test(F.raw)) return D('yes');
	if (h(/^(?:是|对|好|行|嗯|可以|确定|确认|要|是的|对的|好的|没错|yes|y|允许|同意|没问题|做吧|弄吧|就这样|来吧|はい|好呀|当然|必须|要的|冲|搞|执行|继续)+$/)) return D('yes');
	if (h(/^(?:不|不要|不行|不对|不是|no|n|拒绝|别|否|不可以|いいえ|不好|不同意)+$/)) return D('no');
	// 打开某一页
	if ((m = /^(?:打开|进入?|去|跳到|跳转到?|带我去|转到|看看?|显示|找)(.+?)(?:的)?(?:页面|页|界面|菜单|在哪里?|板块)$/.exec(c)) || (m = /^(.+?)(?:的)?(?:页面?|界面|菜单)(?:在哪里?)?$/.exec(c)) || (m = /^(.+?)在(?:哪里?|什么地方|哪儿)(?:设置|改|看|弄|找|打开)?$/.exec(c))) { const g = KG_PG.find((x) => x[1].test(m[1])) || KG_PG.find((x) => x[1].test(c)); if (g && !hasDev) return D('go', { p: g[0] }); }
	if ((m = /^(?:打开|进入?|去|跳到|带我去|转到)(.+)$/.exec(c)) && !h(/代理$|openclash$|访客|指示灯|灯$|插件$|网$/) && !hasDev && !site) { const g = KG_PG.find((x) => x[1].test(m[1])); if (g) return D('go', { p: g[0] }); }
	if ((m = /^哪(?:里|儿)(?:可以|能|可)?(?:改|设置|设|看|找|弄|调)(.+)$/.exec(c)) && !hasDev) { const g = KG_PG.find((x) => x[1].test(m[1])); if (g) return D('go', { p: g[0] }); }
	// 固定要自己去那一页做的
	if (h(/恢复出厂|出厂设置|刷机|刷固件|升级固件|固件升级|重置路由器/)) return D('go', { p: 'fwup' });
	if (h(/(?:路由器|后台|管理员|登录|root|面板)的?密码/) && !h(/wifi/)) return D('go', { p: 'me' });
	if (h(/端口(?:转发|映射)|开(?:个)?端口|映射/)) return D('go', { p: 'pf' });
	if (h(/卸载/)) return D('go', { p: 'apps' }); if (h(/安装|装(?:个|一个|上)/) && !h(/装了/)) return D('go', { p: 'store' });
	if (h(/备份|还原备份/)) return D('go', { p: 'more' });
	if (h(/宽带(?:账号|密码|拨号)|拨号|pppoe|(?:改|换|设置?|更换)(?:一?个|一下)?\s*dns/)) return D('go', { p: 'wan' });
	if (h(/(?:换|改|改变)?分流|走哪个节点|单独走/) && !h(/模式/)) return D('go', { p: 'split' });
	if (h(/(?:系统|路由器)?日志|报错记录/)) return D('go', { p: px ? 'log' : 'slog' });
	if (h(/检查更新|(?:更新|升级)(?:一下)?(?:面板|系统|软件|版本|app)|有(?:没有)?(?:新版本|更新)|最新版/)) return D('upd');
	if (F.app && !F.rep && (h(KG_STOPV) || h(/不要|别|限制|不想让/)) && !h(/^(?:暂停|停|断).{0,8}(?:上网)?$/)) return D('app', { app: F.app });
	// 定时、每天
	if (F.rep || (F.t && F.at && F.t.to && !h(/到|至|之前/))) {
		if (h(/重启/)) return D('sched', { w: 'reboot', t: F.t }); if (h(/wifi/) && h(/关|开|断/)) return D('sched', { w: 'wifi', t: F.t });
		if (h(/指示灯|灯/) && h(/关|开|灭/)) return D('sched', { w: 'led', t: F.t });
		if ((hasDev || KG_KIN.test(c)) && (h(KG_STOPV) || h(/上网|时间|只能|最多|网|玩|用|关/)) && (F.rep || !h(/暂停|停|断/) || F.at)) { if (F.rep) return D('plan', { t: F.t }); }
		if (F.rep) return h(/上网时间|几点.*(?:断|停|开)|上网计划|时间(?:表|限制|管理)/) ? D('plan', { t: F.t }) : D('sched', { t: F.t });
	}
	if (h(/上网(?:时间|计划|时段)|时间(?:限制|管理)|(?:只能|最多).*(?:玩|用|上网)|限制.*(?:时间|时长)/) && !h(/多久|多少|网速|限速/) && (hasDev || KG_KIN.test(c) || h(/计划|限制|管理/)) && !(F.t && F.t.min && h(KG_STOPV))) return D('plan', { t: F.t });
	// 访客 Wi-Fi
	if (h(/访客|客人|客户|朋友|亲戚|同学/) && !hasDev) {
		if (h(/密码|二维码|怎么连|连什么|连哪|扫码|名字|叫什么/) && !h(/改|换|设/)) return D('guestpw');
		if (h(/改|换|设/) && h(/密码|名字|时间|限速/)) return D('go', { p: 'wifi' });
		if (F.q && h(/访客/)) return D('guestpw', { st: 1 });
		if (h(/走了|走啦|回去了|离开|关|停|不用|断|禁/)) return D('unguest');
		if (h(/开|来|要(?:上|连|用)网|连网|连wifi|启动|启用|用网/) || c === '访客wifi' || c === '访客') return D('guest', { t: F.t });
	}
	// 指示灯
	if (h(/(?:客厅|书房|卧室|厨房|房间|床头|阳台|厕所|走廊|大厅|餐厅|台|吊|吸顶|小夜)(?:里)?的?灯/) && !h(/路由器|指示灯/)) return D('cant');
	if (h(/指示灯|灯(?!泡)/) && !(hasDev && kgType(c) && !h(/指示灯/))) {
		if (h(/太亮|刺眼|晃眼|好亮|亮瞎|影响睡|亮着睡/) || (h(/关|灭|熄|不要亮|别亮|黑|别让.*亮|不让.*亮/) && !h(/不(?:要|用)关|别关/))) return F.q && h(/吗/) && !h(/能|可以/) ? D('go', { p: 'svcsw' }) : D('ledoff'); if (h(/开|亮|点/)) return D('ledon');
	}
	// 重启
	if (h(/重启/)) {
		if (F.q || h(/多久|几次|上次|上回|昨天|什么时候|刚才重启|自己重启|自动重启|老(?![妈爸婆公人大二师])|总|经常|又|多长|要多久/)) return D('uptime', { re: 1 });
		if (px) return D('pxre'); if (hasDev || h(/光猫|猫|电视|手机|电脑/)) return D('cant');
		if (h(/路由器|网|wifi|系统|机器|设备/)) return D('reboot'); return D('reboot', { or: 'pxre', bare: 1 });
	}
	if (h(/什么时候开的?机|开机(?:多久|多长|几天)|(?:运行|跑|开)了?(?:多久|多长时间|几天)|(?:多久|多长时间)没重?启?关?/)) return D('uptime');
	if (h(/关机|(?:关掉?|关闭|关了|停掉)路由器|路由器(?:关掉?|关闭|关了|断电)/)) return D('off');
	// Wi-Fi 自己
	if (h(/wifi/) && !h(KG_BAD) && !h(KG_NONET) && !site) {
		if (h(/密码|名字?|名称|ssid|叫什么|隐藏|信道|频段|5g|2\.4|穿墙|功率/)) return D('wifipw'); if (h(/关|开|停/) && !hasDev) return D('wifipw', { sw: 1 });
	}
	// 网站、打不开
	if (site) {
		if (h(KG_NOSITE) || h(KG_NONET) || (h(KG_BAD) && !hasDev)) return h(KG_BAD) && !h(KG_NOSITE) ? D('slow', { site }) : D('nosite', { site });
		if (F.polite && !hasDev && !h(/换|切|开|关|禁|屏蔽/)) return D('site', { site }); if (!h(KG_STOPV) || F.q) { if (h(/能|可以|测|试|通|打开|延迟|正常|行不行|吗|访问|看得?了|查/) && !(h(/走代理|直连/))) return D('site', { site }); }
	}
	if (h(/外网|国外|海外|境外/) && (h(KG_NOSITE) || h(KG_NONET))) return D('nosite', {}); if (h(/(?:什么)?网(?:站|页)/) && h(KG_NOSITE)) return D('nosite', {});
	if (h(/外网|国外|海外/) && h(/能|吗|通/)) return D('site', {});
	// App、游戏
	// 订阅、节点
	if (h(/订阅|机场/) || (h(/节点(?:列表)?/) && h(/更新|刷新|拉取|同步/))) { if (h(/剩|还有多少|用了多少|到期|过期|流量|几天|什么时候|够/)) return D('subinfo'); if (h(/地址|链接|网址/) && h(/换|改|变了|更新/)) return D('subed'); if (h(/添|加(?!密|速|载)|新增|导入|录入|新建/) && !h(/删|去掉|移除/)) return D('subadd'); if (h(/更新|刷新|拉|同步|升级|重新/) && !F.q) return D('sub'); if (h(/换|改|删/)) return D('go', { p: 'subs' }); return D('subinfo'); }
	if (h(/全局还是|规则还是|直连还是/)) return D('pxstat'); if (h(/模式/) || (h(/^(?:换|切|切换|改|调|用|开|走)?(?:成|到|为)?(?:全局|规则|直连)(?:代理)?$/))) { const md = h(/全局/) ? 'global' : h(/规则|分流/) ? 'rule' : h(/直连/) ? 'direct' : ''; if (F.q || h(/什么模式|哪个模式|哪种|还是/)) return D('pxstat'); if (md) return D('mode', { mode: md }); if (h(/换|切|改|调/)) return D('mode', {}); }
	if (h(/节点|延迟/) || F.nd.l.length || F.nd.rg) {
		if (h(/延迟/) && h(/跳|延迟\D{0,2}\d{3}|高|大/) && !h(/换|切/)) return h(/高不高|多高|多少/) ? D('delay') : D('slow'); if (h(/延迟|测|速度|快不快|哪(?:个|条)?(?:节点)?(?:最)?快|多少毫秒|多快/) && !h(/换|切|选|用(?!.*延迟)|改|挑/) && !h(KG_BAD) && !dv.g.some((g) => g.length === 1 && !dv.all)) return D('delay');
		if (h(/最快|快一?点|快些|最好|好用|稳定|低延迟|延迟最?低|最优|自动|随便|换个|换一个|换掉|给我换|更快|换条|换.{0,3}快|别的节点|其他节点|另一个|不好用|不行/) && !F.nd.rg) return D('best');
		if (F.nd.rg || F.nd.l.length) { if (h(/换|切|用|选|改|走|去|到|连|挂|要/) || c.replace(F.nd.w, '').replace(/节点|的|个|\s/g, '') === '') return (hasDev || (KG_KIN.test(c) && h(/走|用/))) && !h(/^(?:换|切)/) ? D('go', { p: 'split' }) : D('tonode'); if (h(/有|吗|哪些|几个/)) return D('nodes'); }
		if (h(/哪些|几个|列表|有什么|多少个|全部|所有/)) return D('nodes'); if (h(/哪个|什么节点|当前|现在|正在用|用的|走的|哪节点/) && !h(/换|切/)) return D('node');
		if (h(/^(?:换|切换?|改|选)(?:节点)?$/)) return D('best'); if (h(KG_BAD) || h(KG_NOSITE) || h(/挂|坏|失效|不通/)) return D('slow', { nd: 1 });
	}
	// 代理插件
	if (h(/^(?:代理|openclash|插件)\s*(?:又|自己|怎么|好像|突然|老是?|总是?|经常|一直)*\s*(?:停|断|挂|关|掉|崩)了?$/) && h(/了$|怎么|又|自己|突然|好像|老|总|经常|一直/)) return D('slow', { nd: 1 });
	if (px || h(/直连/)) {
		if ((hasDev || F.last) && h(/不走|不要走|别走|直连|绕过|不用代理|不要(?:用)?代理|关掉?代理|不经过/) && !h(/(?:取消|恢复|不要|别).{0,4}(?:直连|不走)/)) return D('bypass');
		if ((hasDev || F.last) && h(/走|用|恢复|开|经过/) && hasDev) return D('unbypass');
		if (F.q || h(/什么状态|状态|正常|在(?:跑|运行)|还(?:在|活着)/)) return D('pxstat'); if (h(KG_BAD) || h(/挂|坏|失效|没用|不行|不好使|出问题|崩|连不上|用不了/)) return D('slow', { nd: 1 });
		if (h(/关|停|退出|禁用|断/) && !h(/别关|不要关|不要停|别停/)) return D('pxoff'); if (h(/开|启动|启用|运行|恢复/)) return D('pxon');
	}
	if (h(/(?:断开|清|关闭|重置|清空|清理|断掉).{0,5}连接/) && !dv.g.some((g) => g.length === 1) || (dv.all && h(/连接/))) return D('conns');
	// 限速
	if (h(/限速|(?:速度|网速)(?:限制|限)|限制(?:一下)?(?:网速|速度|到)|限(?:制)?(?:到|在|成)|网速(?:调|限|降)|降(?:低)?(?:网速|速)|慢一?点/) || (F.rate && hasDev && h(/给|调|设|限|最多|只/))) { if (h(/取消|解除|不限|别限|不要限|不用限|不要限速|关掉?限|去掉|放开|恢复/)) return D('unlimit'); if (F.q) return D('devinfo'); return D('limit', { rate: F.rate }); }
	// 毛病
	if (h(/(?:老(?![妈爸婆公人大二师])|总|经常|一直|时不时|频繁|又|动不动).{0,4}(?:断|掉线|掉)|(?:断|掉)(?:过|了几次|几次|线记录|网记录)|(?:这两天|这几天|昨天|昨晚|最近|今天|刚才|刚刚|半夜|早上).{0,6}(?:断|掉线)/)) return D('outage'); if (h(/掉线/) && F.q) return D('outage');
	if (hasDev && F.q && /(?:断网|暂停|停|禁)了(?:吗|没)/.test(F.raw)) return D('paused');
	const comp = h(/为什么|怎么(?:回事|又|老|总|还|这么|那么)|什么原因|原因/);
	if (h(/^手机/) && !KG_KIN.test(c) && h(KG_NONET)) return D('down', { any: 1 }); if (h(KG_NONET) && !h(/^把|给.*断网|断网(?:了)?吧/) && !(hasDev && h(/^(?:让|给)/)) && !h(/别让|不让|不要让|不许|不准/)) { if (hasDev && h(/断网了/) && !comp && !h(/怎么/)) return D('down', { or: 'pause' }); return D('down'); }
	if (h(KG_BAD) && !h(/^(?:换|暂停|停)/)) return D('slow');
	if (comp && h(/网|wifi/)) return D('slow');
	// 某台设备
	if (hasDev || F.last) {
		if ((m = /(?:改名|重命名|改名字|命名|(?:换|改|起|取)(?:一)?个?名字|名字(?:改|换|叫|设))(?:为|成|叫|做)?(.*)$/.exec(F.raw))) return D('rename', { name: m[1].replace(/^[成为叫做:： ]+/, '').trim() });
		if (h(/在线|在不在|信号|连着|开着|上线了?没|在家|离线|ip(?!ad|hone)|mac(?!book)|地址|信号|网速|多快|什么牌子|型号/) && !h(KG_STOPV)) return D('devinfo');
		if (h(/流量|用了多少|多少g/)) return D('devinfo', { tr: 1 });
		if (h(/在(?:看|干|做|玩|用|上|刷|弄|搞)(?:什么|啥|哪)|(?:看|玩|用|上|刷|访问)了?(?:些)?(?:什么|哪些|多久|多长|几个?小时|几小时)|干(?:了)?什么|用了多久|玩了多久/)) return D('devuse');
		if (F.q && h(/暂停|停|断|禁|恢复/)) return D('paused'); if (F.neg === 'end') return h(/限/) ? D('unlimit') : D('resume'); if (F.neg === 'no') return D('keep');
		if (h(KG_RESV) && !h(/不(?:想)?(?:让|许|准|给|能)|别让|不要让/)) return D('resume');
		if (h(KG_STOPV) || h(/^(?:关|停|断)/) || (F.t && h(/停|断|关|休息|歇/))) return D('pause', { t: F.t });
		if (h(/打开|开$|开了$/)) return D('resume'); if (F.q && h(/怎么样|什么情况|如何/)) return D('devinfo');
	}
	if (h(/(?:哪些|哪个|哪台|谁|什么设备|有没有).{0,8}(?:被)?(?:暂停|停了|断网了|禁)/)) return D('paused');
	if (h(/蹭网|陌生|奇怪的?设备|不认识|新设备|不明|可疑|外人|有人.{0,3}(?:连|用|蹭)了?我|别人(?:在)?(?:用|连)|邻居/)) return D('newdev');
	if (h(/(?:谁|哪台|哪个(?:设备|人)?|什么(?:设备|东西)?|哪些).{0,8}(?:用(?:得|的)?(?:最)?多|流量(?:最)?多|排行|最费|最耗)|流量排行/)) return /现在|正在|此刻/.test(F.raw) ? D('who') : D('traf', { top: 1, ys: h(/昨/), mo: h(/月/) });
	if (h(/(?:谁|哪台|哪个(?:设备|人)?|什么(?:设备|东西)?|哪些|有人).{0,6}(?:用|占|下载|下东西|下片|下电影|上传|抢|吃|跑|看视频|打游戏|拖|霸占)/)) return D('who');
	if (h(/谁(?:还)?在(?:家|线|上网)?$|谁在(?:家|线|上网|连)|(?:在线(?:多少|几)|在线|连着?|连接|联网|连了|有)(?:的)?(?:几|多少|哪些|什么)?(?:个|台)?(?:设备|人)|(?:几|多少|哪些)(?:个|台)?(?:设备|人)|设备列表|(?:多少|几)(?:台|个)$|在线设备|在线的?都?有谁|设备(?:数|都)/) && !h(KG_STOPV)) return D('devs');
	if (h(/流量|用了(?:多少|几个?)(?:g|网)?$|跑了多少/)) return D('traf', { ys: h(/昨/), mo: h(/月/) });
	if (h(/测速|网速|速度|多快|多少m|宽带.*(?:多少|多大)|(?:下|上)行/)) return D('speed');
	if (h(/暂停/) && !hasDev && F.q) return D('paused');
	// 路由器
	if (h(/温度|多少度|热不热|多热|发热|发烫|烫不烫|很烫|好烫|过热|内存|cpu|处理器|负载|闪存|空间|存储|硬盘|占用/)) return D('hw', { w: h(/温|热|烫/) ? 'temp' : h(/内存/) ? 'mem' : h(/cpu|处理器|负载/) ? 'cpu' : h(/闪存|空间|存储|硬盘/) ? 'disk' : '' });
	if (h(/型号|什么路由器|版本|固件(?:是)?什么|什么系统|什么固件|内核/)) return D('info');
	if (h(/(?:公网|外网|出口|我的?|现在的?|本机|wan)?ip(?:地址)?(?:是|多少|在哪|查|归属|$)|查(?:一下)?ip|(?:出口|落地)(?:地址)?(?:在哪|是哪)|ip.*(?:哪|国家)/)) return D('myip');
	if (h(/dns/) && h(/清|刷新|重置|缓存/)) return D('dns'); if (h(/(?:断开|清|关闭|重置|清空|清理|断掉).{0,5}连接/)) return D('conns'); if (h(/连接/) && h(/看|多少|几个|哪些/)) return D('go', { p: 'conn' });
	if (h(/(?:要|需要)(?:处理|注意|看)|通知|提醒|有(?:没有)?(?:什么)?(?:问题|异常|情况|事)|出(?:什么)?(?:问题|事)/)) return h(/通知|提醒|处理|注意/) ? D('todo') : D('stat');
	if (h(/(?:网络?|路由器|家里|一切|现在).{0,6}(?:怎么样|正常|稳定|活着|好吗|好不好|好着|通吗|通不通|还好|行不行|状态|情况|ok|好了吗|如何)|^(?:状态|情况|体检|怎么样|(?:网络?|路由器)?(?:状态|情况)(?:怎么样|如何)|(?:现在)?能上网|网?好了|(?:家里)?网络?好不好?|稳定吗?|还?活着吗?|有网吗|网络?通吗|(?:给我)?报告(?:一下)?(?:情况|状态)?|汇报(?:情况)?|检查(?:一下)?(?:网络?|路由器)?|看看(?:网络?|路由器))$/)) return D('stat');
	// 缺东西的
	if (F.neg === 'no') return D('keep'); if (h(KG_RESV)) return D('resume'); if (h(/^(?:把|给|让)?.*(?:暂停|断网|停网|禁网|不让上网|不许上网|踢)/) && !F.q) return D('pause', { t: F.t });
	return null;
}
// 说的是别的事（问后果、说已经发生的、讲条件、转述）：里面就算有「重启」「暂停」也不做
const KG_NOTCMD = /会不会|(?:需要|必要|用得着|犯得着).{0,14}(?:吗|么|嘛)$|需不需要|有没有必要|用不用|(?:恢复|停|关|开|断|重启|换|放开|打开|关掉)了?没(?:有)?$|(?:问|求|劝)我|问(?:能不能|可不可以|为什么)|(?:合适|有必要|安全|对|值得|划算)吗|偷偷|擅自|居然|竟然|(?:不让|不许|不给|不准|让|叫)我(?!们?(?:的|家|上|用|玩|看|儿子|女儿|孩子))|^(?:是)?谁把|会.{0,6}(?:吗|么)$|能不能好|失败|成功了?吗|没成功|(?:暂停|停|关|重启|断|恢复|切|换)不(?:了|掉)|忘(?:了|记)?关|^(?:昨|前天|半夜|今早|凌晨).*了$|试过|没用$|(?:停|断|关|启)了(?:但|可|却|还|三|两|几|\d)|停不住|没停住|好像|准备|打算|考虑|犹豫|(?:之后|以后|完)(?:会|还|能|要|再|呢|怎么|为什么|电|手|平)|刚(?:刚|才)?.{0,10}(?:完|过|了$)|再不.{1,10}就|要是|如果|假如|万一|除非|不如|应不应该|该不该|要不要|是不是|是谁|谁(?:停|暂停|关|重启|弄|改|动)|说(?:他|她|它|是|要|的)|^我(?:把|刚|已经).*了$|朋友家|别人家|影响|后果|区别|什么意思|好处|坏处|有没有用|到后天|自己(?:重启|断|停|关)|本来|原来是|怀疑|感觉|觉得|好像|似乎|听说|据说|决定/;
const KG_CHAT = [['doing', /^(?:你|かぐや)?(?:在干什么|在做什么|在忙什么|忙(?:什么|不忙)|在不在忙)(?:呢|呀|啊)?$/], ['night', /^(?:晚安|睡了|我(?:要|先)?睡(?:觉)?(?:了|啦)|去睡了|好梦)(?:呀|啦|哦)?$/], ['morning', /^(?:早安|早呀|早啊|早上好呀?|起床了|我醒了)$/], ['love', /^(?:我)?(?:喜欢|爱|想)你(?:了|呀|啊|哦)?$|^(?:你)?(?:喜欢|爱|想)我吗$|做我(?:女朋友|老婆)|嫁给我/], ['cute', /^(?:你)?(?:好|真|太|很|最)?(?:可爱|漂亮|好看|美|萌|聪明|懂事|贴心)(?:了|啊|呀|哦)?$/], ['age', /你(?:几岁|多大了?|什么时候(?:出生|生日)|生日)/], ['where', /你(?:住|在|来自|从)(?:哪|什么地方)/], ['who', /谁(?:做|造|开发|写)(?:的你|了你|你的)|你(?:的)?(?:主人|爸爸|妈妈|作者)/], ['name', /(?:名字|かぐや)(?:是)?(?:什么意思|怎么来|怎么读|怎么念)|为什么叫/], ['eat', /^(?:你)?(?:吃(?:饭)?了(?:吗|没)|饿(?:不饿|了吗)|喜欢吃什么)$|^我(?:好)?饿(?:了|啦)?$/], ['bored', /^(?:我)?(?:好|很|太|真)?无聊(?:啊|呀|了|哦)?$|陪我(?:聊|玩|说)|聊(?:聊)?天|说说话/], ['tired', /^(?:我|今天)?(?:好|很|太|真)?(?:累|困|烦)(?:啊|呀|了|哦|死了)?$/], ['happy', /^(?:我|今天)?(?:好|很|太|真)?(?:开心|高兴)(?:啊|呀|了|哦)?$|^(?:哈哈+|嘿嘿+|嘻嘻+|233+|笑死)$/], ['back', /^(?:我)?(?:回来了|到家了|下班了|放学了)$/], ['out', /^(?:我)?(?:出门了|上班去了|走啦|先走了)$/], ['sorry', /^(?:对不起|抱歉|不好意思)(?:啊|呀)?$/], ['real', /你(?:有感情|会(?:累|难过|生气|做梦)|是真的)/], ['ok', /^(?:哦+|噢+|嗯嗯|知道了|明白了?|了解|懂了|原来如此|这样啊|收到)$/], ['new', /新年快乐|圣诞快乐|节日快乐|生日快乐|中秋快乐|春节快乐|元旦快乐/]];
/* ---- 拆成几小句，一句一句认 ---- */
const KG_VERB = /暂停|停|断|恢复|关|开|换|切|测|查|重启|更新|限|撤|清|看|改|让|不让|别/;
function kgSplit(s) {
	const a = []; s.replace(/、/g, '和').replace(/(?:然后|接着|随后|顺便|顺带|同时|并且|而且|另外|最后|之后)/g, ';').split(/[;；。\n]|\?(?=.)|[,，](?!\s*(?:是|就是))/).forEach((x) => { x = x.trim(); if (!x) return; const p = x.split(/再(?=把|给|帮|暂|停(?!一|半|\d)|关|开|测(?!一?[次遍下]|测)|换|重启|清|更|限)|(?:和|跟|还有|,)(?=(?:把|关|开|打开|关掉|暂停|恢复|测|换|重启|清|更新|限速|断)[^,]{1,})|\s(?=(?:把|停|关|开|打开|关掉|暂停|恢复|测|换|重启|清|更新|限速|切|再))/).filter((y) => y && y.trim()); let ok = p.length > 1 && p.every((y) => KG_VERB.test(y)); if (ok) p.forEach((y) => y.trim() && a.push(y.trim())); else if (/也(?:停|关|断|限|恢复|暂停)/.test(x) && (/\s/.test(x))) x.split(/\s+/).forEach((y) => a.push(y)); else a.push(x); });
	return a;
}
const KG_KNOWN = /添加|导入|录入|新增|新建|链接|网址|各自?|openclash|吃饭|上不了|条|再玩就不行了?|赶紧|重新|更|热不热|那个|以内|在|为止|呢|看完|该|卡|不行|不好用|去掉|调到|调成|调|掉|最新|重置|线|那条|叫什么|显示|无|路由器|主|分流|日本|动画|几点|明|今|晚|一直|着|太晚了|很晚了|该睡觉?了|要睡了|不听话|该写作业了|作业|吃饭了|声音|太吵|好吵|朋友|同学|亲戚|来玩|呢|嘛|哈|呀|噢|哦|啦|哟|咯|喔|吵|好吗|行吗|好不好|谢谢|麻烦|一次|其他|剩下|地址|太|好|很|刺眼|晃眼|睡不着|晚上|路由|机场|列表|信号|歇|锁|线路|最低|最好|稳定|延迟|自动|随便|挑|另|清理|拉|断|解禁|通网|放|出来|灭|熄|亮|点亮|开放|启|兆|下载|上传|最多|慢|走|同步|检查|就|啦|绕过|经过|退出|使用|那|这|该|吃|手机|平板|电视|电脑|客厅|结束|解|撤|家|前|所|暂停|停掉|停用|停止|停了?|断网|断开|断掉|切断|禁网|禁止|禁用|封掉|屏蔽|踢掉|踢下线|踢|拉黑|掐断|掐|别让|不让|不许|不准|不给|不能|不要让|不要|不用|没收|休息|下线|恢复|解除|解封|放开|放行|允许|继续|取消|让|给|把|将|对|上网|连网|联网|用网|网络|网速|网|打开|开启|开了?|关掉|关闭|关了?|启动|启用|运行|重启|路由器|wifi|访客|客人|来了?|走了?|指示灯|灯|太亮|代理|openclash|插件|限速|限制|限|速度|到|成|为|换|切换|切|改|用|选|最快|快一?点|的|了|吗|呢|吧|啊|一下|下|节点|模式|全局|规则|直连|设备|那台|这台|那个|这个|它|他|她|台|个|都|也|就|先|请|帮我|我|你|想|要|能|可以|不|别|又|还|和|跟|再|多|加|只|所有|全部|家里?|现在|马上|立刻|今天|晚上?|早上?|时间|订阅|更新|刷新|清空?|缓存|dns|连接|所有|孩子|小孩|吃饭|写作业|睡觉|该|太晚|玩|看|了|\s|,|\.|\?|~|-/g;
// 认出来的字都去掉，还剩几个字：剩得多说明话里有没听懂的，不能就这么做
function kgLeft(c, F, a) {
	let s = c; if (/^(?:rename|teach|save|forget)$/.test(a && a.i)) return 0; for (const w of (F.dv.w + ' ' + (F.nd.w || '')).split(/\s+/).sort((x, y) => y.length - x.length)) if (w) s = s.split(w).join(' ');
	if (F.dv.g.length === 1 && F.dv.g[0].length === 1) s = s.replace(kgNorm(F.dv.g[0][0].name), ' ');
	let x = 0; const fam = { led: /指示灯/, guest: /访客/, re: /重启/, sp: /测速/, sub: /订阅/, md: /模式/ }, own = { ledoff: 'led', ledon: 'led', guest: 'guest', unguest: 'guest', reboot: 're', pxre: 're', speed: 'sp', sub: 'sub', mode: 'md', best: 'sp', sched: 're' }; if (a) for (const k in fam) if (fam[k].test(c) && own[a.i] !== k) x += 4; if (a && /^(?:led|guest|unguest|reboot|px|speed|sub|mode|best)/.test(a.i) && F.dv.g.length && F.dv.g.some((g) => g.length === 1) && !F.dv.all) x += 2;
	s = s.replace(KG_KIN, ' ').replace(KG_KNOWN, '').replace(/[a-z0-9]+/g, 'x'); return s.length + (a && /[dc]/.test((KG_I[a.i] || {}).k) ? x : 0);
}
function kgClause(raw, ctx, from) {
	let c = raw.trim(); const F = { raw: from || raw }; let p;
	do { p = c; c = c.replace(KG_FILL, (m) => (/^(?:能|可以|你|你能|现在|想|我要|再帮我)$/.test(m) && c.length - m.length < 2 ? m : '')).trim(); } while (c !== p && c); if (!c) c = raw.trim();
	F.ask = /\?|吗|嘛$/.test(c); c = c.replace(KG_TAIL, '') || c;
	F.polite = /^(?:能否|可否|可以|能|你能)/.test(raw.trim()) || /(?:[^还]好吗|(?:^|[^运进])行吗|可以吗|[^好]好不好|行不行)\W*$/.test(raw);
	F.how = /怎么(?!感觉|觉得|[^,\s]{1,5}了(?:$|[\s,?])|.{1,3}不(?:了|到|上|出|动|见)|样|回事|连|办|又|老|总|还|这么|那么|上不|打不|连不|不|没|了|都|啦|会|突然|样)|如何(?!了|$)|怎样(?:才|能|设|改|开|关|可以|让|把)|怎么(?:让|把|可以)|教我|怎么(?:才)?能|怎样(?=暂停|停|关|开|换|重启|限|恢复)/.test(c) && !/怎么(?:关|停|断|灭|开|换|重启)了/.test(c);
	F.q = !F.polite && (/(?:了|着|过|中)(?:吗|没有?|嘛)$|是不是|是否|有没有|(?:什么时候|几点).*的$|多少|几个|几台|哪|什么|吗|谁|没有?$|怎么样|多久/.test(raw.replace(/[?？\s]+$/, '')) && !/^(?:把|给|让|别让|不让)/.test(c));
	F.neg = /(?:别|不用|不要|不必|无需|取消|甭|先不)(?:再)?(?:继续)?.{0,8}(?:暂停|停|断网|断|限速|限|禁|关)(?:.{0,8})了$|(?:不用|别|不要)(?:再)?(?:停|断|限|禁|关)(?:网|速)?了/.test(c) ? 'end' : /不能(?:再)?(?:停|断网?|关|重启|限)|不可以(?:停|断|关|重启|限)/.test(c) ? 'no' : /^(?!.*(?:不要|别|不用)限速)(?:.{0,8})(?:别|不要|不用|先别|千万别|不想|不准备|甭)(?:再)?(?:把|给)?[^了\s,]{0,6}(?:暂停|停|断网?|重启|换|切|关|开|限|动|改|清|更新|测)/.test(c) && !/(?:不要|别)让/.test(c) ? 'no' : '';
	F.rep = /每(?:天|晚|日|周|个?星期|早|到)|天天|定时|定期|到点|工作日|周末|周[一二三四五六日天]|星期[一二三四五六日天]|以后(?:都|每|晚|平时)|自动(?=.{0,8}(?:重启|关|开|断|停|灭))|平时/.test(c);
	const T = kgTime(c, ctx.now); let b = c;
	if (T.t && !(T.day && !/停|断|关|让|不|访客|到|休息|歇|玩|用网|上网|恢复/.test(c)) && !(T.t.def && T.t.min && /等/.test(c))) { F.t = T.t; F.at = T.at; b = T.r; }
	{ const z = c.replace(/^(?:先|请|把)+/, ''), vi = z.search(/暂停|停|断|关|重启|恢复|开(?!始)|不(?:让|准|许|能)/), tm = T.t ? z.length - z.replace(/^.*?(?=[\d一二两三四五六七八九十半今明后凌早上中下晚夜])/, '').length : -1; F.later = /(?:分钟|小时|天)(?:以|之)?后|^(?:再)?过.{1,6}(?:分钟|小时|天)|(?:等会儿?|待会儿?|过会儿?|一会儿?|等一?下)(?:再|就|给|把|帮|重启|关|停|换|断)|晚点|等.{1,8}(?:再|以后|之后)|^等到.{1,8}(?:把|给|就|停|断|关|开|重启|恢复)/.test(c) || (T.t && T.t.to && !T.day && vi > tm && ((T.at && !/到|至|之前|以前/.test(c)) || /(?:到|至).{2,8}(?:就|再|开始)/.test(c))) || (T.day && /明天|明早|明晚|后天/.test(c) && !/到|至/.test(c) && /重启|关灯|开|换/.test(c)); }
	const R = kgRate(b) || (/限|网速|速度|带宽/.test(b) && !F.t && (() => { const m = /(?:到|成|为|在|至|限速?|不超过|别超过|最多|最高)\s*(\d{1,4})(?=$|[\s,?吧就以左])/.exec(b); return m && +m[1] ? { v: +m[1], r: b.replace(m[0], ' 限速 ') } : null; })()); if (R && !/5g|2\.4/.test(b)) { F.rate = { v: R.v, up: R.up, dn: R.dn }; b = R.r; }
	const am = KG_APP.exec(b); if (am) F.app = am[0];
	for (const s of KG_SITE) if (s[2].test(b)) { F.site = s[0]; break; } if (!F.site) { const m = /([a-z0-9-]+\.)+(?:com|net|org|cn|io|ai|tv|me|co|jp|hk|tw|app|dev)\b/.exec(b); if (m) F.site = m[0]; }
	let db = b; if (/指示灯/.test(db)) db = db.replace(/指示灯/g, ' '); if (F.app) db = db.replace(/游戏(?!机)/g, ' ');
	F.dv = kgDevs(db.replace(/(?:看|刷)电视剧/g, ' ').replace(/((?:改|换|起|取|命)(?:个)?名(?:字)?|重命名)(?:叫|为|成|做)?.*$/, '$1').replace(/(名(?:字|称)?)(?:给我|帮我)?(?:改|换|设|叫)+(?:成|为|叫|做)*.*$/, '$1').replace(/((?:备注|标记|以后(?:就)?叫|改叫)).*$/, '$1'), ctx); F.nd = kgNode(b, ctx);
	if (F.nd.w && F.dv.g.length && !kgType(b) && !KG_KIN.test(b)) F.dv = { g: [], w: '', q: '' };
	F.last = !F.dv.g.length && !F.dv.q && ctx.last && ctx.last.dev && /它|那台|那个|这个|刚才的?那|刚刚那|(?:^|把|给|让|对)他(?!们)|(?:^|把|给|让|对)她(?!们)/.test(b);
	F.of = /撤|还原|改回|换回|取消|变回|恢复/.test(b) ? ['pause', /暂停|停|断网/, 'limit', /限速/, 'guest', /访客/, 'ledoff', /灯/, 'tonode', /节点/, 'mode', /模式/, 'bypass', /代理|直连/, 'rename', /名/].reduce((o, x, i, A) => o || (i % 2 && x.test(b) ? A[i - 1] : ''), '') : '';
	if (F.how) {
		const G = Object.assign({}, F, { q: false, how: false, neg: '' }), a = kgRule(b.replace(/怎么(?:样)?(?:才)?(?:能)?(?:去)?|如何|怎样(?:才能?)?|教我|设置(?=限|定)/g, ' ').replace(/^\s+/, '').trim() || b, G, ctx);
		if (a && KG_I[a.i] && !/^[m]$/.test(KG_I[a.i].k)) return { a: { i: a.i, how: 1, p: a.p || KG_I[a.i].p, dev: undefined }, F, left: 0 }; if (a && a.i === 'help') return { a, F, left: 0 };
	}
	const a = kgRule(b.trim() || c, F, ctx); return { a, F, left: a ? kgLeft(b, F, a) : 99 };
}
// 把设备、节点填进去：对得上一台就定，好几台就让他点，没说就问
const kgSure = (g) => g.length === 1 && !g.lo;
function kgFill(a, F, ctx) {
	const I = KG_I[a.i], need = I.need; if (a.how) return a; let dev = null;
	if (a.any) { delete a.any; return a; } const takes = need === 'dev' || /^(?:devinfo|devuse|down|slow|paused|app|plan|traf)$/.test(a.i);
	if (takes) {
		if (F.dv.all) { dev = F.dv.g.map((g) => g[0]); a.all = 1; if (F.dv.ex) a.ex = F.dv.ex.map((d) => d.mac); }
		else if (/^(?:down|slow)$/.test(a.i) && F.dv.g.some((g) => g.length > 1) && !KG_KIN.test(F.raw)) { /* 不挑 */ }
		else if (F.dv.g.length) {
			// 对得上的直接用；好几台、名字对不上的一组一组问，不替他挑
			const G = I.k !== 'r' ? F.dv.g : [].concat.apply([], F.dv.g.map((g) => (g.lo && (g.pl || g.length === 1) ? g.map((d) => [d]) : [g]))), one = G.filter(kgSure).map((g) => g[0]), many = G.filter((g) => !kgSure(g));
			if (many.length) { a.pick = many[0]; a.unk = many[0].lo; if (one.length) a.with = one.map((d) => d.mac); if (many.length > 1) a.more = many.slice(1).map((g) => [g, g.lo]); } else dev = one; if (F.dv.q) a.miss = F.dv.q;
		}
		else if (F.last || (need === 'dev' && ctx.last && ctx.last.dev && !F.dv.q && F.raw.length < 12 && !KG_KIN.test(F.raw))) dev = (ctx.devs || []).filter((d) => ctx.last.dev.indexOf(d.mac) >= 0);
		if (dev && dev.length) a.dev = dev.map((d) => d.mac);
		if (need === 'dev' && !a.dev && !a.pick) { a.ask = 'dev'; if (F.dv.q) a.unk = F.dv.q; else { const k = KG_KIN.exec(F.raw); if (k) a.unk = k[0]; } }
	}
	if (a.i === 'tonode') { if (F.nd.l.length === 1) a.node = F.nd.l[0]; else if (F.nd.l.length) { a.nodes = F.nd.l; a.rg = F.nd.rg; } else { a.ask = 'node'; a.unk = F.nd.rg; } }
	if (a.i === 'mode' && !a.mode) a.ask = 'mode'; if (a.i === 'limit' && !a.rate) a.ask = a.ask || 'rate'; if (a.i === 'rename' && !a.name) a.ask = a.ask || 'name';
	if (a.i === 'fix') { if (F.dv.g.length) { const g = F.dv.g; if (g.every(kgSure)) a.dev = g.map((x) => x[0].mac); else { a.pick = g.filter((x) => !kgSure(x))[0]; a.unk = a.pick.lo; delete a.dev; } } else delete a.dev; if (a.nd) { delete a.nd; if (F.nd.l.length && !F.dv.g.length) { a.nodes = F.nd.l; } } if (!a.t) delete a.t; }
	if (a.i === 'undo' && F.dv.g.length) a.dev = [].concat.apply([], F.dv.g).map((d) => d.mac);
	for (const k in a) if (a[k] === undefined || a[k] === false || a[k] === '' || a[k] === null) delete a[k];
	return a;
}
/* ---- 最像哪句（听不懂时用） ---- */
function kgBi(s) { const o = {}; s = s.replace(/[\s,?.]/g, ''); for (let i = 0; i < s.length; i++) { o[s[i]] = (o[s[i]] || 0) + 0.5; if (i) { const b = s[i - 1] + s[i]; o[b] = (o[b] || 0) + 1; } } return o; }
function kgSim(a, b) { let x = 0, na = 0, nb = 0; for (const k in a) { na += a[k]; if (b[k]) x += Math.min(a[k], b[k]); } for (const k in b) nb += b[k]; return na + nb ? 2 * x / (na + nb) : 0; }
let KG_EX = null;
function kgNear(s) {
	if (!KG_EX) { KG_EX = []; for (const i in KG_I) (KG_I[i].x || []).forEach((x) => KG_EX.push([i, kgBi(kgNorm(x))])); }
	const b = kgBi(s), o = {}; for (const e of KG_EX) { const v = kgSim(b, e[1]); if (v > (o[e[0]] || 0)) o[e[0]] = v; }
	return Object.keys(o).map((i) => [i, o[i]]).sort((x, y) => y[1] - x[1]).filter((x) => x[1] > 0.16 && KG_I[x[0]].k !== 'm').slice(0, 3);
}
/* ---- 猜意思用的小模型：把设备、时间、网速、节点、网站换成记号，再看一个字、两个字、三个字的组合 ---- */
let KG_MK = null;
function kgMask(s, ctx) {
	if (!KG_MK) {
		const kin = KG_KIN.source.replace(/\?/g, '') , ty = KG_TYPE.map((t) => t[1].source).join('|'), room = '客厅|卧室|主卧|次卧|书房|厨房|阳台|房间|门口|楼上|楼下|公司|家里';
		const own = '(?:我(?:的|家)?|他的?|她的?|那台|这台|那个|这个|旧|新|大|小|老大|老二|老妈|老爸|我妈|我爸|我儿子|我女儿|我老婆|我老公)?';
		KG_MK = {
			d: new RegExp('(?:' + own + '(?:(?:' + room + '|' + kin + '|苹果|小米|红米|华为|荣耀|三星|一加|联想|戴尔|惠普|任天堂|索尼|安卓)的?)*(?:' + ty + ')(?:们|\\d{1,2})?)|(?:我家?)?(?:' + kin + ')(?:们)?|熊孩子|老妈|老爸|(?:他们?|她们?|它)(?=$|[^说的家])|那台|这台', 'g'),
			n: new RegExp('(?:' + KG_REG.map((r) => r[1].source.replace(/\(\?=[^)]*\)/g, '').replace(/\(\?![^)]*\)/g, '')).join('|') + '|深港|沪日|狮城)(?:家宽|专线|原生|高速)?\\s*\\d{0,2}号?', 'g'),
			w: new RegExp(KG_SITE.map((r) => r[2].source).join('|') + '|(?:[a-z0-9-]+\\.)+(?:com|net|org|cn|io|ai|tv|me|co|jp|hk|tw|app|dev)', 'g'), a: new RegExp(KG_APP.source, 'g'),
			r: /(?:\d+(?:\.\d+)?|[一二两三四五六七八九十百]+)\s*(?:mb\/s|mbps|兆每秒|m\/s|kb\/s|mb|k|m|兆)(?![a-z])/g,
		};
	}
	let o = ' ' + s + ' '; const M = KG_MK;
	for (const d of ctx.devs || []) { const n = kgNorm(d.name); if (n.length > 1) o = o.split(n).join('D'); }
	o = o.replace(M.w, 'S').replace(/(?:看|刷)?(?:电视剧|视频|直播)/g, (m) => m).replace(M.a, (m) => (/视频$|动画片?$/.test(m) ? m : 'A')).replace(M.d, 'D').replace(M.r, 'R');
	// 时间：到几点 U，多久 T
	for (let i = 0; i < 3; i++) { const m = KG_RT.at.exec(o); if (!m || /^\s*$/.test(m[4])) break; o = o.replace(m[0], 'U'); }
	for (const k of ['d1', 'd2', 'd3', 'd4', 'd5', 'd6']) o = o.replace(KG_RT[k], 'T');
	o = o.replace(/([有几一两二三四五六七八九十多哪每某另第\d]\s*)台(?![湾灣北]|家宽|高速)/g, '$1\u0001').replace(M.n, 'N').replace(/\u0001/g, '台').replace( // 「有台设备」「两台手机」的台不是台湾
		/(?:D(?:和|跟|与|、|,|\s)?)+D/g, 'D').replace(/[?？.。!,，~\s]+/g, ' ').replace(/(\d+)/g, '#');
	return '<' + o.trim() + '>';
}
/* ---- 猜意思的小模型（kg.bin，约 100 KB，打开 AI 对话时才下）：规则没见过的说法靠它。
   训练的说法、程序在内部仓库 tools/1224/kaguya/；没下到就只用规则，照样能用 ---- */
let KG_M = null;
function kgLoad(buf) {
	const u = new Uint8Array(buf), dv = new DataView(buf); if (u[0] !== 75 || u[1] !== 71 || u[2] !== 49) return false;
	const n = dv.getUint32(4, true); let t = ''; for (let i = 0; i < n; i++) t += String.fromCharCode(u[8 + i]);
	const h = JSON.parse(t), o = 8 + n, z = h.B * h.D / 2; KG_M = { B: h.B, D: h.D, L: h.L, s: h.s, w: h.w, b: h.b, E: u.subarray(o, o + z), W: new Int8Array(buf.slice(o + z)) }; return true;
}
// 换好记号的一句话 → [[意思, 把握], …]，把握大的在前
function kgGuess(m) {
	const M = KG_M, C = M.L.length, v = new Float32Array(M.D), seen = {}; let k = 0;
	for (let n = 1; n < 4; n++) for (let i = 0; i + n <= m.length; i++) {
		let h = 2166136261; for (let j = 0; j < n; j++) h = Math.imul(h ^ m.charCodeAt(i + j), 16777619) >>> 0; h = (h ^ (h >>> 15)) >>> 0; h %= M.B;
		if (seen[h]) continue; seen[h] = 1; k++; const o = h * M.D; for (let d = 0; d < M.D; d++) { const x = M.E[(o + d) >> 1]; v[d] += (((o + d) & 1 ? x & 15 : x >> 4) - 8) * M.s[d]; }
	}
	const r = []; let mx = -1e9; for (let c = 0; c < C; c++) { let z = M.b[c]; for (let d = 0; d < M.D; d++) z += v[d] / Math.sqrt(k || 1) * M.W[d * C + c] * M.w[d]; r.push([M.L[c], z]); if (z > mx) mx = z; }
	let t = 0; r.forEach((x) => { x[1] = Math.exp(x[1] - mx); t += x[1]; }); r.forEach((x) => { x[1] /= t; }); return r.sort((a, b) => b[1] - a[1]);
}
/* ---- 同音字：语音输入和拼音打字最常见的错 ---- */
const KG_KEY = ['暂停', '恢复', '平板', '手机', '电视', '电脑', '设备', '限速', '网速', '测速', '延迟', '节点', '切换', '香港', '日本', '台湾', '新加坡', '美国', '访客', '密码', '指示灯', '关灯', '重启', '路由器', '订阅', '更新', '代理', '直连', '全局', '规则', '流量', '在线', '断网', '上网', '打开', '关掉', '关闭', '取消', '撤回', '撤销', '温度', '内存', '网络', '最快', '孩子', '小孩', '信号', '网站', '谷歌', '抖音', '游戏', '连接', '分钟', '小时', '模式'];
let KG_PY = null;
function kgSound(s) {
	if (!KG_PY) { KG_PY = {}; KG_HOMO.split(' ').forEach((g) => { const m = /^([a-z]+)(.*)$/.exec(g); if (m) for (const c of m[2]) KG_PY[c] = m[1]; }); }
	for (const c of '从丛葱匆聪冲充虫崇宠重') KG_PY[c] = 'con';
	let o = s; const P = KG_PY, py = (c) => P[c] || c;
	for (const w of KG_KEY) { const k = [...w].map(py).join('|'), n = [...w].length; for (let i = 0; i + n <= o.length; i++) { const x = o.slice(i, i + n); if (x !== w && !(x.slice(-1) === '似' && o[i + n] === '的') && [...x].map(py).join('|') === k && !KG_KEY.some((z) => o.slice(Math.max(0, i - 1), i + n + 1).indexOf(z) >= 0)) o = o.slice(0, i) + w + o.slice(i + n); } }
	return o;
}
function kgTaught(s, ctx) {
	const z = (x) => kgNorm(x).replace(KG_TAIL, '').replace(/[\s,?.]/g, ''), a = z(s); let best = null;
	for (const t of ctx.taught || []) for (const y of t.say || []) { const b = z(y); if (!b) continue; const T = kgTime(a, ctx.now), T2 = kgTime(b, ctx.now), q = (x) => x.replace(/\s|休息|歇/g, ''), eq = a === b || ((T.t || T2.t) && q(T.r) === q(T2.r) && q(T.r).length > 1) || a.replace(KG_FILL, '') === b.replace(KG_FILL, ''); if (eq) best = { t, tm: T.t && JSON.stringify(T.t) !== JSON.stringify(T2.t) ? T.t : null }; }
	return best;
}
function kgTry(s, ctx) {
	const t0 = /^(?:教你|教她|记住|以后|从现在起|下次|我说|把?刚才|把?刚刚)|就是|等于|意思是|忘掉|忘记/.test(s) ? kgClause(s, ctx, s) : null; if (t0 && t0.a && /^(?:teach|save|forget)$/.test(t0.a.i)) return { acts: [Object.assign(t0.a, { l: 0 })], left: 0, bad: 0, n: 1 };
	const cl = kgSplit(s), acts = []; let left = 0, carry = null, bad = 0, C = ctx;
	for (let i = 0; i < cl.length; i++) {
		const one = cl.length === 1 ? s.replace(/[;；。]+$/, '') : cl[i]; let r = kgClause(one, C, one);
		// 「暂停平板，电视」「平板，停半小时」：只有名字没有动作的，跟旁边那句合起来
		if (!r.a && cl.length > 1 && (r.F.dv.g.length || r.F.t) && kgLeft(one, r.F) < 3) { if (acts.length && KG_I[acts[acts.length - 1].i].need === 'dev') { const p = acts[acts.length - 1]; if (r.F.dv.g.length) { const y = r.F.dv.g.filter(kgSure).map((g) => g[0].mac), z = r.F.dv.g.filter((g) => !kgSure(g)); if (y.length) { if (p.pick) p.with = (p.with || []).concat(y); else p.dev = (p.dev || []).concat(y); } if (z.length) { if (!p.pick) { p.pick = z.shift(); p.unk = p.pick.lo; if (p.dev) { p.with = p.dev; delete p.dev; } } if (z.length) p.more = (p.more || []).concat(z.map((g) => [g, g.lo])); } if (p.ask === 'dev') delete p.ask; } if (r.F.t && !p.t) p.t = r.F.t; continue; } carry = (carry ? carry + '和' : '') + one; continue; }
		if (carry) { const j = kgClause(carry + ' ' + one, C, carry + ' ' + one); if (j.a) r = j; carry = null; }
		if (!r.a) { if (/^(?:太晚了|很晚了|该睡觉?了|要睡了|吃饭了|不早了|作业没写|孩子不听话|我出门了|辛苦你|好的?|对了|那个|嗯|是这样|老师说.*)$/.test(one)) continue; bad++; left += one.length; continue; }
		const a = kgFill(r.a, r.F, C); acts.push(a); left = Math.max(left, r.left); a.l = r.left; if (a.dev && KG_I[a.i].k === 'd') C = Object.assign({}, C, { last: { i: a.i, dev: a.dev } });
	}
	return { acts, left, bad, n: cl.length, carry };
}
/* ---- 规则和小模型合起来定 ---- */
const kgAct = (i) => /[dc]/.test((KG_I[i] || {}).k);
// 小模型认出意思，规则没认出来：把这个意思要的东西从话里找齐
function kgMake(i, s, ctx) {
	const F = kgClause(s, ctx, s).F, c = s, h = (re) => re.test(c), a = { i }; let m;
	if (i === 'pause' || i === 'guest' || i === 'plan' || i === 'sched') a.t = F.t;
	if (i === 'limit') a.rate = F.rate;
	if (i === 'mode') a.mode = h(/国内.{0,8}(?:直连|不走|别走|不用)|只(?:让|有)?国外/) ? 'rule' : h(/全局|(?:都|全部?)(?:给我)?走代理|走代理/) && !h(/(?:别|不|关掉?).{0,3}(?:全局|走代理)/) ? 'global' : h(/规则|分流/) ? 'rule' : h(/直连|(?:别|不)走代理/) ? 'direct' : '';
	if (i === 'rename') { m = /(?:改名字?|重命名|命名|备注|名字(?:改|换)?|起名|取名|改|换个?名字?|以后(?:就)?|标记?|叫|存|记)?(?:叫做|叫|为|成|做)\s*(.{1,20})$/.exec(F.raw) || /(?:备注|改名|重命名|名称改)\s*(.{1,20})$/.exec(F.raw); a.name = m ? m[1].replace(/^[成为叫做:： ]+/, '').replace(/(?:吧|好了|谢谢|个?名字?)$/, '').trim() : ''; }
	if (i === 'app') { a.app = F.app || (h(/短视频/) ? '短视频' : h(/游戏/) ? '游戏' : ''); }
	if (i === 'site' || i === 'nosite' || i === 'slow') { if (F.site) a.site = F.site; }
	if (i === 'hw') a.w = h(/温|热|烫|多少度|几度|散热/) ? 'temp' : h(/内存/) ? 'mem' : h(/cpu|处理器|负载/) ? 'cpu' : h(/闪存|空间|存储|硬盘|磁盘/) ? 'disk' : '';
	if (i === 'sched') a.w = h(/灯/) ? 'led' : h(/wifi/) ? 'wifi' : 'reboot';
	if (i === 'traf') { a.ys = h(/昨/); a.mo = h(/月/); a.top = h(/谁|哪台|哪个|排/); }
	if (i === 'uptime') a.re = h(/重启|重开/);
	if (i === 'wifipw') a.sw = h(/关|开|停/) && !h(/密码|名|信道|二维码/);
	if (i === 'guestpw') a.st = h(/开着|开没|关了没|还在/) && !h(/密码|码/);
	if (i === 'go') { const g = KG_PG.find((x) => x[1].test(c)); a.p = g ? g[0] : h(/装|下载/) ? 'store' : h(/备份|更新|反馈|客服|开发者/) ? 'more' : h(/密码|头像|家人|账号/) ? 'me' : ''; }
	if (i === 'web') a.q = F.raw.replace(/^(?:帮我|给我|请|麻烦|你|能否|可否|去|在|上)*(?:网上|上网)?(?:搜索|搜一?搜|搜一?下|搜搜看?|搜|查一?查看?|查一?下|百度一?下|google一?下|找一?下|了解一?下|科普一?下)[,: ]*/, '').trim();
	if (i === 'chat') { const t = KG_CHAT.find((x) => x[1].test(F.raw.replace(/[?\s]/g, ''))); a.t2 = t ? t[0] : /累|困|忙/.test(F.raw) ? 'tired' : /无聊|聊|唠|说说/.test(F.raw) ? 'bored' : /睡|晚安/.test(F.raw) ? 'night' : 'ok'; }
	if (i === 'care') a.hard = h(/不想活|想死|自杀|死了算|结束|撑不/);
	if (i === 'tonode' && !F.nd.rg && !F.nd.l.length) a.i = 'best';
	return { a: kgFill(a, F, ctx), F };
}
function kgSmart(s, ctx, R) {
	const G = kgGuess(kgMask(s, ctx)), top = G[0][0], p = G[0][1], px = (G.find((x) => x[0] === 'x') || [0, 0])[1]; let r0 = R.acts[0] || R.was, ri = r0 && r0.i; const done = (st, x) => Object.assign({ st, acts: [], alts: [], g: top, p: +p.toFixed(2) }, x || {});
	const alts = () => { const o = []; if (ri && KG_I[ri] && KG_I[ri].k !== 'm') o.push(ri); G.slice(0, 4).forEach((x) => { if (x[1] > 0.05 && x[0] !== 'x' && KG_I[x[0]] && KG_I[x[0]].k !== 'm' && o.indexOf(x[0]) < 0) o.push(x[0]); }); return o.slice(0, 3); };
	// 聊天本身的（撤回、好、不对是电视、教一句…）、好几件事、话里点了「别」「等会儿」的：规则说了算
	if (ri === 'keep' && R.st === 'do' && p > 0.9 && /^(?:pxoff|ledoff|unguest)$/.test(top) && /(?:别|不要|不用|不)(?:再)?(?:开|亮)/.test(s)) { R = { st: 'guess', acts: [], alts: [] }; r0 = ri = undefined; }
	// 6.7 第 33 项：添加订阅、更换地址只弹表单，不动别的，小模型也没学过这两样：规则听出来的就算
	if (R.st === 'do' && R.acts.length === 1 && /^sub(?:add|ed)$/.test(ri)) return /(?:别|不要|不用|不想)(?:再|给我|帮我)*(?:添|加|换|改|导)/.test(s) ? done('do', { acts: [{ i: 'keep', k: 'm' }] }) : R;
	// 「代理断了」「又断了」是在说用不了，不是叫她停（小模型会听成停止代理）
	if (R.st === 'do' && R.acts.length === 1 && ri === 'slow' && r0.nd && !r0.how && (top === 'pxoff' || !kgAct(top)) && /^(?:怎么|我的?|这个)?(?:代理|openclash|插件).{0,8}(?:断|挂|掉|崩|停|连不上|用不了|失效)了?$/.test(s) && !/把|关|别|不要/.test(s)) return R;
	if (R.st === 'do' && ri === 'forget' && /^(?:帮我|给我|把)*(?:删掉?|删除|去掉|移除)(?:这个|那个|一个|个)?(?:订阅|机场)|^(?:把)?(?:订阅|机场)(?:删|去掉|移除)/.test(s)) return done('do', { acts: [{ i: 'go', k: 'p', p: 'subs' }] });
	if (R.st === 'do' && ri && /^(?:fix|yes|no|pickn|later|keep|forget|save|care)$/.test(ri)) return R;
	if (ctx.pend && /^(?:yes|no|stop|pickn)$/.test(ri || '')) return R;
	if (R.acts.length > 1 && /^(?:do|pick|ask)$/.test(R.st)) {
		// 拆成几件事，可是有一件缺东西、或者自相矛盾（又停又恢复同一台）：多半是一件事分两截说的
		const mine = R.acts.filter((a) => a.i === top), odd = R.acts.some((a) => a.ask) || ['pause:resume', 'limit:unlimit', 'pxon:pxoff', 'ledon:ledoff', 'guest:unguest', 'bypass:unbypass'].some((x) => x.split(':').every((i) => R.acts.some((a) => a.i === i)));
		// 「路由器重启下吧 卡死了」「客人要连网 密码多少」：另一截是在说原因
		const why = mine.length === 1 && p > 0.6 && R.acts.every((a) => a.i === top || /^(?:slow|down|nosite|stat)$/.test(a.i) || (a.i === 'guest' && top === 'guestpw'));
		if (!mine.length && p > 0.85 && top !== 'x') { R = { st: 'guess', acts: [], alts: [] }; r0 = ri = undefined; }
		else return !odd && !why ? R : mine.length === 1 && p > 0.6 ? done(mine[0].ask ? 'ask' : mine[0].pick ? 'pick' : 'do', { acts: mine }) : done('guess', { alts: alts() });
	}
	if (R.st === 'do' && r0.how) { if ((KG_I[ri] || {}).k === 'p') { delete r0.how; if (ri === 'go' && !r0.p) return R; } return R; }
	let cl = kgClause(s, ctx, s).F, tail = s;
	// 「节点好像挂了 换一个」：前面是在说情况，后面才是叫她做的；要不要拦看后面那截
	if (kgAct(top)) { const ps = s.split(/[,;。\s]+/).filter((x) => x.length > 1); if (ps.length > 1) for (let i = ps.length - 1; i >= 0; i--) { const z = ps[i], g = kgGuess(kgMask(z, ctx))[0]; if (!(g[0] === top && g[1] > 0.5) && !(p > 0.9 && /重启/.test(z) && /^(?:reboot|pxre)$/.test(g[0]) && /^(?:reboot|pxre)$/.test(top))) continue;
		const f = kgClause(z, ctx, z).F; if (f.neg !== 'no' && !f.later && !f.how && !KG_NOTCMD.test(z) && !/^(?:如果|要是|假如|万一|等|只要)/.test(s)) { cl = Object.assign({}, cl, { neg: f.neg, later: f.later, how: f.how }); tail = z; break; } } }
	if (ri === 'teach' && !/^(?:以后|今后|往后|从|记住|教|我|下次|听到|只要|当|再)/.test(s) && (G.find((x) => x[0] === 'teach') || [0, 0])[1] < 0.2) R.st = 'guess';
	if (R.st === 'do' && /^(?:undo|stop|redo|teach|web)$/.test(ri) && (top === ri || p < 0.9 || !kgAct(top))) return R;
	// 「打开电视」「关电脑」：她管不了开关，只能停它的网，先问
	if (cl.dv.g.length === 1 && /^<(?:帮我|给我|把|请|麻烦|你|那?就)*(?:(?:打开|关掉?|关上|关闭|开|开一下|关一下)D|D(?:打开|开一?下?|关掉?|关了|关上|关一?下|关闭))(?:吧|了|一下)?>$/.test(kgMask(s, ctx)) && cl.dv.g[0].every((d) => /^(?:tv|pc|laptop|iot|speaker|camera|printer)$/.test(d.kind))) return done('guess', { alts: [/关/.test(s) ? 'pause' : 'resume'], was: { i: /关/.test(s) ? 'pause' : 'resume', dev: cl.dv.g[0].map((d) => d.mac) } });
	const pr = (G.find((x) => x[0] === ri) || [0, 0])[1];
	if (!(R.st === 'do' && top === ri && p > 0.8)) { const cs = s.split(/[,;。\n]+|\s*(?:然后|接着|随后|顺便|再(?=把|给|换|关|开|测|停|打开|恢复|切|重启|清|更新|限)|并且|同时)\s*|\s+/).filter((x) => x && x.length > 1);
		if (cs.length > 1 && cs.length < 5) { const gs = cs.map((x) => kgGuess(kgMask(x, ctx))[0]), okk = cs.every((x) => KG_VERB.test(x) || /启动|打开|关掉|放开|放行|屏蔽|刷新|拉|连|用|来个|选|挑/.test(x)) && !(p > 0.85 && gs.some((x) => x[0] === top) && gs.some((x) => x[0] !== top && !kgAct(x[0]) && !/^(?:speed|site|delay)$/.test(x[0]))) && gs.every((x) => x[1] > 0.7 && KG_I[x[0]] && KG_I[x[0]].k !== 'm') && gs.some((x) => kgAct(x[0])), df = gs.some((x, i) => i && x[0] !== gs[i - 1][0]);
			if (okk && df && !cl.later && !cl.how && !KG_NOTCMD.test(s)) { const as = cs.map((x) => { const q = kgRules(x, ctx), a = q.st !== 'guess' && q.acts.length === 1 ? q.acts[0] : null; const z = a && !a.how ? a : kgMake(kgGuess(kgMask(x, ctx))[0][0], x, ctx).a; z.k = (KG_I[z.i] || { k: 'm' }).k; return z; });
				if (new Set(as.map((a) => a.i + JSON.stringify(a.dev || a.pick || ''))).size === as.length) return done(as.some((a) => a.ask) ? 'ask' : as.some((a) => a.pick || a.nodes || a.or) ? 'pick' : 'do', { acts: as }); } } }
	// 规则每个字都认得，小模型也觉得有可能：就照规则
	if (R.st === 'do' && R.clean && kgAct(ri) && pr > 0.12 && px < 0.8 && !cl.later && !cl.how && cl.neg !== 'no' && !KG_NOTCMD.test(s)) return R;
	// 「给儿子手机断网 他作业还没写」：好几截里只有一截是在叫她做事，那一截听清楚了就行
	if (!ctx.part && !(top === ri && R.st === 'do') && !(kgAct(top) && p > 0.9) && !/^(?:如果|要是|假如|万一|等|只要|除非)|(?:说|问|让我|叫我|要我|求我)/.test(s)) {
		const ps = s.split(/[,;。\s]+/).filter((x) => x.length > 1), hit = ps.length > 1 && ps.length < 6 ? ps.map((z) => [z, kgGuess(kgMask(z, ctx))[0]]).filter((x) => kgAct(x[1][0]) && x[1][1] > 0.85 && KG_VERB.test(x[0])) : [];
		if (hit.length === 1) { const z = hit[0][0], C = Object.assign({}, ctx, { part: 1 }); let q = kgSmart(z, C, kgRules(z, C)); if (q.st === 'ask' && q.acts.length === 1 && q.acts[0].ask === 'dev') { const a = kgMake(q.acts[0].i, s, ctx).a; a.k = KG_I[a.i].k; q = done(a.ask ? 'ask' : a.pick ? 'pick' : 'do', { acts: [a] }); } if (/^(?:do|pick|ask)$/.test(q.st)) return q; }
	}
	// 不是在叫她做事
	if (top === 'x') { if (/^(?:do|pick|ask)$/.test(R.st) && kgAct(ri)) return p < 0.35 ? R : done('guess', { alts: alts(), was: r0 }); if (R.st === 'do' && p < 0.75) return R; return done('ai', { alts: p < 0.6 ? alts() : [] }); }
	if (kgAct(top)) {
		// 「代理不要开了 关掉」：不要开就是关，不是「别关」
		if (cl.neg === 'no' && /^(?:pxoff|ledoff|unguest|bypass|pause)$/.test(top) && /(?:别|不要|不用|不)(?:再)?(?:开|走|用|亮|让)/.test(s) && !/(?:别|不要|不用)(?:再)?(?:关|停|断)/.test(s)) cl = Object.assign({}, cl, { neg: '' });
		if (cl.neg === 'end' && ri && ri !== top && /^(?:resume|unlimit|stop|keep)$/.test(ri) && R.st === 'do') return R;
		const stopw = cl.neg === 'no' || (cl.neg === 'end' && !/^(?:resume|unlimit|unbypass)$/.test(top)) || cl.later || cl.how || KG_NOTCMD.test(tail) || px > 0.2;
		if (top === ri && /^(?:do|pick|ask)$/.test(R.st)) return stopw && px > 0.3 ? done('guess', { alts: alts(), was: r0 }) : R;
		if (cl.neg === 'no' && !kgAct(ri)) return done('do', { acts: [{ i: 'keep', k: 'm' }] });
		if (stopw || p < (top === ri ? 0.55 : 0.8)) return done('guess', { alts: alts(), was: r0 });
	} else if (top === ri && /^(?:do|pick|ask)$/.test(R.st)) return R;
	else if (p < (/布置|规划|分析|建议|推荐|怎么选|值得|区别|原理/.test(s) ? 0.9 : /^(?:do|pick|ask)$/.test(R.st) ? 0.5 : 0.65)) return R.st === 'do' && !kgAct(ri) ? R : done(R.st === 'none' && p < 0.3 ? 'none' : 'guess', { alts: alts() });
	if (/^(?:do|pick|ask)$/.test(R.st) && ri !== top && p < 0.75) return kgAct(ri) || kgAct(top) ? done('guess', { alts: alts(), was: r0 }) : R;
	const a = kgMake(top, s, ctx).a; a.k = (KG_I[a.i] || { k: 'm' }).k; if (a.i === 'go' && !a.p) return done('guess', { alts: alts() });
	return done(a.ask ? 'ask' : a.pick || a.nodes || a.or ? 'pick' : 'do', { acts: [a] });
}
// 说法很固定、小模型又没学过的几件事：先认，写得窄一点，拿不准就往下走
const KG_QR = /二维码|扫(?:一下|下|一个|个|一扫)?码|扫一扫|^认(?:一下|下|个)?码|(?:这个|那个|这张|有个|有张|图里的)码/, KG_QRV = /扫|认|看|读|解|是(?:什么|啥)|写(?:了|的|着)?(?:什么|啥)|什么内容/, KG_QRN = /访客|客人|客户|朋友|wifi|登录|登陆|新手机|验证码|条码|条形码|付款|收款|支付|过期|失效|生成|(?:做|弄|出|搞|给我)(?:一?[个张])?二维码|代码|编码|密码|别|不要|不用|不想|不会|怎么|咋|如何|为什么|刚才|刚刚|已经|扫(?:过|了)/;
// 天气：说了「天气、下雨、带伞」这些，或者「城市、今天明天 + 几度、冷不冷」。路由器几度、CPU 温度不算
const KG_WXC = /北京|上海|广州|深圳|天津|重庆|成都|杭州|武汉|西安|南京|苏州|郑州|长沙|青岛|沈阳|大连|宁波|厦门|福州|济南|合肥|昆明|哈尔滨|长春|石家庄|太原|南昌|贵阳|南宁|海口|三亚|兰州|西宁|银川|乌鲁木齐|拉萨|呼和浩特|无锡|佛山|东莞|珠海|泉州|温州|台北|新北|桃园|台中|台南|高雄|新竹|基隆|花莲|香港|澳门|东京|大阪|京都|首尔|新加坡|曼谷|纽约|洛杉矶|伦敦|巴黎|悉尼|温哥华|多伦多|市$/, KG_WXN = /路由器|cpu|内存|机器|主机|设备|芯片|温度计|天气(?:app|软件|插件|网站)|别|不要|不用|关|开(?!车|学|会)|暂停|断|停/, KG_WXD = [[/后天/, 2], [/明天|明日|明早|明晚|翌日/, 1], [/大后天/, 3]];
function kgWx(s, ctx) {
	s = s.replace(/台風/g, '台风'); const sure = /天气|气温|降温|升温|下(?:不下)?雨|下(?:没下)雨|下(?:不下)?雪|带伞|台风|雾霾|几级风|刮风/.test(s), may = /^[\u4e00-\u9fff]{2,6}?(?:现在|今天|明天|后天|今晚)?(?:几度|多少度|(?:冷|热)不(?:冷|热)|[冷热]吗)(?:今天|明天|现在)?$/.test(s) && KG_WXC.test(s) || /(?:今天|明天|后天|今晚|外面|早上|晚上|出门|这几天|周末).{0,6}(?:几度|多少度|冷|热|穿什么|凉)|(?:冷|热)不(?:冷|热)$|穿(?:什么|几件)/.test(s); if ((!sure && !may) || s.length > 24) return null;
	if (KG_WXN.test(s.replace(/(?:要不要|用不用|需不需要)/g, '')) || /(?:搜|查)(?:一下)?.*(?:原理|为什么|是什么)|为什么|怎么形成|什么是/.test(s)) return null;
	const set = /换(?:个|成|到)?|改(?:成|为)|设(?:成|为|置)|默认/.test(s) && /天气|城市/.test(s), o = {}, d = /大后天/.test(s) ? [0, 3] : KG_WXD.find((x) => x[0].test(s)); if (d) o.day = d[1]; if (set) o.set = 1;
	let c = s.replace(/[?？.。!！,，~]/g, '').replace(/(?:请问|请|帮我|给我|麻烦|你|知道|告诉我|看一?下|看看|查一?下|查查|查|看|问一下|想知道|我想|我要|我|能不能|可以|一下)/g, '').replace(/大后天|后天|明天|明日|今天|今日|今晚|明晚|明早|早上|上午|中午|下午|晚上|夜里|现在|这两天|这几天|最近|未来|几天|一周|周末|这周|下周|本地|当地|外面|这边|这里|那边|那里|家里|出门/g, '').replace(/(?:的)?(?:天气|气温|温度)(?:预报|情况)?|(?:会|要|有没有|有|还)?下(?:[不没]下)?[雨雪](?:吗|没)?|降温|升温|来了?没?(?:有)?$|(?:要|用|需要)?(?:不要|不用)?带伞|刮?台风|几级风|刮风|雾霾|几度|多少度|(?:会|很)?[冷热](?:不[冷热])?|凉快?|穿(?:什么|几件)(?:衣服)?/g, '').replace(/怎么样|怎样|如何|咋样|好不好|好吗|什么样|是什么|多少|会不会|是不是|要不要|是|会|吗|呢|吧|啊|呀|了|的|不|换个?|换成|换到|改成|改为|设成|设为|设置|默认|城市|成|到|有|大|小/g, '');
	if (/^[\u4e00-\u9fff]{2,8}$/.test(c)) o.city = c; else if (/^[a-z]{3,20}$/.test(c)) o.city = c; else if (c.length > 1) return sure && c.length < 3 ? o : null; if (set && !o.city) o.nc = 1; return o;
}
// 新闻：分类（top 要闻 now 最新 world 国际 tech 科技 hk 港台 fin 财经 soc 社会）；当地的、别的说法给 q，页面上给搜索按钮。说的是某个新闻 App、网站打不开走哪的不算
const KG_NWC = [['world', /国际|世界|国外|海外|外国|全球/], ['tech', /科技|数码|互联网|手机圈|it(?=新闻|资讯)/], ['hk', /港台|香港|港澳|台湾|大中华/], ['fin', /财经|经济|股市|金融/], ['soc', /社会/], ['now', /最新|刚刚|实时|即时|刚才|滚动/]];
function kgNews(s) {
	s = s.replace(/新聞/g, '新闻').replace(/資訊/g, '资讯').replace(/頭條/g, '头条').replace(/國際/g, '国际').replace(/臺灣|台灣/g, '台湾').replace(/最近發生/g, '最近发生');
	if (!/新闻|头条|时事|资讯|(?:今天|最近|今日).{0,6}(?:大事|热点)|^(?:最近|今天)?(?:有什么|有没有|有啥)?新鲜事儿?$|热点(?:新闻|事件)|发生.{0,3}大事/.test(s) || /新闻联播|(?:今日头条|腾讯|网易|新浪|搜狐|百度|凤凰)(?:新闻)?|头条(?:app|号|系)|新闻(?:app|客户端|网站|软件|网)|打不开|上不去|进不去|不能看|卡|太慢|代理|直连|分流|屏蔽|禁|不让|不许|限速|下载|卸载|拦|推送|通知|公告|为什么|是什么/.test(s)) return null;
	const c = KG_NWC.find((x) => x[1].test(s)), w = s.replace(/[?？.。!！，,~]/g, '').replace(/(?:有没有|有什么|有啥|有哪些|给我|帮我|我想|想要|想|我要|要|请|麻烦|看一?下|看看|来点|来条|来几条|来些|播报?|读|说说|讲讲|查一?下|查查|查|搜一?下|搜|看|听|知道|告诉我|今天|今日|最近|现在|昨天|这几天|这周|本周|的|了|吗|呢|吧|啊|一下|新鲜事?|大事件?|重大|重要|发生|什么|热点|热门|新闻|头条|时事|资讯|事件|消息|都|有|是|和|几条)/g, '');
	if (/当地|本地|附近|这边|我们这|这里|我这/.test(s)) return { c: 'local' };
	if (c && !(c[0] === 'hk' && /台湾/.test(s))) return { c: c[0] };
	if (c) return { c: 'hk', q: '台湾' };
	return /^[\u4e00-\u9fffa-z0-9]{2,8}$/.test(w) ? { c: 'find', q: w } : w ? null : { c: 'top' };
}
// 百科：点了名说百科，或者「什么是 X」「X 是什么」「X 是谁」。跟自己家路由器有关的（这个、我家、现在）不算
function kgWk(text, s, ctx) {
	let m, w = ''; if (/(?:百科|维基).{0,4}(?:上不去|打不开|进不去|用不了|连不上|能打开|能上|打得开)/.test(s)) return null; if ((m = /^(?:帮我|给我|去|用|在)?(?:百科|维基(?:百科)?)(?:一下|搜一?下|查一?下|搜索|搜|查|上|里|:|：)*(?:什么是)?(.{1,30}?)(?:是(?:什么|谁|啥)(?:意思)?)?$/.exec(s)) || (m = /^(.{1,30}?)(?:的)?(?:百科|维基百科)$/.exec(s))) w = 'wiki';
	else if (!(m = /^(?:请问|你知道|我想知道|告诉我|解释一?下|介绍一?下|科普一?下)?(?:什么(?:是|叫)|啥(?:是|叫))(.{1,24}?)(?:呢|啊|呀|吗|[?？。])*$/.exec(s)) && !(m = /^(?:请问|你知道|我想知道|告诉我)?(.{1,24}?)(?:是(?:什么(?:东西|意思|人|玩意|来的)?|谁|啥(?:意思|东西)?|干(?:什么|嘛|啥)的)|(?:是|啥|什么)意思)(?:呢|啊|呀|吗|[?？。])*$/.exec(s)) && !(m = /^(?:介绍一?下|科普一?下|讲讲|解释一?下)(.{2,24}?)(?:[?？。])*$/.exec(s))) return null;
	const q = m[1].replace(/^(?:一下|这个词|这个|那个|的)|(?:这个词|这个|到底|究竟|都|又|就)$/g, '').trim(); if (!q || (w && /^(?:上不去|打不开|进不去|用不了|连不上|能|可以|怎么)/.test(q)) || /^かぐや|kaguya/.test(q) || /^(?:这|那|它|他|她|你|我|现在|当前|今天|昨天|刚才|家里|路由器|网(?:$|络|速|怎么)|我家|咱|谁|哪)|(?:这台|我的|你的|我家|家里|现在|刚才|当前|密码|二维码|版本|型号|模式|节点$|ip$|原因|红点|消息|通知|名字$|(?:我的?|本机|外网|公网|出口)ip$)|^我/.test(q)) return null;
	if ((ctx.devs || []).some((d) => kgNorm(d.name).replace(/\s/g, '') === q)) return null; const re = new RegExp(q.split('').map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'i'), raw = re.exec(String(text)) || re.exec(kgNorm(text)); return { q: raw ? raw[0].trim() : q, w };
}
/* ---- 改面板布局、深色浅色（6.7）----
   先把话里的卡片名、菜单名换成一个记号，剩下的字要一段一段全对上才算；多出一个不认得的字就不是在说布局。
   「隐藏 Wi-Fi」「删掉系统日志」这种容易跟别的事混的不认，说了「菜单」「首页」「卡片」才认 */
const KG_LC = [['live', /实时(?:流量|网速|速度)|(?:网速|流量)曲线/y], ['today', /今[日天]的?流量/y], ['dev', /在线的?设备/y], ['fb', /反馈(?:卡片|入口|按钮)?/y], ['net', /网络状态/y], ['px', /代理(?:的?开关)?(?!插件|日志|设置|规则)/y], ['stat', /(?:连接和负载|(?:cpu|内存|温度|负载)(?:(?:和|、)?(?:cpu|内存|温度|负载))*)/y], ['pg', /代理插件/y], ['oc', /openclash(?:信息)?/y], ['quick', /快捷(?:操作|按钮)/y], ['nc', /网络检测|出口ip|流媒体(?:解锁|检测)?|网站访问|解锁检测/y], ['wan', /宽带(?:信息)?/y], ['sys', /系统(?:信息|(?=卡片|那?[块栏]))/y]];
const KG_LR = (() => {
	const T = '[\uE000-\uE0FF]', J = '(?:[这那]一?(?:个|块|栏|些|张|几个|两个|两块)?)?(?:卡片|页面|菜单|按钮|图标)?', L = '((?:' + T + J + '(?:和|跟|与|还有|以及|、|,)?)*' + T + ')' + J + '(?:也|都|全部|全|就|直接|给我|帮我)*';
	const W = '(?:(?:左边|左侧)?的?(?:首页|主页|概览|菜单|侧边栏|左边栏?)(?:页面?|栏)?(?:里面?|上面?|中)?的?(?:[这那]个)?(?:把|将)?)?', M = '(?:要|得|想|应该)?(?:放|移动?|挪|搬|排|调|摆|拖|弄|提|拉|换|加|设)', TO = '(?:到|在|去|成|为|进)?(?:(?:首页|主页|概览|菜单|侧边栏|左边栏?|页面|屏幕)(?:里面?|中)?的?)?的?';
	const FR = '(?:我?(?:用不[到上着]|不用|不看))?(?:从(?:首页|主页|概览|菜单|侧边栏)(?:里面?|上面?|中)?)?', UP = '(?:最?(?:上面|上边|上头|顶上|顶部|顶端|前面|前边|开头)|第一(?:个|位|行|块|张)?|最[上前]|顶)', DN = '(?:最?(?:下面|下边|底下|底部|后面|后边|末尾)|最(?:下|后)(?:一[个位块张])?|末尾|最后)', X = (s) => new RegExp('^' + W + s);
	return [
		['bef', X(L + M + '(?:到|在|去)?' + W + '(' + T + ')' + J + '的?(?:上面|上边|前面|前边|之前|之上)')], ['aft', X(L + M + '(?:到|在|去)?' + W + '(' + T + ')' + J + '的?(?:下面|下边|后面|后边|之后|之下)')],
		['home', X(L + M + '(?:到|在|去|进|上)*(?:首页|主页)(?:里面?|上(?!面|边|头)|中|来|去)*(?:的?(?:' + UP + '|(' + DN + ')))?')], ['home', X('(?:首页|主页)(?:里|上)?(?:加上?|放上?|显示|要有?)(?:一?个)?' + L)],
		['back', X(L + M + '?(?:回到?|到)概览(?:里面?|去|页)*')], ['back', X(L + '(?:搬|移|挪|放)回(?:去|原处|原来的?(?:地方|位置))')],
		['unpin', X(L + '(?:取消|不要?|别|不用|去掉)置顶')], ['unpin', X('取消' + L + '的?置顶')], ['unpin', X('(?:取消|不要?|别)(?:再)?置顶' + L)], ['pin', X(L + '(?:设为|设成|要)?置顶(?:显示)?')], ['pin', X('置顶' + L)], ['top', X('(?:的)?' + UP + '(?:放|显示|排|摆|是)' + L)], ['top', X(L + '(?:' + M + '(?:到|在|去)?最?上去|' + M + TO + UP + '|排?第一(?:个|位)?|(?:要|在)?最[上前]面)')],
		['bot', X(L + '(?:' + M + TO + DN + '|置底)')],
		['up', X(L + '(?:(?:往|向)?上' + M + '|(?:往|向)上|' + M + '上去)(?:面|边)?(?:去|来)?(?:一|两|三|\\d)?(?:格|位|个|点|下)*')], ['dn', X(L + '(?:(?:往|向)?下' + M + '|(?:往|向)下|' + M + '下去)(?:面|边)?(?:去|来)?(?:一|两|三|\\d)?(?:格|位|个|点|下)*')],
		['show', X('(?:(?:刚才|刚刚|之前)?(?:隐藏|藏(?:起来|着)?)(?:了)?的)?' + L + '(?:显示(?:出来|回来)?|' + M + '(?:回来|出来)|[找要](?:回来|出来)|恢复显示|重新显示|取消隐藏|(?:别|不要?|不用)(?:再)?(?:隐藏|藏)(?:了|着)*)')], ['show', X('(?:重新显示|恢复显示|取消隐藏|显示(?:出)?)' + L)],
		['hide', X(L + FR + '(?:隐藏(?:掉|起来|了)*|藏(?:起来|掉|了)*|我?(?:不要?|不用|不想|别)(?:再)?(?:显示|看(?:到|见)?|出现)|收起来)')], ['hide', X('(?:隐藏(?:掉|一下)?|藏(?:起来|掉|起)?|(?:不要?|不用|别)(?:再)?显示|不(?:想)?(?:再)?看(?:到|见)?)' + W + L)],
		['weak', X(L + FR + '(?:不(?:需)?要|去掉|去除|拿掉|删掉|删了|删除|移除|撤掉)')], ['weak', X('(?:不(?:需)?要|去掉|去除|拿掉|删掉|删除|移除|撤掉)' + W + L)],
		['off', X(L + FR + '(?:关(?:掉|闭|了|上)?|停(?:掉|用|了)?)(?:不看)?')], ['off', X('(?:关(?:掉|闭|了|上)?|停(?:掉|用|了)?)' + W + L)],
	];
})();
const KG_LF = /^(?:帮我|请|麻烦你?|给我|我想要?|我要|你|能否|可否|可以|能|把|将|让|先|再|然后|接着|同时|并且|顺便|另外|还有|也|和|,|;|。|\.|了|吧|啊|呀|哦|嘛|呢|一下|谢谢|好吗|行吗|好不好|吗|\?)+/;
const KG_LKD = '(?:深色|暗色|暗黑|黑夜|夜间|黑色(?=模式|主题|界面|背景|的))', KG_LKL = '(?:浅色|亮色|明亮|白天|日间|白色(?=模式|主题|界面|背景|的))', KG_LKN = '(?:的)?(?:模式|主题|界面|背景|外观|颜色)?的?';
const KG_LOOK = [['light', new RegExp('^(?:关(?:掉|闭|了)?|退出|不要?|取消|别|不)(?:再)?用?' + KG_LKD + KG_LKN)], ['dark', new RegExp('^(?:关(?:掉|闭|了)?|退出|不要?|取消|别|不)(?:再)?用?' + KG_LKL + KG_LKN)], ['light', new RegExp('^' + KG_LKD + KG_LKN + '(?:关(?:掉|闭|了)|不要)')], ['auto', /^(?:(?:面板|界面|主题|颜色|外观|深色|浅色|深浅色)(?:模式)?)(?:跟(?:随|着)?(?:系统|手机)(?:走|变|设置)?|自动切换|自动)/], ['glass', /^(?:打开|开启|开|用|换成)(?:毛)?玻璃(?:效果|主题|模式)?/], ['plain', /^(?:关掉|关闭|关|不要|取消)(?:毛)?玻璃(?:效果|主题|模式)?/]].concat([['dark', KG_LKD], ['light', KG_LKL]].map(([w, c]) => [w, new RegExp('^(?:(?:面板|界面|主题|颜色|背景|皮肤|外观)(?:的颜色)?)?(?:换|切换?|改|调|变|弄|设|用|打开|开启|开|进入?)(?:到|成|为|回|一下|一?个)*' + c + KG_LKN)])).concat([['dark', new RegExp('^' + KG_LKD + '(?:模式|主题|界面)$')], ['light', new RegExp('^' + KG_LKL + '(?:模式|主题|界面)$')]]);
function kgLay(text, ctx) {
	const sg = kgNorm(text).split(/[\s,;。\uE000-\uE0FF]+/).filter(Boolean); while (sg.length > 1 && /^.{0,5}(?:太.{1,4}|好(?:乱|多|长|刺眼|亮))了?$/.test(sg[0])) sg.shift(); // 「菜单太长了 把终端藏起来」：前面那截是原因
	let s = sg.join(''); if (!s || s.length > 60 || /我的主页|为什么|怎么回事|底部|底栏|手机桌面/.test(s)) return null; const D = (i, x) => ({ st: 'do', acts: [Object.assign({ i, k: KG_I[i].k }, x)], alts: [] });
	const z = s.replace(KG_LF, '').replace(/(?:了|吧|啊|呀|哦|嘛|呢|一下|谢谢|好吗|行吗|吗|\?)+$/, '');
	// 恢复默认、打开「调整布局」、改快捷操作
	{ const m = /^(?:面板|界面|页面)?(?:的)?(首页|主页|概览|菜单|侧边栏)?(?:的)?(布局|排版|排列|顺序|卡片|样子|界面)?(?:全部|都|给我)*(?:恢复|还原|重置|变回|改回|换回|弄回|调回|回到|用回)(?:成|到|为|来|去)?(默认|原来|原始|初始|最初|一开始|原样)?的?(首页|主页|概览|菜单|侧边栏)?的?(布局|排版|排列|顺序|卡片|样子|界面)?$/.exec(z), n = m && (m[1] || m[4]), w = m && (m[2] || m[5]);
		if (m && (/布局|排版|排列/.test(w || '') || (n && (m[3] || /顺序|卡片/.test(w || ''))) || (m[3] && /界面|卡片|顺序/.test(w || '')))) return D('lay', { ops: [{ op: 'reset', w: /菜单|侧边栏/.test(n || '') ? 'nav' : n ? 'card' : undefined }] });
		if (/^默认(?:的)?布局$|^(?:取消|撤销)(?:所有|全部)的?布局(?:改动|修改)?$/.test(z)) return D('lay', { ops: [{ op: 'reset' }] }); }
	if (/^(?:我?想|要)?(?:怎么|怎样|如何|在哪里?|哪里)?(?:可以|能)?(?:自己)?(?:调整?|改变?|修改|编辑|自定义|更改|换|设置|排)(?:一下|个)?(?:面板|首页|主页|概览|菜单|页面|界面|左边)?(?:的|上的)?(?:布局|排版|排列|卡片(?:的)?(?:顺序|位置)?|菜单(?:的)?(?:顺序|位置)|顺序)(?:在哪里?|怎么弄|要怎么改)?$|^(?:布局|排版|(?:首页|概览|菜单|卡片)(?:的)?(?:布局|顺序|排版))(?:可以|能)?(?:怎么|在哪里?|如何|自己)?(?:改|调整?|换|设置|弄|自定义)?$|^(?:首页|概览|菜单)(?:可以|能)?(?:怎么|自己)?(?:自定义|排序|改布局|换顺序)$|^(?:首页|概览|菜单)(?:可以|能)?自己(?:排|改|调|定)$|^自己(?:排|改|调)(?:首页|概览|菜单)$|^布局(?:被)?(?:我)?(?:弄|改|搞)?乱(?:了|掉)?$/.test(z)) return D('lay', { ops: [{ op: 'open' }] });
	if (/^(?:改|编辑|调整?|自定义|换|修改|设置)(?:一下)?(?:首页的?|概览的?)?快捷操作$|^快捷操作(?:怎么)?(?:改|编辑|自定义)$/.test(z)) return D('lay', { ops: [{ op: 'quick' }] });
	// 名字换成记号：菜单名和卡片名，长的先
	const nav = (ctx.nav || []).map((x) => [x[0], kgNorm(x[1]).replace(/\s+/g, '')]).filter((x) => x[1]).sort((a, b) => b[1].length - a[1].length), tk = []; let m = '';
	for (let i = 0; i < s.length;) {
		let c = null, n = null, w = 0; for (const x of KG_LC) { x[1].lastIndex = i; const r = x[1].exec(s); if (r && r[0].length > w) { c = x[0]; w = r[0].length; } }
		const v = nav.find((x) => s.startsWith(x[1], i) && !(x[0] === 'home' && !/^概览(?:那?一?页)?(?:取消)?(?:置顶|隐藏|藏)/.test(s.slice(i)))); if (v && v[1].length >= w) { n = v[0]; if (v[1].length > w) c = null; w = v[1].length; }
		if (!w) { m += s[i++]; continue; } if (n === 'dev' && !c) c = '~dev'; tk.push([c, n]); m += String.fromCharCode(0xE000 + tk.length - 1); i += w;
	}
	const ops = [], look = [], hid = ctx.hid || [], G = (x) => [...x].filter((c) => c >= '\uE000' && c <= '\uE0FF').map((c) => tk[c.charCodeAt(0) - 0xE000]); let r = m;
	for (let g = 0; g < 9; g++) {
		r = r.replace(KG_LF, ''); if (!r) break; let hit = null;
		for (const [w, re] of KG_LOOK) { const q = re.exec(r); if (q) { look.push(w); hit = q; break; } }
		if (!hit) for (const [op0, re] of KG_LR) {
			const q = re.exec(r); if (!q) continue; let op = op0; const t = G(q[1]), all = q[0], menu = /菜单|侧边栏|左边/.test(all), blk = /卡片|[这那]一?[块栏]/.test(all), card = blk || /首页|主页|概览/.test(all) || op === 'bef' || op === 'aft' || op === 'home' || op === 'back', o = { op, c: [], n: [] };
			if (op === 'home' && q[2]) o.at = 'bot'; else if (op === 'home' && new RegExp('(?:最|第一|顶|上面|前面)').test(all.slice(all.search(/首页|主页/)))) o.at = 'top';
			if (op === 'bef' || op === 'aft') { const z1 = G(q[2])[0]; o.to = z1 && z1[0] && z1[0].replace('~', ''); if (!o.to) return null; }
			for (const [c0, n0] of t) { // 这个名字指的是卡片还是菜单
				const c = c0 && (c0[0] !== '~' || card) ? c0.replace('~', '') : null, toN = menu ? n0 : /^(?:un)?pin$/.test(op) ? (card && c ? null : n0) : card && c ? null : c && !menu ? null : n0;
				if (menu && !n0) return null; if (toN) o.n.push(toN); else if (c) o.c.push(c); else return null;
			}
			// 「规则放最前面」说的多半是规则的先后，「删除在线设备」是删设备，「隐藏设备」「不想看到通知」也容易是别的意思：说了菜单、卡片才算
			if (!menu && /^(?:pin|unpin|top|bot|up|dn)$/.test(op) && o.n.indexOf('rules') >= 0) return null; if (op === 'weak' && /删|移除/.test(all) && !menu && !card) return null;
			// 「关掉」：说清楚是卡片、菜单里的才算；「今日流量关掉」这种只能是卡片。带「开关」的是要关代理
			if (op === 'off') { if (/开关/.test(s) || !(menu || card || (!o.n.length && o.c.every((x) => /^(?:live|today|fb|quick|nc)$/.test(x))))) return null; op = 'hide'; }
			if (op === 'weak') { if (!menu && !card && !o.c.every((x) => /^(?:live|today|dev|fb|quick|nc)$/.test(x))) return null; if (!menu && !card && o.n.length) return null; op = 'hide'; }
			if (op === 'hide' && !menu && o.n.some((x) => /^(?:wifi|guest|dev|notice|proxy|conn|rules)$/.test(x))) return null; // 「隐藏 Wi-Fi」多半是说信号
			if (op === 'show' && !o.c.concat(o.n).every((x) => hid.includes(x)) && !/回来|出来|重新|恢复|取消隐藏|别|不/.test(all)) return null;
			if (op === 'pin' && o.c.length) { ops.push({ op: 'top', c: o.c, n: [] }); o.c = []; } if (op === 'unpin' && o.c.length) return null;
			if (op === 'top' && o.n.length) { ops.push({ op: 'pin', c: [], n: o.n }); o.n = []; } if (/^(?:bot|up|dn|bef|aft|back)$/.test(op) && o.n.length) return null;
			o.op = op; if (o.c.length || o.n.length) ops.push(o); hit = q; break;
		}
		if (!hit || !hit[0]) return null; r = r.slice(hit[0].length);
	}
	if (r || (!ops.length && !look.length)) return null; const acts = []; if (ops.length) acts.push({ i: 'lay', k: 'd', ops }); if (look.length) acts.push({ i: 'look', k: 'd', w: look[look.length - 1] }); return { st: 'do', acts, alts: [] };
}
/* ---- 总关口：叫她别做、问做了没、反悔、抱怨，都不动手（6.7，12/24 查出「别用台湾节点」真的换过去了）----
   前面各处自己也认一部分「别」，这里是最后一道：不管哪条路听出来要动手，都再看一遍原话。
   一句话里几截：只丢掉说「别」的那截，剩下的照做（「别关灯 把平板断网」只断平板）。自己教的话不拦 */
const KG_NW = '(?:别|不要|不用|不必|不需要|无需|不许|不准|不能|不可以|不想|甭|莫|先不|(?:没|没有|不是)(?:让|叫|要)你?|谁(?:让|叫|准|许)(?:的)?你|怎么又|为(?:什么|啥)(?:要|又|给|把)?|干什么(?:要|又|老)?|凭什么|(?:能否|可否|能不能|可不可以|能|可以)(?:先)?别|(?:能否|可否|能不能|可不可以)(?:先)?不)(?!了|忘|客气|管)';
const KG_NG = (px) => '(?:再|又|老是?|总是?|给我|帮我|随便|乱|擅自|急着|(?:这么|那么)(?:快|早|急)(?:地|就)?|现在|今天|今晚|晚上|继续|去|来|就|要|把|将|给|让|对|我|你|他|她|它|咱|家里?|D|N|S|A|T|R|的|网络?|上网|那?个|这个|路由器?|一直|指示灯|灯|访客|wifi|' + (px ? 'openclash|代理(?:插件)?|插件|' : '') + '订阅|连接|dns|缓存|所有|全部|网速|速度|模式|名字|节点|大家' + (px === 2 ? '|限速' : '') + ')*';
const KG_NV = {
	tonode: '换|切|用|选|走|改|挑|连|到|去|跳|使|N', best: '换|切|选|挑|改|用', pause: '停|暂停|断|掐|禁|封|踢|关', resume: '恢复|放|解|开|允许|通', limit: '限|降|压', unlimit: '取消|解|放|去掉', bypass: '(?:走|用|设成|设为|改成|改为|弄成)?(?:直连|不走代理|绕过代理|不用代理|国内)', unbypass: '(?:走|用|开|加|恢复)代理',
	guest: '开|建|弄|启', unguest: '关|停|断|撤', ledoff: '关|灭|熄', ledon: '开|亮|点', reboot: '重启|重开|重新', pxre: '重启|重开|重新', pxoff: '关|停|断|退|卸|杀', pxon: '开|启|恢复', conns: '断|清|踢', dns: '清|刷|重', sub: '更|刷|同步|拉|升', rename: '改|叫|换|起',
};
// 「限速留着 别去掉」「太耗流量 不要开」：单独一截「别 + 动词」说的是前面那件事。KG_NO2：对这个动作来说反而是叫她做的（「平板 别停了」就是恢复）
const KG_NB = new RegExp('^' + KG_NW + '(?:再|先|去|又|给我|动|把?[它他她])*(停|关|开|断|换|切|用|动|重启|恢复|去掉|取消|删|改|限|放|清|更新|选|连|走|亮|上网|玩)(?:[它他她]|掉|了|着)*$'), KG_NO2 = { resume: '停关断限', unlimit: '限', pxoff: '开用走', ledoff: '开亮', unguest: '开放', bypass: '走用', pause: '开放恢复上网玩用连', unbypass: '断' };
const KG_NM = { global: '全局', direct: '(?:全部)?直连', rule: '规则' };
// 问做了没有（「能帮我把灯关了吗」是客气，不算）
const KG_AQ = /(?:了|过|好|完|成)(?:吗|么|没有?)$|(?:了|过)(?:是吧|是吗|对吧|对吗)$|了(?:是不是|对不对)$|(?:已经|刚才|刚刚).{1,12}(?:吗|么|没有?)$|[停关开断限换切恢复清重启更新](?:没有?)$/, KG_AP = /^(?:你|麻烦|请|帮我)*(?:能|可以|可否|能否|能不能|可不可以|是否可以).{0,3}(?:帮|给|把|将|替|让)/;
const KG_AC = /(?:没(?:有)?(?:反应|用|效果|成功|成|生效|变化)|不(?:成功|生效|管用|行)|还是.{0,3}(?:不(?:行|了|开|上|通|掉)|卡|慢|一样)|失败了?|报错了?|出错了?|有?什么用|有啥用|干什么|会怎么?样|什么意思|是谁.{0,3}的|谁.{1,3}的|[停关断开换切限恢复更新改清连]不(?:了|掉|上|动|成))$/;
const KG_AX = /^(?:哦|噢|啊|呃|嗯|诶|哎|唉|嗨|呀|那|还是)*(?:算了|算啦|不用[了啦]?|不要[了啦]?|别了|不了|取消|当我没说|没事了?)(?:吧|啦|不用了?|不要了?|不.{1,3}了|别.{1,3}了?|先.{1,4})?$/;
// 按标点和空格分成几截。英文名字旁边的空格不算（「停 Switch」「重启 OpenClash」）
function kgCut(s, ctx) {
	const nm = (ctx.devs || []).map((d) => kgNorm(d.name)).filter((n) => /\s/.test(n)); let t = s; nm.forEach((n) => { t = t.split(n).join(n.replace(/\s/g, '\u0001')); });
	const o = []; t.split(/[,，。;；?\n]+|(?:然后|接着|顺便|另外|并且)/).forEach((x) => { const w = x.trim().split(/\s+/).filter(Boolean); w.forEach((y, i) => { const a = i && o.length ? o[o.length - 1] : ''; if (a && (/[a-z0-9.]$/.test(a) || /^[a-z0-9]/.test(y)) && !/^(?:别|不要|不用|先|再|把|给|让|隐藏|还是|算[了啦]|取消$|哎|唉|啊|哦|诶|它|他|她)/.test(y)) o[o.length - 1] = a + ' ' + y; else o.push(y); }); });
	return o.map((x) => x.replace(/\u0001/g, ' '));
}
// 这一截是不是在说「别做这件事」：回 no（别做）/ q（问做了没）/ bad（抱怨）/ ''
function kgNo(c, a, ctx) {
	const z0 = kgMask(c, ctx).slice(1, -1).replace(/\s+/g, ''), z = z0.replace(KG_TAIL, ''), i = a.i, v = i === 'mode' ? (KG_NM[a.mode] ? '(?:用|开|走|切|换|改|要|设|到|成)*' + KG_NM[a.mode] : '(?:用|开|走|切|换|改|要|设|到|成|动)*(?:全局|直连|规则|模式)') : KG_NV[i];
	if (v && new RegExp(KG_NW + KG_NG(i === 'unlimit' ? 2 : !/^(?:bypass|mode)$/.test(i)) + '(?:' + v + ')').test(z)) return 'no';
	if (v && new RegExp('(?:' + v + ').{0,6}(?:就|先|还是)(?:不用|不要|不必|别|算)(?:了|吧)*$').test(z)) return 'no';
	// 「今天不开访客」「先不停平板」；「要不换到日本」是在提议
	if (v && new RegExp('(?:^|[^要好行能会是])不(?:再|打算|准备)?(?:' + v + ')').test(z) && !/不断(?:网|开)?地?(?:重启|掉)/.test(z)) return 'no';
	// 「还不能恢复」不是叫她停；「别给它断网」是保持原样，「别停了」才是恢复
	if (i === 'pause' && new RegExp(KG_NW + KG_NG(1) + '(?:恢复|放开|解封|解除)').test(z)) return 'no'; if (i === 'resume' && !/了$/.test(z) && new RegExp(KG_NW + KG_NG(1) + '(?:停|断|关|掐|禁|暂停)').test(z)) return 'no';
	{ const m = KG_NB.exec(z); if (m && (KG_NO2[i] || '').indexOf(m[1]) < 0) return 'no'; }
	if (KG_AP.test(z)) return ''; if (KG_AQ.test(z) || /了(?:是|对)吧?$|了是不是$/.test(z0)) return 'q'; if (KG_AC.test(z)) return 'bad'; return '';
}
// 最保险的一层：要动手的那一截和后面几截里还有「不、别、没」，又不是在说原因（上不了网、不好用），也不是「听着是否定、其实是叫她做」的说法（KG_NOK），
// 就不直接做，给个按钮让他点一下。宁可多点一下，不能做反
const KG_NX = /[不别甭莫]|没|为什么|干什么|凭什么|怎么又|谁(?:让|叫|准|许)/, KG_NXS = /(?:别|不要)忘(?:了|记)?|特别|区别|分别|告别|识别|级别|类别|个别|别的|别人|别家|别名|(?:是|要|好|行|对|会|能|可)不(?:是|要|好|行|对|会|能|可)|不好意思|对不起|差不多|不管了?|不错|不然|要不|不如|[上打进用连刷看登玩睡受跑忍动载问学吃写做停管通听找]不(?:了|开|上|去|通|到|出|动|着|住|来|下|好|完|见)|不(?:行|对劲|好使|好用|稳定?|流畅|通|给力|舒服|听话|太|是|够|知道|睡觉?|写|做|学习|吃饭|肯|乖|爽)了?|没(?:亮|网|信号|人|有?反应|电|写|做|睡|吃|关|停|事|完|空|用|办法)了?|有没有|不超过?/g;
const KG_NO = '(?:别|不要|不用|不必|不需要|不许|不准|不能|不可以|不想|甭|不)(?:再|总|老是?)?', KG_NOK = {
	limit: KG_NO + '(?:让|给)?D?的?(?:网?速度?)?(?:超|高于|大于|多于)',
	pause: KG_NO + '(?:让|给|许|准|叫|允许)|' + KG_NO + '(?:上网|联网|连网|用网|用|玩|看|刷|上|连)|(?:停|断|关|禁|暂停).{0,6}(?:别|不要|不许)', resume: KG_NO + '(?:把|给)?D?的?网?络?(?:停|断|关|禁|限制|掐|暂停|封)', unlimit: KG_NO + '(?:给|对|把)?D?的?网?速?(?:限|卡)', bypass: KG_NO + '(?:让|给)?D?(?:走|用|经过|过|绕)?(?:着)?(?:代理|openclash)', unbypass: KG_NO + '(?:绕|直连|跳过)',
	pxoff: KG_NO + '(?:用|开|走|要|让)?(?:着)?(?:代理|openclash|插件)|(?:代理|openclash|插件)(?:我|你|也|就|都|先)*' + KG_NO, unguest: KG_NO + '.{0,5}访客|访客.{0,6}' + KG_NO, ledoff: KG_NO + '(?:让|把)?.{0,6}(?:亮|开|闪)|太.{1,3}' + KG_NO, tonode: 'N.{0,3}(?:换|切|改|要|用|走|选)', best: '(?:换|切|改|选|挑)(?:个|成|到|一)', mode: '(?:换|切|改|要|用|走|回)(?:成|到|回|个)*(?:全局|直连|规则)',
};
const KG_ASKR = { tonode: 'node', best: 'node', pause: 'paused', resume: 'paused', mode: 'pxstat', pxoff: 'pxstat', pxon: 'pxstat', pxre: 'pxstat', sub: 'subinfo', reboot: 'uptime' };
// 12/25 新考题考出来的几种，听着像要动手其实不是：
//   保持原样（「访客先留着」「灯就亮着吧」）、说发生过的事（「昨天他把访客关了」「关了代理以后反而快了」）、没带「吗」的问（「订阅多久更新一次好」）、说的不是路由器（「光猫重启一下」）
const KG_STAY = /(?:先|就|接着|继续|一直|还是|让[它他她]?|给我|都|也)*(?:这么|这样|那么|那样|先|在那儿?)?(?:留(?:着|到|住|下)(?:[亮开]着?)?|[放开亮用挂停跑连限走]着|(?:接着|继续)(?:用|开|亮|挂|跑)着?|保持(?:住|着|不变|原样|现状)?|别管)/g, KG_ST1 = /(?:就|先|接着|继续|一直|还是|留|保持|让[它他她DN]|别管)/;
const KG_PW = '(?:昨[天晚夜]|前[天晚]|前几[天次]|上[周次回个]|那[天次]|早上|今早|上午|中午|下午|刚才|刚刚?|之前|以前|当时)', KG_PAFT = /(?:正常|能[用看上开]|变|慢|快|卡|稳|好|少|多|没|不|还是|反而|倒|一样|就老|糊|断|掉|去|能)/;
const KG_WQ = /(?:有?(?:啥|什么)(?:不同|区别|差别|不一样)|哪[里儿]?不一样|差(?:在哪|多少|别在)|(?:哪个|哪种)(?:更|比较)?(?:快|好|稳|省|合适|划算)|选哪[个种]|多(?:久|长时间).{0,8}(?:一[次回]|合适|好|够)|多少[兆mk]?(?:合适|够|才|算|比较)|(?:隔|每)?几(?:天|周|个月|小时).{0,8}(?:一[次回]|合适|好)|什么时候(?:该|要|才|适合|需要)|(?:要|得|等)(?:多久|几秒|几分钟)|(?:省|费|花|差)多少)/, KG_WQN = /哪[个种].{0,5}(?:就|便)?(?:用|换|切|选|连)哪|多少(?:就|便)/;
const KG_OBJ = /(?:^|[^小])猫(?!咪|眼)|光猫|交换机|机顶盒|打印机|nas|群晖|主机|服务器|软路由|D/, KG_RT0 = /路由|openclash|clash|代理|插件|小猫|网络?(?:重启|$)/;
function kgTalk(cs, a, ctx) {
	const Z = cs.map((c) => kgMask(c, ctx).slice(1, -1).replace(/\s+/g, '').replace(KG_TAIL, '')), v = new RegExp((KG_NV[a.i] || '用|开|切|换|改|走').replace('|N', '')), W = Z.join(' ');
	// 保持原样：去掉「留着、开着」以后，后面没有别的动作
	if (!(a.i === 'pause' && /一直停/.test(W))) for (let i = 0; i < Z.length; i++) { const b = Z[i].replace(KG_STAY, ''); if (b !== Z[i] && KG_ST1.test(Z[i]) && ![b].concat(Z.slice(i + 1)).some((z) => v.test(z)) && !Z.slice(0, i).some((z) => v.test(z) && !/[着留]/.test(z))) return 'no'; }
	const past = (z) => { const m = new RegExp('^(?:[^ ]{0,5}?)' + KG_PW + '[^ ]*?(?:' + v.source + ')[^ ]*(?:了|过)').test(z) && !/(?:吧|一下|给我|帮我)$/.test(z) && !/(?:的|那[台个])[^了过]*$/.test(z.replace(/了?$/, '')); if (m) return true;
		const k = new RegExp('(?:' + v.source + ')[^ ]{0,9}?(?:[之以]后|那会儿?|的时候|那阵子?)([^ ]*)$').exec(z) || new RegExp('(?:' + v.source + ')[新启闭步]?完([^ ]*)$').exec(z); return !!(k && KG_PAFT.test(k[1]) && !/^(?:再|就?(?:帮|把|给)|.{0,4}(?:换|切|测|重启|清))/.test(k[1])); };
	const T = Z.map((z) => past(z) || new RegExp('(?:' + v.source + ')[新启]?(?:了|过)[^ ]*?(?:反而|还是|倒是|结果|却|也没)').test(z)); if (T.some(Boolean) && !Z.some((z, i) => i > T.indexOf(true) && !T[i] && v.test(z) && !/[忘没]/.test(z))) return 'past';
	{ const m = new RegExp('(?:' + v.source + ')[^ ]{0,9}?[之以]后$|(?:' + v.source + ')[新启闭步]?完.{0,5}$').exec(Z[0]); if (m && Z.length > 1 && KG_PAFT.test(Z.slice(1).join('')) && !Z.slice(1).some((z) => KG_VERB.test(z))) return 'past'; }
	if (KG_WQ.test(W) && !KG_WQN.test(W)) return 'ask';
	if (/^(?:reboot|pxre|pxoff|off)$/.test(a.i) && Z.some((z, i) => KG_OBJ.test(z) && /重启|重开|重新|断电|关|停/.test(z) && !KG_RT0.test(z) && (/[a-z一-龥]/.test(cs[i]) && (kgType(cs[i]) || !/[它他她]/.test(cs[i])) || (i && KG_OBJ.test(Z[i - 1]) && !KG_RT0.test(Z[i - 1])))) && !Z.some((z) => KG_RT0.test(z) && v.test(z))) return 'obj';
	if (a.i === 'pause' && /还在(?:玩|看|刷|用|打|上网)/.test(W) && !KG_STOPV.test(cs.join(' '))) return 'past';
	return '';
}
function kgGate(text, ctx, r, deep) {
	const isA = (a) => /[dc]/.test((KG_I[a.i] || {}).k) && !a.how, A = r.acts.filter(isA); if (r.taught || !A.length || !/^(?:do|pick|ask)$/.test(r.st)) return r;
	const s = kgNorm(text), cs = kgCut(s, ctx), D = (i, x) => ({ st: 'do', acts: [Object.assign({ i, k: KG_I[i].k }, x || {})], alts: [] }); if (!cs.length) return r;
	// 「线路嘛 香港的就行」：说了地区，不是要最快的
	if (A.length === 1 && A[0].i === 'best' && !/快|低|好|顺|稳|别|不|慢|卡|烂|换(?:一?个|掉)/.test(s)) { const n = kgNode(s, ctx); if (n.w && n.l.length) { const a = kgMake('tonode', s, ctx).a; a.k = 'd'; return { st: a.ask ? 'ask' : a.pick || a.nodes ? 'pick' : 'do', acts: [a], alts: [] }; } }
	if (!deep) { const c1 = kgCut(s.replace(/接着(?=[用开亮挂跑]着?(?:吧|\s|$))/g, '继续'), ctx), w = A.length === 1 ? kgTalk(c1, A[0], ctx) : A.map((a) => kgTalk(c1, a, ctx)).find((x) => x === 'past' || x === 'ask'); if (w) return w === 'no' ? D('keep') : { st: 'guess', acts: [], alts: [A[0].i] }; }
	const has = (c, a) => { if (cs.length === 1) return true; const q = kgLay(c, ctx) || kgRules(c, ctx); return q.acts.some((x) => x.i === a.i && !x.how); };
	// 「美国太慢了 换个别的节点」：不是换到美国
	if (cs.length > 1 && A.length === 1 && A[0].i === 'tonode' && cs.some((c) => /[换切选用](?:一?个|到|成)?(?:别的|其他|其它|另外|另一?个)/.test(c) && !kgNode(c, ctx).w)) return D('best');
	// 最后一截是「算了」，前面那截自己就听得出要做什么：不做了
	const e = cs[cs.length - 1]; if (cs.length > 1 && KG_AX.test(e.replace(/\s/g, ''))) { const q = kgRules(cs.slice(0, -1).join(' '), ctx); if (q.acts.some(isA) || kgLay(cs.slice(0, -1).join(' '), ctx)) return D('stop'); }
	if (cs.length > 1 && /^.{0,6}(?:没(?:有)?(?:反应|用|效果|成功|生效|变化)|还是(?:不行|一样|不通|卡|慢|.不(?:了|开|上))|^(?:它|他|她|灯)?不(?:灭|亮|行|停|断)|[停关断开换切限恢复更新改清连]不(?:了|掉|上|动|成)|失败了?|不管用)(?:啊|呀|了)?$/.test(e) && !/别|不要|不用/.test(e) && !/吧$/.test(cs[cs.length - 2]) && has(cs[cs.length - 2], A[A.length - 1])) return { st: 'guess', acts: [], alts: [A[A.length - 1].i] };
	if (cs.length > 1 && A.every((x) => x.i === 'pause') && (A.length > 1 || (A[0].dev || []).length > 1)) { const k = cs.filter((c) => !/^<(?:D(?:先|就)?别(?:再)?(?:玩|看|刷)了?|不是D)>$/.test(kgMask(c, ctx))); if (k.length && k.length < cs.length) { const q = kgParse0(k.join(' '), ctx); if (/^(?:do|pick)$/.test(q.st) && q.acts.length && q.acts.every((x) => x.i === 'pause' && !x.ask)) return q; } }
	// 「切到台湾 不不不 别切」：先说了要做，后面单独一截反悔
	{ const Z = cs.map((c) => kgMask(c, ctx).slice(1, -1).replace(/\s+/g, '').replace(KG_TAIL, '')); let hi = -1; cs.forEach((c, i) => { if (hi < 0 && cs.length > 1 && A.some((a) => has(c, a))) hi = i; }); if (hi >= 0) for (let i = hi + 1; i < cs.length; i++) { const m = KG_NB.exec(Z[i]); if (/^(?:不+|别+|(?:不行)+|不对|等等|等一下|慢着|打住)$/.test(Z[i]) && (i === cs.length - 1 || /^(?:先|还是)?(?:不|别)/.test(Z[i + 1])) || (m && !/了$/.test(Z[i]) && A.every((a) => (KG_NO2[a.i] || '').indexOf(m[1]) < 0) && new RegExp(A.map((a) => KG_NV[a.i] || '用|开|切|换|改').join('|')).test(m[1]))) return D('keep'); } }
	const why = cs.map((c) => { let w = ''; for (const a of A) { const x = kgNo(c, a, ctx); if (x && (x === 'no' || has(c, a) || !cs.some((y) => has(y, a)))) { w = x; break; } } return w; }); if (!why.some(Boolean)) {
		const Z = cs.map((c) => kgMask(c, ctx).slice(1, -1).replace(/\s+/g, '')), nx = (z) => KG_NX.test(z.replace(KG_NXS, ''));
		const u = A.find((a) => { if (a.i === 'lay' || a.i === 'look') return false; const H = cs.map((c) => has(c, a)), v = new RegExp(KG_NV[a.i] || '用|开|切|换|改'); let hi = H.indexOf(true); if (hi < 0) hi = Math.max(0, Z.findIndex((z) => v.test(z)));
			return Z.some((z, i) => i >= hi && nx(z) && !(KG_NOK[a.i] && new RegExp(KG_NOK[a.i]).test(z)) && !H.some((y, k) => y && k > i && !nx(Z[k]))); });
		return u && r.st === 'do' ? { st: 'guess', acts: [], alts: [u.i], was: u } : r;
	}
	const rest = cs.filter((c, i) => !why[i]); if (rest.length && !deep) { const q = kgGate(rest.join(' '), ctx, kgParse0(rest.join(' '), ctx), 1); if (['pause:resume', 'limit:unlimit', 'ledon:ledoff', 'guest:unguest', 'bypass:unbypass'].some((x) => { const [m, n] = x.split(':'); return (q.acts.some((y) => y.i === m) && A.some((y) => y.i === n)) || (q.acts.some((y) => y.i === n) && A.some((y) => y.i === m)); }) && cs.indexOf(rest[rest.length - 1]) < why.lastIndexOf('no')) return D('keep'); if (/^(?:do|pick|ask)$/.test(q.st) && q.acts.some(isA) && (!q.acts.some((x) => A.some((y) => y.i === x.i)) || q.acts.some((x) => isA(x) && new RegExp((KG_NV[x.i] || '用|开|走|改|设|放|藏|搬|顶|显示') + '|换|切').test(rest.join(' '))))) return q; }
	const a = A[0], w = why.find(Boolean);
	if (w === 'no') { const z = kgMask(cs[why.indexOf(w)], ctx); return a.i === 'mode' ? { st: 'guess', acts: [], alts: ['mode'] } : a.i === 'tonode' && !/[换切]/.test(z) ? { st: 'guess', acts: [], alts: ['best', 'tonode'] } : a.i === 'unbypass' && (a.dev || []).length && !/不用|不必|不需要|能不能|可不可以|为什么|谁/.test(z) ? D('bypass', { dev: a.dev }) : a.i === 'bypass' && (a.dev || []).length ? { st: 'guess', acts: [], alts: ['unbypass'], was: { i: 'unbypass', dev: a.dev } } : D('keep'); }
	if (w === 'q' && KG_ASKR[a.i]) return D(KG_ASKR[a.i]); if (w === 'q' && /^(?:limit|unlimit|bypass|unbypass|rename)$/.test(a.i) && (a.dev || []).length === 1) return D('devinfo', { dev: a.dev });
	return { st: 'guess', acts: [], alts: [a.i], was: a.ask || a.pick ? undefined : a };
}
// 「隐藏反馈 暂停平板」：改布局的那几截拿出来，剩下的照常听，两样都做。剩下的没听懂就放在 left，做完告诉他
function kgMix(text, ctx) {
	if ((ctx.taught || []).length && kgTaught(text, ctx)) return null; const cs = kgCut(kgNorm(text), ctx); if (cs.length < 2 || cs.length > 5) return null;
	const L = cs.map((c) => kgLay(c, ctx)); if (!L.some(Boolean) || L.every(Boolean)) return null; const A = []; L.forEach((x) => x && x.acts.forEach((a) => { const o = a.i === 'lay' && A.find((y) => y.i === 'lay'); if (o) o.ops = o.ops.concat(a.ops); else A.push(a); }));
	const rest = cs.filter((c, i) => !L[i]).join(' '), q = kgParse0(rest, ctx); if (/^(?:do|pick|ask)$/.test(q.st) && q.acts.length && !q.acts.some((a) => (KG_I[a.i] || {}).k === 'm')) return Object.assign({}, q, { acts: L[0] ? A.concat(q.acts) : q.acts.concat(A), clean: undefined });
	return { st: 'do', acts: A, alts: [], left: KG_VERB.test(rest) ? rest : undefined };
}
/* ---- 7.1.1 第 34 项：说了要改什么、能弹表单的几句，还有以前听错的几样。只认说得清楚的，模型没学过，规则说了算。
   回动作：split { q 哪个网站或软件, site 网址, to 'DIRECT' | 'PROXY' | '' 跟随全局, rg 地区, node 节点 }；名称、密码要原话里的大小写，在 42-kyform.js 里取 ---- */
const KG_FQ = /[?？]|吗|嘛$|怎么|如何|为什么|多少|什么|哪|谁|有没有|是不是|会不会|多久/, KG_FCH = /改|换|设|更|重置|弄|调|固定|重新/, KG_FNO = /别(?!走代理|用代理)|不要(?!走代理|用代理)|不想|不必|不用(?!代理)|先不|不能|取消|忘/;
// 不是网站、软件的：说的是全家、整个网络、设备
const KG_FNX = /^(?:网|外网|内网|网络|网页|上网|流量|数据|线路|节点|代理|模式|规则|全局|自动|默认|路由器|openclash|wifi|访客|设备|所有的?|全部的?|全都?|都|整个|全家|家里|大家|我们?|你|它|他|她|现在|今[天晚]|以后|晚上|白天|东西|视频|电影|电视剧|剧|下载|上传|这个|那个|一?下|一?个|当前|目前|直接|先|再|要|想|能|就)$|分钟|小时|之?后|让|把|给|所有|全部|全家|整个|国[外内]|海外|境外|大陆|其他|其它|剩下|访客|[?,]|节点|代理|模式|为什么|如果|但|太|不|了|的时候|网速|走|切|换/;
const KG_FTG = /^(?:这个|那个|某个|一个|这|那)?(?:网站|网址|网页|站点|软件|应用|app)$/;
function kgDest(d, ctx) { // 去向那半句：直连、代理、跟随全局、地区、节点名
	if (/^(?:直连|不走代理|别走代理|不要走代理|不用代理|不经过代理|绕过代理)$/.test(d)) return { to: 'DIRECT' }; if (/^代理$/.test(d)) return { to: 'PROXY' }; if (/^跟随全局$/.test(d)) return { to: '' };
	const x = d.replace(/(?:的)?(?:节点|线路|那边|出去)+$/, ''), rg = KG_REG.find((r) => { const m = r[1].exec(x + '节点'); return m && m.index === 0 && m[0].length === x.length; }); if (rg) return { rg: rg[0] };
	const n = kgNode(d, ctx); return n.l.length && kgNorm(n.w || '').replace(/\s/g, '').length >= x.length - 1 ? n.l.length === 1 ? { node: n.l[0] } : { rg: n.rg } : null;
}
function kgForm(s, ctx) {
	if (!s || s.length > 60) return null; const z = s.replace(/\s+/g, '').replace(/^(?:请|麻烦|帮我|帮忙|给我|我想|我要|想|以后|先)+/, '').replace(/(?:吧|啊|呀|哦|呢|一下|好了|就行|就好|谢谢|[,.。])+$/, ''), q = KG_FQ.test(z), no = KG_FNO.test(z);
	// 以前听错的：改 DNS 当成清缓存、固定 IP 当成查设备、API 密钥听不懂
	if (/dns/.test(z) && !/清|刷新|缓存|重置/.test(z) && !q && !no && /(?:改|换|设置?|修改|更换|更改|配置|指定|自定义).{0,8}dns|dns.{0,8}(?:改|换|设|指定)/.test(z)) return { i: 'go', p: 'wan' };
	if (/(?:固定|绑定|静态|指定|分配)(?:一?个|一下|到|在|成)?.{0,3}ip(?!v|ad|hone)|ip(?:地址)?.{0,3}(?:固定|绑定)|静态(?:地址|ip)/.test(z) && !q && !no) return { i: 'go', p: 'lanset' };
	if (/(?:新建|新增|创建|生成|添加|加|建).{0,4}(?:开放)?(?:api|接口)(?:的)?(?:密钥|秘钥|key|令牌)|开放api/.test(z) && !q && !no && !/deepseek|gpt|claude|gemini|openai/.test(z)) return { i: 'go', p: 'openapi' };
	if (q || no) return null; const wf = /wifi|(?:2\.4|5)g/.test(z), gu = /访客/.test(z);
	if (gu && /密码/.test(z) && (KG_FCH.test(z) || /每次/.test(z)) && !/路由器密码|限速/.test(z)) return { i: 'guestset', fx: /每次|随机/.test(z) ? 0 : /固定|不变/.test(z) ? 1 : undefined };
	if (wf && !gu && KG_FCH.test(z) && /密码|名字|名称|ssid|改名|命名/.test(z) && !/隐藏|信道|关|开|后台/.test(z.replace(/(?:改|换|设|叫)(?:成|为|叫|到).*$/, ''))) return { i: 'wifiset' };
	// 分流：谁走哪里
	const V = '(?:(?:切换|设置|指定|切|换|改|设|调|弄)(?:成|为|到|走|用|在)*|走|用|从|经过)(?:走|用)?', DR = '(?:走|用)?直连|不走代理|别走代理|不要走代理|不用代理|不经过代理|绕过代理|跟随全局';
	let m = new RegExp('^(?:能否|可否|可以)?(?:把|让|给|将|叫|使|对)?(.{1,24}?)(?:的流量)?(?:都|全都?|只|就|也|单独|一直|默认|直接|固定)*(?:(?:' + V + ')?(' + DR + ')|(?:' + V + ')(代理|.{1,16}))$').exec(z), X = m && m[1], d = m && kgDest((m[2] || m[3]).replace(/^(?:走|用)(?=直连)/, ''), ctx);
	if (!d && (m = /^(?:走|用)(.{1,14}?)(?:的)?(?:节点|线路)?(?:来|去)?(?:看|上|玩|打开|刷|访问|用|听)(.{2,16})$/.exec(z))) { X = m[2]; d = kgDest(m[1], ctx); }
	if (!d || !X) return null; const st = KG_SITE.find((x) => x[2].test(X)), dom = /^(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:\/.*)?$/.exec(X), tg = KG_FTG.test(X), ap = KG_APP.exec(X); X = X.replace(/^(?:这个|那个)(?=.{2})/, '').replace(/(.{2})(?:这个|那个)?(?:网站|软件|应用|app)$/, '$1');
	const sure = dom || tg || (st && kgNorm(X).replace(st[2], '').length < 2) || (ap && ap[0].length >= X.length - 1);
	if (!sure && (X.length < 2 || KG_FNX.test(X) || KG_KIN.test(X) || kgType(X) || kgDevs(X, ctx).g.length)) return null; if (d.to === '' && !sure) return null;
	return Object.assign({ i: 'split', p: 'split' }, d, dom ? { site: dom[1].replace(/^www\./, '') } : tg ? { tg: /网/.test(X) ? 'site' : 'app' } : { q: st && !ap ? st[1] : X });
}
/* 上网计划、定时用：一句话里的几点到几点、星期几。w：plan | reboot | wifi。没说早晚的照常理猜（断网、关 Wi-Fi 是晚上），表单里能改 */
function kgSpan(s, w) {
	const re = new RegExp('(凌晨|早上|早晨|清晨|上午|中午|下午|傍晚|晚上|夜里|半夜|今晚|明早|晚|早)?的?(\\d+|[零一二两三四五六七八九十]+)(?:点钟?|:)(?:(半)|(一|三)刻|(\\d{1,2}|[零一二三四五六七八九十]+)分?)?', 'g'), T = [], z = s.replace(/\s+/g, '').replace(/零点/g, '0点'); let m;
	while ((m = re.exec(z)) && T.length < 2) { const h = kgNum(m[2]), mi = m[3] ? 30 : m[4] ? (m[4] === '一' ? 15 : 45) : m[5] ? kgNum(m[5]) : 0; if (h <= 24 && mi < 60) T.push({ h, mi, pd: m[1] || '', at: m.index }); }
	const o = {}, H = (t, def) => { let h = t.h % 24; const p = t.pd; if (/下午|傍晚/.test(p) && h < 12) h += 12; else if (/晚|夜/.test(p)) h = h === 12 ? 0 : h >= 5 && h < 12 ? h + 12 : h; else if (p === '中午') h = h < 4 ? h + 12 : h; else if (p === '凌晨') h = h === 12 ? 0 : h; else if (!p && h <= 12) h = def(h); return h; }, F = (h, t) => String(h % 24).padStart(2, '0') + ':' + String(t.mi).padStart(2, '0');
	o.on = w === 'plan' && T.length > 1 && /只能|只许|只准|只让|允许|可以|才能|能上网|可上网/.test(z) && !/断|停|不能|不许|不让|不准|禁/.test(z) ? 1 : 0;
	const nt = w === 'reboot' ? (h) => (h === 12 ? 0 : h) : o.on ? (h) => (h < 12 ? h + 12 : h) : (h) => (h === 12 ? 0 : h >= 6 && h < 12 ? h + 12 : h);
	if (T.length) { const a = H(T[0], nt); if (T.length > 1) { const b = T[1], e = H(b, (h) => (a >= 12 && h > T[0].h && h < 12 && (T[0].h < 12) ? h + 12 : h === 12 && a >= 12 && a < 24 ? 0 : h)); o.from = F(a, T[0]); o.to = F(e, b); if (o.from === o.to) delete o.to; } else if (w !== 'reboot' && /恢复|再开|开启|打开|能上/.test(z.slice(T[0].at)) && !/断|停|关|不/.test(z.slice(T[0].at))) o.to = F(H(T[0], (h) => h), T[0]); else o.from = F(a, T[0]); }
	const D = (c) => ({ 日: 7, 天: 7 }[c] || KG_DG[c]); let x;
	if (/周末|双休/.test(z)) o.d = [6, 7]; else if (/工作日|平日|上学(?:日|的?时候)/.test(z)) o.d = [1, 2, 3, 4, 5]; else if ((x = /(?:周|星期)([一二三四五六日天])(?:到|至|-)(?:周|星期)?([一二三四五六日天])/.exec(z))) { const a = D(x[1]), b = D(x[2]); o.d = [1, 2, 3, 4, 5, 6, 7].filter((k) => (a <= b ? k >= a && k <= b : k >= a || k <= b)); }
	else { const l = new Set(); z.replace(/(?:周|星期)([一二三四五六日天])((?:[、,和跟]?(?:周|星期)?[一二三四五六日天](?![点十\d]))*)/g, (_, a, b) => { l.add(D(a)); for (const c of b) if (/[一二三四五六日天]/.test(c)) l.add(D(c)); return ''; }); if (l.size) o.d = [...l].sort(); else if (/每[天日晚早]|天天/.test(z)) o.d = [1, 2, 3, 4, 5, 6, 7]; }
	return o;
}
function kgEasy(text, ctx) {
	if ((ctx.taught || []).length && kgTaught(text, ctx)) return null; { const f = kgForm(kgNorm(text), ctx); if (f) { const a = {}; for (const k in f) if (f[k] !== undefined) a[k] = f[k]; return { st: 'do', acts: [Object.assign(a, { k: KG_I[f.i].k })], alts: [] }; } }
	const s = kgNorm(text).replace(/\s+/g, '').replace(/识别/g, '认').replace(/别人/g, '有人'); if (!s || s.length > 60) return null; const D = (i, x) => ({ st: 'do', acts: [Object.assign({ i, k: KG_I[i].k }, x || {})], alts: [] });
	const ly = kgLay(text, ctx); if (ly) return ly;
	if (KG_QR.test(s) && KG_QRV.test(s) && !KG_QRN.test(s) && s.length < 24) return D('qr');
	const w = kgWx(s, ctx); if (w) return D('weather', w); if (/^(?:我的?|本机|外网|公网|出口)ip(?:地址)?(?:是|叫)?(?:什么|多少|啥)$/.test(s)) return D('myip');
	const nw = kgNews(s); if (nw) return D('news', nw);
	{ const z = kgMask(kgNorm(text), ctx).slice(1, -1).replace(/\s+/g, '').replace(KG_TAIL, ''), m = /^(?:请|帮我|麻烦|先)?(?:给|把|将|让)?D(?:的|上的?|上面的?|那边的?)?(?:把)?代理(?:给我|先|也|都)?(关|停|断|打?开|恢复)(?:掉|了|上|一下)*$/.exec(z) || /^(?:请|帮我|麻烦|先)?(?:给|帮)D(关|停|断|打?开|恢复)(?:掉|了|上|一下)*代理$/.exec(z);
		if (m) { const g = kgDevs(kgNorm(text), ctx).g; if (g.length && g.every(kgSure)) return D(/[开恢]/.test(m[1]) ? 'unbypass' : 'bypass', { dev: g.map((x) => x[0].mac) }); } }
	const k = kgWk(text, s, ctx); if (k) return D('wiki', k);
	return null;
}
function kgParse(text, ctx) { const C = Object.assign({ now: Date.now(), devs: [], nodes: [] }, ctx || {}), r = kgGate(text, C, kgParse0(text, C)); if (r.acts.length > 1 && !r.taught) r.acts = r.acts.filter((a, i, l) => l.findIndex((b) => JSON.stringify(b) === JSON.stringify(a)) === i); return r; }
function kgParse0(text, ctx) {
	ctx = Object.assign({ now: Date.now(), devs: [], nodes: [] }, ctx || {}); const E = kgEasy(text, ctx) || kgMix(text, ctx); if (E) return E; const R = kgRules(text, ctx); if (R.acts.some((a) => /^(?:split|wifiset|guestset)$/.test(a.i)) && /^(?:do|pick|ask)$/.test(R.st)) return R; if ((!KG_M && !KG_NEW) || R.taught || (R.st === 'none' && !R.alts.length && !String(text || '').trim())) return R;
	let s = kgNorm(text); if (s.length > 200 || !s.replace(/[?,.\s]/g, '')) return R; if (R.fixed) s = kgSound(s);
	// 好几句话里每句都是一件事的，规则已经拆开了；没拆开的整句交给小模型
	const R2 = KG_NEW && kgRules(text, ctx), old = KG_M ? kgSmart(s, ctx, R) : R; return KG_NEW ? kgAgree(old, KG_NEW(s, ctx, R2)) : old;
}
/* 新模型（42-kymind.js）下好以后：查和问的用新的；会动手的，新旧两边听的一样才直接做，不一样先问（用户 12/26 定） */
let KG_NEW = null;
const kgDoes = (r) => (/^(?:do|pick|ask)$/.test(r.st) ? r.acts.filter((a) => kgAct(a.i) && !a.how) : []);
function kgAgree(o, n) {
	if (o.st === 'do' && o.acts.length === 1 && /^sub(?:add|ed)$/.test(o.acts[0].i)) return o; // 新模型没学过的，规则说了算
	const A = kgDoes(o), B = kgDoes(n); if (!A.length && !B.length) return n;
	// 新的听出来是「别做」、教一句、忘掉一句、搜东西：不动手，照新的（撤回、再来一次、改上一件会动手，照旧要对得上）
	if (n.st === 'do' && n.acts.length && n.acts.every((a) => (KG_I[a.i] || {}).k === 'm' && !/^(?:undo|redo|fix|yes)$/.test(a.i))) return n;
	const ks = (l, f) => l.map(f).sort().join('+'), full = (a) => [a.i, (a.dev || []).slice().sort(), a.pick ? 1 : 0, a.t || 0, a.rate || 0, a.mode || '', a.node || '', a.nodes || '', a.name || ''].map((x) => JSON.stringify(x)).join('|');
	if (ks(A, full) === ks(B, full)) return n;
	// 同一件事，一边还缺东西（哪台、多少）：用要问的那边，问清楚再做
	if (ks(A, (a) => a.i) === ks(B, (a) => a.i)) { const q = [n, o].find((r) => r.st !== 'do'); if (q) return q; }
	// 两种听法都列出来让人点，点哪个就照哪个做
	const two = [n, o].filter((r) => /^(?:do|pick|ask)$/.test(r.st)).map((r) => r.acts.filter((a) => KG_I[a.i] && KG_I[a.i].k !== 'm')).filter((l) => l.length);
	return { st: 'guess', acts: [], two, ask: !B.length, alts: [...new Set(two.flat().map((a) => a.i).concat(n.alts || []))].slice(0, 3), g: n.g, p: n.p };
}
function kgRules(text, ctx) {
	ctx = Object.assign({ now: Date.now(), devs: [], nodes: [] }, ctx || {}); const s = kgNorm(text), out = (st, x) => Object.assign({ st }, x || {}); if (!s.replace(/[?,.\s]/g, '')) return out('none', { acts: [], alts: [] });
	const tg = kgTaught(text, ctx); if (tg) return out('do', { acts: tg.t.acts.map((a) => Object.assign({}, a, tg.tm && (KG_I[a.i] || {}).need === 'dev' && a.i === 'pause' ? { t: tg.tm } : {})), taught: tg.t, alts: [] });
	if (/^(?:如果|要是|假如|万一|只要|一旦)|的话[,，]?(?:就|再|帮)|会怎么?样$|有什么(?:用|影响|后果)|没什么用|不管用|(?:昨天|之前|上次|他|她|客服|别人)(?:.{0,6})说|我(?:刚|已经|刚刚|刚才|都).{0,12}了|我把.{1,12}了.|(?:客服|师傅|别人|他|她|朋友|老师|人家|网上|说明书).{0,4}(?:让|叫|说|告诉|要)我|了(?:还是|但是?|可是|也没|也不)|要不要|是不是(?:该|要|得)|(?:能|会).{0,4}(?:解决|好|断网|影响|坏)(?:吗|么)|有用吗|什么意思|会(?!下雨|下雪).{0,8}吗$/.test(s) && !/^(?:以后|记住|教)|网|路由器怎么样|现在怎么样/.test(s.replace(/网不好|网卡|网断/, ''))) return out('ai', { acts: [], alts: kgNear(s).map((x) => x[0]) });
	let r = kgTry(s, ctx), fx = 0; const good = (z) => z.acts.length && !z.bad && z.acts.every((a) => a.l < 4);
	{ const s2 = kgSound(s); if (s2 !== s) { const r2 = kgTry(s2, ctx); if ((good(r2) && (!good(r) || r2.left < r.left)) || (!r.acts.length && r2.acts.length)) { r = r2; fx = 1; } } }
	const near = () => { const o = []; r.acts.forEach((a) => { if (KG_I[a.i].k !== 'm' && o.indexOf(a.i) < 0) o.push(a.i); }); kgNear(s).forEach((x) => { if (o.indexOf(x[0]) < 0) o.push(x[0]); }); return o.slice(0, 3); };
	if (!r.acts.length) { const n = kgNear(s); return out(n.length && n[0][1] >= 0.3 ? 'guess' : s.length > 7 || /为什么|怎么|如何|吗|什么/.test(s) ? 'ai' : 'none', { acts: [], alts: near() }); }
	if (KG_NOTCMD.test(s) && r.acts.some((a) => /[dc]/.test(KG_I[a.i].k) && !a.how)) return out('guess', { acts: [], alts: near(), was: r.acts[0] });
	const lm = Math.max.apply(null, r.acts.map((a) => a.l || 0)); for (const a of r.acts) { const k = KG_I[a.i].k, L = a.l; delete a.l; a.k = k; const lim = k === 'c' || k === 'd' ? 1 : k === 'm' ? 99 : 9; if (L > lim && !a.how) return out(L > 12 ? 'ai' : 'guess', { acts: [], alts: near(), was: a }); }
	if (r.bad && r.acts.some((a) => /[dc]/.test(a.k))) return out('guess', { acts: [], alts: near(), part: r.acts });
	const p = r.acts.find((a) => a.pick || a.nodes || a.or), q = r.acts.find((a) => a.ask), clean = lm === 0;
	return out(q ? 'ask' : p ? 'pick' : 'do', { acts: r.acts, alts: [], fixed: fx ? 1 : undefined, clean });
}
