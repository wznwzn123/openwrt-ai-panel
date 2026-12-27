# 换图标：python3 icon.py <人物图 1024 以上的 png> <月亮 icon.svg>。生成 app.ico（桌面、任务栏、安装包；16、20 用月亮）、moon.ico（窗口左上角、托盘，用户 12/28 定）、setup/logo.bmp（安装窗口）
# 12/28 用的：私有仓库 main 的 design/icon-1228/原图-1.png、src/www/panel/icon.svg。要 pillow、cairosvg
import sys, io, os, struct, cairosvg
from PIL import Image, ImageDraw
here = os.path.dirname(os.path.abspath(__file__)); big = Image.open(sys.argv[1]).convert('RGB'); svg = open(sys.argv[2], 'rb').read()
def fig(n):
    j = big.resize((n, n), Image.LANCZOS).convert('RGBA'); m = Image.new('L', (n * 8, n * 8), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, n * 8 - 1, n * 8 - 1), n * 8 * .225, fill=255); j.putalpha(m.resize((n, n), Image.LANCZOS)); return j
moon = lambda n: Image.open(io.BytesIO(cairosvg.svg2png(svg, output_width=n * 4, output_height=n * 4))).convert('RGBA').resize((n, n), Image.LANCZOS)
def bmp(i):  # 老格式的图标帧：小的几帧用它，Windows 哪里都认
    n = i.width; px = i.load(); b = struct.pack('<IiiHHIIiiII', 40, n, n * 2, 1, 32, 0, 0, 0, 0, 0, 0)
    for y in range(n - 1, -1, -1):
        for x in range(n): r, g, bb, a = px[x, y]; b += bytes((bb, g, r, a))
    return b + b'\0' * (((n + 31) // 32) * 4 * n)
def png(i): o = io.BytesIO(); i.save(o, 'PNG'); return o.getvalue()
def ico(path, frames):
    d = [(i.width, png(i) if i.width > 64 else bmp(i)) for i in frames]; at = 6 + 16 * len(d); head = struct.pack('<HHH', 0, 1, len(d)); body = b''
    for n, b in d: head += struct.pack('<BBBBHHII', n % 256, n % 256, 0, 0, 1, 32, len(b), at + len(body)); body += b
    open(path, 'wb').write(head + body)
ico(os.path.join(here, 'app.ico'), [moon(16), moon(20)] + [fig(n) for n in (24, 32, 40, 48, 64, 128, 256)])
ico(os.path.join(here, 'moon.ico'), [moon(n) for n in (16, 18, 20, 24, 27, 32, 36, 48)])
l = Image.new('RGB', (208, 208), 'white'); f = fig(208); l.paste(f, (0, 0), f); l.save(os.path.join(here, 'setup/logo.bmp'))
