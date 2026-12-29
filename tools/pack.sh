#!/bin/sh
# 打四个发布包到 dist/：
#   openwrt-claude-panel-ai-lite.tar.gz     AI 版 · 精简版
#   openwrt-claude-panel-ai-full.tar.gz     AI 版 · 完整版
#   openwrt-claude-panel-noai-lite.tar.gz   纯面板版 · 精简版
#   openwrt-claude-panel-noai-full.tar.gz   纯面板版 · 完整版
# 每个包里的 EDITION 文件决定 install.sh 默认装哪个版本，INSTALL.md 是这个版本的安装教程。
# 精简版不带云端备份脚本和 Worker；完整版全带。
# 设置了环境变量 HUB_URL 时，再多打两个托管版：openwrt-claude-panel-hosted-{ai,noai}.tar.gz
set -e
cd "$(dirname "$0")/.."
# 面板和路由器服务是从 src/panel、src/mcp 拼出来的：没重新拼就不打包（免得发出去的是旧的）
if command -v node >/dev/null 2>&1; then node tools/build-src.mjs --check || { echo "先运行 node tools/build-src.mjs" >&2; exit 1; }; fi
# ucode 程序「先用后定义」：有就不打包（#113，oc_file_sum 那次）。没有 python3 的机器跳过，Actions 里一定会跑
if command -v python3 >/dev/null 2>&1; then python3 tools/fwdref.py >&2 || { echo "先把上面这几处挪到用之前" >&2; exit 1; }; fi
V=${1:-$(git describe --tags --always 2>/dev/null || echo dev)}
# 先发尝鲜版、再重新打包的版本（7.1.1）：尝鲜期间的前几个补丁打进安装包，EDITION 里写 PKG_HOT，面板版本跟那个补丁一样写成 7.1.1-h3（显示还是 7.1.1）。
# 几个写在 cloud/hotver.js 的 HOT_IN 里，别的版本没有
PHOT=$(sh tools/hot-in.sh "$V")
PV="${V#v}${PHOT:+-h$PHOT}"
rm -rf dist && mkdir -p dist/tmp
# 小闪存模式要用的 cloudflared 校验值：从 Cloudflare 官方 GitHub 发布下载固定版本（tools/cloudflared.ver），
# 算出 SHA256 写进每个安装包；路由器下载后用它核对，对不上就不运行。
# 本地测试可以用 CFD_SUMS_FILE 指定现成的校验值文件；CFD_SKIP=1 不带（这样的包不支持小闪存模式）
CFV=$(cat tools/cloudflared.ver)
if [ -n "$CFD_SUMS_FILE" ]; then cp "$CFD_SUMS_FILE" dist/cfd.sums
elif [ "$CFD_SKIP" != 1 ]; then
	echo "VER=$CFV" > dist/cfd.sums
	for a in arm64 arm amd64 386; do
		curl -fsSL --retry 3 -o dist/tmp/cfd "https://github.com/cloudflare/cloudflared/releases/download/$CFV/cloudflared-linux-$a"
		echo "$(sha256sum dist/tmp/cfd | cut -d' ' -f1)  cloudflared-linux-$a" >> dist/cfd.sums
		echo "cloudflared-linux-$a: $(du -m dist/tmp/cfd | cut -f1) MB"
	done
	rm -f dist/tmp/cfd
