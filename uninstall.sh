#!/bin/sh
# 卸载 OpenWrt AI Panel（路由器面板）：停止服务、删除程序和定时任务。
#   sh uninstall.sh          保留 /etc/claude-mcp（密钥、断线记录、流量统计），以后重装还能接着用
#   sh uninstall.sh --purge  连 /etc/claude-mcp 一起删掉
[ "$(id -u)" = 0 ] || { echo "请用 root 运行"; exit 1; }
# 托管版：先把专属网址和隧道交还给托管服务（名额腾出来）
if [ -s /etc/claude-mcp/hub.conf ]; then
	HUB=$(sed -n 's/^HUB=//p' /etc/claude-mcp/hub.conf); SUB=$(sed -n 's/^SUB=//p' /etc/claude-mcp/hub.conf)
	RKEY=$(sed -n 's/^RKEY=//p' /etc/claude-mcp/cloud.conf 2>/dev/null)
	r=$(curl -s -m 30 -X POST -H 'Content-Type: application/json' -d "{\"sub\":\"$SUB\",\"rkey\":\"$RKEY\"}" "$HUB/api/unregister" 2>/dev/null)
	case "$r" in
		*'"ok":true'*) echo "已注销托管网址 $SUB"
			case "$r" in *'"again":{'*) echo "以后想重装：用原来的安装码就行，到期时间不变" ;; esac
			rm -f /etc/claude-mcp/hub.conf /etc/claude-mcp/tunnel_token /etc/claude-mcp/cloud.conf /etc/claude-mcp/hostname ;;
		*) echo "托管网址注销失败（${r:-连不上托管服务}），不用管它：90 天没上线会自动回收" ;;
	esac
fi
# 分流写进代理插件的东西（6.0.2，用户 11/29）：只删面板加的。要在停服务、删程序之前做（用的是面板的接口程序）
# 普通卸载：分流设置和设备的固定 IP 留着，重装后写回去；--purge：固定 IP 一起删
SPR=
if [ -x /www-claude-mcp/cgi-bin/mcp ] && { [ -f /etc/claude-mcp/split.json ] || [ -f /etc/claude-mcp/split_px.json ]; }; then
	SPP=0; [ "$1" = --purge ] && SPP=1
	SPR=$(CMCP_CLI=split_purge CMCP_PURGE=$SPP /www-claude-mcp/cgi-bin/mcp 2>/dev/null | tail -n 1)
	SPD=$(printf '%s' "$SPR" | jsonfilter -e '@.done[*]' 2>/dev/null | tr '\n' ' ' | sed 's/ $//; s/ /、/g')
	[ -n "$SPD" ] && echo "已删掉分流加在 $SPD 里的设置"
	SPF=$(printf '%s' "$SPR" | jsonfilter -e '@.pin' 2>/dev/null); [ "${SPF:-0}" -gt 0 ] 2>/dev/null && echo "已删掉分流给设备加的 $SPF 个固定 IP"
	printf '%s' "$SPR" | jsonfilter -e '@.kept[*]' 2>/dev/null
	case "$SPR" in *'"error"'*) echo "分流加进代理插件的设置没清完：$(printf '%s' "$SPR" | jsonfilter -e '@.error' 2>/dev/null)" ;; esac
fi
for s in cmcp-watchdog claude-mcp; do
	[ -x /etc/init.d/$s ] && { /etc/init.d/$s stop; /etc/init.d/$s disable; }
	rm -f /etc/init.d/$s
done
# 设备暂停的防火墙规则要先清掉，否则被暂停的设备会一直断网
for t in iptables ip6tables; do
	command -v $t >/dev/null || continue
	while $t -t mangle -D PREROUTING -j CMCP_PAUSE 2>/dev/null; do :; done
	$t -t mangle -F CMCP_PAUSE 2>/dev/null; $t -t mangle -X CMCP_PAUSE 2>/dev/null
