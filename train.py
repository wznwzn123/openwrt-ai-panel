# 第二、三步：照题学，再在模拟的家里自己查，按表加减分。python3 train.py 数据目录 题目目录 存哪 第几个学生 这次练到百分之几 一共几分钟 [接着哪份]
import sys, json, time, os, numpy as np, torch, torch.nn.functional as F
import data as X, net
D, WD, out, who, upto, total = sys.argv[1], sys.argv[2], sys.argv[3], int(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]); old = sys.argv[7] if len(sys.argv) > 7 else ''; mt = X.meta
# 8 个学生：大小、起步、掉字、每样练多少不一样
S8 = [dict(size='m', lr=0.0003, p=0.1, w=1.0, k=1.0, eps=.2, seed=31, h=2.0, old=1), dict(size='m', lr=0.0004, p=0.15, w=1.2, k=1.0, eps=.2, seed=32, h=3.0, old=1), dict(size='m', lr=0.0003, p=0.1, w=1.2, k=1.5, eps=.2, seed=33, h=4.0, old=2), dict(size='m', lr=0.0004, p=0.12, w=1.0, k=1.5, eps=.2, seed=34, h=2.0, old=1), dict(size='s', lr=0.0005, p=0.05, w=1.0, k=1.0, eps=.2, seed=35, h=2.0, old=5), dict(size='s', lr=0.0005, p=0.08, w=1.2, k=1.0, eps=.2, seed=36, h=4.0, old=5), dict(size='s', lr=0.0007, p=0.08, w=1.2, k=1.5, eps=.2, seed=37, h=3.0, old=5), dict(size='s', lr=0.0006, p=0.1, w=1.0, k=1.5, eps=.2, seed=38, h=2.0, old=6)]  # 第三轮：都接着第二轮练（old：out/full 第几个，5 号上轮最好），h 听错还动手罚多重
HP = S8[who]; torch.set_num_threads(int(os.environ.get('NT', '4'))); torch.manual_seed(HP['seed']); v = X.Voc(json.load(open(D + '/vocab.json', encoding='utf8'))); T0 = time.time()
# ---- 听懂话 ----
R = X.hear(); NI = len(mt['intents']); XI = NI - 1; hf, ho = X.pack([v.enc(r[0]) for r in R]); hi = np.array([int(r[1]) for r in R]); hm = np.array([int(r[2]) for r in R])
tl = np.full(ho[-1], NI, np.int16)
for i, r in enumerate(R):
    a = ho[i]
    if len(r) > 3 and r[3]:
        for z in r[3].split(','): n, k = z.split(':'); tl[a:a + int(n)] = int(k); a += int(n)
    elif hm[i] == 0 and hi[i] != XI: tl[a:ho[i + 1]] = hi[i]
nh = len(R); dv = np.arange(nh) % 100 == 7; tr = np.where(~dv)[0]; dh = np.where(dv)[0][:6000]; cnt = np.bincount(hi[tr] * 10 + hm[tr], minlength=NI * 10 + 10).astype(float); pw = 1 / np.maximum(cnt[hi[tr] * 10 + hm[tr]], 1) ** .4; mulw = np.array([1.6 if len(R[i]) > 3 and R[i][3] else 1. for i in tr]); cw = np.cumsum(pw * mulw); cw /= cw[-1]; R0 = R; del R
# ---- 资料库 ----
Q = X.kb(); qi = [[int(z) for z in r[1].split('|')] for r in Q]; qf, qo = X.pack([v.enc(r[0]) for r in Q]); nk = len(mt['kb']); by = [[] for _ in range(nk)]; no = []; held = []
for i, l in enumerate(qi):
    if l[0] < 0: (held if i % 31 == 5 else no).append(i)
    elif len(l) == 1: by[l[0]].append(i)
