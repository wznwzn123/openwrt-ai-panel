#!/bin/sh
# #136（12/06）安装脚本：软件源下线（Kwrt 24.10 的 dl.openwrt.ai 全是 404）时
#   ① 提示写「软件源已经下线」（Kwrt 24.10 直接说不再提供），不写「可能没联网」
#   ② uhttpd、usign 从 OpenWrt 官方补（先官方，不通换中科大、清华镜像；按安装包里的 SHA256 核对，对不上不装；缺的依赖一起补）
#   ③ 固件原来没有 uhttpd、这次才装上的：关掉它自带的网页服务
#   ⑤ 上报编号显示过的，问安装码时提醒「不是上面的上报编号」
#   ⑦ 装完闪存不到 2 MB：提醒卸掉用不上的插件
# 用法：sh tests/update/pkgfix.sh（不用路由器、不连外网：假的 opkg、curl、软件源）
. "$(dirname "$0")/nonet.inc"
cd "$(dirname "$0")/../.." || exit 1
pass=0 fail=0
ck() { if eval "$2"; then pass=$((pass+1)); echo "✓ $1"; else fail=$((fail+1)); echo "✗ $1"; [ -n "$3" ] && echo "    $3"; fi; }
T=$(mktemp -d)
I=$PWD/install.sh
# 取出要测的函数：pkg_feeds 到 pkg_die（软件源出错的说明），uc_arch，补装那一段
{
	sed -n '/^pkg_feeds() {/,/^pkg_die() {/p' "$I" | sed '$d'
	sed -n '/^uc_arch() {/,/^}/p' "$I"
	sed -n '/^# #136②（12\/06）：uhttpd、usign 从软件源装不上/,/^# 以前装过面板自带的 ucode/p' "$I" | sed '$d'
} > "$T/f.sh"
grep -q '^pkgfix() {' "$T/f.sh" || echo "（install.sh 里还没有 pkgfix）"

# ---------- ① 软件源下线的说明 ----------
K=https://dl.openwrt.ai/releases/24.10/packages/aarch64_cortex-a53
cat > "$T/up404.log" <<EOF
Downloading $K/base/Packages.gz
HTTP error 404
*** Failed to download the package list from $K/base/Packages.gz
Downloading $K/luci/Packages.gz
HTTP error 404
*** Failed to download the package list from $K/luci/Packages.gz
Collected errors:
 * opkg_download: Failed to download $K/base/Packages.gz, wget returned 8.
 * opkg_download: Failed to download $K/luci/Packages.gz, wget returned 8.
