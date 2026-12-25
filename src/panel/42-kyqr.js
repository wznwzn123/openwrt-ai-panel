/* ---------- かぐや 自己认二维码（用户 12/24 00:05 弹窗「要」；02:56 弹窗：家人也能用，只认 Wi-Fi 和网址，订阅只有主账号）----------
   在这台手机上认，图片不传出去、不经过 AI。先用浏览器自带的，没有就用 qrd.js（约 11 KB，用到时才下）。
   码里的字是别人写的：只显示，不当成话来听，不自动打开、不自动加，也不带给 AI（data-sec，见 kyFor） */
const QRD = { p: null, bd: undefined };
function qrdLoad() {
	return QRD.p || (QRD.p = new Promise((ok, no) => { if (window.jsQR) return ok(); const s = document.createElement('script'); s.src = 'qrd.js'; s.onload = ok; s.onerror = () => { QRD.p = null; no(new Error('识别程序下载失败 请检查网络后重试')); }; document.head.appendChild(s); }));
}
// 浏览器自带的识别：有的手机有这个接口但用不了（没有谷歌服务），试一次不行就不再试
async function qrNative(src) {
	if (QRD.bd === undefined) { QRD.bd = null; try { if (window.BarcodeDetector && (await BarcodeDetector.getSupportedFormats()).includes('qr_code')) QRD.bd = new BarcodeDetector({ formats: ['qr_code'] }); } catch (e) {} }
	if (!QRD.bd) return null;
	try { return (await QRD.bd.detect(src)).map((x) => x.rawValue).filter(Boolean); } catch (e) { QRD.bd = null; return null; }
}
// 一张图 → 里面的码（最多 3 个）。hard：专门来扫码的，多试几种大小；随手发的照片只试两种，不耽误
async function qrScan(f, hard) {
	const { img, done } = await imgOpen(f, '无法打开这张图 请使用截图');
	try {
		const W = img.naturalWidth, H = img.naturalHeight, big = Math.max(W, H); if (!big) return [];
		const n = await qrNative(img); if (n && n.length) return [...new Set(n)].slice(0, 3); if (n && !hard) return [];
		await qrdLoad();
		const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }), seen = new Set();
		const go = (sx, sy, sw, sh, to) => {
			const k = Math.min(3, to / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k)), id = [sx, sy, w, h].join(); if (seen.has(id)) return null; seen.add(id);
			c.width = w; c.height = h; g.imageSmoothingEnabled = k < 1; g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
			const r = jsQR(g.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' }); return r && r.data ? r.data : null;
		};
		const S = hard ? [900, 1400, 600, 2000, 350] : [900, 450];
		for (const s of S) { const t = go(0, 0, W, H, Math.min(s, big * 3)); if (t) return [t]; await new Promise((r) => setTimeout(r, 0)); }
		// 整张找不到：码在照片里很小，切成几块放大找
		if (hard) for (const q of [2, 3]) for (let y = 0; y < q * 2 - 1; y++) for (let x = 0; x < q * 2 - 1; x++) { const w = W / q, h = H / q, t = go(x * w / 2, y * h / 2, w, h, 900); if (t) return [t]; if (x % 2) await new Promise((r) => setTimeout(r, 0)); }
		return [];
	} finally { done(); }
}
/* ---- 码里写的是什么 ---- */
const QR_SUB = /(?:subscri(?:be|ption)|\/sub(?:\/|\?|$)|\/link\/[\w-]{8,}|\/s\/[0-9a-f]{16,}|[?&](?:clash|sub|flag)=|\/api\/v\d\/client\/)/i;
const QR_NODE = /^(?:ssr?|vmess|vless|trojan|hysteria2?|hy2|tuic|anytls|wireguard|wg|socks5?|snell):\/\//i;
const QR_LOGIN = /\/cgi-bin\/mcp\/|\/panel\/[^#]*#|[#?&](?:token|code|ticket|key|login)=/i;
function qrUrl(t) { if (!/^https?:\/\/[^\s]+$/i.test(t)) return null; try { const u = new URL(t); return u.hostname ? u : null; } catch (e) { return null; } }
// 去掉看不见的控制字和会把字倒过来显示的（用来把网址伪装成别的）
const qrClean = (t) => String(t == null ? '' : t).replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').trim();
function qrKind(raw) {
	const t = qrClean(raw), b64 = (x) => { try { return decodeURIComponent(escape(atob(x.replace(/-/g, '+').replace(/_/g, '/')))); } catch (e) { return ''; } }; let m;
	if (/^wifi:/i.test(t)) {
		// WIFI:T:WPA;S:名字;P:密码;H:true;;  名字和密码里的 ; , : \ " 前面带反斜杠
		const o = {}; let k = '', v = '', in_k = true; const s = t.slice(5);
		for (let i = 0; i < s.length; i++) { const c = s[i]; if (c === '\\' && i + 1 < s.length) { if (in_k) k += s[++i]; else v += s[++i]; } else if (in_k && c === ':') in_k = false; else if (!in_k && c === ';') { o[k.toUpperCase()] = v; k = v = ''; in_k = true; } else if (in_k) { if (c !== ';') k += c; } else v += c; }
		if (!in_k && k) o[k.toUpperCase()] = v;
		const un = (x) => (/^".*"$/.test(x || '') ? x.slice(1, -1) : x || '');
		if (o.S) return { k: 'wifi', s: un(o.S), p: /^nopass$/i.test(o.T || '') ? '' : un(o.P), hid: /^true$/i.test(o.H || '') };
		return { k: 'text', t };
	}
	if ((m = /^(?:clash|clashmeta|clash-verge|stash|mihomo|sing-box|surge|loon|shadowrocket|quantumult(?:-x)?|hiddify|v2raya?ng?|sub):\/\/(.*)$/i.exec(t))) {
		const q = /[?&]url=([^&]+)/i.exec(m[1]), nm = /[?&]name=([^&]+)/i.exec(m[1]), dec = (x) => { try { return decodeURIComponent(x); } catch (e) { return x; } };
		let u = q ? dec(q[1]) : ''; if (!u) { const p = m[1].replace(/^(?:add|import|install-(?:config|sub))\/?/i, '').replace(/^sub:\/\//i, '').replace(/[#?].*$/, ''); u = qrUrl(p) ? p : b64(p); }
		return qrUrl(qrClean(u)) ? { k: 'sub', u: qrClean(u), n: nm ? qrClean(dec(nm[1])).slice(0, 40) : '' } : { k: 'text', t };
	}
	if (QR_NODE.test(t)) return { k: 'node', t };
	const u = qrUrl(t);
	if (u) return QR_LOGIN.test(t) && !QR_SUB.test(t) ? { k: 'login', u: t, h: u.host } : QR_SUB.test(t) || /[?&]token=/i.test(t) ? { k: 'sub', u: t, n: '' } : { k: 'url', u: t, h: u.host };
	return { k: 'text', t };
}
const qrOpen = (u) => () => { window.open(u, '_blank', 'noopener,noreferrer'); };
// 认出来的一张卡片。f：原图，接了 AI 时下面留「交给 AI 看图」
function qrCard(b, raw, f) {
	const x = qrKind(raw), own = axOwn(), ai = f && kyAi() ? ['让 AI 识别图片', () => axAdd([f], true)] : null; let c;
	if (x.k === 'wifi') c = kyCard(b, [{ ok: 1, t: x.s, s: x.hid ? '隐藏的 Wi-Fi' : 'Wi-Fi' }, { t: '密码', s: x.p || '无密码', mono: !!x.p }], [x.p ? ['复制密码', () => copyText(x.p), 1] : null, ['复制名字', () => copyText(x.s)], ai]);
	else if (x.k === 'sub' || x.k === 'node') {
		// 订阅和节点仅主账号可以看：里面有机场的钥匙
		if (!own) return kyTx(b, x.k === 'sub' ? '这是订阅码 仅限主账号使用' : '这是节点码 仅限主账号使用');
		const a = pxAct() || {}, add = x.k === 'sub' ? (pxOC() ? () => editSub(null, { name: x.n, address: x.u }) : a.id === 'nikki' ? () => nkSubEdit(null, { name: x.n, url: x.u }) : null) : null;
		c = kyCard(b, [{ ok: 1, t: x.k === 'sub' ? '订阅码' : '单个节点', s: x.n || (x.k === 'sub' ? qrUrl(x.u).host : '') }], [add ? ['添加到订阅', add, 1] : null, ['复制', () => copyText(x.u || x.t)], ai]);
		c.insertBefore(axEl('kyout', `<pre>${esc(x.u || x.t)}</pre>`), c.querySelector('.kybs')); if (x.k === 'node') kyTx(b, '这是单个节点 不是订阅 需要手动添加到配置文件');
	} else if (x.k === 'url' || x.k === 'login') {
		c = kyCard(b, [{ ok: 1, t: x.h, s: '网址' }], [['打开', qrOpen(x.u), 1], ['复制', () => copyText(x.u)], ai]);
		c.insertBefore(axEl('kyout', `<pre>${esc(x.u)}</pre>`), c.querySelector('.kybs')); if (x.k === 'login') kyTx(b, '这可能是登录用的码 请勿发给别人');
	} else {
		c = kyCard(b, [{ ok: 1, t: '文字', s: x.t.length + ' 个字' }], [['复制', () => copyText(x.t), 1], ai]);
		c.insertBefore(axEl('kyout', `<pre>${esc(x.t.slice(0, 3000))}</pre>`), c.querySelector('.kybs'));
	}
	if (c) c.dataset.sec = '未包含二维码的内容'; return c;
}
// 我发的那张图：跟发给 AI 的图一样的样子
function qrMe(f) { const u = URL.createObjectURL(f); const el = axEl('chrow me', `<div class="axas"><span class="axim"><img src="${u}" alt="图片"></span></div>`); const i = el.querySelector('img'); i.onerror = () => { i.remove(); }; kyPut(el); }
// 专门来扫码的：拍一张或者选一张
function qrPick(cap) { axPick('image/*,.heic,.heif', cap, (fs) => void qrRun(fs[0])); }
async function qrRun(f) {
	if (!imgFile(f)) return toast('请选择图片', true); if (KY.busy) return toast('上一件还在做 说「取消」能停下');
	qrMe(f); const b = kyRow(); KY.busy = true; kyBusy(); let l = [], er = '';
	try { l = await kyDo(b, '正在识别', () => qrScan(f, true)); } catch (e) { er = e.message; } finally { KY.busy = false; kyBusy(); }
	if (l.length) return l.forEach((t) => qrCard(b, t, f));
	kyTx(b, er || '未找到二维码 请靠近拍摄或使用截图'); kyChips(b, qrBtns().concat(f && !er && kyAi() ? [['让 AI 识别图片', () => axAdd([f], true)]] : []));
}
const qrBtns = () => [axCam() ? ['拍照', () => qrPick(true), 1] : null, [axCam() ? '从相册选择' : '选择图片', () => qrPick(false), axCam() ? 0 : 1]].filter(Boolean);
KY_DO.qr = async function(b) { kyTx(b, axCam() ? '拍照或选择有二维码的图片' : '选择有二维码的图片'); kyChips(b, qrBtns()); };
