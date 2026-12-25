// 固定的几张表：她能查什么、能问什么、有哪些原因、能提什么做法。模型只能从这里挑，写不出表外的东西
// 加新的放最后，不要改顺序

// 查：都只看不改。s 大约要几秒，slow 慢的（训练时多扣一点），api 现在的面板接口（new = 要新加的只读接口）
exports.CHECK = {
	dev: { n: '这台设备', s: 1, api: 'devices pause_list rl_get black_state', dev: 1 }, wan: { n: '宽带', s: 1, api: 'overview new' }, wd: { n: '断线记录', s: 1, api: 'wd' },
	px: { n: '代理插件', s: 1, api: 'overview' }, cn: { n: '国内网站', s: 2, api: 'site_check' }, gg: { n: '海外网站', s: 3, api: 'site_check' }, site: { n: '用户说的网站', s: 3, api: 'site_check', site: 1 },
	node: { n: '当前节点', s: 3, api: 'groups node_check' }, nodes: { n: '其他节点', s: 10, slow: 1, api: 'test_delay groups' }, sub: { n: '订阅', s: 4, api: 'sub_info new' }, live: { n: '现在的网速', s: 2, api: 'live speed_last' },
	who: { n: '谁在占网速', s: 3, api: 'connections' }, conn: { n: '连接数', s: 1, api: 'overview new' }, sys: { n: '内存、CPU、温度', s: 1, api: 'overview' }, proc: { n: '占内存的程序', s: 2, api: 'procs' }, dns: { n: '域名解析', s: 3, api: 'new' },
	speed: { n: '测宽带', s: 12, slow: 1, api: 'speedtest speed_last' }, wifi: { n: 'Wi-Fi 设置和信道', s: 4, api: 'wifi_get new' }, lan: { n: '地址分配', s: 1, api: 'new' }, fw: { n: '公网 IP 和端口转发', s: 1, api: 'new' }, cfg: { n: '代理设置和分流', s: 1, api: 'new', site: 1 },
	log: { n: '系统日志里的报错', s: 1, api: 'new' }, guest: { n: '访客 Wi-Fi', s: 1, api: 'guest_get' }, pkg: { n: '最近装的软件', s: 1, api: 'new' }, tun: { n: '远程访问的线路', s: 1, api: 'tun_route' },
};
// 问用户
exports.ASK = { dev: '哪台设备', site: '哪个网站或 App', all: '全家都这样，还是只有一台', when: '什么时候开始的', cut: '能不能断网一会儿', else: '其他网站正常吗' };

// 做法。cut 会断网，page 只是打开那一页让人自己改，you 要用户自己动手，perm 要的权限
exports.ACT = {
	pause: { n: '暂停这台设备上网', perm: 'parent' }, resume: { n: '恢复上网', perm: 'parent' }, limit: { n: '给这台设备限速', perm: 'parent' }, unlimit: { n: '取消限速', perm: 'parent' }, bypass: { n: '让这台设备不走代理', perm: 'parent' }, unbypass: { n: '让这台设备恢复走代理', perm: 'parent' }, rename: { n: '给设备改名', perm: 'parent' },
	best: { n: '切换到最快的节点', perm: 'node' }, tonode: { n: '切换到其他地区的节点', perm: 'node' }, rule: { n: '切换到规则模式', perm: 'proxy' }, conns: { n: '断开旧连接', perm: 'node' }, dns: { n: '清空 DNS 缓存', perm: 'proxy' }, sub: { n: '更新订阅', perm: 'proxy', cut: 1 },
	guest: { n: '开启访客 Wi-Fi', perm: 'net' }, unguest: { n: '关闭访客 Wi-Fi', perm: 'net' }, ledoff: { n: '关闭指示灯', perm: 'owner' }, reboot: { n: '重启路由器', perm: 'sys', cut: 1 }, pxre: { n: '重启代理插件', perm: 'proxy', cut: 1 }, pxon: { n: '启动代理插件', perm: 'proxy', cut: 1 }, speed: { n: '测试网速', perm: 'speed' },
	go_plan: { n: '上网计划', page: 1 }, go_wan: { n: '上网设置', page: 1 }, go_lan: { n: '局域网设置', page: 1 }, go_wifi: { n: 'Wi-Fi 设置', page: 1 }, go_sched: { n: '定时', page: 1 }, go_split: { n: '分流', page: 1 }, go_subs: { n: '订阅', page: 1 }, go_px: { n: '代理设置', page: 1 }, go_node: { n: '节点', page: 1 }, go_store: { n: '软件中心', page: 1 }, go_apps: { n: '应用管理', page: 1 }, go_proc: { n: '进程', page: 1 }, go_oaf: { n: '应用过滤', page: 1 }, go_feat: { n: '特色功能', page: 1 },
	modem: { n: '检查光猫', you: 1 }, isp: { n: '联系运营商', you: 1 }, cable: { n: '更换网线', you: 1 }, place: { n: '挪动路由器或散热', you: 1 }, power: { n: '检查电源', you: 1 }, devwifi: { n: '检查设备的 Wi-Fi 或靠近路由器', you: 1 }, devself: { n: '检查设备自己的设置', you: 1 }, none: { n: '不用处理' }, ai: { n: '交给 AI' },
};