EOF
why() { ( have_pkg() { return 1; }; UPLOG=$1; PKGERR=$2; PKGNONE=$3; . "$T/f.sh" 2>/dev/null; PKGFEEDS=$(pkg_feeds); PKGGONE=$(pkg_gone); pkg_why ) 2>&1; }
o=$(why "$T/up404.log" net)
ck "① 404 的软件源：写「已经下线」，列出哪几个" 'echo "$o" | grep -q "这几个软件源已经下线（打开是 404）" && echo "$o" | grep -q "dl.openwrt.ai/releases/24.10/packages/aarch64_cortex-a53/base$"' "$o"
ck "① Kwrt 24.10：直接说 Kwrt 不再提供 24.10 的软件源" 'echo "$o" | grep -q "Kwrt 已经不提供 24.10 的软件源了"' "$o"
ck "① 不写「可能是路由器没联网」" '! echo "$o" | grep -q "没联网"' "$o"
printf 'Downloading https://downloads.openwrt.org/releases/23.05.5/packages/x/base/Packages.gz\nFailed to send request: Operation not permitted\n*** Failed to download the package list from https://downloads.openwrt.org/releases/23.05.5/packages/x/base/Packages.gz\n * opkg_download: Failed to download https://downloads.openwrt.org/releases/23.05.5/packages/x/base/Packages.gz, wget returned 4.\n' > "$T/upnet.log"
o=$(why "$T/upnet.log" net)
ck "① 真连不上（wget returned 4）：照旧写连不上、可能没联网" 'echo "$o" | grep -q "路由器连不上这几个软件源" && ! echo "$o" | grep -q "下线"' "$o"
printf 'ERROR: https://dl.openwrt.ai/packages/x/kiddin9/packages.adb: HTTP 404 Not Found\n' > "$T/upapk.log"
o=$(why "$T/upapk.log" net)
ck "① apk：报错跟地址在同一行也认得出" 'echo "$o" | grep -q "已经下线" && echo "$o" | grep -q "kiddin9$" && ! echo "$o" | grep -q "Kwrt 已经不提供"' "$o"
# OprX 25.12-SNAPSHOT（12/06 16:2x 上报）：软件源指到交大镜像没有的 25.12-SNAPSHOT 目录，apk 只报「exited with error 8」，没有 404 字样
M=https://mirror.sjtu.edu.cn/openwrt/releases/25.12-SNAPSHOT/packages/x86_64
printf 'ERROR: wget: exited with error 8\nWARNING: updating and opening %s/base/packages.adb: unexpected end of file\nERROR: wget: exited with error 8\nWARNING: updating and opening %s/luci/packages.adb: unexpected end of file\nERROR: wget: exited with error 8\nWARNING: updating and opening %s/packages/packages.adb: unexpected end of file\n' "$M" "$M" "$M" > "$T/upsnap.log"
whyapk() { ( have_pkg() { [ "$1" = apk ]; }; UPLOG=$1; PKGERR=net; . "$T/f.sh" 2>/dev/null; PKGFEEDS=$(pkg_feeds); PKGGONE=$(pkg_gone); pkg_why ) 2>&1; }
o=$(whyapk "$T/upsnap.log")
ck "错误码 8（服务器回了错误）：不说没联网" 'echo "$o" | grep -q "这几个软件源打不开（服务器回了错误，不是路由器没联网）" && ! echo "$o" | grep -q "可能是路由器没联网"' "$o"
ck "镜像站的 SNAPSHOT 目录：说镜像没有 25.12-SNAPSHOT，给出换成官方的命令（apk）" 'echo "$o" | grep -q "镜像站一般只同步正式版，没有 25.12-SNAPSHOT" && echo "$o" | grep -qF "sed -i '"'"'s#https://mirror.sjtu.edu.cn/openwrt/releases/25.12-SNAPSHOT#https://downloads.openwrt.org/releases/25.12-SNAPSHOT#g'"'"' /etc/apk/repositories.d/*.list && apk update"' "$o"
ck "列出来的地址去掉 packages.adb" 'echo "$o" | grep -q "x86_64/base$"' "$o"
U2=https://mirrors.ustc.edu.cn/openwrt/releases/24.10-SNAPSHOT/packages/mipsel_24kc/base/Packages.gz
printf 'Downloading %s\n*** Failed to download the package list from %s\n * opkg_download: Failed to download %s, wget returned 8.\n' "$U2" "$U2" "$U2" > "$T/upsnap2.log"
o=$(why "$T/upsnap2.log" net)
ck "opkg「wget returned 8」+ 镜像 SNAPSHOT：命令改 /etc/opkg/*.conf、opkg update" 'echo "$o" | grep -q "服务器回了错误" && echo "$o" | grep -qF "/etc/opkg/*.conf && opkg update" && echo "$o" | grep -q "没有 24.10-SNAPSHOT"' "$o"
printf 'ERROR: wget: exited with error 8\nWARNING: updating and opening https://downloads.openwrt.org/releases/25.12-SNAPSHOT/packages/x86_64/base/packages.adb: unexpected end of file\n' > "$T/upsnap3.log"
o=$(whyapk "$T/upsnap3.log")
ck "官方自己的 SNAPSHOT 打不开：不让换成官方（已经是官方）" 'echo "$o" | grep -q "服务器回了错误" && ! echo "$o" | grep -q "镜像站"' "$o"
o=$(why /dev/null none uhttpd)
ck "软件源里没有 uhttpd：不再扯到 ucode（以前一律写「面板要用 ucode」）" 'echo "$o" | grep -q "软件源里没有 uhttpd" && ! echo "$o" | grep -q ucode' "$o"
o=$(why /dev/null none "ucode ucode-mod-fs")
ck "软件源里没有 ucode：照旧说面板要用 ucode" 'echo "$o" | grep -q "面板要用 ucode"' "$o"

