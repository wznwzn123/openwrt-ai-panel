# 量机器：同样大小的空模型，一秒能练多少个字
import torch, time, os, sys, platform, net
c = dict(net.SIZE['m'], nv=3000, no=1847, ni=77, nm=6, nc=76, nk=25, na=6, nn=8, p=.1); print(platform.machine(), platform.processor(), os.cpu_count(), torch.__version__, [l.split(':')[1].strip() for l in os.popen('cat /proc/cpuinfo 2>/dev/null | grep -m1 "model name"; sysctl -n machdep.cpu.brand_string 2>/dev/null | sed "s/^/x:/"')][:1])
for nt in sorted({2, 3, 4, os.cpu_count()}):
    if nt > os.cpu_count(): continue
    torch.set_num_threads(nt)
    for bf in (False, True):
        m = net.Net(c); op = torch.optim.AdamW(m.parameters(), 1e-4); x = torch.randint(24, 3000, (192, 48)); po = torch.arange(48)[None].expand(192, -1); k = 0; t = None
        while True:
            with torch.autocast('cpu', torch.bfloat16, enabled=bf): h = m(x, po); l = m.hc(h[:, 0]).float().logsumexp(1).mean()
            op.zero_grad(); l.backward(); op.step()
            if t is None: t = time.time()
            else: k += 1
            if t and time.time() - t > 12: break
        print(nt, '线程', 'bf16' if bf else 'float', round(k * 192 * 48 / (time.time() - t)), '字/秒', flush=True)
