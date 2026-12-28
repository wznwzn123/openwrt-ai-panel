#!/usr/bin/env python3
# 把电脑版教程的真截图（desktop/test/win/t11.mjs 在 Windows 上拍的）裁好、圈出要点的地方、存成 cloud/site/img/w-*.webp，再把宽高写进 cloud/site/pc.html
# 用法：python3 tools/pc-shots.py <截图目录，里面有 marks.json>
import json, re, sys, os
from PIL import Image, ImageDraw
D = sys.argv[1]; ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); OUT = os.path.join(ROOT, 'cloud/site/img'); PG = os.path.join(ROOT, 'cloud/site/pc.html')
M = json.load(open(os.path.join(D, 'marks.json'), encoding='utf8'))
# 每一步用哪张、怎么裁（左 上 右 下，截图里的像素）、放到页面上的倍数（截图是 150% 缩放拍的，hero 是 125%）
PICK = json.load(open(os.path.join(D, 'pick.json'), encoding='utf8')) if os.path.exists(os.path.join(D, 'pick.json')) else {}
html = open(PG, encoding='utf8').read(); total = 0
def ring(im, r, S=4):
	x, y, w, h = r['x'], r['y'], r['w'], r['h']; p = 7; b = (x - p, y - p, x + w + p, y + h + p); ov = Image.new('RGBA', (int((b[2] - b[0] + 16) * S), int((b[3] - b[1] + 16) * S))); d = ImageDraw.Draw(ov); R = min((h + 2 * p) / 2, 16) * S
	d.rounded_rectangle((8 * S, 8 * S, ov.width - 8 * S, ov.height - 8 * S), R, outline=(249, 71, 155, 255), width=int(4 * S)); ov = ov.resize((ov.width // S, ov.height // S), Image.LANCZOS); im.alpha_composite(ov, (max(0, int(b[0] - 8)), max(0, int(b[1] - 8))))
for n in ['w-hero', 'w-01', 'w-02b', 'w-02d'] + ['w-%02d' % i for i in range(2, 16)]:
	k = PICK.get(n, {}); src = k.get('from', n); im = Image.open(os.path.join(D, src + '.png')).convert('RGBA'); m = M.get(src, {}); rs = m.get('rings', []) if k.get('ring', True) else []
	for r in rs: ring(im, r)
	if 'crop' in k: im = im.crop(k['crop'])
	im = im.convert('RGB'); z = 1.25 if n == 'w-hero' else 1.5; f = os.path.join(OUT, n + '.webp'); im.save(f, 'WEBP', quality=84, method=6); total += os.path.getsize(f)
	html, c = re.subn(r'(/\*IMG:' + n + r'\*/" width=")\d+(" height=")\d+', lambda q: q.group(1) + str(round(im.width / z)) + q.group(2) + str(round(im.height / z)), html); assert c == 1, n
	print(n, src, im.size, round(os.path.getsize(f) / 1024), 'KB')
open(PG, 'w', encoding='utf8').write(html); print('一共', round(total / 1024), 'KB')