# ---------- ② 从 OpenWrt 官方补 uhttpd、usign ----------
R=$T/root; mkdir -p "$R/etc" "$T/web" "$T/src/etc"
A=aarch64_cortex-a53
mkpkg() { # mkpkg 发布号 文件名 内容 → 放进假的官网，输出 SHA256
	mkdir -p "$T/web/releases/$1/packages/$A/base"; printf '%s' "$3" > "$T/web/releases/$1/packages/$A/base/$2"
	sha256sum "$T/web/releases/$1/packages/$A/base/$2" | cut -d' ' -f1
}
h1=$(mkpkg 24.10.5 uhttpd_2025.07.06~7e64e8ba-r5_$A.ipk UH)
h2=$(mkpkg 24.10.5 libjson-script20240329_2024.03.29~eb9bcb64-r1_$A.ipk JS)
h3=$(mkpkg 24.10.5 libblobmsg-json20240329_2024.03.29~eb9bcb64-r1_$A.ipk BM)
h4=$(mkpkg 24.10.5 libubox20240329_2024.03.29~eb9bcb64-r1_$A.ipk UB)
h5=$(mkpkg 24.10.5 usign_2020.05.23~f1f65026-r1_$A.ipk US)
h6=$(mkpkg 23.05.5 uhttpd_2023.06.25~34a8a74d-r4_$A.ipk UH23)
cat > "$T/src/etc/pkgfix.sums" <<EOF
24.10 24.10.5 $A uhttpd uhttpd_2025.07.06~7e64e8ba-r5_$A.ipk $h1 libc,libubox20240329,libblobmsg-json20240329,libjson-script20240329,libjson-c5
24.10 24.10.5 $A libjson-script20240329 libjson-script20240329_2024.03.29~eb9bcb64-r1_$A.ipk $h2 libc,libubox20240329
24.10 24.10.5 $A libblobmsg-json20240329 libblobmsg-json20240329_2024.03.29~eb9bcb64-r1_$A.ipk $h3 libc,libjson-c5,libubox20240329
24.10 24.10.5 $A libubox20240329 libubox20240329_2024.03.29~eb9bcb64-r1_$A.ipk $h4 libc
24.10 24.10.5 $A usign usign_2020.05.23~f1f65026-r1_$A.ipk $h5 libc,libubox20240329
23.05 23.05.5 $A uhttpd uhttpd_2023.06.25~34a8a74d-r4_$A.ipk $h6 libc,libubox20230523
EOF
# fix_run 发布号写法 已经装了的包 [坏掉的站：official/ustc/all] [opkg install 成不成功]：跑 pkgfix uhttpd（或 $PKGS）
fix_run() {
	printf "DISTRIB_ID='Kwrt'\nDISTRIB_RELEASE='%s'\nDISTRIB_ARCH='%s'\n" "$1" "${ARCH:-$A}" > "$R/etc/openwrt_release"
	printf '%s\n' $2 > "$T/installed"; : > "$T/dl.log"; : > "$T/opkg.log"
	(
		have_pkg() { case "$1" in opkg) [ "${PM:-opkg}" = opkg ] ;; curl|sha256sum) return 0 ;; *) return 1 ;; esac; }
		opkg() {
			case "$1" in
				status) grep -qx "$2" "$T/installed" && echo "Status: install user installed" ;;
				print-architecture) echo "arch $A 10" ;;
				install) shift; echo "INSTALL $*" >> "$T/opkg.log"; [ "${INSTOK:-1}" = 1 ] || { echo " * opkg_install_cmd: Cannot install package uhttpd."; return 255; }; for x in "$@"; do basename "$x" >> "$T/opkg.log"; done ;;
			esac
		}
		curl() {
			local o="" u=""
			while [ $# -gt 0 ]; do case "$1" in -o) o=$2; shift ;; http*) u=$1 ;; esac; shift; done
			echo "$u" >> "$T/dl.log"
			case "$BAD:$u" in all:*|official:https://downloads.openwrt.org/*) return 7 ;; ustc:https://mirrors.ustc.edu.cn/*) return 7 ;; esac
			case "$WRONG:$u" in official:https://downloads.openwrt.org/*) printf 'EVIL' > "$o"; return 0 ;; esac
			local p=${u#https://downloads.openwrt.org/}; p=${p#https://mirrors.ustc.edu.cn/openwrt/}; p=${p#https://mirrors.tuna.tsinghua.edu.cn/openwrt/}
			[ -f "$T/web/$p" ] && cp "$T/web/$p" "$o"
		}
		SRC=$T/src RT=$R
		. "$T/f.sh"
		if pkgfix ${PKGS:-uhttpd}; then echo "RET-OK"; else echo "RET-BAD $FIXWHY"; fi
	) 2>&1
}
o=$(BAD= WRONG= fix_run 24.10-SNAPSHOT "libc libubox20240329 libjson-c5")
ck "② Kwrt 24.10-SNAPSHOT：认出 24.10，从 OpenWrt 官方下 uhttpd 和缺的两个依赖，用 opkg 装下载好的文件" 'echo "$o" | grep -q RET-OK && grep -q "uhttpd_2025" "$T/opkg.log" && grep -q "libjson-script20240329_" "$T/opkg.log" && grep -q "libblobmsg-json20240329_" "$T/opkg.log"' "$o $(cat "$T/opkg.log")"
ck "② 已经装了的依赖（libubox、libjson-c5）不再装" '! grep -q "libubox20240329_" "$T/opkg.log"'
ck "② 先下官方的" 'head -n 1 "$T/dl.log" | grep -q "^https://downloads.openwrt.org/releases/24.10.5/packages/aarch64_cortex-a53/base/"' "$(cat "$T/dl.log")"
ck "② opkg 只装一次（一起装，依赖在同一批里）" '[ "$(grep -c "^INSTALL" "$T/opkg.log")" = 1 ]'
o=$(BAD=official WRONG= fix_run 24.10.2 "libc libubox20240329 libjson-c5")
ck "② 官网不通：换中科大镜像" 'echo "$o" | grep -q RET-OK && grep -q "^https://mirrors.ustc.edu.cn/openwrt/releases/24.10.5/" "$T/dl.log"' "$o $(cat "$T/dl.log")"
o=$(BAD=ustc WRONG=official fix_run 24.10.2 "libc libubox20240329 libjson-c5")
ck "② 官网下的文件校验对不上：不装它，中科大不通再换清华" 'echo "$o" | grep -q RET-OK && grep -q "^https://mirrors.tuna.tsinghua.edu.cn/openwrt/releases/24.10.5/" "$T/dl.log" && ! grep -rq EVIL "$T/opkg.log"' "$o $(cat "$T/dl.log")"
o=$(BAD=all WRONG= fix_run 24.10.2 "libc libubox20240329 libjson-c5")
ck "② 三个站都下不了：不装，说清楚" 'echo "$o" | grep -q "RET-BAD 下载 .* 失败（OpenWrt 官网和中科大、清华镜像都没下成" && ! grep -q INSTALL "$T/opkg.log"' "$o"
o=$(BAD= WRONG= fix_run 23.05.3 "libc libubox20230523")
ck "② 23.05 的固件：用 23.05 的包" 'echo "$o" | grep -q RET-OK && grep -q "uhttpd_2023.06.25" "$T/opkg.log"' "$o"
o=$(BAD= WRONG= fix_run 25.12-SNAPSHOT "libc")
ck "② 25.12（官方已经是 apk）：不补，说只支持 23.05、24.10" 'echo "$o" | grep -q "RET-BAD 补装只支持 OpenWrt 23.05、24.10 这两个大版本，这台是 25.12" && ! [ -s "$T/dl.log" ]' "$o"
o=$(PM=apk BAD= WRONG= fix_run 24.10.2 "libc")
ck "② apk 的固件：不补，说清楚" 'echo "$o" | grep -q "RET-BAD 这个固件用 apk 装软件"' "$o"
o=$(ARCH=mipsel_24kc BAD= WRONG= fix_run 24.10.2 "libc")
ck "② 安装包里没有这个架构：不补" 'echo "$o" | grep -q "RET-BAD 补装只支持" && echo "$o" | grep -q mipsel_24kc' "$o"
o=$(BAD= WRONG= fix_run 24.10.2 "libubox20240329 libjson-c5")
ck "② 缺的依赖补装校验值里也没有（libc）：不装，说缺什么" 'echo "$o" | grep -q "RET-BAD 还缺 libc" && ! grep -q INSTALL "$T/opkg.log"' "$o"
o=$(INSTOK=0 BAD= WRONG= fix_run 24.10.2 "libc libubox20240329 libjson-c5")
ck "② opkg 装下载好的文件没成功：带上 opkg 的原话" 'echo "$o" | grep -q "RET-BAD opkg 装下载好的包没成功：.*Cannot install package uhttpd"' "$o"
o=$(PKGS=usign BAD= WRONG= fix_run 24.10.2 "libc libubox20240329")
ck "② usign 也能补" 'echo "$o" | grep -q RET-OK && grep -q "usign_2020" "$T/opkg.log"' "$o"
cp "$T/src/etc/pkgfix.sums" "$T/sums.bak"; sed -i "s#usign_2020.05.23~f1f65026-r1_$A.ipk#../../evil.ipk#" "$T/src/etc/pkgfix.sums"
o=$(PKGS=usign BAD= WRONG= fix_run 24.10.2 "libc libubox20240329")
ck "② 校验值里的文件名带路径：不下载" 'echo "$o" | grep -q "RET-BAD 补装校验值里 usign 的文件名不对" && ! [ -s "$T/dl.log" ]' "$o"
cp "$T/sums.bak" "$T/src/etc/pkgfix.sums"
ck "② 打包时生成补装校验值（23.05、24.10，带依赖），每个安装包都带上" 'grep -q "FIX_RELS=\"23.05.5 24.10.5\"" tools/pack.sh && [ "$(grep -c "cp dist/pkgfix.sums" tools/pack.sh)" = 2 ]'