done
# 限速（6.0）：nft 表、iptables 链、fw4 里的「不走流量卸载」都删掉；12/04 起还有「进 OpenClash」插在 OpenClash 链里的跳转和自己的链
[ -x /usr/sbin/cmcp-ratelimit ] && /usr/sbin/cmcp-ratelimit off
# 「进 OpenClash」（12/04）：OpenClash 自定义防火墙脚本里那两行删掉；挡家里地址的规则集清空（自定义规则里那一行留着，跟「不走代理」一样）
sed -i '/\[cmcp-ocf\]/d' /etc/openclash/custom/openclash_custom_firewall_rules.sh 2>/dev/null
[ -f /etc/openclash/rule_provider/cmcp_guard.yaml ] && printf '# 路由器面板已卸载\npayload: []\n' > /etc/openclash/rule_provider/cmcp_guard.yaml
# 流量统计的防火墙计数（nft 表 / iptables 链），连接跟踪计数是面板打开的就改回去
[ -x /usr/sbin/cmcp-traffic ] && /usr/sbin/cmcp-traffic off
# 访客 Wi-Fi（6.0）：面板加的访客 Wi-Fi、访客网络、防火墙区域、DHCP 设置一起删掉
[ -x /usr/sbin/cmcp-guest ] && /usr/sbin/cmcp-guest remove
# 设备暂停（6.0 起只有 nftables 的固件用 nft 表）
command -v nft >/dev/null 2>&1 && nft delete table inet cmcp_pause 2>/dev/null
# 原版后台「服务 → 路由器面板」（6.0）
rm -f /usr/libexec/rpcd/cmcp /usr/share/rpcd/acl.d/luci-app-cmcp.json /usr/share/luci/menu.d/luci-app-cmcp.json /usr/lib/lua/luci/controller/cmcp.lua
rm -rf /www/luci-static/resources/view/cmcp /tmp/cmcp_lt /tmp/luci-indexcache* /tmp/luci-modulecache
/etc/init.d/rpcd reload >/dev/null 2>&1
# 正在「识别软件」：停掉，放回 dnsmasq 的设置（删掉临时的 /etc/dnsmasq.<实例名>.conf）和临时关掉的「绕过中国大陆」（6.0.2）
for p in $(pgrep -f /usr/sbin/cmcp-splearn); do kill "$p" 2>/dev/null; done; [ -x /usr/sbin/cmcp-splearn ] && /usr/sbin/cmcp-splearn dnsoff >/dev/null 2>&1
# 上网统计（6.1）：放回 dnsmasq 的日志设置、删掉副本和内存里的记录
[ -x /usr/sbin/cmcp-usage ] && /usr/sbin/cmcp-usage off force >/dev/null 2>&1
# 隧道直连的设置（dnsmasq、OpenClash 局域网名单里加的那一行）删掉
[ -x /usr/sbin/cmcp-tunbypass ] && /usr/sbin/cmcp-tunbypass remove
# 自动拉黑（6.0）：自己的防火墙表 / ipset 规则一起删掉
command -v nft >/dev/null 2>&1 && nft delete table inet cmcp_ban 2>/dev/null
if command -v ipset >/dev/null 2>&1; then
	iptables -D INPUT -m set --match-set cmcp_ban src -j DROP 2>/dev/null; ip6tables -D INPUT -m set --match-set cmcp_ban6 src -j DROP 2>/dev/null
	ipset destroy cmcp_ban 2>/dev/null; ipset destroy cmcp_ban6 2>/dev/null
