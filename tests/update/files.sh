#!/bin/sh
# 12/06 面板文件被改过 / 修复面板（用户 18:0x–18:08 定：只通知不自动修，用户自己点「修复面板」才换回原版，改过的那份先存起来）
# 测 cmcp-files（记校验值、核对、通知去重、存改过的、只换几个时重新核对、装过新版本后重新当基准）
# 和 cmcp-update 的修复（下载同一个版本、版本对不上不修、装失败退回时校验值也放回去、官网发来的同一个编号只做一次）
# 用法：sh tests/update/files.sh      每项一行，最后打印「通过 n/n」或「失败 n/n」
# 要有 node（生成临时测试密钥、签名）和 openssl 3
. "$(dirname "$0")/nonet.inc"
cd "$(dirname "$0")/../.." || exit 1
REPO=$(pwd)
T=$(mktemp -d) || exit 1
trap 'rm -rf "${T:?}"; rm -f /tmp/cmcp-update.run; rmdir /tmp/cmcp_update.lock 2>/dev/null' EXIT
pass=0; fail=0
ok() { if [ "$2" = 0 ]; then pass=$((pass + 1)); echo "✓ $1"; else fail=$((fail + 1)); echo "✗ $1  ← $3"; fi; }

R=$T/root; D=$R/etc/claude-mcp
mkdir -p "$D" "$R/usr/sbin" "$R/www-claude-mcp/panel/dl" "$R/www-claude-mcp/cgi-bin" "$R/usr/share/ucode/cmcp" "$R/etc/init.d"
cp "$REPO/src/bin/cmcp-files" "$R/usr/sbin/cmcp-files"; chmod 755 "$R/usr/sbin/cmcp-files"
printf '#!/bin/sh\necho a\n' > "$R/usr/sbin/cmcp-a"
printf '<html>panel</html>\n' > "$R/www-claude-mcp/panel/index.html"
printf 'mcp\n' > "$R/www-claude-mcp/cgi-bin/mcp"
printf 'lib\n' > "$R/usr/share/ucode/cmcp/lib.uc"
printf 'init\n' > "$R/etc/init.d/claude-mcp"
printf 'export\n' > "$R/www-claude-mcp/panel/dl/x.tar.gz"
printf '{"token":"x"}\n' > "$D/config.json"
printf 'VER=9.9.9\nCODE=ai-full\n' > "$D/version"
touch -d '2 hours ago' "$D/version"
NL=$T/notify.log
printf '#!/bin/sh\necho "$*" >> %s\n' "$NL" > "$T/notify"; chmod 755 "$T/notify"
F() { CMCP_ROOT=$R CMCP_NOTIFY=$T/notify sh "$REPO/src/bin/cmcp-files" "$@"; }
n_of() { sed -n 's/.*"n":\([0-9]*\).*/\1/p' "$D/files.state"; }
nn() { [ -f "$NL" ] && wc -l < "$NL" | tr -d ' ' || echo 0; }

ok "列的是面板自己的程序：小工具、网页、接口、共用库、开机脚本" $(F list | grep -qx usr/sbin/cmcp-a && F list | grep -qx www-claude-mcp/panel/index.html && F list | grep -qx etc/init.d/claude-mcp && F list | grep -qx usr/share/ucode/cmcp/lib.uc ; echo $?) "$(F list | tr '\n' ' ')"
ok "设置和数据文件、导出的下载目录不算" $( ! F list | grep -q -e config.json -e panel/dl/ ; echo $?) "$(F list | tr '\n' ' ')"
o=$(F check)
ok "第一次核对：拿现在的当基准，不报改过" $([ "$o" = baseline ] && [ -s "$D/files.sums" ] && [ "$(n_of)" = 0 ] ; echo $?) "$o / $(cat "$D/files.state")"
o=$(F check)
ok "没改过：什么都不报" $([ -z "$o" ] && [ "$(n_of)" = 0 ] ; echo $?) "$o"