# ---------- 安装流程里 ③⑤⑦ ----------
# ③ 取出关 uhttpd 默认服务那一段，把绝对路径换成测试目录
sed -n '/^# #136③（12\/06）/,/^fi$/p' "$I" | sed "s#/usr/sbin/uhttpd#$T/uhttpd-bin#g; s#/etc/init.d/uhttpd#$T/uhttpd-init#g" > "$T/uh.sh"
printf '#!/bin/sh\necho "INIT $1" >> %s/init.log\n' "$T" > "$T/uhttpd-init"; chmod +x "$T/uhttpd-init"
uh() { rm -f "$T/init.log" "$T/uhttpd-bin"; [ "$2" = 1 ] && { : > "$T/uhttpd-bin"; chmod +x "$T/uhttpd-bin"; }; ( ok() { echo "OK $*"; }; UH0=$1; . "$T/uh.sh" ); }
o=$(uh 0 1)
ck "③ 固件原来没有 uhttpd、这次装上的：关掉它自带的网页服务（disable + stop）" 'grep -q "INIT disable" "$T/init.log" 2>/dev/null && grep -q "INIT stop" "$T/init.log" && echo "$o" | grep -q "关掉了它自带的网页服务"' "$o"
o=$(uh 1 1)
ck "③ 原来就有 uhttpd（后台就是它）：一点不动" '! [ -f "$T/init.log" ] && [ -z "$o" ]' "$o"
ck "③ 面板自己的两个 uhttpd 由面板的服务启动（不归 /etc/init.d/uhttpd 管）" 'grep -q "procd_set_param command /usr/sbin/uhttpd -f -D -p 127.0.0.1:18765" src/init.d/claude-mcp'
ck "③ 在面板服务启动之前做（不会停到面板）" '[ "$(grep -n "^# #136③" "$I" | cut -d: -f1)" -lt "$(grep -n "/etc/init.d/claude-mcp restart\|/etc/init.d/claude-mcp start" "$I" | head -n 1 | cut -d: -f1)" ]'
# ⑤ 上报编号
ck "⑤ 显示过上报编号的：问安装码时写「不是上面的上报编号」" 'grep -q "RPTSHOWN=1" "$I" && grep -q "ask INV \"安装码（10 位，官网「装新路由器」里拿\${RPTSHOWN:+，不是上面的上报编号}）\"" "$I"'
lbl() { ( RPTSHOWN=$1; eval "echo \"$(grep -o 'ask INV "安装码（[^"]*"' "$I" | sed 's/^ask INV "//; s/"$//')\"" ); }
ck "⑤ 没显示过上报编号的：只写 10 位和去哪拿" '[ "$(lbl "")" = "安装码（10 位，官网「装新路由器」里拿）" ] && [ "$(lbl 1)" = "安装码（10 位，官网「装新路由器」里拿，不是上面的上报编号）" ]' "$(lbl "") / $(lbl 1)"
# ⑦ 装完闪存不到 2 MB
sed -n '/^# #136⑦（12\/06）/,/^fi$/p' "$I" > "$T/left.sh"
left() { ( LM=$1; free_mb() { echo "$LM"; }; big_list() { echo "    /usr/share/netdata 40 MB"; }; warn() { echo "WARN $*"; }; . "$T/left.sh" ); }
o=$(left 1)
ck "⑦ 装完只剩 1 MB：提醒以后更新要 2 MB、列出占得最多的" 'echo "$o" | grep -q "WARN 闪存只剩 1 MB：以后一键更新至少要 2 MB" && echo "$o" | grep -q netdata' "$o"
o=$(left 2)
ck "⑦ 剩 2 MB：不提醒" '[ -z "$o" ]' "$o"
ck "整个 install.sh 语法没问题" 'sh -n "$I"'
rm -rf "$T"
echo; echo "通过 $pass/$((pass+fail))"
[ $fail = 0 ]