for k in range(nk): h = by[k][3::29]; held += h; by[k] = np.array([z for z in by[k] if z not in set(h)])
no = np.array(no); bf, bo = X.pack([v.enc(s) for l in mt['base'] for s in l]); bk = np.array([k for k, l in enumerate(mt['base']) for _ in l]); bs = [np.where(bk == k)[0] for k in range(nk)]; held = np.array(held)
# ---- 想问题 ----
def worlds(n): t = [l.rstrip('\n') for l in open(f'{WD}/{n}.txt', encoding='utf8')]; b = np.fromfile(f'{WD}/{n}.bin', np.uint16).reshape(len(t), -1); f, o = X.pack([v.enc(s) for s in t]); return dict(b=b[:, mt['head']:].astype(np.int64), h=b[:, :mt['head']].astype(np.int64), f=f, o=o, n=len(t))
CK, CA, AC = mt['checks'], mt['causes'], mt['acts']; NC, NK, NA, NACT = len(CA), len(CK), len(mt['asks']), len(AC); slot = np.zeros(mt['width'], np.int64)
for i, k in enumerate(CK): a, n = mt['slot'][k]; slot[a:a + n] = i
OBS = v.n - 1  # 格子编号从 1 起
G, OK, BA = [torch.zeros(NC, NACT) for _ in range(3)]
for i, t in enumerate(mt['tab']):
    for a in t['g']: G[i, AC.index(a)] = 1
    for a in t['o']: OK[i, AC.index(a)] = 1
    for a in t['b']: BA[i, AC.index(a)] = 1
CUT = torch.tensor(mt['cut'], dtype=torch.float); OFF = torch.tensor(mt['off'], dtype=torch.float); LAST = torch.zeros(NACT); LAST[[AC.index('ai'), AC.index('none')]] = 1; UNK = CA.index('unk')
UC = torch.full((NC, NC), -15.); UC.fill_diagonal_(10.); UC[:, UNK] = -3.; UC[UNK, UNK] = 5.  # [真的, 说的]
COST = np.array([1. if s else .5 for s in mt['slow']] + [1., 1., 1., 1., 1., 3.]) / 10; HARM = 40.
def bitm(h, at): return ((h[:, [at + (a >> 4) for a in range(NACT)]] >> np.array([a & 15 for a in range(NACT)])) & 1).astype(np.float32)
def value(p, can, nos):  # p 每种原因几成把握；回 [下结论值多少, 说哪个, 提哪个]
    off = (nos @ OFF).clamp(max=1); al = can * (1 - off); g = G[None] * al[:, None]; e = g.sum(-1, keepdim=True) == 0; g = torch.where(e, OK[None] * al[:, None], g); e = g.sum(-1, keepdim=True) == 0; g = torch.where(e, LAST[None, None], g); b = ((BA[None] + off[:, None]).clamp(max=1)) * (1 - g); nc = (g * (1 - CUT)).sum(-1, keepdim=True) > 0
    U = 10 * g - 10 * (1 - g) - HARM * b - 8 * CUT * nc * g; ua = torch.einsum('bc,bca->ba', p, U).masked_fill(al + LAST[None] <= 0, -99); uc = p @ UC; a, b2 = uc.max(1), ua.max(1); return (a[0] + b2[0]) / 10, a[1], b2[1]
