#!/bin/sh
# 看门狗查 DNS（用户 11/30 13:07：一台 iStoreOS 上网正常，却从 11/27 起一直报「DNS 有问题」；13:17「全部都要修复」）
# 只问 IPv4 地址；本机不通再问局域网地址；53 端口没程序时按 DHCP 设置看上游；原因（程序名、端口、超时还是出错）写进记录和心跳
# 用法：sh tests/update/wddns.sh
set -u
. "$(dirname "$0")/nonet.inc"
W=$(mktemp -d); trap 'rm -rf "${W:?}"' EXIT; [ -n "${KEEPW:-}" ] && echo "W=$W"
WD=$(cd "$(dirname "$0")/../.." && pwd)/src/bin/cmcp-watchdog
pass=0; fail=0
ok() { if eval "$2"; then pass=$((pass+1)); echo "✓ $1"; else fail=$((fail+1)); echo "✗ $1"; echo "   $(cat "$W/last" 2>/dev/null | head -c 600)"; fi; }
mkdir -p "$W/bin" "$W/ns" "$W/uci" "$W/srv/beat/r"
# 假 nslookup：服务器的行为写在 $W/ns/<服务器>：ok / timeout / servfail / nx / refused / aaaa（只认 -type=a，不带就卡住，像不回 IPv6 那一问）
# $W/small 存在：老的精简版，不认 -type
cat > "$W/bin/nslookup" <<'EOF'
#!/bin/sh
W=__W__
t=; [ "${1#-type=}" != "$1" ] && { t=${1#-type=}; shift; }
[ -n "$t" ] && [ -f "$W/small" ] && { echo 'nslookup: unrecognized option'; echo 'Usage: nslookup HOST [DNS_SERVER]'; exit 1; }
echo "$1 $2 ${t:-any}" >> "$W/ns.calls"
b=$(cat "$W/ns/$2" 2>/dev/null || echo timeout)
case "$b" in
ok) printf 'Server:\t\t%s\nAddress:\t%s:53\n\nName:\t%s\nAddress: 1.2.3.4\n' "$2" "$2" "$1" ;;
aaaa) [ "$t" = a ] && printf 'Server:\t\t%s\n\nName:\t%s\nAddress: 1.2.3.4\n' "$2" "$1" || sleep 3 ;;
servfail) printf 'Server:\t\t%s\n\n** server can'"'"'t find %s: SERVFAIL\n' "$2" "$1"; exit 1 ;;
nx) printf '** server can'"'"'t find %s: NXDOMAIN\n' "$1"; exit 1 ;;
refused) printf '** server can'"'"'t find %s: REFUSED\n' "$1"; exit 1 ;;
crefused) echo 'nslookup: read: Connection refused'; exit 1 ;;
*) sleep 3 ;;
esac
EOF
sed -i "s|__W__|$W|" "$W/bin/nslookup"
# 假 netstat：-lnup 打 $W/netstat
printf '#!/bin/sh\ncat %s/netstat 2>/dev/null\n' "$W" > "$W/bin/netstat"
# 假 uci：uci -q get 键 → $W/uci/键
printf '#!/bin/sh\n[ "$1" = -q ] && shift\n[ "$1" = get ] || exit 1\ncat "%s/uci/$2" 2>/dev/null || exit 1\n' "$W" > "$W/bin/uci"
printf '#!/bin/sh\necho "Nov 30 09:31:02 dnsmasq[1234]: failed to send packet"\n' > "$W/bin/logread"
# 假官网 记下心跳的内容（看门狗把系统目录排在 PATH 前面，换不掉 curl，就起一个本机网页服务）
PORT=$((20000 + $$ % 20000))
python3 -c '
import http.server, sys
W = sys.argv[1]
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        b = self.rfile.read(int(self.headers.get("content-length") or 0))
        if "/beat/" in self.path: open(W + "/beat.json", "wb").write(b)
        self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(b"{\"ok\":true,\"m\":0}")
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", int(sys.argv[2])), H).serve_forever()
' "$W" "$PORT" &
SRV=$!
trap 'kill $SRV 2>/dev/null; [ -n "${KEEPW:-}" ] || rm -rf "${W:?}"' EXIT
sleep 1
chmod 755 "$W/bin/"*
# /proc/net/udp：53 端口（0035）、7874（1EC2）
udp() { { echo '  sl  local_address rem_address   st'; for p in "$@"; do printf '   0: 0100007F:%04X 00000000:0000 07\n' "$p"; done; } > "$W/udp"; : > "$W/udp6"; }
ns() { echo "$2" > "$W/ns/$1"; }
run() { # 跑两轮（连续两次不通才算不通）；$1 = 场景目录
	rm -f "$W/beat.json"; mkdir -p "$W/$1"; printf 'URL=http://127.0.0.1:%s\nRKEY=rk\n' "$PORT" > "$W/$1/cloud.conf"
	for i in 1 2; do
		PATH="$W/bin:$PATH" WD_DIR="$W/$1" WD_STATE="$W/$1/state" DRYRUN=1 WD_NSTO=1 WD_UDP="$W/udp $W/udp6" WD_RESOLV="$W/resolv" WD_ANNURL="file://$W/none" \
			WD_HOT=/bin/true FAKE_WAN=1 FAKE_GW=1 FAKE_NET=1 FAKE_TPID=123 FAKE_READY=4 FAKE_CLASH=1 FAKE_PANEL=1 FAKE_OOM=0 FAKE_KERR=0 \
			sh "$WD" once > "$W/last" 2>&1
		rmdir /tmp/cmcp_wd.lock 2>/dev/null
	done
	sleep 1.5
}
beat() { # 再跑一轮并马上发心跳（心跳 55 秒才发一次）
	sed -i 's/BEAT_T=[0-9]*/BEAT_T=0/' "$W/$1/state"; rm -f "$W/beat.json"
	PATH="$W/bin:$PATH" WD_DIR="$W/$1" WD_STATE="$W/$1/state" DRYRUN=1 WD_NSTO=1 WD_UDP="$W/udp $W/udp6" WD_RESOLV="$W/resolv" WD_ANNURL="file://$W/none" \
		WD_HOT=/bin/true FAKE_WAN=1 FAKE_GW=1 FAKE_NET=1 FAKE_TPID=123 FAKE_READY=4 FAKE_CLASH=1 FAKE_PANEL=1 FAKE_OOM=0 FAKE_KERR=0 \
		sh "$WD" once > "$W/last" 2>&1
	rmdir /tmp/cmcp_wd.lock 2>/dev/null; sleep 1.5
}
st() { sed -n "s/^.*$2=\"\{0,1\}\([^\";]*\)\"\{0,1\}.*$/\1/p" "$W/$1/state" | head -n 1; }
evl() { tail -n 1 "$W/$1/events.log" 2>/dev/null; }
echo '{"ok":true,"m":0}' > "$W/srv/beat/r/rk"
echo 'nameserver 127.0.0.1' > "$W/resolv"
echo 192.168.1.1/24 > "$W/uci/network.lan.ipaddr"
printf 'udp        0      0 127.0.0.1:53            0.0.0.0:*                           1234/dnsmasq\nudp        0      0 192.168.1.1:53          0.0.0.0:*                           1234/dnsmasq\nudp        0      0 127.0.0.1:7874          0.0.0.0:*                           2345/clash\n' > "$W/netstat"

