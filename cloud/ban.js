// 第 46 项（用户 12/27 00:08「顺便加一个拉黑账号，现在只有路由器拉黑」，弹窗定叫「封禁」）：后台「账号 → 封禁 / 解封」
// 封禁：官网登录、记住的设备马上作废，登录、找回密码、App 授权、登录码、打开面板的票都不给；他打开着的面板跟着心跳退出（addKick，1–3 分钟）
// 勾了「同时封禁名下路由器」：他是主账号、现在没封禁的几台一起封禁（记 banBy），解封账号时一起解封；到期的解封以后还是到期
// 第 47 项 防恶意批量反馈也在这里
// 封禁记在账号上：u.ban = { at, why }。管理员自己的账号不能封禁。家里上网不受影响，路由器本身不动
// 不写「请提交问题反馈」：官网报告要先登录、面板也打不开，他提交不了（12/27 写的时候查出来的）
export const BAN_MSG = '账号已封禁\n原因已发送到邮箱';
const DAY = 86400e3;
const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export function installBan(Hub, rnd) {
	Object.assign(Hub.prototype, {
		// 能跟着账号一起封禁的：他是主账号、开通了、没有被管理员封禁、不在回收站（到期暂停的也算，不然续期就又能用了）
		banOwn(d, uid) { return d.state === 'ok' && this.famOf(d).owner === uid && (!d.off || d.offWhy === 'exp'); },
		banUser(uid, why, devs) { return this.lock(() => this._banUser(uid, why, devs)); },
		async _banUser(uid, why, withDevs) {
			const u = await this.ctx.storage.get('u:' + uid);
			if (!u) return { st: 404, error: '账号不存在' };
			const ae = String(this.env.ADMIN_EMAIL || '').trim().toLowerCase();
			if (ae && u.email === ae) return { st: 403, error: '这是管理员自己的账号，不能封禁' };
			if (u.ban) return { st: 409, error: '账号已封禁' };
			await this.dropSessions(u, null); u.trust = []; u.ban = { at: Date.now(), why };
			await this.ctx.storage.put('u:' + uid, u); // 先存账号：后面哪台路由器没弄成，账号也已经封禁了
			let n = 0, bad = 0;
			for (const x of u.devs || []) {
				let d = await this.ctx.storage.get('d:' + x.sub);
				if (!d) continue;
				const own = this.famOf(d).owner === uid;
				this.famKick(d, uid); await this.famSave(d);
				try { await this.watch(x.sub).addKick(rnd(10), own); } catch (e) {}
				if (!withDevs || !this.banOwn(d, uid)) continue;
				try { await this._setOff(x.sub, true); d = await this.ctx.storage.get('d:' + x.sub); d.banBy = uid; await this.ctx.storage.put('d:' + x.sub, d); n++; } catch (e) { bad++; }
			}
			await this.mail(u.email, '你的账号已封禁', `<p>你好，</p><p>你的官网账号已封禁，解封前无法登录官网和打开面板，家里上网不受影响。原因：${esc(why)}</p>`);
			await this.alog('user-ban', u.email, (n ? '同时封禁 ' + n + ' 台路由器：' : '') + why + (bad ? '（' + bad + ' 台路由器封禁失败）' : ''));
			return { st: 200, ok: true, n, bad };
		},
		/* ---- 第 47 项 防恶意批量反馈（用户 12/27 00:13，弹窗四样全选） ---- */
		// 这条反馈是哪个账号发的：官网报告记着 uid；面板发的，家人的记 by，主账号的归现在的主账号；认不出是空
		async fbAcctOf(x, own) { if (x.uid) return x.uid; if (x.by) return x.by; if (!x.sub) return ''; if (own[x.sub] === undefined) { const d = await this.ctx.storage.get('d:' + x.sub); own[x.sub] = d ? this.famOf(d).owner : ''; } return own[x.sub]; },
		// 每个账号一天 5 条，官网和面板合计，换 IP 也算
		async fbAcctHit(uid) { return !uid || (await this.hit('fba:' + uid, 5, DAY)); },
		// 新反馈的邮件：一小时超过 10 条就只再发一封总的，之后的只在后台看（被刷时邮箱不会满，也不占别人收验证码的邮件额度）
		async fbNotify(subject, text) {
			const h = Math.floor(Date.now() / 3600e3), s = (await this.ctx.storage.get('fbn')) || {}, n = s.h === h ? s.n + 1 : 1;
			await this.ctx.storage.put('fbn', { h, n });
			if (n <= 10) return this.notifyAdmin(subject, text);
			if (n === 11) return this.notifyAdmin('反馈过多 已暂停逐条邮件', `这一小时收到的反馈已超过 10 条，之后的不再逐条发邮件，下一小时恢复。\n\n管理页：https://${this.env.BASE_DOMAIN}/admin#/feedback`);
		},
		// 后台反馈列表用：每条是哪个账号的、能不能封禁、他一共几条、名下几台路由器能一起封禁
		async fbAccts(list) {
			const own = {}, who = {}, cnt = {}, out = {}, ae = String(this.env.ADMIN_EMAIL || '').trim().toLowerCase();
			for (const x of list) { const a = await this.fbAcctOf(x, own); if (a) { who[x.id] = a; cnt[a] = (cnt[a] || 0) + 1; } }
			for (const a of Object.keys(cnt)) {
				const u = await this.ctx.storage.get('u:' + a); if (!u) continue;
				let n = 0; for (const y of u.devs || []) { const d = await this.ctx.storage.get('d:' + y.sub); if (d && this.banOwn(d, a)) n++; }
				out[a] = { uid: a, email: u.email, ban: !!u.ban, admin: !!ae && u.email === ae, fb: cnt[a], own: n };
			}
			return list.map((x) => ({ ...x, acct: out[who[x.id]] || null }));
		},
		// 批量删除：按编号，或者一个账号的全部。截图、附件、安装日志一起删（一条条走 fbDel）
		async fbDelMany(ids, uid) {
			const l = (await this.ctx.storage.get('fbl')) || [], own = {}, set = new Set(ids || []), del = [];
			for (const x of l) if (set.has(x.id) || (uid && (await this.fbAcctOf(x, own)) === uid)) del.push(x.id);
			let n = 0; for (const id of del) if (await this.fbDel(id)) n++;
			return n;
		},
		unbanUser(uid) { return this.lock(() => this._unbanUser(uid)); },
		async _unbanUser(uid) {
			const u = await this.ctx.storage.get('u:' + uid);
			if (!u) return { st: 404, error: '账号不存在' };
			if (!u.ban) return { st: 409, error: '账号未封禁' };
			delete u.ban;
			await this.ctx.storage.put('u:' + uid, u);
			let n = 0, bad = 0;
			for (const d of await this.devices()) {
				if (d.banBy !== uid) continue;
				if (!d.off || d.offWhy !== 'admin') { delete d.banBy; await this.ctx.storage.put('d:' + d.sub, d); continue; }
				try {
					// 封禁期间到期了：解封以后是「到期暂停」，续期就恢复
					if (d.exp && d.exp <= Date.now()) { d.offWhy = 'exp'; delete d.banBy; await this.ctx.storage.put('d:' + d.sub, d); } else await this._setOff(d.sub, false);
					n++;
				} catch (e) { bad++; }
			}
			await this.mail(u.email, '你的账号已解封', '<p>你好，</p><p>你的官网账号已解封，现在可以正常登录。</p>');
			await this.alog('user-unban', u.email, (n ? '同时解封 ' + n + ' 台路由器' : '') + (bad ? '（' + bad + ' 台路由器解封失败）' : ''));
			return { st: 200, ok: true, n, bad };
		},
	});
}
