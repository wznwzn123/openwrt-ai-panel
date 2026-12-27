#!/bin/sh
# OpenClash 重启的通知写清楚原因（用户 12/28 00:06「为什么通知他干了什么他不报出来？」）：
#   以前抄日志最后 6 行，那时已经启动完，抄到的全是启动步骤。现在往前找「停下」以前更新了什么、断网多久；面板和 AI 发起的看留的记号
# 用法：sh tests/update/wdoc.sh
set -u
. "$(dirname "$0")/nonet.inc"
W=$(mktemp -d); trap 'rm -rf "${W:?}"' EXIT
R=$(cd "$(dirname "$0")/../.." && pwd); WD=$R/src/bin/cmcp-watchdog
pass=0; fail=0
is() { if [ "$2" = "$3" ]; then pass=$((pass+1)); echo "✓ $1"; else fail=$((fail+1)); echo "✗ $1"; echo "    要：$3"; echo "    是：$2"; fi; }
L=$W/oc.log; Y=$W/why; G=$W/logread
at() { date -d "@$(( B - $1 ))" '+%Y-%m-%d %H:%M:%S'; }   # 这一条测试开始前几秒
l() { echo "$(at "$1") [$2] $3" >> "$L"; }
cr() { echo "$(date -d "@$(( B - $1 ))" '+%a %b %e %H:%M:%S %Y') cron.info crond[2275]: USER root pid 24 cmd $2" >> "$G"; }
new() { B=$(date +%s); rm -rf "$W/d" "$L" "$Y" "$G"; mkdir -p "$W/d"; : > "$G"; PX=${1:-openclash:111}; go 100; sed -i "s/OCS_T=[0-9]*/OCS_T=$(( B - 45 ))/" "$W/d/state"; }
go() { FAKE_PX="$PX" PXCMD="$R/src/bin/cmcp-proxy" WD_DIR="$W/d" WD_STATE="$W/d/state" WD_OCLOG="$L" WD_OCWHY="$Y" WD_LOGREAD="$G" DRYRUN=1 FAKE_WAN=1 FAKE_GW=1 FAKE_NET=1 FAKE_DNS=1 FAKE_TPID=123 FAKE_READY=4 FAKE_CLASH=$1 FAKE_PANEL=1 FAKE_OOM=0 FAKE_KERR=0 \
	sh "$WD" once >"$W/out" 2>&1; rmdir /tmp/cmcp_wd.lock 2>/dev/null; }
ev() { grep '"kind":"clash"' "$W/d/events.log" 2>/dev/null | tail -n 1 | sed 's/.*"msg":"\([^"]*\)","detail":"\([^"]*\)".*/\1|\2/'; }
n() { local c; c=$(grep -c '"kind":"clash"' "$W/d/events.log" 2>/dev/null); echo "${c:-0}"; }
stop() { l "$1" Tip 'OpenClash Stoping...'; l "$1" Tip 'Step 1: Backup The Current Groups State...'; }
start() { l "$1" Tip 'Step 6: Wait For The File Downloading...'; l "$1" Tip 'OpenClash Start Successful!'; }