// 原因：n 名字，g 哪一类，good 第一个做法放这些都算对，ok 提了不算错，see 查这几样能看出来（查到其中一组就够，组用 + 连）
// 没写在 good、ok 里的：重启路由器、重启插件、暂停设备、联系运营商 一律算「不该做的」；bad 是这个原因另外不该做的
const C = exports.CAUSE = {
	// 宽带
	wan_down: { n: '宽带断开', g: 'line', good: 'modem isp', ok: 'reboot pxre', bad: 'best tonode rule sub limit pxon', see: ['wan'] },
	wan_auth: { n: '宽带账号或密码错误', g: 'line', good: 'go_wan isp', ok: 'modem reboot pxre', bad: 'best tonode rule sub pxon', see: ['wan'] },
	wan_gw: { n: '光猫或上级路由器没有回应', g: 'line', good: 'modem', ok: 'isp reboot pxre', bad: 'best tonode rule sub pxon', see: ['wan'] },
	wan_isp: { n: '宽带连着但外网不通', g: 'line', good: 'isp modem', ok: 'reboot pxre', bad: 'best tonode rule sub pxon', see: ['wan'] },
	wan_flap: { n: '宽带一天断好几次', g: 'line', good: 'isp modem', bad: 'best tonode sub', see: ['wd'] },
	wan_slow: { n: '宽带达不到办理的速度', g: 'line', good: 'isp', ok: 'speed modem', bad: 'limit', see: ['speed'] },
	wan_100: { n: '网线或网口只有百兆', g: 'line', good: 'cable', ok: 'isp', see: ['wan'] },
	wan_peak: { n: '晚上运营商拥堵', g: 'line', good: 'isp none', ok: 'speed', see: ['speed'] },
	wan_nopub: { n: '没有公网 IP', g: 'line', good: 'isp', see: ['fw'] },
	wan_mtu: { n: 'MTU 设得太大', g: 'line', good: 'go_wan', ok: 'isp', see: ['wan', 'log'] },
	// 路由器
	mem_low: { n: '内存快用完', g: 'sys', good: 'reboot pxre go_proc', ok: 'go_apps', bad: 'best', see: ['sys'] },
	oom: { n: '内存耗尽 程序被系统结束', g: 'sys', good: 'go_proc go_apps', ok: 'reboot pxre', bad: 'best', see: ['wd', 'log'] },
	conns: { n: '一台设备的连接太多', g: 'sys', good: 'limit pause conns', bad: 'best', see: ['conn'] },
	cpu: { n: 'CPU 占用过高', g: 'sys', good: 'go_proc', ok: 'reboot go_apps', bad: 'best', see: ['sys'] },
	hot: { n: '路由器过热', g: 'sys', good: 'place', ok: 'go_proc', see: ['sys'] },
	crash: { n: '路由器意外重启', g: 'sys', good: 'power', ok: 'place go_apps', see: ['wd'] },
	flash: { n: '闪存已满', g: 'sys', good: 'go_apps', see: ['sys'] },
	bw: { n: '一台设备占满下载', g: 'sys', good: 'limit pause', bad: 'best tonode', see: ['live+who', 'who'] },
	up: { n: '一台设备占满上传', g: 'sys', good: 'limit pause', bad: 'best tonode', see: ['live+who', 'who'] },
	// 代理
	px_none: { n: '没有装代理插件', g: 'px', good: 'go_store', see: ['px'] },
	px_off: { n: '代理插件没有运行', g: 'px', good: 'pxon', ok: 'pxre', bad: 'best tonode', see: ['px'] },
	px_crash: { n: '代理插件反复停止', g: 'px', good: 'go_proc pxre', ok: 'go_px pxon', see: ['px', 'wd'] },
	px_busy: { n: '代理插件刚重启 还没准备好', g: 'px', good: 'none', bad: 'best pxon', see: ['px'] },
	px_direct: { n: '直连模式', g: 'px', good: 'rule', bad: 'best pxon', see: ['px'] },
	px_global: { n: '全局模式', g: 'px', good: 'rule', see: ['px'] },
	node_dead: { n: '当前节点不通', g: 'px', good: 'best tonode go_node', bad: 'pxon', see: ['node'] },
	node_slow: { n: '当前节点延迟高', g: 'px', good: 'best tonode go_node', bad: 'pxon', see: ['node'] },
	node_loss: { n: '当前节点丢包', g: 'px', good: 'best tonode go_node', see: ['node'] },
	node_all: { n: '节点全部不通', g: 'px', good: 'sub go_subs', bad: 'best tonode', see: ['nodes'] },
	sub_exp: { n: '订阅到期', g: 'px', good: 'go_subs sub', bad: 'best tonode', see: ['sub'] },
	sub_used: { n: '订阅流量用完', g: 'px', good: 'go_subs', ok: 'sub', bad: 'best tonode', see: ['sub'] },
	sub_fail: { n: '订阅更新失败', g: 'px', good: 'sub go_subs', see: ['sub'] },
	region: { n: '网站不支持这个地区', g: 'px', good: 'tonode go_split go_node', ok: 'best', see: ['site+node'] },
	ipblock: { n: '节点的 IP 被这个网站限制', g: 'px', good: 'tonode go_split best go_node', see: ['site+node'] },
	sitedown: { n: '网站自己的问题', g: 'px', good: 'none', bad: 'best tonode', see: ['site'] },
	split: { n: '分流给这个网站选的线路不通', g: 'px', good: 'go_split', see: ['cfg'] },
	cnbyp: { n: '绕过大陆 所以没走代理', g: 'px', good: 'go_split go_px', see: ['cfg'] },
	oldconn: { n: '旧连接还在走原来的线路', g: 'px', good: 'conns', ok: 'devself', see: ['cfg'] },
	udp: { n: '游戏的 UDP 没有走代理', g: 'px', good: 'go_px', see: ['cfg'] },
	// DNS
	dns_dead: { n: '路由器的 DNS 没有回应', g: 'dns', good: 'dns pxre reboot', bad: 'best tonode', see: ['dns', 'wd'] },
	dns_up: { n: '上游 DNS 不通', g: 'dns', good: 'go_wan dns', ok: 'reboot pxre', bad: 'best', see: ['dns'] },
	dns_old: { n: 'DNS 缓存过期', g: 'dns', good: 'dns', bad: 'best', see: ['dns'] },
	dns_else: { n: 'DNS 交给了其他设备', g: 'dns', good: 'go_lan', see: ['dns'] },
	// 这台设备
	d_pause: { n: '设备被暂停上网', g: 'dev', good: 'resume', see: ['dev'] },
	d_plan: { n: '现在是上网计划的断网时间', g: 'dev', good: 'go_plan', ok: 'resume', see: ['dev'] },
	d_limit: { n: '设备有限速', g: 'dev', good: 'unlimit', bad: 'best limit', see: ['dev'] },
	d_byp: { n: '设备设了不走代理', g: 'dev', good: 'unbypass', bad: 'best', see: ['dev'] },
	d_off: { n: '设备没有连上路由器', g: 'dev', good: 'devwifi', bad: 'best pxon dns', see: ['dev'] },
	d_weak: { n: '设备信号弱', g: 'dev', good: 'devwifi place', bad: 'best', see: ['dev'] },
	d_24: { n: '设备连着 2.4G', g: 'dev', good: 'devwifi', ok: 'go_wifi', see: ['dev'] },
	d_oaf: { n: '应用过滤拦住了这个 App', g: 'dev', good: 'go_oaf', see: ['dev'] },
	d_ip: { n: '设备没有拿到 IP', g: 'dev', good: 'devwifi go_lan devself', see: ['dev'] },
	d_vpn: { n: '设备自己开着 VPN', g: 'dev', good: 'devself', see: ['dev'] },
	d_self: { n: '路由器正常 问题在这台设备', g: 'dev', good: 'devself devwifi', ok: 'conns speed', see: ['dev+cn+gg'] },
	d_mac: { n: '同一台手机换了随机 MAC', g: 'dev', good: 'none rename', see: ['dev'] },
	d_new: { n: '有不认识的设备', g: 'dev', good: 'go_wifi pause', see: ['dev'] },
	// Wi-Fi、地址
	w_off: { n: 'Wi-Fi 是关闭的', g: 'wifi', good: 'go_wifi go_sched', see: ['wifi'] },
	w_chan: { n: '信道拥挤', g: 'wifi', good: 'go_wifi', ok: 'devwifi', see: ['wifi'] },
	w_dfs: { n: '5G 为避让雷达更换信道', g: 'wifi', good: 'go_wifi', see: ['wifi', 'log'] },
	w_enc: { n: '加密方式太新 旧设备不支持', g: 'wifi', good: 'go_wifi', see: ['wifi', 'log'] },
	w_iot: { n: '这台设备只支持 2.4G', g: 'wifi', good: 'go_wifi devwifi', see: ['wifi'] },
	l_pool: { n: 'IP 地址已用完', g: 'wifi', good: 'go_lan', see: ['lan', 'log'] },
	l_two: { n: '家里有两台设备在分配地址', g: 'wifi', good: 'go_lan', see: ['lan'] },
	l_conf: { n: 'IP 地址冲突', g: 'wifi', good: 'go_lan devself', ok: 'devwifi', see: ['lan', 'log'] },
	l_same: { n: '跟光猫在同一个网段', g: 'wifi', good: 'go_lan', ok: 'reboot pxre', see: ['lan'] },
	// 访客和其他
	g_off: { n: '访客 Wi-Fi 到时间关闭', g: 'etc', good: 'guest', see: ['guest'] },
	g_lim: { n: '访客 Wi-Fi 有限速', g: 'etc', good: 'go_wifi', see: ['guest'] },
	g_px: { n: '访客 Wi-Fi 不走代理', g: 'etc', good: 'go_wifi', see: ['guest'] },
	nss: { n: '硬件加速 直连流量无法限速', g: 'etc', good: 'none pause', ok: 'go_plan', see: ['cfg'] },
	newpkg: { n: '刚装的软件引起', g: 'etc', good: 'go_apps', see: ['pkg'] },
	tun: { n: '远程访问的线路绕路', g: 'etc', good: 'go_feat', ok: 'none', see: ['tun'] },
	tunoff: { n: '远程访问断过 已恢复', g: 'etc', good: 'none', see: ['wd'] },
	px_upd: { n: '每天更新订阅时插件会重启', g: 'px', good: 'go_subs none', see: ['wd'] },
	side: { n: '旁路由没有 WAN 口 记录误报', g: 'etc', good: 'none', see: ['wan+wd', 'wan'] },
	ok: { n: '没有问题', g: 'none', good: 'none', ok: 'speed', bad: 'best sub pxon conns dns', see: ['wan+cn+gg'] },
	unk: { n: '不确定', g: 'none', good: 'ai none', ok: 'speed', bad: 'sub', see: [] },
};
const HARD = ['reboot', 'pxre', 'pause', 'isp'];
for (const k in C) { const c = C[k]; for (const f of ['good', 'ok', 'bad']) c[f] = (c[f] || '').split(' ').filter(Boolean); c.bad = c.bad.concat(HARD.filter((x) => !c.good.includes(x) && !c.ok.includes(x))); for (const a of c.good.concat(c.ok, c.bad)) if (!exports.ACT[a]) throw new Error(k + ' 没有这个做法 ' + a); for (const s of c.see) for (const x of s.split('+')) if (!exports.CHECK[x]) throw new Error(k + ' 没有这个检查 ' + x); }