fi
rm -f /tmp/cmcp_ban.json /tmp/cmcp_guard.json /tmp/cmcp_ban.nft
# 改网络设置的自动恢复（6.7）：正在等的停掉，存着的那份删掉（留着的话重装以后会当成没确认）
for p in $(pgrep -f /usr/sbin/cmcp-netguard); do kill "$p" 2>/dev/null; done; rm -rf /tmp/cmcp_netguard /tmp/cmcp_ainet /tmp/cmcp_ainet.* /etc/claude-mcp/ainet /etc/claude-mcp/netguard
sed -i '/\/usr\/sbin\/cmcp-/d' /etc/crontabs/root 2>/dev/null; /etc/init.d/cron restart >/dev/null 2>&1
rm -f /usr/sbin/cmcp-ann /usr/sbin/cmcp-autosw /usr/sbin/cmcp-splearn /usr/sbin/cmcp-backup /usr/sbin/cmcp-bkcrypt /usr/sbin/cmcp-compat /usr/sbin/cmcp-lfull /usr/sbin/cmcp-guard /usr/sbin/cmcp-guest /usr/sbin/cmcp-daily /usr/sbin/cmcp-weekly /usr/sbin/cmcp-hot /usr/sbin/cmcp-logincode /usr/sbin/cmcp-netguard /usr/sbin/cmcp-notify /usr/sbin/cmcp-pair /usr/sbin/cmcp-pause /usr/sbin/cmcp-ratelimit /usr/sbin/cmcp-sched /usr/sbin/cmcp-proxy /usr/sbin/cmcp-route /usr/sbin/cmcp-traffic /usr/sbin/cmcp-tunbypass /usr/sbin/cmcp-update /usr/sbin/cmcp-watchdog /usr/sbin/cmcp-cfd /usr/sbin/cmcp-gz /usr/sbin/cmcp-edition
# 热补丁后来加的小工具（上面那份列表里可能没有）：/usr/sbin/cmcp-* 除了卸载脚本自己都删
for f in /usr/sbin/cmcp-*; do [ "$f" = /usr/sbin/cmcp-uninstall ] || rm -f "$f"; done
# 小闪存模式下载到内存里的 cloudflared
rm -rf /tmp/cmcp-cfd
rm -rf /usr/share/ucode/cmcp /www-claude-mcp
# 预编译好的接口程序（在内存里，11/29 起）
rm -f /var/run/cmcp_mcp.* /var/run/cmcp_pc.* /var/run/cmcp_sp_prov.json /tmp/cmcp_pc.log; rmdir /var/run/cmcp_pc.lock 2>/dev/null
# 固件自带的 ucode 太旧时给面板单独装的那套 ucode（只有面板用，系统原有的 ucode 不受影响）
rm -rf /usr/share/claude-mcp/ucrt /usr/share/claude-mcp/ucrt.new /usr/share/claude-mcp/ucrt.old /usr/libexec/cmcp-ucode
# 6.4 AI 对话的 Key 和解密用的那把：不管留不留设置都删掉；对话也清掉
rm -f /usr/share/claude-mcp/.seal /etc/claude-mcp/aichat.json; rm -rf /tmp/cmcp_aic
rmdir /usr/share/claude-mcp 2>/dev/null
rm -f /etc/hotplug.d/ntp/90-cmcp-synced
rm -f /etc/cmcp-report
sec=$(uci -q show rpcd | sed -n "s/^rpcd\.\(@login\[[0-9]*\]\)\.username='cmcp'$/\1/p" | head -n1)
[ -n "$sec" ] && { uci delete rpcd.$sec; uci commit rpcd; /etc/init.d/rpcd reload >/dev/null 2>&1; }
sed -i '\#^/etc/claude-mcp/$#d; \#^/www-claude-mcp/$#d; \#^/usr/share/ucode/cmcp/$#d; \#cmcp#d; \#claude-mcp#d' /etc/sysupgrade.conf 2>/dev/null
# 固件软件源装不上 ucode 时，安装脚本从 OpenWrt 官方补装过的文件（只记了它自己补的，系统原有的不在里面）：
# 普通卸载保留（面板以外的东西可能也用上了）；--purge 一起删掉
UCF=/etc/claude-mcp/ucode.files
UCF_LIST=$(grep -E '^/(usr|lib)/[A-Za-z0-9._/+-]+$' $UCF 2>/dev/null | grep -v '\.\.' | tr '\n' ' ')
RT=${CMCP_ROOT:-}
[ "$1" = --purge ] && for f in $UCF_LIST; do rm -f "$RT$f"; done
if [ "$1" = --purge ]; then rm -rf /etc/claude-mcp; echo "已卸载（包括所有设置和记录）"
else echo "已卸载。设置和记录还在 /etc/claude-mcp，彻底删除请运行：sh /etc/claude-mcp/uninstall.sh --purge"; fi
echo "提示：OpenClash 自定义规则里「不走代理」「访客 Wi-Fi」加的那几行（带 # [cmcp-blacklist]、# [cmcp-ocf]）没有删，不要的话在 OpenClash 里自己删。"
# 分流清掉以后要重启插件才生效：在终端里先问一次，回车默认不重启（用户 11/29 定：重启会断网 10 到 30 秒）。不在终端里运行的不重启
SPRS=$(printf '%s' "$SPR" | jsonfilter -e '@.restart[*]' 2>/dev/null | tr '\n' ' ')
if [ -n "$SPRS" ]; then
	SPN=$(printf '%s' "$SPR" | jsonfilter -e '@.rname' 2>/dev/null); a=
	[ -t 0 ] && { printf '现在重启 %s？会断网 10 到 30 秒 [y/N] ' "$SPN"; read -r a; }
	case "$a" in
		y|Y|yes|YES)
			for k in $SPRS; do case "$k" in openclash|nikki|passwall|passwall2|homeproxy|shadowsocksr) [ -x /etc/init.d/$k ] && /etc/init.d/$k restart >/dev/null 2>&1 ;; esac; done
			echo "已重启 $SPN" ;;
		*) echo "没有重启 $SPN：它下次重启后分流的规则才失效" ;;
	esac
