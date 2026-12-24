// 6.0 第 36 项：在外面打开路由器上其他端口的页面（OpenClash 控制面板、AdGuard Home、网页终端……）
// 用户 11/26 定：每台路由器多一个地址「子域名-x」（跟面板不同源，那些页面里的脚本读不到面板的登录信息），同一时间只指向一个页面，打开哪个就切过去；
// 只有用的时候才建这条域名记录（不用的路由器不占名额）。托管版自动；自建版写教程。
// 进这个地址先过 Worker：没有路由器签的通行证（HMAC，绑定子域名、端口、到期时间）一律挡掉；通行证只放在这个地址自己的 Cookie 里。
const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export const X_SUFFIX = '-x', W_SUFFIX = '-w';
// 公网地址（加密通道用）：IPv4 不是私有、运营商内网、本机、组播；IPv6 是全球单播 2000::/3
export const PUB4 = (ip) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip || ''); if (!m) return false; const a = m.slice(1).map(Number); if (a.some((x) => x > 255)) return false; return !(a[0] === 0 || a[0] === 10 || a[0] === 127 || a[0] >= 224 || (a[0] === 100 && a[1] >= 64 && a[1] <= 127) || (a[0] === 169 && a[1] === 254) || (a[0] === 172 && a[1] >= 16 && a[1] <= 31) || (a[0] === 192 && a[1] === 168)); };
export const PUB6 = (ip) => /^[23][0-9a-f]{0,3}:[0-9a-f:]+$/i.test(ip || '') && ip.length <= 39 && (ip.match(/::/g) || []).length <= 1;
const PORT_OK = (p) => Number.isInteger(p) && p >= 1 && p <= 65535 && ![18765, 22, 53, 67].includes(p);
// 6.0 第 37 项：家里其他设备（NAS、摄像头）的页面——只认家里局域网的私有地址（10.x、172.16–31.x、192.168.x），不认 127.x、公网地址
export const LAN_IP = (ip) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip || ''); if (!m) return false; const a = m.slice(1).map(Number); if (a.some((x) => x > 255) || a[3] === 0 || a[3] === 255) return false; return a[0] === 10 || (a[0] === 172 && a[1] >= 16 && a[1] <= 31) || (a[0] === 192 && a[1] === 168); };
// 通行证里的「目标」：路由器自己的端口写「端口」，家里设备写「IP:端口」
export const X_T = /^(\d{1,5}|\d{1,3}(\.\d{1,3}){3}:\d{1,5})$/;

