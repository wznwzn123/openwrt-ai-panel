# 小分类器：字和查到的情况一起进，出去的都是从固定的表里挑。没有生成文字的出口
import torch, torch.nn as nn, torch.nn.functional as F
def ln(x): return F.layer_norm(x, x.shape[-1:])  # 不带可调的数，放到浏览器里好算
class Layer(nn.Module):
    def __init__(s, d, h, f, p):
        super().__init__(); s.h = h; s.p = p
        s.q, s.k, s.v, s.o = [nn.Linear(d, d, bias=False) for _ in range(4)]; s.a, s.b = nn.Linear(d, f, bias=False), nn.Linear(f, d, bias=False)
    def forward(s, x, m):
        B, T, D = x.shape; y = ln(x); g = lambda l: l(y).view(B, T, s.h, D // s.h).transpose(1, 2)
        z = F.scaled_dot_product_attention(g(s.q), g(s.k), g(s.v), attn_mask=m).transpose(1, 2).reshape(B, T, D)
        x = x + F.dropout(s.o(z), s.p, s.training); return x + F.dropout(s.b(F.relu(s.a(ln(x)))), s.p, s.training)
class Net(nn.Module):
    # nv 字表 no 格子表 ni 意思 nm 语气 nc 原因 nk 检查 na 问用户 nn 用户说了不行的
    def __init__(s, c):
        super().__init__(); s.c = c; d = c['d']
        s.e = nn.Embedding(c['nv'] + c['no'], d); s.pos = nn.Embedding(64, d); nn.init.normal_(s.e.weight, 0, .02); nn.init.normal_(s.pos.weight, 0, .02)
        s.L = nn.ModuleList([Layer(d, c['h'], c['f'], c.get('p', .1)) for _ in range(c['l'])])
        for i in s.L:
            for w in (i.q, i.k, i.v, i.a): nn.init.normal_(w.weight, 0, .02 if c['d'] > 150 else .03)
            for w in (i.o, i.b): nn.init.normal_(w.weight, 0, .02 / (2 * c['l']) ** .5)
        s.lm = nn.Linear(d, d, bias=False); s.lb = nn.Parameter(torch.zeros(c['nv']))
        s.hi, s.hm, s.ht, s.hv = nn.Linear(d, c['ni']), nn.Linear(d, c['nm']), nn.Linear(d, c['ni'] + 1), nn.Linear(d, 96, bias=False)
        s.hc, s.hq, s.hn = nn.Linear(d, c['nc']), nn.Linear(d, c['nk'] + c['na']), nn.Linear(d, c['nn']); s.none = nn.Parameter(torch.tensor(.35)); s.sc = nn.Parameter(torch.tensor(2.7))
    def forward(s, ids, pos):  # ids 0 = 空格子；pos 63 = 查到的情况，不分先后
        x = s.e(ids) * 4 + s.pos(pos) * 4; m = (ids > 0)[:, None, None, :]; x = F.dropout(x, s.c.get('p', .1), s.training)
        for l in s.L: x = l(x, m)
        return ln(x)
    def vec(s, h, ids):
        m = (ids > 0).float()[..., None]; return F.normalize(s.hv((h * m).sum(1) / m.sum(1)), dim=-1)
SIZE = {'s': dict(d=128, l=4, f=512, h=4), 'm': dict(d=192, l=6, f=768, h=4)}