# ---- 1. 正常 ----
udp 53; ns 127.0.0.1 ok; rm -f "$W/ns.calls"
run a
ok '本机能解析：DNS 正常' '[ "$(st a DNS)" = ok ] && ! grep -q dns "$W/a/events.log" 2>/dev/null'
ok '只问 IPv4 地址（-type=a），本机一次就够' 'grep -q "www.baidu.com 127.0.0.1 a" "$W/ns.calls" && [ "$(grep -c . "$W/ns.calls")" = 2 ]'
ok '心跳里 DNS 正常、没有原因' 'grep -q "\"dns\":\"ok\"" "$W/beat.json" && grep -q "\"dnsw\":\"\"" "$W/beat.json"'
ok '心跳带上用什么打开的面板（pc，6.1）且后面的字段没错位' 'grep -q "\"pc\":\"[ab0-9.]*\",\"hot\":[0-9]*,\"px\":" "$W/beat.json"'

# ---- 2. 不回 IPv6 那一问的 DNS：以前会等过时间误报，现在只问 IPv4 ----
ns 127.0.0.1 aaaa
run b
ok '不回 IPv6 那一问：不误报' '[ "$(st b DNS)" = ok ]'

# ---- 3. DNS 程序只听局域网地址：本机不通、局域网地址通 → 正常 ----
ns 127.0.0.1 timeout; ns 192.168.1.1 ok; rm -f "$W/ns.calls"
run c
ok '只听局域网地址：问局域网地址通了，不报' '[ "$(st c DNS)" = ok ] && grep -q "www.baidu.com 192.168.1.1 a" "$W/ns.calls"'
ok '本机超时就不再换域名试（省时间）' '! grep -q "www.qq.com 127.0.0.1" "$W/ns.calls"'