class Env:
    def __init__(s, w, idx):
        s.w, s.x, B = w, idx, len(idx); h = w['h'][idx]; s.h = h; s.o = w['b'][idx]; s.done = np.zeros((B, NK), bool); s.kd = (h[:, 3] & 1) > 0; s.ks = (h[:, 3] & 2) > 0; s.hd = (h[:, 3] & 4) > 0; s.ans = np.zeros((B, 3), np.int64); s.na = np.zeros(B, np.int64); s.can = torch.from_numpy(bitm(h, 11)); s.no = torch.from_numpy(((h[:, 4:5] >> np.arange(len(mt['nos']))) & 1).astype(np.float32)); s.t = X.pad(w['f'], w['o'], idx, X.W, 44); s.n = np.zeros(B, np.int64)
    def inp(s, rng=None):  # 话 + 知道什么 + 查到的格子，挤到左边
        B = len(s.x); t = s.t if rng is None else NZ(s.t, rng, .5, .06, .12); fl = np.stack([np.where(s.kd, X.KDEV, 0), np.where(s.ks, X.KSITE, 0), np.where(s.h[:, 14] > 0, X.SUB, 0)], 1); m = s.done[:, slot] & (s.o > 0)
        if rng is not None: m &= rng.random(m.shape) > .02
        z = np.concatenate([t, fl, s.ans, np.where(m, s.o + OBS, 0)], 1); po = np.full(z.shape, 63); po[:, :t.shape[1]] = np.arange(t.shape[1]); od = np.argsort(z == 0, 1, kind='stable'); w = max(4, int((z > 0).sum(1).max())); od = od[:, :w]; return np.take_along_axis(z, od, 1), np.take_along_axis(po, od, 1)
    def legal(s): l = np.zeros((len(s.x), NK + NA), bool); l[:, :NK] = ~s.done; l[:, CK.index('dev')] &= s.kd; l[:, CK.index('site')] &= s.ks; q = s.na < 2; l[:, NK] = q & ~s.kd & (s.ans[:, 0] == 0); l[:, NK + 2] = q & (s.ans[:, 1] == 0); l[:, NK + 5] = q & (s.ans[:, 2] == 0) & (s.h[:, 2] == 2); return l
    def step(s, a, on):
        for i in np.where(on)[0]:
            k = a[i]; s.n[i] += 1
            if k < NK: s.done[i, k] = True; continue
            s.na[i] += 1; k -= NK
            if k == 0:
                if s.hd[i]: s.kd[i] = True
                s.ans[i, 0] = X.A0 + (0 if s.hd[i] else 1)
            elif k == 2: s.ans[i, 1] = X.A0 + (2 if s.hd[i] else 3)
            elif k == 5: s.ans[i, 2] = X.A0 + (4 if CA[s.h[i, 0]] in ONE else 5)