fi
# ucode 补装用的校验值：固件的软件源装不上 ucode 时（软件源失效、没有这个包），安装脚本从 OpenWrt 官方
# 下载 23.05 的这几个包，用这里的 SHA256 核对。本地测试可以用 UC_SUMS_FILE 指定现成的；UC_SKIP=1 不带
UCV=23.05.5
if [ -n "$UC_SUMS_FILE" ]; then cp "$UC_SUMS_FILE" dist/ucode.sums
elif [ "$UC_SKIP" != 1 ]; then
	echo "VER=$UCV" > dist/ucode.sums
	for a in $(curl -fsSL --retry 3 "https://downloads.openwrt.org/releases/$UCV/packages/" | grep -o 'href="[a-z0-9_-]*/"' | sed 's/href="//; s#/"##'); do
		curl -fsSL --retry 3 "https://downloads.openwrt.org/releases/$UCV/packages/$a/base/Packages.gz" | gunzip | awk -v a="$a" 'BEGIN { RS = ""; FS = "\n" } {
			p = f = h = ""
			for (i = 1; i <= NF; i++) { if ($i ~ /^Package: /) p = substr($i, 10); if ($i ~ /^Filename: /) f = substr($i, 11); if ($i ~ /^SHA256sum: /) h = substr($i, 12) }
			if (p ~ /^(libucode20230711|ucode|ucode-mod-fs|ucode-mod-uci|libjson-c5|libuci20130104|libubox20230523)$/ && f != "" && h != "") print a, p, f, h }' >> dist/ucode.sums
	done
	echo "ucode 校验值：$(grep -c ' ucode ' dist/ucode.sums) 个架构"
	[ "$(grep -c ' ucode ' dist/ucode.sums)" -ge 20 ] || { echo "ucode 校验值太少，OpenWrt 官网可能出问题了"; exit 1; }
fi
# #136②（12/06）：uhttpd、usign 补装用的校验值。固件的软件源下线了（Kwrt 24.10 那样）、或者软件源里没有时，安装脚本按固件的大版本
# 从 OpenWrt 官方（不通换中科大、清华镜像）下载同一大版本的这几个包，用这里的 SHA256 核对，对不上不装。
# 每行：大版本 发布号 架构 包名 文件 SHA256 依赖（逗号分隔、去掉版本条件，没有写 -）。只带 opkg（ipk）的版本：25.12 起官方是 apk。
# 本地测试可以用 FIX_SUMS_FILE 指定现成的；FIX_SKIP=1 不带
FIX_RELS="23.05.5 24.10.5"
if [ -n "$FIX_SUMS_FILE" ]; then cp "$FIX_SUMS_FILE" dist/pkgfix.sums
elif [ "$FIX_SKIP" != 1 ]; then
	: > dist/pkgfix.sums
	for r in $FIX_RELS; do
		for a in $(curl -fsSL --retry 3 "https://downloads.openwrt.org/releases/$r/packages/" | grep -o 'href="[a-z0-9_-]*/"' | sed 's/href="//; s#/"##'); do
			curl -fsSL --retry 3 "https://downloads.openwrt.org/releases/$r/packages/$a/base/Packages.gz" | gunzip | awk -v r="$r" -v a="$a" 'BEGIN { RS = ""; FS = "\n"; split(r, v, "."); s = v[1] "." v[2] } {
				p = f = h = d = ""
				for (i = 1; i <= NF; i++) { if ($i ~ /^Package: /) p = substr($i, 10); if ($i ~ /^Filename: /) f = substr($i, 11); if ($i ~ /^SHA256sum: /) h = substr($i, 12); if ($i ~ /^Depends: /) d = substr($i, 10) }
				if (p !~ /^(uhttpd|usign|libubox[0-9]*|libblobmsg-json[0-9]*|libjson-script[0-9]*|libjson-c[0-9]*)$/ || f == "" || h == "") next
				gsub(/ *\([^)]*\)/, "", d); gsub(/ /, "", d); if (d == "") d = "-"
				print s, r, a, p, f, h, d }' >> dist/pkgfix.sums
		done
		n=$(awk -v r="$r" '$2 == r && $4 == "uhttpd"' dist/pkgfix.sums | wc -l)
		echo "uhttpd 补装校验值（$r）：$n 个架构"
		[ "$n" -ge 20 ] || { echo "uhttpd 补装校验值太少（$r），OpenWrt 官网可能出问题了"; exit 1; }
	done