export function installXpage(Hub, { cf, host }) {
	Object.assign(Hub.prototype, {
		// 路由器（凭 RKEY）：把「子域名-x」指到本机某个端口（port=0 关掉）
		devXTarget(a) { return this.lock(() => this._devXTarget(a)); },
		async _devXTarget({ sub, rkey, port, https, ip }) {
			if (!(await this.devOk(sub, rkey))) return { st: 403, error: '钥匙错误' };
			port = +port || 0;
			if (port && !PORT_OK(port)) return { st: 400, error: '这个端口不能开' };
			ip = port && ip ? String(ip) : '';
			if (ip && !LAN_IP(ip)) return { st: 400, error: '只能开家里局域网的设备' };
			const d = await this.ctx.storage.get('d:' + sub);
			if (!d || d.state !== 'ok') return { st: 404, error: '路由器不存在' };
			if (d.off) return { st: 403, error: '这台路由器的托管服务停用了' };
			if (d.local || !d.tunnel) return { st: 409, error: '本地版没有隧道 请在家里局域网直接打开' };
			if (port && !(await this.hit('xh:' + sub, 60, 3600e3))) return { st: 429, error: '切换过于频繁 请 1 小时后重试' };
			const env = this.env, acc = env.CF_ACCOUNT_ID, xh = host(env, sub + X_SUFFIX);
			if (port && !d.xdns) {
				try { d.xdns = (await cf(env, 'POST', `/zones/${env.CF_ZONE_ID}/dns_records`, { type: 'CNAME', name: xh, content: d.tunnel + '.cfargotunnel.com', proxied: true, comment: 'cmcp x ' + sub })).id; }
				catch (e) { return { st: 502, error: (e.codes || []).includes(81045) || /quota|limit|exceed/i.test(e.message || '') ? '官网的网址名额已满 暂时无法开启' : '官网开启失败 ' + e.message }; }
				await this.ctx.storage.put('d:' + sub, d);
			}
			const svc = port ? (https ? 'https://' : 'http://') + (ip || '127.0.0.1') + ':' + port : 'http_status:404';
			const ing = [{ hostname: host(env, sub), service: 'http://127.0.0.1:18765' }];
			if (d.xdns) ing.push({ hostname: xh, service: svc, ...(https ? { originRequest: { noTLSVerify: true } } : {}) });
			ing.push({ service: 'http_status:404' });
			try { await cf(env, 'PUT', `/accounts/${acc}/cfd_tunnel/${d.tunnel}/configurations`, { config: { ingress: ing } }); }
			catch (e) { return { st: 502, error: '官网切换失败 ' + e.message }; }
			const t = port ? (ip ? ip + ':' + port : port) : 0;
			d.xport = t; d.xat = Date.now();
			await this.ctx.storage.put('d:' + sub, d);
			await this.watch(sub).setX(t);
			return { st: 200, ok: true, host: xh, port, t };
		},
		// 6.0 第 55 项：加密通道的地址「子域名-w」，跟着家里的 IP 变（不走 Cloudflare 代理：手机直接连家里）；off 删掉
		devWgDns(a) { return this.lock(() => this._devWgDns(a)); },
		async _devWgDns({ sub, rkey, ip4, ip6, off }) {
			if (!(await this.devOk(sub, rkey))) return { st: 403, error: '钥匙错误' };
			const d = await this.ctx.storage.get('d:' + sub);
			if (!d || d.state !== 'ok') return { st: 404, error: '路由器不存在' };
			if (d.off) return { st: 403, error: '这台路由器的托管服务停用了' };
			const env = this.env, wh = host(env, sub + W_SUFFIX), have = d.wdns || {};
			if (!off) {
				if (ip4 && !PUB4(ip4)) return { st: 400, error: '不是公网 IPv4' };
				if (ip6 && !PUB6(ip6)) return { st: 400, error: '不是公网 IPv6' };
				if (!ip4 && !ip6) return { st: 400, error: '没有公网地址' };
				if (!(await this.hit('wd:' + sub, 30, 3600e3))) return { st: 429, error: '更改过于频繁 请 1 小时后重试' };
			}
			const want = off ? {} : { A: ip4 || '', AAAA: ip6 || '' }, next = {};
			try {
				for (const t of ['A', 'AAAA']) {
					const id = have[t], ip = want[t];
					if (ip && id) { await cf(env, 'PUT', `/zones/${env.CF_ZONE_ID}/dns_records/${id}`, { type: t, name: wh, content: ip, proxied: false, ttl: 60, comment: 'cmcp w ' + sub }); next[t] = id; }
					else if (ip) next[t] = (await cf(env, 'POST', `/zones/${env.CF_ZONE_ID}/dns_records`, { type: t, name: wh, content: ip, proxied: false, ttl: 60, comment: 'cmcp w ' + sub })).id;
					else if (id) { try { await cf(env, 'DELETE', `/zones/${env.CF_ZONE_ID}/dns_records/${id}`); } catch (e) {} }
				}
			} catch (e) { return { st: 502, error: (e.codes || []).includes(81045) || /quota|limit|exceed/i.test(e.message || '') ? '官网的网址名额已满 暂时无法开启' : '官网更改失败 ' + e.message }; }
			if (Object.keys(next).length) d.wdns = next; else delete d.wdns;
			await this.ctx.storage.put('d:' + sub, d);
			return off ? { st: 200, ok: true } : { st: 200, ok: true, host: wh };
		},
	});
}
// 路由器那边的接口
export async function xDev(p, H, b) {
	if (p === '/api/dev/wgdns') {
		const s = (v) => String(v == null ? '' : v);
		const { st, ...rest } = await H.devWgDns({ sub: s(b.sub), rkey: s(b.rkey), ip4: s(b.ip4), ip6: s(b.ip6).toLowerCase(), off: b.off === true });
		return J(rest, st);
	}
	if (p !== '/api/dev/xtarget') return null;
	const s = (v) => String(v == null ? '' : v);
	const r = await H.devXTarget({ sub: s(b.sub), rkey: s(b.rkey), port: +b.port || 0, https: b.https === true, ip: s(b.ip) });
	const { st, ...rest } = r;
	return J(rest, st);
}