printf '#!/bin/sh\necho hacked\n' > "$R/usr/sbin/cmcp-a"
o=$(F check)
ok "改了一个小工具：报 changed" $([ "$o" = "changed usr/sbin/cmcp-a" ] && [ "$(n_of)" = 1 ] ; echo $?) "$o"
ok "面板看的状态：路径和怎么了" $(grep -q '"files":\[{"f":"usr/sbin/cmcp-a","w":"changed"}\]' "$D/files.state" ; echo $?) "$(cat "$D/files.state")"
rm -f "$R/www-claude-mcp/panel/index.html"
printf 'mine\n' > "$R/usr/sbin/cmcp-mytool"
printf 'export2\n' > "$R/www-claude-mcp/panel/dl/x.tar.gz"
printf '{"token":"y"}\n' > "$D/config.json"
o=$(F check)
ok "删了网页：报 missing；用户自己加的小工具、改设置、导出文件都不算" $([ "$(printf '%s\n' "$o" | sort | tr '\n' ' ')" = "changed usr/sbin/cmcp-a missing www-claude-mcp/panel/index.html " ] ; echo $?) "$o"

rm -f "$NL"
F notify
ok "有改过的：发一条通知（等级 warn、类别 files、名字、点「修复面板」）" $([ "$(nn)" = 1 ] && grep -q '^warn files 面板文件被改过：cmcp-a、index.html 面板出了怪问题可以点「修复面板」' "$NL" ; echo $?) "$(cat "$NL" 2>/dev/null)"
F notify
ok "还是这几个：不再通知（看门狗每小时都核对）" $([ "$(nn)" = 1 ] ; echo $?) "$(nn) 条"
printf '<html>panel</html>\n' > "$R/www-claude-mcp/panel/index.html"
F notify
ok "改回去了一个、剩下的通知过：不再通知" $([ "$(nn)" = 1 ] ; echo $?) "$(nn) 条"
printf 'lib2\n' > "$R/usr/share/ucode/cmcp/lib.uc"
F notify
ok "又多改了一个：再通知一次" $([ "$(nn)" = 2 ] && tail -n 1 "$NL" | grep -q 'cmcp-a、lib.uc' ; echo $?) "$(tail -n 1 "$NL")"
printf 'lib\n' > "$R/usr/share/ucode/cmcp/lib.uc"; printf '#!/bin/sh\necho a\n' > "$R/usr/sbin/cmcp-a"
F notify
ok "都改回去了：清掉记录、状态 0 个" $([ ! -f "$D/files.noted" ] && [ "$(n_of)" = 0 ] && [ "$(nn)" = 2 ] ; echo $?) "$(cat "$D/files.state")"
printf 'x\n' > "$R/usr/sbin/cmcp-a"
F notify
ok "以后再改：照样通知" $([ "$(nn)" = 3 ] ; echo $?) "$(nn) 条"
for i in 1 2 3 4; do printf 'p\n' > "$R/usr/sbin/cmcp-p$i"; done
F mark usr/sbin/cmcp-p1 usr/sbin/cmcp-p2 usr/sbin/cmcp-p3 usr/sbin/cmcp-p4
for i in 1 2 3 4; do printf 'q\n' > "$R/usr/sbin/cmcp-p$i"; done
F notify
ok "改了 5 个：标题写前 3 个加「等 5 个」" $(tail -n 1 "$NL" | grep -q '面板文件被改过：cmcp-a、cmcp-p1、cmcp-p2 等 5 个' ; echo $?) "$(tail -n 1 "$NL")"

# 只换几个（补丁、门禁脚本同步）：这几个记新的，别的改过的照样在
F mark usr/sbin/cmcp-p1 usr/sbin/cmcp-p2 usr/sbin/cmcp-p3 usr/sbin/cmcp-p4
ok "只重记几个：状态马上重新核对，剩下改过的还在" $([ "$(n_of)" = 1 ] && grep -q 'usr/sbin/cmcp-a' "$D/files.state" ; echo $?) "$(cat "$D/files.state")"
n0=$(nn); F notify
ok "只重记几个以后：剩下的通知过，不再通知" $([ "$(nn)" = "$n0" ] ; echo $?) "$(nn) 条"
F mark usr/sbin/cmcp-gone
ok "重记一个不在的文件：从记录里去掉，不报错" $( ! grep -q cmcp-gone "$D/files.sums" ; echo $?)
F mark www-claude-mcp/panel/dl/x.tar.gz
ok "重记一个不算面板程序的文件：不记进去" $( ! grep -q 'panel/dl/' "$D/files.sums" ; echo $?)