fi
# 打进安装包的面板精简一下、再压缩一份（省路由器闪存；仓库里的源文件不动，功能不变）：
#   去掉源文件目录（src/panel、src/mcp 只是开发用的，拼好的在 src/www 里）
#   面板脚本和样式去掉空白注释（tools/minify，要先 npm ci --prefix tools/minify）
#   index.zh = 压缩过的面板，路由器上能用就只留它（见 install.sh）
slim() {
	rm -rf "$1/src/panel" "$1/src/mcp"
	if [ -d tools/minify/node_modules/esbuild ]; then
		node tools/minify/minify-panel.mjs "$1/src/www/panel"
	else
		echo "没装 tools/minify 的依赖（npm ci --prefix tools/minify），面板没精简" >&2
		[ -n "$CI" ] && exit 1
	fi
	gzip -9 -n -c "$1/src/www/panel/index.html" > "$1/src/www/panel/index.zh"
}
for ai in ai noai; do
	for ed in lite full; do
		k=$ai-$ed
		case $k in
			ai-lite) name='AI 版 · 精简版' ;;
			ai-full) name='AI 版 · 完整版' ;;
			noai-lite) name='纯面板版 · 精简版' ;;
			noai-full) name='纯面板版 · 完整版' ;;
		esac
		d=dist/tmp/$k/openwrt-claude-panel
		mkdir -p "$d"
		cp -r src docs install.sh uninstall.sh README.md LICENSE "$d/"
		[ -s dist/cfd.sums ] && cp dist/cfd.sums "$d/src/etc/cfd.sums"
		[ -s dist/ucode.sums ] && cp dist/ucode.sums "$d/src/etc/ucode.sums"
		[ -s dist/pkgfix.sums ] && cp dist/pkgfix.sums "$d/src/etc/pkgfix.sums"
		sed -i "s/<meta name=\"panel-ver\" content=\"dev\">/<meta name=\"panel-ver\" content=\"$PV\">/" "$d/src/www/panel/index.html"
		slim "$d"
		cp "docs/install-$k.md" "$d/INSTALL.md"
		printf '# %s（%s）\nPKG_AI=%s\nPKG_ED=%s\nPKG_VER=%s\nPKG_CODE=%s\n' "$name" "$V" "$( [ $ai = ai ] && echo 1 || echo 0 )" "$ed" "${V#v}" "$k" > "$d/EDITION"
		[ -n "$PHOT" ] && echo "PKG_HOT=$PHOT" >> "$d/EDITION"
		# 安装失败时用户同意上报，发到这里（只在设置了 HUB_URL 时）
		[ -n "$HUB_URL" ] && echo "PKG_REPORT=$HUB_URL" >> "$d/EDITION"
		if [ "$ed" = lite ]; then
			rm -f "$d/src/bin/cmcp-backup" "$d/src/bin/cmcp-bkcrypt"
		else
			# worker.js 要用 hub.js 和它引用的所有模块（自己部署 Worker 时 wrangler 会一起打包）。
			# 以前是一个个写死的，漏了 changelog.js、help.js、faq-default.js 等，自建完整版部署 Worker 会失败：现在整个复制，再查一遍有没有漏的
			mkdir -p "$d/cloud" && cp cloud/*.js cloud/wrangler.toml cloud/gen-vapid.mjs cloud/README.md "$d/cloud/"
			for f in "$d"/cloud/*.js; do
				# site.js 里是官网页面的内容（里面的 import 是给浏览器用的），不是 Worker 的模块引用
				case "${f##*/}" in site.js|site-old.js) continue ;; esac
				for m in $(grep -o "from '\./[A-Za-z0-9_-]*\.js'" "$f" | sed "s/^from '\.\///; s/'\$//"); do
					[ -f "$d/cloud/$m" ] || { echo "打包出错：${f##*/} 要用 $m，但没有复制进自建版的 cloud 目录" >&2; exit 1; }
				done
			done
		fi
		tar -C dist/tmp/$k -czf dist/openwrt-claude-panel-$k.tar.gz openwrt-claude-panel
	done
