// 每样检查看到什么：look(家, 查哪样, { dev, site }) → [[哪一项, 值], …]。值只有数字、开关、固定的几个词；设备和节点用编号，不出现名字、IP、密码
const W = require('./world.cjs'), T = require('./table.cjs');
const pct = (x) => Math.round(x * 100), cnt = (w, f) => w.ev.filter((e) => e.t > w.now - 86400 && f(e)).length, di = (w, d) => (d ? w.devs.indexOf(d) + 1 : 0);
const L = {
	dev(w, o) {
		const d = w.devs.find((x) => x.name === o.dev || x.id === o.dev); if (!d) return [['有这台', 0]];
		return [['在线', +d.on], ['连接方式', d.on ? d.via : '无'], ['信号', d.on && d.via !== 'wire' ? d.sig : 0], ['暂停', d.pause ? '到时间恢复' : d.plan ? '定时断网' : '无'], ['限速 Mbps', d.lim], ['不走代理', +d.byp], ['拦住的 App', d.oaf.length], ['IP', { ok: '正常', none: '没有', static: '手动', conf: '冲突' }[d.ipst]], ['连接数', d.conns], ['下载 MB/s', +d.rx.toFixed(1)], ['上传 MB/s', +d.tx.toFixed(1)], ['首次连上', +d.isnew], ['跟旧设备是同一台', +d.mac], ['只连着一个地址', +d.vpn]];
	},
	wan: (w) => [['方式', w.wan.kind], ['已连接', +w.wan.up], ['连了几小时', Math.round(w.wan.h)], ['光猫有回应', +w.wan.gw], ['外网通', +w.wan.net], ['拨号出错', w.wan.err === 'auth' ? '账号或密码' : w.wan.err === 'gw' && w.wan.kind === 'pppoe' ? '没有回应' : '无'], ['网口 Mbps', w.wan.port], ['MTU', w.wan.mtu]],
	wd: (w) => [['24 小时 宽带断', cnt(w, (e) => e.kind === 'wan' && e.lvl === 'err')], ['24 小时 外网不通', cnt(w, (e) => e.kind === 'net' && e.lvl === 'err')], ['24 小时 DNS 失败', cnt(w, (e) => e.kind === 'dns' && e.lvl === 'err')], ['24 小时 隧道断', cnt(w, (e) => e.kind === 'tunnel' && e.lvl === 'err')], ['24 小时 插件停', cnt(w, (e) => e.kind === 'clash' && e.lvl === 'err')], ['24 小时 内存耗尽', cnt(w, (e) => e.kind === 'mem' && e.lvl === 'err')], ['24 小时 意外重启', cnt(w, (e) => e.kind === 'boot')], ['24 小时 换节点', cnt(w, (e) => e.kind === 'node' && e.lvl !== 'err')], ['每天同一个时间重启插件', +(w.ev.filter((e) => e.kind === 'clash' && e.detail === '订阅更新').length > 3)], ['隧道现在通', +!(w.ev.find((e) => e.kind === 'tunnel') || {}).lvl || +(w.ev.find((e) => e.kind === 'tunnel').lvl === 'ok')]],
	px: (w) => (w.px ? [['插件', w.px.id], ['在运行', +w.px.run], ['模式', w.px.mode || '不适用'], ['24 小时重启', w.px.re], ['运行了几分钟', Math.min(w.px.min, 1440)], ['正在启动', +!!w.px.busy]] : [['插件', '没有']]),
	cn: (w) => one('百度', W.visit(w, 'baidu')).concat(one('淘宝', W.visit(w, 'taobao'))), gg: (w) => one('谷歌', W.visit(w, 'google')).concat(one('YouTube', W.visit(w, 'youtube'))),
	site: (w, o) => (o.site ? one('这个网站', W.visit(w, o.site)).concat([['是国内网站', +W.CN.test(o.site)]]) : [['这个网站', '没说']]),
	node(w) { if (!w.px || !w.nodes.length) return [['节点', '没有']]; const n = W.node(w); return [['节点', w.nodes.indexOf(n) + 1], ['地区', n.reg], ['通', +n.ok], ['毫秒', n.ok ? n.ms : 0], ['丢包 %', n.ok ? n.loss : 100]]; },
	nodes(w) { if (!w.px) return [['节点', '没有']]; const l = w.nodes.filter((n) => n.ok).sort((a, b) => a.ms - b.ms), c = W.node(w); return [['一共', w.nodes.length], ['通的', l.length], ['最快毫秒', l.length ? l[0].ms : 0], ['最快的地区', l.length ? l[0].reg : '无'], ['同地区通的', l.filter((n) => n.reg === c.reg && n !== c).length], ['其他地区通的', l.filter((n) => n.reg !== c.reg).length]]; },
	sub: (w) => (w.px ? [['剩几天', w.sub.days], ['剩余 %', pct(w.sub.left)], ['连续更新失败', w.sub.fail], ['上次更新几小时前', w.sub.h]] : [['订阅', '没有']]),
	live(w) { const l = W.load(w); return [['下载占宽带 %', pct(l.rx)], ['上传占宽带 %', pct(l.tx)]]; },
	who(w) { const f = (k) => w.devs.slice().sort((a, b) => b[k] - a[k])[0], a = f('rx'), b = f('tx'); return [['下载最多', a && a.rx > 0.05 ? di(w, a) : 0], ['它的下载 MB/s', a ? +a.rx.toFixed(1) : 0], ['上传最多', b && b.tx > 0.02 ? di(w, b) : 0], ['它的上传 MB/s', b ? +b.tx.toFixed(1) : 0]]; },
	conn(w) { const l = w.devs.slice().sort((a, b) => b.conns - a.conns), n = w.devs.reduce((s, d) => s + d.conns, 0); return [['一共', n + 40], ['最多的设备', l[0] ? di(w, l[0]) : 0], ['它有几个', l[0] ? l[0].conns : 0]]; },
	sys: (w) => [['内存剩 MB', w.sys.memA], ['内存一共 MB', w.sys.memT], ['CPU %', w.sys.cpu], ['温度', w.sys.temp], ['开机几天', Math.round(w.sys.up / 24)], ['闪存剩 MB', w.sys.flA]],
	proc: (w) => [['占内存最多', /clash|xray|sing/.test(w.proc[0]) ? '代理插件' : /cloudflared/.test(w.proc[0]) ? '远程访问' : '其他软件'], ['它占 MB', w.proc[1]]],
	dns: (w) => [['路由器的 DNS 有回应', +(w.dns.masq === 'ok')], ['上游 DNS 有回应', +(w.dns.up === 'ok')], ['查到的地址是新的', +!w.dns.old], ['家里用的是路由器的 DNS', +(w.dns.by === 'router')]],
	speed(w) { const l = W.load(w), f = (x) => Math.max(0.02, x); return [['下载达到办理的 %', pct(f(w.real * (1 - Math.min(0.95, l.rx))))], ['上传达到办理的 %', pct(f(w.realUp * (1 - Math.min(0.95, l.tx))))], ['上次测的 %', w.tested ? pct(w.lastPct != null ? w.lastPct : 0.93) : 0], ['现在几点', w.hour]]; },
	wifi: (w) => [['2.4G 开着', +w.wifi.g2.on], ['5G 开着', +w.wifi.g5.on], ['2.4G 信道占用 %', w.wifi.g2.busy], ['5G 信道占用 %', w.wifi.g5.busy], ['24 小时雷达', w.wifi.g5.dfs], ['加密', w.wifi.enc], ['两个频段同名', +w.wifi.same], ['定时关闭中', +w.wifi.off]],
	lan: (w) => [['地址用了 %', pct(w.lan.used / w.lan.size)], ['有其他设备在分配地址', +w.lan.two], ['有地址冲突', +!!w.lan.conf], ['跟光猫同一个网段', +w.lan.same]],
	fw: (w) => [['有公网 IP', +w.wan.pub], ['端口转发几条', w.fw.pf], ['UPnP 开着', +w.fw.upnp]],
	cfg(w, o) { const s = o.site && w.split[o.site]; return [['绕过大陆', +!!(w.px && w.cnbyp)], ['UDP 走代理', +w.udp], ['分流里这个网站', !s ? '没设' : s === 'DIRECT' ? '直连' : '指定节点'], ['指定的节点通', s && s !== 'DIRECT' ? +!!(W.node(w, s) || {}).ok : 1], ['这个网站是大陆地址', +!!(o.site && (w.bypHit === o.site || W.CN.test(o.site)))], ['几分钟前换过线路', w.old ? w.old.min : 0], ['这个网站还有旧连接', +!!(w.old && w.old.site === o.site)], ['硬件加速', +w.nss]]; },
	log: (w) => { const k = Object.keys(w.log).sort((a, b) => w.log[b] - w.log[a]).slice(0, 6); return k.length ? k.map((x) => { if (!T.LOG[x]) throw new Error('没有这种报错 ' + x); return [T.LOG[x], w.log[x]]; }) : [['报错', 0]]; },
	guest: (w) => [['开着', +w.guest.on], ['几小时前关的', w.guest.ago || 0], ['限速 Mbps', w.guest.lim], ['走代理', +w.guest.px], ['连着几台', w.guest.n]],
	pkg: (w) => [['24 小时内装了几个', w.pkg ? 1 : 0], ['几小时前', w.pkg ? w.pkg.h : 0]],
	tun: (w) => [['开着', +w.tun.on], ['走', w.tun.via], ['连到', w.tun.at], ['毫秒', w.tun.ms]],
};
const one = (n, v) => [[n + ' 打得开', +v.ok], [n + ' 毫秒', v.ms || 0], [n + ' 回应', v.ok ? '正常' : v.code === 403 ? '拒绝这个地区' : v.code === 429 ? '拒绝这个 IP' : v.code === 503 ? '网站出错' : '没有回应']];
exports.look = (w, k, o) => L[k](w, o || {});
exports.say = (w, k, o) => T.CHECK[k].n + '：' + exports.look(w, k, o).map(([a, b]) => a + ' ' + b).join('，');