# 存改过的：要被换掉之前
o=$(F keep usr/sbin/cmcp-a www-claude-mcp/panel/index.html)
ok "存改过的：只存跟记录对不上的那个" $([ "$o" = "kept usr/sbin/cmcp-a" ] && [ -f "$D/modified/usr/sbin/cmcp-a.gz" ] && [ ! -e "$D/modified/www-claude-mcp/panel/index.html.gz" ] ; echo $?) "$o"
ok "存的是改过的内容（压缩）" $([ "$(gzip -dc "$D/modified/usr/sbin/cmcp-a.gz")" = x ] ; echo $?)
ok "记了存的时间" $([ -s "$D/modified/.at" ] ; echo $?)
o=$(CMCP_FREE_KB=100 F keep usr/sbin/cmcp-a)
ok "闪存不到 2 MB：不存，说一声" $([ "$o" = "skip-space usr/sbin/cmcp-a" ] ; echo $?) "$o"
head -c 1100000 /dev/zero > "$R/usr/sbin/cmcp-big"; F mark usr/sbin/cmcp-big; head -c 1100000 /dev/zero | tr '\0' x > "$R/usr/sbin/cmcp-big"
o=$(F keep usr/sbin/cmcp-big)
ok "大于 1 MB：不存，说一声" $([ "$o" = "skip-big usr/sbin/cmcp-big" ] ; echo $?) "$o"
rm -f "$R/usr/sbin/cmcp-big"; F mark usr/sbin/cmcp-big
o=$(F keep --all)
ok "keep --all：存全部改过的（被删的没法存）" $([ "$o" = "kept usr/sbin/cmcp-a" ] ; echo $?) "$o"
o=$(F keep /usr/sbin/cmcp-a)
ok "路径带开头的 / 也认" $([ "$o" = "kept usr/sbin/cmcp-a" ] ; echo $?) "$o"
o=$(F keep usr/sbin/cmcp-mytool)
ok "没记过的文件（用户自己加的）：不存" $([ -z "$o" ] ; echo $?) "$o"

# 装过一次新版本（install.sh 每次都重写 version）以后还没重新记：当基准，不把新版本当成被改过
printf 'v2\n' > "$R/www-claude-mcp/cgi-bin/mcp"
sleep 1; printf 'VER=9.9.9\nCODE=ai-full\nAT=1\n' > "$D/version"
o=$(F check)
ok "重装过（version 比记录新）：重新当基准" $([ "$o" = baseline ] && [ "$(n_of)" = 0 ] ; echo $?) "$o"
o=$(F check)
ok "重新当基准以后：不报" $([ -z "$o" ] ; echo $?) "$o"
F mark
ok "全部重记：状态 0 个、清掉通知记录" $([ "$(n_of)" = 0 ] && [ ! -f "$D/files.noted" ] ; echo $?)
o=$(sh "$REPO/src/bin/cmcp-files" bogus 2>&1); rc=$?
ok "不认识的子命令：打印用法、退出码 1" $([ $rc = 1 ] && printf '%s' "$o" | grep -q 用法 ; echo $?) "$o"
ok "status：没核对过时也是合法的 JSON" $(CMCP_ROOT=$T/empty sh "$REPO/src/bin/cmcp-files" status | grep -qx '{"at":0,"n":0,"files":\[\]}' ; echo $?)
ok "测试用假根目录时不碰 /etc/sysupgrade.conf" $(grep -q 'R" \] && \[ -f /etc/sysupgrade.conf' src/bin/cmcp-files ; echo $?)

