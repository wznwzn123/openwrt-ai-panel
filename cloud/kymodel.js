/* かぐや 自己的模型：文件存在 R2（ky/<指纹>），管理员在后台「かぐや → 模型」上传、放开到几成、退回、停用。
   - 管理员同意以后 Claude 也能传（kimp.js 的一次性上传地址），检查用同一份 kymTake；它传的不能让正在用的那份停下，放开、退回、停用只在后台
   - 能用的指纹写在面板有签名的 remote.json 里（打包官网时抄进 site.js 的 KYM）。对不上的后台不收；就算这里被人换了，路由器也不认
   - 路由器有人打开 AI 助手时来问现在用哪份（最多一小时一次），自己按随机数看轮没轮到；浏览器直接来下文件。都不带账号 */
const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
export const KYM_MAX = 8 * 1024 * 1024, SHA_RE = /^[0-9a-f]{64}$/;
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
// 认不认得：开头 KGN2，后面一段 JSON 里有名字和 20 道固定题
export function kymHead(buf) {
	try { const u = new Uint8Array(buf); if (String.fromCharCode(...u.subarray(0, 4)) !== 'KGN2') return null; const n = new DataView(buf).getUint32(4, true); if (n > 400000 || 8 + n > u.length) return null; const h = JSON.parse(new TextDecoder().decode(u.subarray(8, 8 + n))); return Array.isArray(h.qa) && h.qa.length === 20 && h.intents ? { n: String(h.name || '').replace(/[^\w.-]/g, '').slice(0, 20) } : null; } catch (e) { return null; }
}
export function installKym(Hub) {
	Object.assign(Hub.prototype, {
		async kymGet() { const m = (await this.meta('kym')) || {}; return { cur: m.cur || '', prev: m.prev || '', pct: m.pct || 0, off: !!m.off, at: m.at || 0, files: m.files || {} }; },
		kymPut(sha, f, by) { return this.lock(async () => { // 传上来的：新的先不放开；重传同一份只补文件。by = 'claude'：连接器传的
			const m = await this.kymGet(), had = m.files[sha], no = by && kymHold(m, sha); if (no) return { st: 409, error: no }; m.files[sha] = { n: f.n, z: f.z, at: Date.now(), ...(by ? { by } : {}) };
			if (m.cur !== sha) { if (m.off) m.prev = ''; else if (m.cur && m.pct === 100) m.prev = m.cur; else if (m.prev === sha) m.prev = ''; m.cur = sha; m.pct = 0; m.off = false; } // 全部放开过的才当上一版
			const gone = Object.keys(m.files).filter((k) => k !== m.cur && k !== m.prev); gone.forEach((k) => { delete m.files[k]; }); m.at = Date.now(); await this.setMeta('kym', m); await this.alog('kym', '', (by ? 'Claude 上传' : had ? '重新上传' : '上传') + '模型 ' + f.n, by); return { st: 200, ok: true, gone, ...m };
		}); },
		kymAct(act) { return this.lock(async () => {
			const m = await this.kymGet(), R = (error) => ({ st: 400, error });
			if (/^(?:10|50|100)$/.test(act)) { if (!m.cur) return R('请先上传模型'); m.pct = +act; m.off = false; } else if (act === 'back') { if (!m.prev) return R('没有上一版'); m.cur = m.prev; m.prev = ''; m.pct = 100; m.off = false; } else if (act === 'off') m.off = true; else return R('不支持的操作');
			m.at = Date.now(); await this.setMeta('kym', m); await this.alog('kym', '', act === 'back' ? '模型退回上一版' : act === 'off' ? '停用模型' : '模型放开到 ' + act + '%'); return { st: 200, ok: true, ...m };
		}); },
	});
}
export const NOF = '托管服务没开文件存储';
// 连接器传的什么时候不收：传上来会让正在用的那份停下的（换掉放开到一半的、把上一版顶成 0%、解除停用），都等于替管理员做了决定
export const kymHold = (m, sha) => (m.cur === sha && !m.off ? '' : m.off ? '模型已停用 请在后台上传' : m.prev === sha ? '这是上一版 请在后台退回' : m.cur && m.pct > 0 && m.pct < 100 ? '当前模型尚未全部放开 请在后台上传' : '');
// 收一个模型文件：后台上传和连接器上传共用。大小、开头、指纹都对才存；存好是 0%
export async function kymTake(req, H, env, known, by) {
	const E = (error, st = 400) => ({ st, error });
	if (!env.F) return E(NOF); if (+(req.headers.get('content-length') || 0) > KYM_MAX) return E('文件过大', 413); const buf = await req.arrayBuffer(); if (buf.byteLength > KYM_MAX) return E('文件过大', 413);
	const h = kymHead(buf); if (!h) return E('文件不是模型'); const sha = hex(await crypto.subtle.digest('SHA-256', buf)), k = known.find((x) => x.s === sha);
	if (!k) return E(known.some((x) => x.n === h.n) ? '文件已损坏 请重新上传' : '与面板不匹配 面板不会使用这个文件');
	if (by) { const no = kymHold(await H.kymGet(), sha); if (no) return E(no, 409); }
	await env.F.put('ky/' + sha, buf, { httpMetadata: { contentType: 'application/octet-stream' } }); const r = await H.kymPut(sha, { n: h.n, z: buf.byteLength }, by);
	if (r.st !== 200) { if (!(await H.kymGet()).files[sha]) try { await env.F.delete('ky/' + sha); } catch (e) {} return r; }
	for (const g of r.gone) try { await env.F.delete('ky/' + g); } catch (e) {} return { ...r, sha, n: h.n };
}
export async function kymPublic(req, p, H, env) {
	if (p === '/api/ky/model' && req.method === 'GET') { const m = await H.kymGet(); const r = J(m.off ? { ok: true, cur: '', prev: '', pct: 0 } : { ok: true, cur: m.cur, prev: m.prev, pct: m.pct }); r.headers.set('cache-control', 'public, max-age=300'); return r; }
	const x = /^\/dl\/ky\/([0-9a-f]{64})$/.exec(p); if (!x) return null; if (req.method !== 'GET' && req.method !== 'HEAD') return J({ error: 'method' }, 405);
	const h = { 'access-control-allow-origin': '*', 'x-content-type-options': 'nosniff' }, no = () => new Response('not found', { status: 404, headers: { ...h, 'cache-control': 'no-store' } });
	const m = await H.kymGet(); if (!env.F || !m.files[x[1]]) return no(); const o = await env.F.get('ky/' + x[1]); if (!o) return no();
	return new Response(req.method === 'HEAD' ? null : o.body, { headers: { ...h, 'content-type': 'application/octet-stream', 'content-length': String(o.size), 'cache-control': 'public, max-age=31536000, immutable' } });
}
export async function kymAdmin(req, a, H, body, env, known) { // known：现在这版面板认的 [{ n, s, z }]
	if (a[0] !== 'kym') return null; const out = (m) => ({ ok: true, cur: m.cur, prev: m.prev, pct: m.pct, off: m.off, at: m.at, files: m.files, known });
	if (!a[1] && req.method === 'GET') return J(out(await H.kymGet()));
	if (a[1] === 'act' && req.method === 'POST') { const b = await body(), r = await H.kymAct(String((b && b.act) || '')); return r.st === 200 ? J(out(r)) : J({ error: r.error }, r.st); }
	if (a[1] === 'up' && req.method === 'POST') { const r = await kymTake(req, H, env, known); return r.st === 200 ? J(out(r)) : J({ error: r.error }, r.st); }
	return J({ error: 'not found' }, 404);
}
