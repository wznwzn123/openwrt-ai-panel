# 12/05：fw3 访客限速的方向（test_ratelimit.mjs 在 unshare -rn 里调用，不单独跑）
# 访客网段当成 127.0.0.0/24：127.0.0.1 当路由器（OpenClash），127.0.0.132 当访客；包走 lo，OUTPUT、INPUT 都经过 CMCP_RL
# 用法：python3 rl_guestdir.py down|up  → 打印对方收到几个包（共发 200 个、每个 500 字节）
import socket, fcntl, struct, sys, time, threading

def lo_up():
	s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
	r = fcntl.ioctl(s, 0x8913, struct.pack('16sH14s', b'lo', 0, b'\0' * 14))
	fl = struct.unpack('16sH14s', r)[1]
	fcntl.ioctl(s, 0x8914, struct.pack('16sH14s', b'lo', fl | 1, b'\0' * 14))

# 边发边收（不然 200 个包堆在收的那头，缓冲区满了自己丢，跟限速无关）
def count(sock, n, out):
	sock.settimeout(0.5)
	try:
		while out[0] < n:
			sock.recv(2048)
			out[0] += 1
	except socket.timeout:
		pass

N = 200
def send(sock, addr):
	for i in range(N):
		try: sock.sendto(b'x' * 500, addr)
		except PermissionError: pass  # 本机发出的包在 OUTPUT 被丢，sendto 报 EPERM
		if i % 20 == 19: time.sleep(0.002)
if __name__ == '__main__':
	if sys.argv[1] == 'lo':
		lo_up(); sys.exit(0)
	gw = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); gw.bind(('127.0.0.1', 9999))
	gu = socket.socket(socket.AF_INET, socket.SOCK_DGRAM); gu.bind(('127.0.0.132', 0))
	gu.sendto(b'hi', ('127.0.0.1', 9999))  # 访客先发起（连接的原方向 = 访客 → 路由器）
	_, peer = gw.recvfrom(16)
	time.sleep(1.2)  # 等额度回满
	got = [0]
	down = sys.argv[1] == 'down'  # 路由器发给访客 = 下载；访客发给路由器 = 上传
	t = threading.Thread(target=count, args=(gu if down else gw, N, got)); t.start()
	send(gw, peer) if down else send(gu, ('127.0.0.1', 9999))
	t.join()
	print(got[0])