# ---------- 修复（cmcp-update start repair）----------
TK=$(node -e 'process.stdout.write(require("crypto").randomBytes(32).toString("base64"))')
eval "$(RELEASE_SIGN_KEY_V6=$TK node tools/sign.mjs --consts | sed 's/^/K_/')"
mkpkg() { # mkpkg 目录 版本 install.sh 内容
	mkdir -p "$1/p/openwrt-claude-panel"
	printf '%s\n' "$3" > "$1/p/openwrt-claude-panel/install.sh"
	printf 'PKG_VER=%s\n' "$2" > "$1/p/openwrt-claude-panel/EDITION"
	tar -C "$1/p" -czf "$1/openwrt-claude-panel-ai-full.tar.gz" openwrt-claude-panel && rm -rf "$1/p"
	(cd "$1" && sha256sum *.tar.gz > SHA256SUMS && RELEASE_SIGN_KEY_V6=$TK CMCP_SIGN_ANY=1 node "$REPO/tools/sign.mjs" SHA256SUMS >/dev/null)
}
# 假安装包：install.sh 把小工具换成原版、重写 version、记校验值，然后失败（证明走到了安装、又退回）
mkpkg "$T/dl/t/v9.9.9" 9.9.9 "printf '#!/bin/sh\necho a\n' > \"\$CMCP_ROOT/usr/sbin/cmcp-a\"; printf 'VER=9.9.9\nCODE=ai-full\n' > \"\$CMCP_ROOT/etc/claude-mcp/version\"; CMCP_ROOT=\$CMCP_ROOT sh \"\$CMCP_ROOT/usr/sbin/cmcp-files\" mark; exit 1"
ST=$T/st.json
U() { env CMCP_ROOT="$R" CMCP_DL="file://$T/dl" CMCP_GHR="file://$T/gh" CMCP_ST="$ST" CMCP_NOSVC=1 \
	CMCP_UPUB="$K_UPUB" CMCP_PPUB="$K_PPUB" CMCP_STSIG="$K_STSIG" sh "$REPO/src/bin/cmcp-update" "$@"; }
waitst() { i=0; while [ $i -lt 60 ]; do s=$(sed -n 's/.*"state":"\([a-z]*\)".*/\1/p' "$ST" 2>/dev/null); case "$s" in done|failed|rolledback) [ -d /tmp/cmcp_update.lock ] || break ;; esac; sleep 0.5; i=$((i + 1)); done; sed -n 's/.*"state":"\([a-z]*\)".*/\1/p' "$ST"; }
printf 'VER=9.9.9\nCODE=ai-full\n' > "$D/version"; touch -d '2 hours ago' "$D/version"
F mark; printf 'evil\n' > "$R/usr/sbin/cmcp-a"; rm -rf "$D/modified"
SUMS0=$(cat "$D/files.sums")
rm -f "$ST"; U run repair >/dev/null 2>&1
ok "修复：下载跟现在同一个版本（官网 /dl/t/v9.9.9/），验签过了走到安装" $(grep -q '"state":"rolledback"' "$ST" && grep -q '修复没成功，已经换回修复前的文件' "$ST" ; echo $?) "$(cat "$ST")"
ok "修复前把改过的存起来" $([ "$(gzip -dc "$D/modified/usr/sbin/cmcp-a.gz" 2>/dev/null)" = evil ] ; echo $?)
ok "装失败退回：文件换回修复前的（用户改过的那份也回来）" $([ "$(cat "$R/usr/sbin/cmcp-a")" = evil ] ; echo $?) "$(cat "$R/usr/sbin/cmcp-a")"
ok "装失败退回：校验值也放回去（改过的照样看得出来）" $([ "$(cat "$D/files.sums")" = "$SUMS0" ] && [ "$(F check)" = "changed usr/sbin/cmcp-a" ] ; echo $?) "$(F check)"
ok "修复失败不记成「更新装失败」" $([ ! -e "$D/upd_fail" ] ; echo $?)
mkpkg "$T/dl/t/v9.9.9" 9.9.8 "exit 1"
rm -f "$ST"; U run repair >/dev/null 2>&1
ok "下载到的不是现在这个版本：不修" $(grep -q '"state":"failed"' "$ST" && grep -q '下载到的是 v9.9.8，不是现在的 v9.9.9，没有修复' "$ST" ; echo $?) "$(cat "$ST")"
printf 'VER=dev\nCODE=ai-full\n' > "$D/version"
rm -f "$ST"; U run repair >/dev/null 2>&1
ok "认不出现在的版本（开发版）：不修，说怎么办" $(grep -q '认不出现在是哪个版本' "$ST" ; echo $?) "$(cat "$ST")"
printf 'VER=9.9.9\nCODE=ai-full\n' > "$D/version"
mkpkg "$T/dl/t/v9.9.9" 9.9.9 "exit 1"
# 官网发来的：同一个编号只做一次，结果记下来给心跳报
rm -f "$ST" "$D/repair.job"; U remote-repair abcdefgh23 >/dev/null 2>&1; s=$(waitst)
ok "官网发来的修复：开始做、做完记下结果（编号 fail）" $([ "$s" = rolledback ] && [ "$(cat "$D/repair.job")" = "abcdefgh23 fail" ] ; echo $?) "$s / $(cat "$D/repair.job" 2>/dev/null)"
rm -f "$ST"; U remote-repair abcdefgh23 >/dev/null 2>&1; sleep 1
ok "同一个编号再来（心跳每 3 分钟都带）：不再做" $([ ! -e "$ST" ] ; echo $?) "$(cat "$ST" 2>/dev/null)"
mkdir /tmp/cmcp_update.lock; rm -f "$ST"
U remote-repair zzzzzzzz22 >/dev/null 2>&1
ok "正在更新（有锁）：这次记成没做成" $([ "$(cat "$D/repair.job")" = "zzzzzzzz22 fail" ] ; echo $?) "$(cat "$D/repair.job")"
rmdir /tmp/cmcp_update.lock
U remote-repair 'a;b c$(id)' >/dev/null 2>&1
ok "编号只留小写字母和数字" $([ "$(cat "$D/repair.job")" != "zzzzzzzz22 fail" ] && ! grep -q '[;$( ]id' "$D/repair.job" ; echo $?) "$(cat "$D/repair.job")"
waitst >/dev/null