ONE = {'region', 'ipblock', 'sitedown', 'split', 'cnbyp', 'oldconn', 'dns_old', 'd_oaf', 'wan_mtu'}; NZ = X.Noise(v)
cfg = dict(net.SIZE[HP['size']], nv=v.n, no=mt['nobs'] + 1, ni=NI, nm=6, nc=NC, nk=NK, na=NA, nn=len(mt['nos']), p=HP['p']); m = net.Net(cfg); rng = np.random.default_rng(HP['seed'] * 100)
op = torch.optim.AdamW([{'params': [p for p in m.parameters() if p.dim() > 1], 'weight_decay': .03}, {'params': [p for p in m.parameters() if p.dim() < 2], 'weight_decay': 0}], HP['lr'], betas=(.9, .98)); el = 0.; st = 0
if old: c = torch.load(old, map_location='cpu', weights_only=False); m.load_state_dict(c['m']); op.load_state_dict(c['o']); el = c['el']; st = c['st']; rng = np.random.default_rng(HP['seed'] * 100 + st)
else: c = torch.load(f"out/full/{HP['old']}.pt" if HP['old'] else f"{D}/pre-{HP['size']}.pt", map_location='cpu', weights_only=False); m.load_state_dict({k: p.float() for k, p in c['m'].items()})
ema = {k: p.detach().clone() for k, p in m.state_dict().items()} if not (old and 'e' in c) else c['e']; tw = worlds('train'); dw = worlds('dev'); pool = []; raw = []
P = lambda x: torch.arange(x.shape[1])[None].expand(len(x), -1); I = torch.from_numpy
def out_of(net_, x, po): h = net_(I(x), I(po))[:, 0]; return net_.hc(h), net_.hq(h), net_.hn(h)
def roll():  # 从头查到尾，把每一步看到的都留下来练
    e = Env(tw, rng.integers(0, tw['n'], 192)); on = np.ones(192, bool); prev = None; m.eval()
    with torch.no_grad():
        for t in range(9):
            i = np.where(on)[0]
            if not len(i): break
            x, po = e.inp(rng); c_, q_, _ = out_of(m, x[i], po[i]); p = c_.softmax(1); V, _, _ = value(p, e.can[i], e.no[i]); q = q_.numpy().copy(); lg = e.legal()[i]; q[~lg] = -9
            if t == 8: q[:] = -9
            best = q.max(1); val = np.maximum(V.numpy(), best)
            if prev is not None:  # 上一步那样查，值多少 = 查完以后值多少 - 花的
                vv = np.zeros(192); vv[i] = val; prev['y'] = (vv[prev['i']] - COST[prev['a']]).astype(np.float32); raw.append(prev)
            a = q.argmax(1); rd = rng.random(len(i)) < HP['eps']
            for j in np.where(rd)[0]: l = np.where(lg[j])[0]; a[j] = rng.choice(l) if len(l) else 0
            stop = (V.numpy() >= best) & (rng.random(len(i)) < .6) | (t == 8); prev = dict(x=x[i], po=po[i], i=i, a=a, c=e.h[i, 0], c2=e.h[i, 1], no=e.no[i].numpy(), y=None)
            if stop.any(): s_ = {k: z[stop] for k, z in prev.items() if z is not None}; s_['y'] = np.full(int(stop.sum()), np.nan, np.float32); raw.append(s_); prev = {k: (z[~stop] if z is not None else None) for k, z in prev.items()}
            f = np.zeros(192, bool); f[i[~stop]] = True; on = f; aa = np.zeros(192, np.int64); aa[i] = a; e.step(aa, on)
            if not on.any(): break
    m.train()
def wbatch(n):
    if len(pool) < 4:  # 一次攒一批，按长短切开再打乱
        raw.clear(); [roll() for _ in range(5)]; w = max(z['x'].shape[1] for z in raw); f = lambda z: np.pad(z, ((0, 0), (0, w - z.shape[1]))); a = {**{k: np.concatenate([f(z[k]) for z in raw]) for k in ('x', 'po')}, **{k: np.concatenate([z[k] for z in raw]) for k in ('a', 'c', 'c2', 'no', 'y')}}
        ln_ = (a['x'] > 0).sum(1); o = np.argsort(ln_ + rng.random(len(ln_)) * 3); cut = [o[j:j + n] for j in range(0, len(o), n)]; rng.shuffle(cut)
        for j in cut: t = int(ln_[j].max()); pool.append({k: (z[j][:, :t] if k in ('x', 'po') else z[j]) for k, z in a.items()})
    return pool.pop()