# ---- 4. 真不通：dnsmasq 超时 ----
ns 192.168.1.1 timeout
run d
ok '本机、局域网地址都超时：两轮后报 DNS 不通' '[ "$(st d DNS)" = down ]'
ok '记录写清楚：「DNS 解析失败：外网是通的，dnsmasq 没回应」' 'evl d | grep -q "DNS 解析失败：外网是通的，dnsmasq 没回应"'
ok '原因：本机超时、局域网地址超时、53 端口是 dnsmasq（不含 IP）' 'evl d | grep -q "本机超时 局域网地址超时 · 53 端口 dnsmasq" && ! evl d | grep -q "192.168.1.1"'
ok '记录带上 dnsmasq 的日志' 'evl d | grep -q "failed to send packet"'
beat d
ok '心跳带上原因（dnsw）' 'grep -q "\"dns\":\"down\"" "$W/beat.json" && grep -q "\"dnsw\":\"本机超时 局域网地址超时 · 53 端口 dnsmasq\"" "$W/beat.json"'
ok '状态文件能被面板读（没有分号、引号）' '[ "$(st d DNSW)" = "本机超时 局域网地址超时 · 53 端口 dnsmasq" ]'

# ---- 5. dnsmasq 转给 OpenClash（7874），OpenClash 停了 ----
echo '127.0.0.1#7874' > "$W/uci/dhcp.@dnsmasq[0].server"
udp 53; ns 127.0.0.1 servfail; ns 192.168.1.1 servfail
run e
ok 'dnsmasq 转给的 7874 端口没有程序：记录直接说出来' 'evl e | grep -q "dnsmasq 转给的 7874 端口没有程序在听" && evl e | grep -q "本机回了出错"'
udp 53 7874
run e2
ok '7874 有程序（clash）但回了出错：写「dnsmasq 回了出错」和转给了谁' 'evl e2 | grep -q "dnsmasq 回了出错" && evl e2 | grep -q "转给 7874 端口（clash）"'
ok 'SERVFAIL 时两个域名都试了' 'grep -q "www.qq.com 127.0.0.1" "$W/ns.calls"'
rm -f "$W/uci/dhcp.@dnsmasq[0].server"

# ---- 6. 53 端口没有程序 ----
udp; ns 127.0.0.1 timeout; ns 192.168.1.1 timeout; : > "$W/netstat"
run f
ok '53 端口没程序、DHCP 照常发路由器地址：报「家里设备问不到 DNS」' '[ "$(st f DNS)" = down ] && evl f | grep -q "53 端口没有程序在听，家里设备问不到 DNS"'
echo '6,192.168.1.2' > "$W/uci/dhcp.lan.dhcp_option"; printf 'nameserver 127.0.0.1\nnameserver 223.5.5.5\n' > "$W/resolv"; ns 223.5.5.5 ok
run g
ok 'DHCP 把 DNS 交给了别的设备（旁路由）、路由器上游能解析：不报' '[ "$(st g DNS)" = ok ]'
ns 223.5.5.5 timeout
run h
ok '交给别的设备、上游也不通：报「上游 DNS 没回应」' '[ "$(st h DNS)" = down ] && evl h | grep -q "上游 DNS 没回应"'
rm -f "$W/uci/dhcp.lan.dhcp_option"; echo 1 > "$W/uci/dhcp.lan.ignore"; ns 223.5.5.5 ok
run i
ok '这台不发地址（DHCP 关了）、上游能解析：不报' '[ "$(st i DNS)" = ok ]'
rm -f "$W/uci/dhcp.lan.ignore"; echo 'nameserver 127.0.0.1' > "$W/resolv"