# ---------- 别的地方 ----------
ok "看门狗：每小时核对一次，开机 10 分钟后第一次，更新、补丁换文件时不核对" $(grep -q 'cmcp-files notify' src/bin/cmcp-watchdog && grep -q 'FC_T=$(( t - 3000 ))' src/bin/cmcp-watchdog && grep -q '! updating && \[ ! -d /tmp/cmcp_hot.swap \]' src/bin/cmcp-watchdog ; echo $?)
ok "看门狗：心跳报 fc（改过几个）和 rp（官网修复的进度）" $(grep -q '"fc":%s,"rp":"%s"' src/bin/cmcp-watchdog ; echo $?)
ok "看门狗：官网指令 to=repair 交给 cmcp-update remote-repair，别的照旧换版本" $(grep -q 'if \[ "$to" = repair \]; then .* /usr/sbin/cmcp-update remote-repair "$id"' src/bin/cmcp-watchdog ; echo $?)
ok "补丁：换之前存改过的、换上以后重记这几个" $(grep -q 'cmcp-files" keep $FILES' src/bin/cmcp-hot && grep -q 'cmcp-files" mark $FILES' src/bin/cmcp-hot ; echo $?)
ok "自带 ucode 的路由器改第一行以后：重记那几个（不算被改过）" $(grep -q 'cmcp-files" mark $FX' src/bin/cmcp-pc ; echo $?)
ok "门禁脚本同步以后：重记（不算被改过）" $(grep -q "cmcp-files mark etc/claude-mcp/luci-gate" src/mcp/30-plugin-switch.uc ; echo $?)
ok "安装脚本：写完 version 就记校验值；升级系统时保留 cmcp-files" $(grep -A2 "printf 'VER=%s" install.sh | grep -q 'cmcp-files mark' && grep -q '/usr/sbin/cmcp-files /usr/sbin/cmcp-pc; do' install.sh ; echo $?)
ok "修复成功：装回补丁、全部重记" $(grep -q 'CMCP_ULOCK=/nonexistent CMCP_ROOT=$R "$R/usr/sbin/cmcp-hot" check force' src/bin/cmcp-update && grep -B1 -A3 '现在的文件就是原版' src/bin/cmcp-update | grep -q 'cmcp-files" mark' ; echo $?)

if [ $fail = 0 ]; then echo "通过 $pass/$pass"; else echo "失败 $fail/$((pass + fail))"; exit 1; fi