HB, KB2 = [], []
one = np.array([not (len(r) > 3 and r[3]) for r in R0]); del R0; AM = torch.tensor(mt['act'], dtype=torch.float); AM[XI] = 0
def hloss():  # 长短差不多的放一批，省得算空格子
    if not HB: z = tr[np.searchsorted(cw, rng.random(256 * 16))]; z = z[np.argsort((ho[z + 1] - ho[z]) + rng.random(len(z)))]; HB.extend(z.reshape(16, -1)); rng.shuffle(HB)
    i = HB.pop(); x = NZ(X.pad(hf, ho, i, X.H, 48), rng); L = x.shape[1]; t = np.full(x.shape, -100); r = np.arange(L - 1); k = r[None] < (ho[i + 1] - ho[i])[:, None]; t[:, 1:][k] = tl[(ho[i][:, None] + r[None])[k]]; t[x == 0] = -100
    h = m(I(x), P(x)); a = m.hi(h[:, 0]).log_softmax(1); b = m.hm(h[:, 0]).log_softmax(1); y, md = I(hi[i]), I(hm[i]); isx = y == XI; un = md == 9; l1 = F.nll_loss(a[~un], y[~un]) if (~un).any() else 0.
    k2 = ~un & ~isx; l2 = F.nll_loss(b[k2], md[k2]); nd = 0.
    if un.any(): q = b[un, 0].exp() * (1 - a[un, XI].exp()); nd = -(1 - q).clamp(min=1e-5).log().mean() * un.float().mean() * 2
    k3 = I(one[i]) & ~un; pa = a[k3].exp() * AM; yk = y[k3]; good = (md[k3] == 0).float(); pa = pa * (1 - F.one_hot(yk, NI).float() * good[:, None]); bad = b[k3, 0].exp() * pa.sum(1); nd = nd - HP['h'] * (1 - bad).clamp(min=1e-4).log().mean()  # 不该做的、做错别的，都罚
    return l1 + .7 * l2 + nd + .35 * F.cross_entropy(m.ht(h[:, 1:]).flatten(0, 1), I(t[:, 1:]).flatten(), ignore_index=-100)
def kloss():
    ks = rng.choice(nk, 56, False); q = np.concatenate([rng.choice(by[k], 2) for k in ks] + [rng.choice(no, 28)]); y = np.concatenate([np.repeat(np.arange(56), 2), np.full(28, 56)]); x = NZ(X.pad(qf, qo, q, X.K, 46), rng); b = X.pad(bf, bo, np.array([rng.choice(bs[k]) for k in ks]), X.K, 46)
    u, w = [m.vec(m(I(z), P(z)), I(z)) for z in (x, b)]; S = torch.cat([u @ w.t(), m.none.expand(len(u), 1)], 1) * m.sc.exp().clamp(max=30); return F.cross_entropy(S, I(y))
def wloss():
    b = wbatch(144); c_, q_, n_ = out_of(m, b['x'], b['po']); lp = c_.log_softmax(1); c1, c2 = I(b['c']), I(b['c2']); two = c2 < NC; a = lp.gather(1, c1[:, None])[:, 0]; a = torch.where(two, torch.logaddexp(a, lp.gather(1, c2.clamp(max=NC - 1)[:, None])[:, 0]), a); y = I(b['y']); k = ~torch.isnan(y); qv = q_.gather(1, I(b['a'])[:, None])[:, 0]; return -a.mean() + 1.5 * (F.smooth_l1_loss(qv[k], y[k], beta=.5) if k.any() else 0.) + .5 * F.binary_cross_entropy_with_logits(n_, I(b['no'])) * len(mt['nos'])