# ---- 7. 老的精简版 nslookup（不认 -type）：照样能查 ----
udp 53; ns 127.0.0.1 ok; touch "$W/small"; rm -f "$W/ns.calls"
printf 'udp        0      0 127.0.0.1:53            0.0.0.0:*                           1234/dnsmasq\n' > "$W/netstat"
run j
ok '不认 -type 的 nslookup：换成不带的问，正常' '[ "$(st j DNS)" = ok ] && grep -q "www.baidu.com 127.0.0.1 any" "$W/ns.calls"'
rm -f "$W/small"

# ---- 8. netstat 看不到程序名（精简固件）：写「DNS 程序」 ----
printf 'udp        0      0 127.0.0.1:53            0.0.0.0:*\n' > "$W/netstat"; ns 127.0.0.1 timeout; ns 192.168.1.1 timeout
run k
ok '看不到程序名：写「DNS 程序没回应」' 'evl k | grep -q "外网是通的，DNS 程序没回应"'
evl k > "$W/last"

# ---- 9. 恢复 ----
ns 127.0.0.1 ok
run k; beat k
ok '好了：记「DNS 恢复正常」，原因清空，心跳不再带' '[ "$(st k DNS)" = ok ] && evl k | grep -q "DNS 恢复正常" && [ -z "$(st k DNSW)" ] && grep -q "\"dnsw\":\"\"" "$W/beat.json"'

# ---- 9b. 关了 IPv6 的固件（没有 /proc/net/udp6）：照样认出 53 端口有程序 ----
printf 'udp        0      0 127.0.0.1:53            0.0.0.0:*                           1234/dnsmasq\n' > "$W/netstat"
udp 53; rm -f "$W/udp6"; ns 127.0.0.1 timeout; ns 192.168.1.1 timeout
run m
ok '没有 udp6 文件：不误报「53 端口没有程序」，写「dnsmasq 没回应」' 'evl m | grep -q "外网是通的，dnsmasq 没回应"'
# ---- 9c. 本机连不上（只听局域网地址的程序）、局域网也不通 ----
ns 127.0.0.1 crefused
run n
ok '本机无法连接 原因写「本机连不上」' 'evl n | grep -q "本机连不上 局域网地址超时"'

# ---- 10. 没联网时不查 DNS（外网都不通时报的是外网） ----
rm -f "$W/ns.calls"; ns 127.0.0.1 timeout
mkdir -p "$W/l"; printf 'URL=http://127.0.0.1:%s\nRKEY=rk\n' "$PORT" > "$W/l/cloud.conf"
PATH="$W/bin:$PATH" WD_DIR="$W/l" WD_STATE="$W/l/state" DRYRUN=1 WD_NSTO=1 WD_UDP="$W/udp $W/udp6" WD_ANNURL="file://$W/none" WD_HOT=/bin/true \
	FAKE_WAN=1 FAKE_GW=1 FAKE_NET=0 FAKE_TPID=123 FAKE_READY=4 FAKE_CLASH=1 FAKE_PANEL=1 FAKE_OOM=0 FAKE_KERR=0 sh "$WD" once >/dev/null 2>&1; rmdir /tmp/cmcp_wd.lock 2>/dev/null
ok '外网不通：不去查 DNS' '[ ! -f "$W/ns.calls" ]'

echo; echo "通过 $pass/$((pass+fail))"
[ $fail = 0 ]