done
# 托管版：设置了 HUB_URL（托管服务的网址）才打包，安装时只要输入邀请码
if [ -n "$HUB_URL" ]; then
	for ai in ai noai; do
		k=hosted-$ai
		name="$( [ $ai = ai ] && echo 'AI 版' || echo '纯面板版' ) · 托管版"
		d=dist/tmp/$k/openwrt-claude-panel
		mkdir -p "$d"
		cp -r src docs install.sh uninstall.sh README.md LICENSE "$d/"
		[ -s dist/cfd.sums ] && cp dist/cfd.sums "$d/src/etc/cfd.sums"
		[ -s dist/ucode.sums ] && cp dist/ucode.sums "$d/src/etc/ucode.sums"
		[ -s dist/pkgfix.sums ] && cp dist/pkgfix.sums "$d/src/etc/pkgfix.sums"
		sed -i "s/<meta name=\"panel-ver\" content=\"dev\">/<meta name=\"panel-ver\" content=\"$PV\">/" "$d/src/www/panel/index.html"
		slim "$d"
		cp docs/install-hosted.md "$d/INSTALL.md"
		printf '# %s（%s）\nPKG_AI=%s\nPKG_ED=full\nPKG_HUB=%s\nPKG_VER=%s\nPKG_CODE=%s\n' "$name" "$V" "$( [ $ai = ai ] && echo 1 || echo 0 )" "$HUB_URL" "${V#v}" "$k" > "$d/EDITION"
		[ -n "$PHOT" ] && echo "PKG_HOT=$PHOT" >> "$d/EDITION"
		tar -C dist/tmp/$k -czf dist/openwrt-claude-panel-$k.tar.gz openwrt-claude-panel
	done
fi
# 5.2 通用安装包：教程里只有一条命令，装哪个版本在终端里输 1 或 2 选
#   openwrt-claude-panel.tar.gz         自建版（问 AI 版 / 纯面板版、精简版 / 完整版；包里是完整版的文件）
#   openwrt-claude-panel-hosted.tar.gz  托管版（问 AI 版 / 纯面板版）
# 一键更新照旧下载对应的那个具体版本的包
for k in any hosted; do
	src=dist/openwrt-claude-panel-$( [ $k = any ] && echo ai-full || echo hosted-ai ).tar.gz
	[ -f "$src" ] || continue
	t=dist/tmp/u-$k; mkdir -p "$t" && tar -C "$t" -xzf "$src"
	sed -i '/^PKG_AI=/d; /^PKG_CODE=/d' "$t/openwrt-claude-panel/EDITION"
	# 不带部署 Worker 用的 cloud/ 目录（约 1 MB）：路由器上用不到，省下载流量和安装时占的内存；要部署 Worker 的从 GitHub 仓库拿
	rm -rf "$t/openwrt-claude-panel/cloud"
	[ $k = any ] && sed -i '/^PKG_ED=/d' "$t/openwrt-claude-panel/EDITION"
	sed -i "1s/.*/# 通用安装包（$( [ $k = any ] && echo 自建版 || echo 托管版 )，装的时候选版本）（$V）/" "$t/openwrt-claude-panel/EDITION"
	[ $k = hosted ] && cp docs/install-hosted.md "$t/openwrt-claude-panel/INSTALL.md"
	[ $k = any ] && cp docs/install-phone.md "$t/openwrt-claude-panel/INSTALL.md"
	tar -C "$t" -czf "dist/openwrt-claude-panel$( [ $k = hosted ] && echo -hosted ).tar.gz" openwrt-claude-panel
done
rm -rf dist/tmp dist/cfd.sums dist/ucode.sums dist/pkgfix.sums
(cd dist && sha256sum *.tar.gz > SHA256SUMS)
ls -la dist