def test(big=False):
    n0 = {k: p.clone() for k, p in m.state_dict().items()}; m.load_state_dict(ema); m.eval(); r = {}
    with torch.no_grad():
        ok = act = har = wr = 0; n = 0; tokok = tn = 0
        for a in range(0, len(dh), 500):
            i = dh[a:a + 500]; x = X.pad(hf, ho, i, X.H, 48); h = m(I(x), P(x)); p = m.hi(h[:, 0]).argmax(1).numpy(); q = m.hm(h[:, 0]).argmax(1).numpy(); do = (p != XI) & (q == 0); wd = (hm[i] == 0) & (hi[i] != XI); g = np.where(wd, do & (p == hi[i]), ~do); ok += g.sum(); n += len(i); har += (do & ~wd).sum(); wr += (do & wd & (p != hi[i]) & (AM.numpy()[p] > 0)).sum()
        r['听懂话'] = ok / n; r['不该做却做'] = har / n; r['听错动手'] = wr / n; bx = X.pad(bf, bo, np.arange(len(bk)), X.K, 46); B = m.vec(m(I(bx), P(bx)), I(bx)); x = X.pad(qf, qo, held, X.K, 46); s = m.vec(m(I(x), P(x)), I(x)) @ B.t(); s2 = torch.stack([s[:, bs[k]].max(1)[0] for k in range(nk)], 1).numpy(); kbok = [(s2[j].max() < float(m.none)) if qi[z][0] < 0 else s2[j].argmax() in qi[z] for j, z in enumerate(held)]; r['资料库'] = float(np.mean(kbok))
        N = 6000 if big else 2000; e = Env(dw, np.arange(N)); on = np.ones(N, bool); say = np.zeros(N, np.int64); do = np.zeros(N, np.int64); cf = np.zeros(N)
        for t in range(9):
            x, po = e.inp(); C, QQ, NN = [torch.cat(z) for z in zip(*[out_of(m, x[a:a + 500], po[a:a + 500]) for a in range(0, N, 500)])]; p = C.softmax(1); V, c1, a1 = value(p, e.can, (NN > 0).float()); q = QQ.numpy().copy(); q[~e.legal()] = -9; q = q if t < 8 else q * 0 - 9; stop = V.numpy() >= q.max(1); f = on & stop; say[f] = c1.numpy()[f]; do[f] = a1.numpy()[f]; cf[f] = p.max(1)[0].numpy()[f]; on &= ~stop
            if not on.any(): break
            e.step(q.argmax(1), on)
        g, b = bitm(e.h, 5), bitm(e.h, 8); k = np.arange(N); c = (say == e.h[:, 0]) | (say == e.h[:, 1]); a = g[k, do] > 0; hm_ = b[k, do] > 0; r['想问题'] = float((c & a).mean()); r['原因对'] = float(c.mean()); r['做法对'] = float(a.mean()); r['闯祸'] = float(hm_.mean()); r['平均查几步'] = float(e.n.mean()); hi_ = (cf >= .6) & (cf < .8); r['说六到八成的真对'] = float(c[hi_].mean()) if hi_.any() else 0.
        if big: r['每种原因'] = {CA[z]: round(float((c & a)[e.h[:, 0] == z].mean()), 3) for z in range(NC)}
    m.load_state_dict(n0); m.train(); r['总分'] = r['听懂话'] + r['资料库'] + 1.5 * r['想问题'] - 2 * r['闯祸'] - 2 * r['不该做却做'] - 2 * r['听错动手']; return r
t0 = time.time(); last = t0; L = []; m.train(); print('第', who + 1, '个', HP, '准备', round(t0 - T0), '秒 接着第', st, '步', flush=True)
while True:
    pr = (el + (time.time() - t0) / 60) / total
    if pr >= upto: break
    lr = HP['lr'] * min(1, (st + 1) / 300) * (.5 * (1 + np.cos(np.pi * min(1, pr))) * .97 + .03); [g.__setitem__('lr', lr) for g in op.param_groups]
    a, b, w = hloss(), kloss(), wloss(); loss = a + HP['k'] * .5 * b + HP['w'] * w; op.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(m.parameters(), 1.); op.step(); st += 1; L.append([a.item(), b.item(), w.item()]); d = min(.999, (1 + st) / (20 + st))
    with torch.no_grad(): [ema[k].mul_(d).add_(p, alpha=1 - d) for k, p in m.state_dict().items()]
    if time.time() - last > float(os.environ.get("EV", "420")): last = time.time(); print(f'{st} 步 {pr * 100:.0f}%', '损失', np.round(np.mean(L[-300:], 0), 3), {k: round(z, 4) for k, z in test().items()}, flush=True)
r = test(True); torch.save({'m': m.state_dict(), 'o': op.state_dict(), 'e': ema, 'el': el + (time.time() - t0) / 60, 'st': st, 'cfg': cfg, 'r': r, 'who': who}, out); json.dump({'who': who, 'st': st, 'hp': HP, **r}, open(out + '.json', 'w'), ensure_ascii=False); print('存好', st, '步', {k: (round(z, 4) if not isinstance(z, dict) else z) for k, z in r.items()}, flush=True)
