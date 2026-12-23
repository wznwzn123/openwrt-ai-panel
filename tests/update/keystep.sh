#!/bin/sh
# 安装脚本「生成密钥」到「启动服务」这一段（文件已经装进去、只剩收尾）：非必要的小步骤失败了只跳过，不让整个安装停下。
# 用户 12/23 19:35 转来的上报：QWRT 21.02 升级 6.3.1 停在「生成密钥」、「命令出错退出（代码 1）」，什么原因都没写。
# 把 install.sh 里这一段抽出来，路径换成临时目录，外面的命令换成假的，用 sh / busybox sh 各跑一遍
cd "$(dirname "$0")/../.." || exit 1
A=$(grep -n '^# ---------- 密钥' install.sh | cut -d: -f1); B=$(grep -n '^# ---------- 启动 ----------' install.sh | cut -d: -f1)
[ -n "$A" ] && [ -n "$B" ] || { echo "✗ install.sh 里找不到「密钥」或「启动」那两行注释"; exit 1; }
W=$(mktemp -d); trap 'rm -rf "${W:?}"' EXIT
pass=0; fail=0
ok() { if [ "$2" = 0 ]; then echo "✓ $1"; pass=$((pass+1)); else echo "✗ $1${3:+：$3}"; fail=$((fail+1)); fi; }
mkroot() { # 新的假路由器：每次从头来
	rm -rf "${W:?}/r" "${W:?}/bin"; mkdir -p "$W/r/etc/claude-mcp" "$W/r/etc/config" "$W/r/etc/crontabs" "$W/r/etc/init.d" "$W/r/usr/sbin" "$W/bin"
	printf '{ "token": "abcdefghijklmnopqrstuvwx1234567890abcdef", "ckey": "zyxwvutsrqponmlkjihgfedcba0987654321zyxw" }\n' > "$W/r/etc/claude-mcp/config.json"
	printf 'URL=\n' > "$W/r/etc/claude-mcp/cloud.conf"; : > "$W/r/etc/config/rpcd"; : > "$W/r/etc/crontabs/root"; : > "$W/r/etc/sysupgrade.conf"
	for x in rpcd cron; do printf '#!/bin/sh\nexit 0\n' > "$W/r/etc/init.d/$x"; done
	printf '#!/bin/sh\necho "mark $*" >> %s/files.log\nexit 0\n' "$W" > "$W/r/usr/sbin/cmcp-files"
	printf '#!/bin/sh\necho "x x x OpenClash"\n' > "$W/r/usr/sbin/cmcp-proxy"; printf '#!/bin/sh\necho same\n' > "$W/r/usr/sbin/cmcp-tunbypass"
	# jsonfilter -i 文件 -e '@.token'：没有那一项回 1（跟真的一样）
	cat > "$W/bin/jsonfilter" <<'J'
#!/bin/sh
k=${4#@.}; v=$(sed -n "s/.*\"$k\": *\"\([^\"]*\)\".*/\1/p" "$2" 2>/dev/null | head -n1); [ -n "$v" ] || exit 1; printf '%s\n' "$v"
J
	# uci：rpcd 这个设置文件不存在时 add 回 1（跟真的一样）
	cat > "$W/bin/uci" <<U
#!/bin/sh
[ "\$1" = -q ] && shift
case "\$1" in show) [ -e $W/r/etc/config/rpcd ] || exit 1; cat $W/r/etc/config/rpcd ;; add) [ -e $W/r/etc/config/rpcd ] || { echo 'uci: Entry not found' >&2; exit 1; }; [ -n "\$UCIBAD" ] && exit 1; echo cfg0; ;; set) [ -n "\$UCIBAD" ] && exit 1; echo "rpcd.@login[0].username='cmcp'" >> $W/r/etc/config/rpcd ;; get) exit 1 ;; delete) exit 1 ;; *) [ -n "\$UCIBAD" ] && exit 1; exit 0 ;; esac
U
	printf '#!/bin/sh\necho "\\$1\\$x"\n' > "$W/bin/uhttpd"; printf '#!/bin/sh\nexit 0\n' > "$W/bin/ucode"
	chmod +x "$W"/bin/* "$W"/r/etc/init.d/* "$W"/r/usr/sbin/*
}
sed -n "${A},${B}p" install.sh | sed -e "s#/etc/claude-mcp#$W/r/etc/claude-mcp#g; s#/etc/crontabs#$W/r/etc/crontabs#g; s#/etc/config/#$W/r/etc/config/#g; s#/etc/sysupgrade.conf#$W/r/etc/sysupgrade.conf#g; s#/etc/init.d/\(rpcd\|cron\)#$W/r/etc/init.d/\1#g; s#/usr/sbin/cmcp-\(files\|proxy\|tunbypass\)\([ >]\)#$W/r/usr/sbin/cmcp-\1\2#g" > "$W/seg"
run() { # run 壳 [完整版/精简版]：跑到最后回 0 并写「到底了」
	{ echo "set -e; PATH=$W/bin:\$PATH; D=$W/r/etc/claude-mcp; HUB=''; INV=''; YES=1; UPGRADE=1; DOMAIN=''; TTOK=''; CURL_=''; ED=${2:-lite}; AI=1; LOCAL=0; UC_PRIV=0; PKG_VER=6.4.0; STEP=''; ERR=''; NEWPASS=0"
	  sed -n '/^say()  {/p; /^ok()   {/p; /^warn() {/p; /^die()  {/p; /^rnd() {/p' install.sh; cat "$W/seg"; echo 'echo 到底了'; } > "$W/run.sh"
	$1 "$W/run.sh" > "$W/out" 2>&1; }
end() { grep -q '^到底了' "$W/out"; }
for SH in sh "busybox sh"; do
	command -v ${SH%% *} >/dev/null 2>&1 || continue
	mkroot; run "$SH"; end; ok "$SH 平常：做到最后" $? "$(tail -n 3 "$W/out")"
	grep -q '^mark mark' "$W/files.log"; ok "$SH 平常：记下校验值" $?; rm -f "$W/files.log"
	# 记校验值失败（QWRT 没有 sha256sum）
	mkroot; printf '#!/bin/sh\nexit 1\n' > "$W/r/usr/sbin/cmcp-files"; run "$SH"; end; ok "$SH 记校验值失败：跳过，接着装" $? "$(tail -n 2 "$W/out")"
	# 没有 /etc/config/rpcd
	mkroot; rm -f "$W/r/etc/config/rpcd"; run "$SH"; end; ok "$SH 没有 rpcd 设置文件：自己建一个" $? "$(tail -n 2 "$W/out")"; [ -s "$W/r/etc/config/rpcd" ]; ok "$SH 专用账号加上了" $?
	# uci 怎么都写不进去
	mkroot; export UCIBAD=1; run "$SH"; end; ok "$SH rpcd 写不进去：提醒一句，接着装" $? "$(tail -n 2 "$W/out")"; grep -q '原版后台' "$W/out"; ok "$SH 写清楚影响什么" $?; unset UCIBAD
	# jsonfilter 读不出来，但 config.json 是好的
	mkroot; printf '#!/bin/sh\nexit 1\n' > "$W/bin/jsonfilter"; run "$SH"; end; ok "$SH jsonfilter 坏了：换个办法读，原来的钥匙不变" $? "$(tail -n 2 "$W/out")"; grep -q abcdefghijklmnopqrstuvwx1234567890abcdef "$W/r/etc/claude-mcp/config.json"; ok "$SH 登录钥匙没变" $?
	# config.json 坏了：写清楚
	mkroot; echo '{ "ai": false }' > "$W/r/etc/claude-mcp/config.json"; run "$SH"; end; [ $? != 0 ] && grep -q 'config.json 里的 token 不对' "$W/out"; ok "$SH 真的没有登录钥匙：停下并写清楚原因" $? "$(tail -n 2 "$W/out")"
	# 没有定时任务目录；完整版但云端设置没了
	# 老版 BusyBox 的 awk（OpenWrt 21.02 及更早），装了两个代理插件：给了 OLD_BUSYBOX（冒号隔开）就真的跑
	for bb in $(printf '%s' "$OLD_BUSYBOX" | tr ':' ' '); do
		mkroot; ln -sf "$bb" "$W/bin/awk"; printf '#!/bin/sh\necho "x x x OpenClash"; echo "x x x SSR Plus+"\n' > "$W/r/usr/sbin/cmcp-proxy"; run "$SH"; end; ok "$SH 老版 awk（$bb）：做到最后" $? "$(tail -n 2 "$W/out")"; grep -q '认出代理插件：OpenClash、SSR Plus+' "$W/out"; ok "$SH 老版 awk：认出两个代理插件" $?
	done
	mkroot; rm -rf "$W/r/etc/crontabs"; run "$SH"; end; ok "$SH 没有定时任务目录：自己建" $? "$(tail -n 2 "$W/out")"
done
echo "通过 $pass/$((pass+fail))"; [ $fail = 0 ]