/* ---------- 「子域名-x」上的看门：Worker 先检查通行证再放行到隧道 ----------
 * 通行证 = 目标.到期时间（秒）.签名；目标是端口（路由器自己的页面）或者「IP:端口」（家里设备，第 37 项）；签名 = HMAC-SHA256(路由器钥匙 RKEY, 子域名|目标|到期时间)，由路由器签。
 * 用 RKEY 不用 PKEY：PKEY 会发给登录面板的手机（包括家人），家人就能自己签通行证打开终端；RKEY 只在路由器和这里。
 * 第一次打开：/__cmcpx?p=端口&e=到期&s=签名 → 验过就写进这个地址的 Cookie（HttpOnly、Secure），跳到 /；
 * 以后每个请求（包括 WebSocket）都验 Cookie，并且端口要跟现在指向的一样（切到别的页面后，旧通行证就失效）。 */
const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export async function xSign(key, sub, port, exp) {
	const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
	return hex(await crypto.subtle.sign('HMAC', k, enc.encode(sub + '|' + port + '|' + exp)));
}
const safeEq = (a, b) => { if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false; let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i); return r === 0; };
const CK = 'cmcpx';
const page = (t, st) => new Response(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>打不开</title><body style="font:16px/1.7 system-ui,sans-serif;max-width:420px;margin:18vh auto;padding:0 20px;color:#1c1c1e"><b style="font-size:20px">${t}</b><p style="color:#6e6e73">回到面板，在「远程页面」里重新点一次。</p></body>`, { status: st, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
// cfg：这台路由器在 Watch 里的设置（rkey、x 现在指向的端口）
export async function xGate(req, sub, cfg) {
	const u = new URL(req.url), now = Math.floor(Date.now() / 1000);
	const check = async (t, exp, sig) => X_T.test(t) && /^\d{10}$/.test(exp) && +exp > now && +exp - now <= 12 * 3600 && /^[0-9a-f]{64}$/.test(sig || '') && t === String(cfg.x || 0) && safeEq(sig, await xSign(cfg.rkey || '', sub, t, +exp));
	if (!cfg || !cfg.rkey || cfg.off) return page('这个地址没开', 404);
	if (u.pathname === '/__cmcpx') {
		const p = u.searchParams.get('p') || '', e = u.searchParams.get('e') || '', s = u.searchParams.get('s') || '';
		if (!(await check(p, e, s))) return page('链接过期了', 403);
		return new Response(null, { status: 302, headers: { location: u.searchParams.get('to') && /^\/[^/\\]/.test(u.searchParams.get('to')) ? u.searchParams.get('to') : '/', 'set-cookie': `${CK}=${p}.${e}.${s}; Path=/; Max-Age=${+e - now}; HttpOnly; Secure; SameSite=Lax`, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
	}
	const ck = (req.headers.get('cookie') || '').split(/;\s*/).find((x) => x.startsWith(CK + '='));
	// 值是「目标.到期.签名」，目标里可能有点（IP）：从后面拆
	const parts = ck ? ck.slice(CK.length + 1).split('.') : [], s = parts.pop(), e = parts.pop(), p = parts.join('.');
	if (!(await check(p || '', e || '', s))) return page(ck ? '链接已过期或已切换到其他页面' : '要从面板打开', 403);
	// 放行到隧道（路由器上的那个页面）；把自己的 Cookie 拿掉，不给后面的页面看到
	const h = new Headers(req.headers);
	const rest = (req.headers.get('cookie') || '').split(/;\s*/).filter((x) => x && !x.startsWith(CK + '=')).join('; ');
	if (rest) h.set('cookie', rest); else h.delete('cookie');
	return fetch(new Request(req, { headers: h }));
}
