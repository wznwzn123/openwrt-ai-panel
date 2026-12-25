# 第一步 认字：盖住几个字让它猜；同一段里的两截要认得出是一家的。python3 pre.py 数据目录 存哪 大小 这次几分钟 一共几分钟 [接着哪份]
import sys, json, time, numpy as np, torch, torch.nn.functional as F
import data as X, net
D, out, size, mins, total = sys.argv[1], sys.argv[2], sys.argv[3], float(sys.argv[4]), float(sys.argv[5]); old = sys.argv[6] if len(sys.argv) > 6 else ''
torch.set_num_threads(int(__import__('os').environ.get('NT', '4'))); v = X.Voc(json.load(open(D + '/vocab.json', encoding='utf8'))); wk = np.memmap(D + '/wiki.bin', np.uint16, 'r'); wo = np.load(D + '/wiki.off.npy'); wn = len(wo) - 1
of, oo = X.pack([v.enc(r[0]) for r in X.hear()[::3]] + [v.enc(r[0]) for r in X.kb()] * 4)
mt = X.meta; cfg = dict(net.SIZE[size], nv=v.n, no=mt['nobs'] + 1, ni=len(mt['intents']), nm=6, nc=len(mt['causes']), nk=len(mt['checks']), na=len(mt['asks']), nn=len(mt['nos']), p=.05)
torch.manual_seed(1); m = net.Net(cfg); op = torch.optim.AdamW([{'params': [p for p in m.parameters() if p.dim() > 1], 'weight_decay': .02}, {'params': [p for p in m.parameters() if p.dim() < 2], 'weight_decay': 0}], 1e-3, betas=(.9, .98)); el = 0.; st = 0
if old: c = torch.load(old, map_location='cpu', weights_only=False); m.load_state_dict(c['m']); op.load_state_dict(c['o']); el = c['el']; st = c['st']
rng = np.random.default_rng(1000 + st); LR = 1.6e-3 if size == 's' else 1.1e-3; print('多少个数', sum(p.numel() for p in m.parameters()), '从第', st, '步', flush=True)
def cut(n, T, first):  # 百科里随机一截
    p = rng.integers(0, wn, n); s, e = wo[p], wo[p + 1]; a = s + (rng.random(n) * np.maximum(1, e - s - T + 1)).astype(np.int64); l = np.minimum(e - a, T - 1); x = np.zeros((n, T), np.int64); x[:, 0] = first; r = np.arange(T - 1); k = r[None] < l[:, None]; x[:, 1:][k] = wk[(a[:, None] + r[None])[k]]; return x, p
def hide(x):
    ok = x >= X.BASE; s = (rng.random(x.shape) < .085) & ok; s[:, 1:] |= s[:, :-1] & (rng.random((len(x), x.shape[1] - 1)) < .55) & ok[:, 1:]; s[:, 1:] |= s[:, :-1] & (rng.random((len(x), x.shape[1] - 1)) < .15) & ok[:, 1:]; y = x.copy(); r = rng.random(x.shape); y[s & (r < .85)] = X.MASK; q = s & (r > .93); y[q] = rng.integers(X.BASE, v.n, int(q.sum())); return y, s
t0 = time.time(); ls = []; lc = []; ac = []; last = 0; m.train()
while (time.time() - t0) / 60 < mins:
    pr = (el + (time.time() - t0) / 60) / total
    if pr >= 1: break
    lr = LR * min(1, (st + 1) / 400) * (.5 * (1 + np.cos(np.pi * min(1, pr))) * .96 + .04); [g.__setitem__('lr', lr) for g in op.param_groups]
    if st % 5 == 4: x = X.pad(of, oo, rng.integers(0, len(oo) - 1, 160), rng.choice([X.H, X.K, X.W]), 40)
    else: x, _ = cut(64, 64, X.M)
    y, s = hide(x); po = torch.arange(x.shape[1])[None].expand(len(x), -1); h = m(torch.from_numpy(y), po); s = torch.from_numpy(s); z = m.lm(h[s]) @ m.e.weight[:v.n].t() + m.lb; loss = F.cross_entropy(z, torch.from_numpy(x)[s]); ls.append(loss.item())
    if st % 3 == 2:  # 同一段里的两截
        a, p = cut(64, 28, X.K); ok = wo[p + 1] - wo[p] > 70; a = a[ok]; p = p[ok]; q = p.copy(); s0, e0 = wo[q], wo[q + 1]; b0 = s0 + (rng.random(len(q)) * (e0 - s0 - 30)).astype(np.int64); L = rng.integers(8, 28); b = np.zeros((len(q), L), np.int64); b[:, 0] = X.K; b[:, 1:] = wk[b0[:, None] + np.arange(L - 1)[None]]; a = a[:, :rng.integers(8, 28)]
        V = []; [V.append(m.vec(m(torch.from_numpy(u), torch.arange(u.shape[1])[None].expand(len(u), -1)), torch.from_numpy(u))) for u in (a, b)]; S = V[0] @ V[1].t() * m.sc.exp().clamp(max=30); t = torch.arange(len(a)); l2 = (F.cross_entropy(S, t) + F.cross_entropy(S.t(), t)) / 2; loss = loss + .3 * l2; lc.append(l2.item()); ac.append((S.argmax(1) == t).float().mean().item())
    op.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(m.parameters(), 1.); op.step(); st += 1
    if time.time() - last > 240: last = time.time(); print(f'{st} 步 {pr * 100:.1f}% 猜字的损失 {np.mean(ls[-400:]):.3f} 认同一段 {np.mean(ac[-100:] or [0]):.3f} 每秒 {st and len(ls) / (time.time() - t0):.2f} 步', flush=True)
torch.save({'m': m.state_dict(), 'o': op.state_dict(), 'el': el + (time.time() - t0) / 60, 'st': st, 'cfg': cfg}, out); print('存好', st, '步', round(np.mean(ls[-400:]), 3), flush=True)