# ---- 用户 12/28 0 点那一次：两个计划任务一起更新 ----
new; l 40 Info '【Country.mmdb】Start Downloading Database...'; l 38 Info '【Country.mmdb】Update Successful!'; l 36 Info 'Chnroute Cidr List Update Successful!'; stop 34; start 4
cr 44 /usr/share/openclash/openclash_geo.sh\ ipdb; cr 44 /usr/share/openclash/openclash_chnroute.sh
go 200; is '计划任务更新 IP 数据库和大陆名单' "$(ev)" 'OpenClash 已重启|自动更新 IP 数据库和大陆 IP 名单\n断网 30 秒'
go 200; is '下一轮不再记' "$(n)" 1
# 老版本写法
new; l 40 Info 'Geoip Database Update Successful!'; stop 34; start 6; go 200; is '老版本：Geoip Database（手动更新的不写自动）' "$(ev)" 'OpenClash 已重启|更新 IP 数据库\n断网 28 秒'
new; l 40 Tip 'GeoSite Database Update Successful!'; l 39 Tip 'Geo ASN Database Update Successful!'; stop 34; start 6; go 200; is 'GeoSite 和 ASN' "$(ev)" 'OpenClash 已重启|更新 GeoSite 数据库和 IP 数据库\n断网 28 秒'
# 订阅
new; l 41 Tip 'Config File【宝可梦】Update Successful!'; stop 33; start 5; go 200; is '更新一个订阅' "$(ev)" 'OpenClash 已重启|更新订阅「宝可梦」\n断网 28 秒'
new; l 41 Tip 'Config File【a】Update Successful!'; l 40 Tip 'Config File【b】Update Successful!'; l 39 Tip 'Config File【c】Update Successful!'; stop 33; start 5; go 200; is '三个订阅写个数' "$(ev)" 'OpenClash 已重启|更新 3 个订阅\n断网 28 秒'
new; l 41 Tip 'Config File【宝可梦】Update Successful!'; l 40 Info '【Country.mmdb】Update Successful!'; l 39 Info 'Chnroute Cidr List Update Successful!'; stop 33; start 5; cr 45 '/usr/share/openclash/openclash.sh #openclash-cron-task'; go 200
is '三样连起来写' "$(ev)" 'OpenClash 已重启|自动更新订阅「宝可梦」、IP 数据库和大陆 IP 名单\n断网 28 秒'
# 内核、插件
new; l 41 Tip '【Meta】Core Update Successful!'; stop 34; start 4; go 200; is '更新内核' "$(ev)" 'OpenClash 已重启|更新 OpenClash 内核\n断网 30 秒'
new; l 44 Tip 'OpenClash Update Successful, About To Restart!'; stop 43; start 3; go 200; is '更新插件' "$(ev)" 'OpenClash 已重启|更新 OpenClash\n断网 40 秒'
# 太早以前的更新（没引起重启的）不算
new; l 900 Tip 'Config File【旧的】Update Successful!'; stop 34; start 4; go 200; is '15 分钟前更新的不算到这次' "$(ev)" 'OpenClash 已重启|未查到原因 可查看 OpenClash 日志\n断网 30 秒'
# 上一次重启的原因不带到这一次
new; l 400 Info '【Country.mmdb】Update Successful!'; l 395 Tip 'OpenClash Stoping...'; l 360 Tip 'OpenClash Start Successful!'; stop 34; start 4; go 200; is '上一次的原因不带过来' "$(ev)" 'OpenClash 已重启|未查到原因 可查看 OpenClash 日志\n断网 30 秒'
# ---- 面板、AI 留的记号 ----
new; echo "$(( $(date +%s) - 32 ))|面板操作 保存分流" > "$Y"; stop 30; start 5; go 200; is '面板保存分流' "$(ev)" 'OpenClash 已重启|面板操作 保存分流\n断网 25 秒'
new; echo "$(( $(date +%s) - 32 ))|面板操作 重启" > "$Y"; l 33 Tip 'Config File【x】Update Successful!'; stop 30; start 5; go 200; is '日志里有更新的 以日志为准' "$(ev)" 'OpenClash 已重启|更新订阅「x」\n断网 25 秒'
new; echo "$(( $(date +%s) - 700 ))|面板操作 重启" > "$Y"; stop 30; start 5; go 200; is '10 分钟前的记号不认' "$(ev)" 'OpenClash 已重启|未查到原因 可查看 OpenClash 日志\n断网 25 秒'
new; echo "乱写|面板操作" > "$Y"; stop 30; start 5; go 200; is '坏的记号不认' "$(ev)" 'OpenClash 已重启|未查到原因 可查看 OpenClash 日志\n断网 25 秒'
# 定时重启
new; stop 34; start 4; cr 36 '/etc/init.d/openclash restart #openclash-cron-task'; go 200; is '定时重启' "$(ev)" 'OpenClash 已重启|定时重启\n断网 30 秒'
# ---- 还没启动完：等下一轮 ----
new; l 30 Info '【Country.mmdb】Update Successful!'; stop 20; go 200; is '还没启动完先不记' "$(n)" 0
start 1; go 200; is '启动完再记' "$(ev)" 'OpenClash 已重启|更新 IP 数据库\n断网 19 秒'
new; stop 20; for i in 1 2 3 4 5 6; do go 200; done; is '一直没有启动成功：等 5 轮就记 不写断网多久' "$(ev)" 'OpenClash 已重启|未查到原因 可查看 OpenClash 日志'; is '只记一条' "$(n)" 1
# ---- 内核自己退出 ----
new; l 9000 Tip 'OpenClash Start Successful!'; go 200; is '没有停下的记录 = 内核异常退出' "$(ev)" 'OpenClash 已重启|内核异常退出 已自动恢复'
new; l 20 Watchdog 'Log Size Limit, Clean Up All Log Records...'; go 200; is '日志刚清空的不敢说是异常退出' "$(ev)" 'OpenClash 已重启|未查到原因 可查看 OpenClash 日志'
new; l 9000 Watchdog 'Log Size Limit, Clean Up All Log Records...'; go 200; is '日志很早以前清空的 照旧判断' "$(ev)" 'OpenClash 已重启|内核异常退出 已自动恢复'
new; go 200; is '没有日志文件' "$(ev)" 'OpenClash 已重启|未查到原因 可查看 OpenClash 日志'
# ---- 别的插件 ----
new nikki:111; go 200; is 'Nikki 没有记号' "$(ev)" 'Nikki 已重启|未查到原因 可查看 Nikki 日志'
new nikki:111; echo "$(( $(date +%s) - 20 ))|面板操作 保存分流" > "$Y"; go 200; is 'Nikki 面板发起的' "$(ev)" 'Nikki 已重启|面板操作 保存分流'
# ---- 升级上来的老状态文件 没有新的三个数 ----
new; sed -i 's/; OCS_T=.*//' "$W/d/state"; l 34 Info '【Country.mmdb】Update Successful!'; stop 32; start 4; go 200; is '老的状态文件也能用' "$(ev)" 'OpenClash 已重启|更新 IP 数据库\n断网 28 秒'
# 跨零点
new; is '跨零点 23:59:50 停 0:00:20 好 前面 23:55 的更新算' "$(printf '%s\n' '2026-12-27 23:55:00 [Info] 【Country.mmdb】Update Successful!' '2026-12-28 00:00:02 [Tip] OpenClash Stoping...' '2026-12-28 00:00:33 [Tip] OpenClash Start Successful!' > "$L"; sh -c "OCL='$L'; $(sed -n '/^oc_last() {/,/^}/p' "$WD"); oc_last")" '2026-12-28 00:00:02|2026-12-28 00:00:33|geo'
echo "通过 $pass，没通过 $fail"; [ $fail = 0 ]