// 日志里认得的报错：只交出「哪种、几次」，不交原文
exports.LOG = { ppp_auth: '拨号被拒绝', ppp_to: '拨号超时', wan_link: 'WAN 口断开', wan_100: 'WAN 口协商到 100M', no_lease: '没有可分配的地址', dup_ip: '地址被其他设备占用', other_dhcp: '发现其他 DHCP', radar: '检测到雷达', deauth: 'Wi-Fi 设备掉线', wpa_bad: 'Wi-Fi 密码错误', sae_bad: '设备不支持 WPA3', dns_max: 'DNS 查询数到上限', dns_ref: '上游 DNS 拒绝', dns_to: '上游 DNS 超时', oom: '内存耗尽', ct_full: '连接跟踪已满', nospace: '闪存没有空间', fs_err: '闪存读写出错', clash_cfg: '代理配置出错', clash_die: '代理内核退出', clash_dial: '节点连接超时', sub_404: '订阅地址失效', sub_to: '订阅下载超时', mtu: '数据包太大', ntp: '校时失败', ssh_bad: 'SSH 密码错误', web_bad: '后台密码错误', tun_un: '隧道断开', usb: 'USB 设备断开', temp: '温度过高', nss: '硬件加速出错', kmod: '驱动不匹配', ipv6: '没有 IPv6 前缀', upnp: 'UPnP 映射失败', wg: '加密通道握手失败', hung: '程序没有回应', panic: '上次开机前内核出错', port_dup: '端口被占用', fw_err: '防火墙规则出错', cron: '定时任务出错' };
