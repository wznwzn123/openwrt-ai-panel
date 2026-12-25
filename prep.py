# 下中文维基百科（CC BY-SA 4.0，zh.wikipedia.org），去掉标记，换成简体小写，编上号。python3 prep.py 输出目录 [最多几百万字] [--fake]
import sys, os, re, subprocess, json, collections, numpy as np, unicodedata, time, urllib.request
import data as X
out = sys.argv[1]; cap = int(float(sys.argv[2]) * 1e6) if len(sys.argv) > 2 else 300_000_000; fake = '--fake' in sys.argv; os.makedirs(out, exist_ok=True); t0 = time.time()
own = [r[0] for r in X.hear()]; say = json.load(open(X.D + '/say.json', encoding='utf8')); own2 = [r[0] for r in X.kb()] + [s for g in ('say', 'dev', 'no', 'nodev') for l in say[g].values() for s in l] + say['pre'] + say['suf'] + [s for l in X.meta['base'] for s in l]
paras = []; total = 0; HOT = re.compile('路由|网络|手机|电脑|无线|宽带|软件|网站|设备|视频|游戏|服务器|密码|电视|下载|互联网|浏览器|信号|家庭|孩子|天气|灯')
if fake:
    for i in range(0, 60000, 6): paras.append(' '.join(own[i:i + 6]))
else:
    import opencc; cc = opencc.OpenCC('t2s'); U = 'https://dumps.wikimedia.org/zhwiki/latest/'; hd = {'User-Agent': 'openwrt-ai-panel training (github.com/wznwzn123/openwrt-ai-panel)'}
    ix = urllib.request.urlopen(urllib.request.Request(U, headers=hd), timeout=60).read().decode(); fs = sorted(set(re.findall(r'zhwiki-latest-pages-articles\d+\.xml-p\d+p\d+\.bz2(?=")', ix)), key=lambda f: int(re.search(r'-p(\d+)p', f)[1])); print('维基百科分成', len(fs), '份', flush=True)
    TAG = re.compile(r'<ref[^>]*/>|<ref.*?</ref>|<!--.*?-->|<math.*?</math>|<gallery.*?</gallery>|<[^>]+>', re.S)
    def clean(t):
        t = t.replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"').replace('&amp;', '&'); t = TAG.sub('', t)
        for _ in range(4):
            n = re.sub(r'\{\{[^{}]*\}\}|\{\|(?:(?!\{\|).)*?\|\}', '', t, flags=re.S)
            if n == t: break
            t = n
        t = re.sub(r'\[\[(?:File|Image|文件|檔案|图像|Category|分类|分類):[^\[\]]*(?:\[\[[^\]]*\]\][^\[\]]*)*\]\]', '', t, flags=re.I); t = re.sub(r'\[\[(?:[^|\]]*\|)?([^\]]*)\]\]', r'\1', t); t = re.sub(r"\[https?://\S+ ?([^\]]*)\]", r'\1', t); t = re.sub(r'-\{(?:[^{}|]*\|)?(?:zh-(?:hans|cn):)?([^;{}]*)[^{}]*\}-', r'\1', t); return t.replace("'''", '').replace("''", '')
    for f in fs:
        if total >= cap: break
        subprocess.run(['curl', '-sSfL', '--retry', '5', '-A', hd['User-Agent'], '-o', '/tmp/p.bz2', U + f], check=True); p = subprocess.Popen(['lbzip2', '-dc', '/tmp/p.bz2'], stdout=subprocess.PIPE); buf = []; on = False; k = 0
        for l in p.stdout:
            l = l.decode('utf8', 'ignore')
            if '<text' in l: on = True; buf = [l.split('>', 1)[1] if '>' in l else '']
            elif on: buf.append(l)
            if on and '</text>' in l:
                on = False; t = ''.join(buf).replace('</text>', '')
                if t[:9].upper().startswith('#REDIRECT') or t.startswith('#重定向') or len(t) < 300: continue
                for a in clean(t).split('\n'):
                    a = a.strip()
                    if a[:1] in '=*#:;|!{' or len(re.findall('[\u4e00-\u9fff]', a)) < 24: continue
                    paras.append(a[:900]); total += min(len(a), 900); k += 1
                if total >= cap: break
        p.stdout.close(); p.wait(); print(f, '留下段落', k, '共', total // 1000000, '百万字', round(time.time() - t0), '秒', flush=True)
    for i in range(0, len(paras), 2000): paras[i:i + 2000] = cc.convert('\n'.join(paras[i:i + 2000])).split('\n')
    paras = [re.sub(r'\s+', ' ', unicodedata.normalize('NFKC', a).lower()) for a in paras]; hot = [a for a in paras if len(HOT.findall(a)) >= 3]; print('跟网络和家里有关的段落', len(hot)); paras += hot + hot
c = collections.Counter(); [c.update(s) for s in own]; c2 = collections.Counter(); [c2.update(s) for s in own2]; w = collections.Counter(); [w.update(a) for a in paras[::5]]
need = {x for x, n in c.items() if n >= 3} | set(c2); ch = sorted(need, key=lambda x: -(c[x] + c2[x])); NV = 3000 - X.BASE
if len(ch) > NV: ch = ch[:NV]
for x, _ in w.most_common(9000):
    if len(ch) >= NV: break
    if x not in need: ch.append(x)
v = X.Voc(ch); json.dump(ch, open(out + '/vocab.json', 'w', encoding='utf8'), ensure_ascii=False)
rng = np.random.default_rng(1); o = rng.permutation(len(paras)); m = 0; L = []; N = []
with open(out + '/wiki.bin', 'wb') as f:
    for i in o: e = v.enc(paras[i]); f.write(np.array(e, np.uint16).tobytes()); N.append(len(e))
np.save(out + '/wiki.off.npy', np.concatenate([[0], np.cumsum(N)])); print('字表', v.n, '自己教材里的字', len(need), '段落', len(N), '字', sum(N) // 1000000, '百万，用了', round(time.time() - t0), '秒')