fi

# ---------- 卸载检查：确认没留下面板的东西（只检查、只输出，不再改动任何东西），结果另存一份 ----------
CK=/tmp/cmcp-uninstall-check.txt; bad=0
chk() { if eval "$2"; then r="✓"; else r="✗"; bad=1; fi; echo "  $r $1"; echo "$r $1" >> $CK; }
echo "卸载检查（$(date '+%Y-%m-%d %H:%M')）" > $CK
echo "卸载检查："
chk "面板和看门狗服务已删除" '[ ! -e /etc/init.d/claude-mcp ] && [ ! -e /etc/init.d/cmcp-watchdog ]'
chk "面板网页服务、面板隧道已停止" '! ps w 2>/dev/null | grep -v grep | grep -q "uhttpd.*18765\|claude-mcp-tunnel"'
chk "程序文件已删除" '! ls /usr/sbin/cmcp-* 2>/dev/null | grep -v /usr/sbin/cmcp-uninstall | grep -q . && [ ! -e /www-claude-mcp ] && [ ! -e /usr/share/ucode/cmcp ] && [ ! -e /usr/libexec/cmcp-ucode ] && [ ! -e /etc/hotplug.d/ntp/90-cmcp-synced ]'
chk "AI 对话的 Key 已删除" '[ ! -e /etc/claude-mcp/aichat.json ] && [ ! -e /usr/share/claude-mcp/.seal ] && [ ! -e /tmp/cmcp_aic ]'
chk "小闪存模式下载的 cloudflared 已删除" '[ ! -e /tmp/cmcp-cfd ]'
chk "定时任务已删除" '! grep -q "/usr/sbin/cmcp-" /etc/crontabs/root 2>/dev/null'
chk "防火墙规则（限速）已删除" '! { iptables -S 2>/dev/null; ip6tables -S 2>/dev/null; } | grep -q CMCP_RL && ! nft list table inet cmcp_rl >/dev/null 2>&1 && [ ! -e /usr/share/nftables.d/chain-pre/forward/cmcp_rl.nft ]'
chk "访客和被限速设备进 OpenClash 的规则已删除" '! { iptables -t nat -S 2>/dev/null; iptables -t mangle -S 2>/dev/null; nft list table inet fw4 2>/dev/null; } | grep -q cmcp_oc && ! grep -qs "\[cmcp-ocf\]" /etc/openclash/custom/openclash_custom_firewall_rules.sh'
chk "防火墙规则（设备暂停）已删除" '! { iptables -t mangle -S 2>/dev/null; ip6tables -t mangle -S 2>/dev/null; } | grep -q CMCP_PAUSE'
chk "隧道直连设置已删除（dnsmasq、各代理插件的直连名单）" '! find /tmp /var/etc -maxdepth 3 -name cmcp-tunnel.conf 2>/dev/null | grep -q . && ! grep -rqs "\[cmcp-tunnel\]" /etc/openclash/custom /etc/passwall /usr/share/passwall /usr/share/passwall2 /etc/ssrplus'
chk "分流加进代理插件的规则已删除" '! grep -qs "\[cmcp-split\]" /etc/openclash/custom/openclash_custom_rules.list /etc/openclash/custom/openclash_custom_chnroute_pass.list /etc/openclash/custom/openclash_custom_chnroute6_pass.list /usr/share/passwall/rules/proxy_host /etc/passwall/rules/proxy_host && ! { uci -q show nikki; uci -q show passwall; uci -q show passwall2; uci -q show homeproxy; } 2>/dev/null | grep -q "\.cmcp_sp_"'
chk "识别软件的临时设置已放回（dnsmasq、绕过中国大陆）" '! grep -qs "^# cmcp-splearn" /etc/dnsmasq.*.conf && [ ! -e /etc/claude-mcp/spl_bypass.json ]'
chk "上网统计的 dnsmasq 设置已放回" '! grep -qs "^# cmcp-usage" /etc/dnsmasq.*.conf && ! uci -q get dhcp.@dnsmasq[0].logfacility 2>/dev/null | grep -q cmcp_dns && [ ! -e /tmp/cmcp_usage.json ]'
chk "路由器登录账号（rpcd 里的 cmcp）已删除" '! uci -q show rpcd 2>/dev/null | grep -q "username=.cmcp."'
chk "系统升级保留列表已清理" '! grep -q "cmcp\|claude-mcp" /etc/sysupgrade.conf 2>/dev/null'
[ "$1" = --purge ] && chk "设置和记录（/etc/claude-mcp）已删除" '[ ! -e /etc/claude-mcp ]'
UC_LEFT=""; for f in $UCF_LIST; do [ -e "$RT$f" ] && UC_LEFT="$UC_LEFT $f"; done
[ "$1" = --purge ] && [ -n "$UCF_LIST" ] && chk "从 OpenWrt 官方补装的 ucode 已删除" '[ -z "$UC_LEFT" ]'
if [ $bad = 0 ]; then echo "检查通过：面板的东西都清理干净了。" | tee -a $CK; else echo "有没清理干净的（上面打 ✗ 的），可以把 $CK 的内容发给开发者。" | tee -a $CK; fi
[ "$1" != --purge ] && [ -n "$UCF_LIST" ] && echo "安装时从 OpenWrt 官方补装的 ucode 保留着（固件的软件源里没有，别的程序可能也用上了）；不需要的话运行 sh /etc/claude-mcp/uninstall.sh --purge 一起删掉"
echo "检查记录存在 $CK（重启后会清空）。cloudflared 软件包保留着（别的程序可能也在用），不需要的话：opkg remove cloudflared（用小闪存模式的没装进闪存，不用删）"
# 路由器上的卸载脚本（cmcp-uninstall）最后删掉自己；只是普通卸载（设置还留着）的话，在设置目录留一份，以后彻底删除用
[ "$1" != --purge ] && [ -d /etc/claude-mcp ] && [ -f "$0" ] && [ "$0" != /etc/claude-mcp/uninstall.sh ] && cp -f "$0" /etc/claude-mcp/uninstall.sh 2>/dev/null
rm -f /usr/sbin/cmcp-uninstall
