import gzip, json, os, numpy as np
D = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'data')
PAD, UNK, MASK, H, K, W, M, KDEV, KSITE, SUB, A0 = range(11); BASE = 24  # A0 起是问用户的回答
meta = json.load(open(D + '/meta.json', encoding='utf8'))
class Voc:
    def __init__(s, chars): s.ch = chars; s.i = {c: i + BASE for i, c in enumerate(chars)}; s.n = len(chars) + BASE
    def enc(s, t): return [s.i.get(c, UNK) for c in t]
def pack(rows):
    n = np.array([len(r) for r in rows], np.int64); o = np.zeros(len(rows) + 1, np.int64); np.cumsum(n, out=o[1:]); return np.fromiter((x for r in rows for x in r), np.uint16, o[-1]), o
def pad(flat, off, idx, first, T):  # 取出几句，前面放一个任务记号，补齐
    n = np.minimum(off[idx + 1] - off[idx], T - 1); w = int(n.max()) + 1; out = np.zeros((len(idx), w), np.int64); out[:, 0] = first; r = np.arange(w - 1); m = r[None] < n[:, None]; out[:, 1:][m] = flat[(off[idx][:, None] + r[None])[m]]; return out
class Noise:  # 打错字：同音字、漏字
    def __init__(s, v):
        s.t = np.zeros((v.n, 8), np.int64); s.k = np.zeros(v.n, np.int64)
        for c, g in meta['homo'].items():
            l = [v.i[x] for x in g if x in v.i and x != c][:8]
            if c in v.i and l: s.t[v.i[c], :len(l)] = l; s.k[v.i[c]] = len(l)
    def __call__(s, x, rng, p=.25, sub=.05, drop=.03):
        x = x.copy(); row = rng.random((len(x), 1)) < p; tx = x < len(s.k); c = np.where(tx, x, 0); k = s.k[c]; q = row & (k > 0) & (rng.random(x.shape) < sub); x[q] = s.t[c[q], (rng.random(int(q.sum())) * k[q]).astype(np.int64)]
        d = row & (rng.random(x.shape) < drop) & tx; d[:, 0] = False; d &= x >= BASE; x[d] = PAD; return x
def hear():
    rows = [l.rstrip('\n').split('\t') for l in gzip.open(D + '/hear.tsv.gz', 'rt', encoding='utf8')]; return rows
def kb(): return [l.rstrip('\n').split('\t') for l in gzip.open(D + '/kb.tsv.gz', 'rt', encoding='utf8')]
