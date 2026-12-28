using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace RouterPanel {
	// 主窗口：顶栏 + 两个叠着的网页窗口（home 第一页，site 面板和官网），跟安卓 MainActivity 一个结构
	sealed class MainForm : FrameForm {
		public readonly ApplicationContext Context = new ApplicationContext();
		readonly Store store; readonly Rules rules; readonly NotifyIcon tray; readonly Icon icon;
		readonly BarBtn back, list, reload, pill; readonly Updater upd = new Updater(); bool updFailed; readonly Speed speed; int netN; DateTime awayAt; readonly Dictionary<string, string> names = new Dictionary<string, string>(); // 官网刚说过的名字，面板打开、记进列表以后用
		WebView2 home, site; Task<WebView2> siteTask; bool homeReady, siteOn, plain = true, quitting, started; readonly List<object> wait = new List<object>();
		readonly HashSet<string> temps = new HashSet<string>(); // 「已发现家里的路由器」点开的：只是打开，不记到列表里（用户 12/01）
		readonly Dictionary<ulong, string> navs = new Dictionary<ulong, string>(); ulong nav; string failed; DateTime dlAt; bool told522;
		readonly System.Windows.Forms.Timer barPoll = new System.Windows.Forms.Timer { Interval = 700 }, idle = new System.Windows.Forms.Timer { Interval = 300000 }, slide = new System.Windows.Forms.Timer { Interval = 12 }; readonly Tween pos = new Tween();

		public MainForm(Store s, bool inTray, bool failed) {
			store = s; updFailed = failed; if (!failed) Later(20000, () => { if (upd.New == null) Task.Run((Action)upd.Clean); }); /* 刚更新完：安装程序还没退，等一会儿再删 */ rules = new Rules(App.Hub, () => store.Routers.Select(r => r.Url)); icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); Icon = icon; Logo = App.Ico("moon.ico", S(18)).ToBitmap(); big = App.Ico("app.ico", 256).ToBitmap(); // 小的地方用月亮，大的用人物图（用户 12/28）
			back = new BarBtn { Icon = Ic.Back, Tip = "返回", Click = Back, On = false }; list = new BarBtn { Icon = Ic.List, Tip = "路由器列表", Click = ShowHome, On = false }; reload = new BarBtn { Icon = Ic.Refresh, Tip = "刷新", Click = Reload, On = false };
			pill = new BarBtn { Text = "更新", Tip = "", Click = ShowUpdate, On = false }; Btns.InsertRange(0, new[] { back, list, reload, pill }); SetTitle(App.Name, true); MinimumSize = new Size(400, 560);
			tray = new NotifyIcon { Icon = App.Ico("moon.ico", SystemInformation.SmallIconSize.Width), Text = App.Name, Visible = true, ContextMenuStrip = TrayMenu.Make(this) }; tray.MouseClick += (o, e) => { if (e.Button == MouseButtons.Left) Open(); }; speed = new Speed(tray, store);
			System.Net.NetworkInformation.NetworkChange.NetworkAddressChanged += (o, e) => { try { BeginInvoke((Action)NetChanged); } catch { } };
			barPoll.Tick += (o, e) => PollBar(); idle.Tick += async (o, e) => { idle.Stop(); foreach (var v in new[] { home, site }) try { if (v?.CoreWebView2 != null && !Visible) await v.CoreWebView2.TrySuspendAsync(); } catch { } };
			splash.Set(1); fade.Tick += (o, e) => { splash.Step(); Invalidate(); if (splash.V == splash.To) { fade.Stop(); Shown_(); } };
			slide.Tick += (o, e) => { pos.Step(); Place(); if (pos.V == pos.To) { slide.Stop(); Settle(); } };
			var h = Handle; // 先建好：托盘里待着时也要能收到「拿到前面」
			if (!inTray) Open(); else plain = false;
		}

		/* ---------- 打开、收起、退出 ---------- */
		public void Open() {
			if (quitting) return; idle.Stop();
			if (!started) { started = true; RestoreBounds_(); Init().Forget(); }
			if (!Visible) Show(); if (Win32.IsIconic(Handle)) Win32.ShowWindow(Handle, 9);
			Win32.SetForegroundWindow(Handle); Activate(); barPoll.Start(); FocusWeb(); if (awayAt != default(DateTime) && (DateTime.UtcNow - awayAt).TotalMinutes > 1) NetChanged(); awayAt = default(DateTime);
		}
		void RestoreBounds_() {
			var wa = Screen.FromPoint(Cursor.Position).WorkingArea; int w = Math.Min(S(1100), wa.Width - S(40)), h = Math.Min(S(760), wa.Height - S(40)); var r = new Rectangle(wa.X + (wa.Width - w) / 2, wa.Y + (wa.Height - h) / 2, w, h); bool max = false;
			if (store.Bounds != null) { var b = new Rectangle(store.Bounds[0], store.Bounds[1], store.Bounds[2], store.Bounds[3]); if (b.Width >= 300 && b.Height >= 300 && Screen.AllScreens.Any(x => { var i = Rectangle.Intersect(x.WorkingArea, b); return i.Width > 120 && i.Height > 80; })) { r = b; max = store.Max; } }
			Bounds = r; if (max) { Show(); Win32.ShowWindow(Handle, 3); }
		}
		void SaveBounds() {
			if (!started) return; var p = new Win32.WINDOWPLACEMENT { length = 44 }; if (!Win32.GetWindowPlacement(Handle, ref p)) return;
			store.Max = p.showCmd == 3 || (p.showCmd == 2 && (p.flags & 2) != 0); var wa = Screen.FromHandle(Handle); int dx = wa.WorkingArea.X - wa.Bounds.X, dy = wa.WorkingArea.Y - wa.Bounds.Y; // 系统给的位置不算顶上、左边的任务栏
			store.Bounds = new[] { p.normal.L + dx, p.normal.T + dy, p.normal.R - p.normal.L, p.normal.B - p.normal.T }; store.SaveSet();
		}
		void ToTray() { SaveBounds(); barPoll.Stop(); Hide(); idle.Start(); awayAt = DateTime.UtcNow; }
		public void Quit() { if (quitting) return; quitting = true; SaveBounds(); tray.Visible = false; Close(); tray.Dispose(); Context.ExitThread(); }
		protected override void OnFormClosing(FormClosingEventArgs e) {
			if (!quitting && e.CloseReason == CloseReason.UserClosing) {
				e.Cancel = true; var m = store.Close;
				if (m == "") { m = CardDialog.Ask(this, "关闭窗口", "可在设置中更改", ("退出程序", "exit", false), ("最小化到托盘", "tray", true)); if (m == null) return; store.Close = m; store.SaveSet(); Tell(new { close = m }); }
				if (m == "tray") ToTray(); else BeginInvoke((Action)Quit); return;
			}
			if (!quitting && e.CloseReason == CloseReason.WindowsShutDown) { SaveBounds(); base.OnFormClosing(e); return; } // 系统先问一声能不能关机：能。真关了才退（别的程序可能拦下来）
			if (!quitting) { quitting = true; SaveBounds(); tray.Visible = false; Context.ExitThread(); }
			base.OnFormClosing(e);
		}
		protected override void OnFormClosed(FormClosedEventArgs e) { base.OnFormClosed(e); if (!quitting) { quitting = true; tray.Visible = false; Context.ExitThread(); } }
		protected override void OnActivated(EventArgs e) { base.OnActivated(e); FocusWeb(); }
		void FocusWeb() { try { var v = siteOn ? site : home; if (v != null && v.IsHandleCreated && v.Visible && !v.ContainsFocus) v.Focus(); } catch { } }

		/* ---------- 第一页 ---------- */
		string State() => Json.To(new Dictionary<string, object> { ["version"] = App.Version, ["hub"] = App.Hub, ["dark"] = Theme.Dark, ["routers"] = store.RoutersJson(), ["plain"] = TakePlain(), ["auto"] = AutoStart.On, ["close"] = store.Close, ["failed"] = TakeFailed() });
		bool TakeFailed() { var f = updFailed; updFailed = false; return f; }
		bool TakePlain() { var p = plain; plain = false; return p; }
		static WebView2 NewView() => new WebView2 { DefaultBackgroundColor = Theme.Bg(Theme.Dark), AllowExternalDrop = false };
		async Task Init() {
			for (int n = 0; ; n++) try {
				var env = await Web.Env(); home = NewView(); home.Visible = false; Controls.Add(home); Place(); await home.EnsureCoreWebView2Async(env);
				Web.SetupHome(home, State, OnHome, u => Go_(u)); home.CoreWebView2.ProcessFailed += Crashed; home.CoreWebView2.Navigate(Rules.HomeUrl); return;
			} catch (WebView2RuntimeNotFoundException) { home?.Dispose(); home = null; Web.Reset(); if (!await Runtime.Fix(this)) { Quit(); return; } }
			catch (Exception e) { // 上一次的网页程序还没退干净（刚退出又打开、刚崩过）：等一等再来，不要一直停在图标上
				Log.Write("第一页打不开", e); if (home != null) { Controls.Remove(home); home.Dispose(); home = null; } Web.Reset(); if (quitting) return; await Task.Delay(400 + 400 * Math.Min(n, 9)); if (quitting) return; if (n % 3 == 0 && n > 0) await Task.Run((Action)Web.Free); // 头 2 秒多先等它自己存完退出，不急着关
				if (n % 10 == 9 && CardDialog.Ask(this, "启动失败", "请稍后重试", ("退出程序", "exit", false), ("重试", "again", true)) != "again") { Quit(); return; }
			}
		}
		void Tell(object m) { if (!homeReady) { if (m is Dictionary<string, object>) wait.Add(m); return; } try { home.CoreWebView2.PostWebMessageAsJson(Json.To(m)); } catch (Exception e) { Log.Write("第一页收不到", e); } }
		static Dictionary<string, object> M(string op, params (string k, object v)[] a) { var d = new Dictionary<string, object> { ["op"] = op }; foreach (var (k, v) in a) d[k] = v; return d; }
		void OnHome(object m) {
			string op = Json.Str(m, "op"), url = Json.Str(m, "url");
			switch (op) {
				case "ready": homeReady = true; if (homeOn) Tell(M("show")); else { splash.Run(0, 160); if (Theme.Calm || !Visible) { splash.Set(0); Shown_(); } else fade.Start(); } foreach (var x in wait.ToArray()) Tell(x); wait.Clear(); Later(800, () => EnsureSite().Forget()); if (!polling) { polling = true; Later(updFailed ? 600000 : 15000, () => Poll().Forget()); } break;
				case "open":
#if PCTEST
					Log.Write("自检 点开");
#endif
					Go_(url); break;
				case "temp": { var u = Rules.Parse(url); if (Rules.LanUrl(u)) { temps.Add(Rules.Origin(u) + "/panel/"); Go_(url); } break; }
				case "external": App.Browser(url); break;
				case "home": if (siteOn) ShowHome(); break;
				case "save": store.SetRouters(Json.Str(m, "list")); break;
				case "discover": Find().Forget(); break;
				case "check": if (Json.Is(m, "manual")) CheckNow().Forget(); else if (upd.New != null && upd.Ready) TellUpd(); break;
				case "update": Update_().Forget(); break;
				case "set":
					if (Json.Str(m, "k") == "auto") { AutoStart.On = Json.Is(m, "v"); Tell(new { auto = AutoStart.On }); }
					else if (Json.Str(m, "k") == "close" && Json.Str(m, "v") is var c && (c == "tray" || c == "exit")) { store.Close = c; store.SaveSet(); }
					break;
			}
		}
		async Task Find() { var l = await Task.Run(Discover.Find); Tell(M("found", ("list", l.Select(u => new Dictionary<string, object> { ["ip"] = new Uri(u).Host, ["url"] = u }).ToArray()))); }
		void Later(int ms, Action a) { var t = new System.Windows.Forms.Timer { Interval = ms }; t.Tick += (s, e) => { t.Dispose(); if (!quitting) a(); }; t.Start(); }
		/* ---------- 更新：自己查、自己下载，下载好了才提示 ---------- */
		bool polling, installing;
		async Task Poll() { while (!quitting) { try { if (await upd.Ask() != null && !upd.Ready && await upd.Fetch()) TellUpd(); } catch (Exception e) { Log.Write("查更新", e); } await Task.Delay(TimeSpan.FromHours(6)); } }
		object J(UpdInfo u) => new { version = u?.Ver ?? App.Version, notes = u?.Notes ?? "", min = u?.Min ?? "" };
		void TellUpd() { pill.Tip = "新版本 " + upd.New.Ver; Nav(siteOn); Place(); Tell(M("upd", ("j", J(upd.New)))); }
		async Task CheckNow() { try { var u = await upd.Ask(); Tell(M("upd", ("j", J(u)))); if (u != null) { upd.Fetch().Forget(); } } catch (Exception e) { Log.Write("查更新", e); Tell(M("upd")); } }
		async Task Update_() {
			if (installing || upd.New == null) return; installing = true;
			var ok = await upd.Fetch(); if (ok) { Tell(M("updgo")); SaveBounds(); ok = await upd.Run(); } // 装成了的话，这时已经被新程序换掉了
			installing = false; if (!quitting) Tell(M("updfail"));
		}
		void ShowUpdate() { if (siteOn) ShowHome(); if (upd.New != null) Tell(M("updone", ("version", upd.New.Ver), ("notes", upd.New.Notes))); }
		public void Settings() { Open(); if (siteOn) ShowHome(); Tell(M("settings")); }
		public void CheckUpdate() { Open(); if (siteOn) ShowHome(); Tell(M("check")); }
		public void ShowList() { Open(); if (siteOn) ShowHome(); }

		/* ---------- 面板、官网 ---------- */
		async Task<WebView2> EnsureSite() { var t = siteTask ?? (siteTask = MakeSite()); try { return await t; } catch { if (siteTask == t) { siteTask = null; if (site != null && site.CoreWebView2 == null) { Controls.Remove(site); site.Dispose(); site = null; } } throw; } }
		async Task<WebView2> MakeSite() {
			var env = await Web.Env(); var v = NewView(); v.Visible = false; Controls.Add(v); site = v; v.SendToBack(); await v.EnsureCoreWebView2Async(env); var w = v.CoreWebView2;
			Web.SetupSite(v, rules, ShowHome, Popup, null, Said); w.ProcessFailed += Crashed;
			w.NavigationStarting += (o, e) => { if (e.Cancel) return; nav = e.NavigationId; navs[nav] = e.Uri; if (!e.IsRedirected) told522 = false; };
			w.NavigationCompleted += Done; w.DownloadStarting += (o, e) => dlAt = DateTime.UtcNow;
			w.SourceChanged += (o, e) => Titles(); w.HistoryChanged += (o, e) => Titles();
			w.WebResourceResponseReceived += (o, e) => { // 面板有缓存时页面打得开，是接口回 522（换成了本地版）：回第一页说清楚，一次打开只说一次
				if (told522 || !siteOn || e.Response.StatusCode != 522) return; Uri u = Rules.Parse(e.Request.Uri), c = Rules.Parse(w.Source); if (u == null || c == null || u.Host != c.Host || rules.PanelKey(w.Source) == null) return;
				told522 = true; w.Stop(); Fail(rules.PanelKey(w.Source), true);
			};
			return v;
		}
		void Go_(string url) {
			var g = rules.FromHome(url); if (g == Go.Browser) App.Browser(url); if (g != Go.Inside) return;
			OpenSite(url).Forget();
		}
		async Task OpenSite(string url) {
			WebView2 v = null; for (int n = 0; v == null; n++) try { v = await EnsureSite(); } catch (Exception e) { Log.Write("面板窗口开不了", e); if (n > 3) { Tell(M("fail", ("url", url), ("name", SiteTitle(url)))); return; } await Task.Delay(500); }
			if (quitting) return; failed = null;
#if PCTEST
			Log.Write("自检 面板窗口有了");
#endif
			var name = store.NameOf(url); SetTitle(name ?? SiteTitle(url), false); ShowSite(); v.CoreWebView2.Navigate(url);
		}
		string SiteTitle(string url) { var u = Rules.Parse(url); return u == null ? "" : rules.IsHub(u) ? (u.AbsolutePath.StartsWith("/app", StringComparison.Ordinal) ? "官网账号" : "官网") : store.NameOf(url) ?? u.Host; }
		void Titles() { if (!siteOn || site?.CoreWebView2 == null) return; var s = site.CoreWebView2.Source; if (s != "about:blank") SetTitle(SiteTitle(s), false); }
		void Done(object o, CoreWebView2NavigationCompletedEventArgs e) {
			navs.TryGetValue(e.NavigationId, out var url); navs.Remove(e.NavigationId); if (navs.Count > 50) navs.Clear(); if (url == null || url == "about:blank") return;
			int st = 0; try { st = e.HttpStatusCode; } catch { }
			if (e.IsSuccess || (st >= 200 && st < 500)) {
				var k = rules.PanelKey(url); if (k != null && e.IsSuccess && !temps.Contains(k)) { bool had = store.Routers.Any(r => r.Url == k); store.Remember(k); if (names.TryGetValue(k, out var nm) && store.Named(k, nm)) had = false; if (!had) Titles(); Tell(new { routers = store.RoutersJson() }); if (store.KeyOf(k) == "") Later(6000, () => { if (rules.PanelKey(site?.Source?.ToString()) == k) Js("window.rpTray && rpTray()"); }); }
				PollBar(); return;
			}
			Log.Write($"没打开 {e.WebErrorStatus} {st} 最后一次 {e.NavigationId == nav} 在面板 {siteOn}"); if (!siteOn || e.NavigationId != nav) return; // 人已经回第一页了，或者又点开了别的：上一次没打开不用说（12/28 机器忙时来回点抓到的）
			if (e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled || (DateTime.UtcNow - dlAt).TotalSeconds < 2) return; // 自己停的、变成下载的
			Fail(url, st == 522 || Rules.LanUrl(Rules.Parse(url)));
		}
		// 打不开：回第一页说清楚。家里的地址、换成了本地版的用安卓那一句（lanFail），其他的写「请检查网络后重试」
		void Fail(string url, bool lan) {
			if (failed == url) return; failed = url; var k = rules.PanelKey(url); var name = SiteTitle(url); ShowHome();
			if (lan && k != null) Tell(M("lanfail", ("url", k))); else Tell(M("fail", ("url", k ?? url), ("name", name)));
		}
		// 网页交给程序的话：官网说这台叫什么；面板交来只能看网速的钥匙
		void Said(string op, string key, string val) { if (op == "name") names[key] = val; else if (op == "widget") store.SetKey(key, val); }
		void Js(string code) { try { site?.CoreWebView2?.ExecuteScriptAsync(code).Forget(); } catch { } }
		// 换了网络、收起来 1 分钟以上又打开：叫面板重新核对能不能直接连
		void NetChanged() { int n = ++netN; Later(1500, () => { if (n == netN) Js("window.rpNet && rpNet()"); }); }
		void Back() { if (!siteOn) return; var w = site.CoreWebView2; if (w.CanGoBack) w.GoBack(); else ShowHome(); }
		void Reload() { if (siteOn) site.CoreWebView2.Reload(); }
		async Task<CoreWebView2> Popup(string url) { var p = new PopupForm(rules, () => { ShowList(); }, icon, this); await p.Init(); return p.Core; }

		/* ---------- 两个网页窗口：点开面板时从右边推进来，第一页往左让开；返回反过来 ---------- */
		protected override void Place() {
			base.Place(); if (home == null && site == null) return; int w = ClientSize.Width, h = ClientSize.Height - BarPx, x = (int)Math.Round(w * (1 - pos.V)); if (w <= 0 || h <= 0) return;
			if (site != null) site.Bounds = new Rectangle(x, BarPx, w, h); if (home != null) home.Bounds = new Rectangle((int)(-w * .22f * pos.V), BarPx, w, h);
		}
		void Nav(bool on) { back.On = list.On = reload.On = on; pill.On = on && upd.Ready; }
		void ShowSite() { if (siteOn) return; siteOn = true; Nav(true); site.Visible = true; site.BringToFront(); Tell(M("away", ("on", true))); Slide(1); }
		void ShowHome() {
			if (!siteOn) { if (homeReady) Tell(M("refresh", ("routers", store.RoutersJson()))); return; }
			siteOn = false; Nav(false); SetTitle(App.Name, true); SetBar(Theme.Bg(Theme.Dark)); if (!homeOn) { homeOn = true; Tell(M("show")); } home.Visible = true; Tell(M("refresh", ("routers", store.RoutersJson()))); Tell(M("away", ("on", false))); Slide(0);
		}
		void Slide(float to) { pos.Run(to, 340, t => 1 - (float)Math.Pow(1 - t, 4)); if (Theme.Calm || !Visible) { pos.Set(to); Place(); Settle(); } else slide.Start(); Place(); }
		/* 程序刚打开、网页还没好：窗口中间先画着图标，好了淡掉换成内容 */
		readonly Tween splash = new Tween(); readonly System.Windows.Forms.Timer fade = new System.Windows.Forms.Timer { Interval = 15 }; bool homeOn; readonly Image big; public string Note = ""; // 图标下面写的字：缺系统组件、正在补装时
		void Shown_() { homeOn = true; if (home != null && !siteOn) home.Visible = true; Tell(M("show")); FocusWeb(); }
		protected override void OnPaint(PaintEventArgs e) {
			base.OnPaint(e); if (homeOn || splash.V <= 0) return; float s = S(72) * (.9f + .1f * splash.V); var r = new RectangleF((ClientSize.Width - s) / 2, BarPx + (ClientSize.Height - BarPx - s) / 2 - S(20), s, s);
			using (var a = new System.Drawing.Imaging.ImageAttributes()) { a.SetColorMatrix(new System.Drawing.Imaging.ColorMatrix { Matrix33 = splash.V }); e.Graphics.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.HighQualityBicubic; e.Graphics.DrawImage(big, new[] { r.Location, new PointF(r.Right, r.Y), new PointF(r.X, r.Bottom) }, new RectangleF(0, 0, big.Width, big.Height), GraphicsUnit.Pixel, a); }
			if (Note != "") using (var ft = Theme.Font(15 * K)) TextRenderer.DrawText(e.Graphics, Note, ft, new Rectangle(0, (int)r.Bottom + S(18), ClientSize.Width, S(28)), Theme.Muted(Theme.Dark), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix);
		}
		void Settle() { if (home != null) home.Visible = !siteOn && homeOn; if (site != null) site.Visible = siteOn; FocusWeb(); if (siteOn) PollBar(); } // 看不见的那个停下来，不占电脑

		// 顶栏颜色跟着网页给的（meta theme-color），跟安卓状态栏一个办法
		const string BarJs = "(function(){try{var m=[].slice.call(document.querySelectorAll('meta[name=theme-color]')).filter(function(x){return !x.media||matchMedia(x.media).matches});return m.length?m[m.length-1].getAttribute('content'):''}catch(e){return ''}})()";
		async void PollBar() {
			if (!siteOn || !Visible || site?.CoreWebView2 == null) return;
			try { var r = Json.From(await site.CoreWebView2.ExecuteScriptAsync(BarJs)) as string; if (!siteOn) return; SetBar(Regex.IsMatch(r ?? "", "^#[0-9a-fA-F]{6}$") ? ColorTranslator.FromHtml(r) : Theme.Bg(Theme.Dark)); } catch { }
		}
		protected override void Scaled() { Logo = App.Ico("moon.ico", S(18)).ToBitmap(); }
		protected override void ThemeChanged() { var d = Theme.Dark; foreach (var v in new[] { home, site }) if (v != null) { v.DefaultBackgroundColor = Theme.Bg(d); if (v.CoreWebView2 != null) Web.Scheme(v); } if (!siteOn) SetBar(Theme.Bg(d)); Tell(new { dark = d }); }

		/* ---------- 网页程序崩了 ---------- */
		DateTime crashAt; int crashN;
		void Crashed(object o, CoreWebView2ProcessFailedEventArgs e) {
			Log.Write("网页程序停了 " + e.ProcessFailedKind); if ((DateTime.UtcNow - crashAt).TotalMinutes > 3) crashN = 0; crashAt = DateTime.UtcNow; if (++crashN > 5) return;
			if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited) { var url = siteOn ? site?.Source?.ToString() : null; BeginInvoke((Action)(() => Rebuild(url))); }
			else if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { var w = (CoreWebView2)o; Later(300, () => { try { w.Reload(); } catch { } }); }
		}
		async void Rebuild(string url) {
			foreach (var v in new[] { home, site }) if (v != null) { Controls.Remove(v); v.Dispose(); }
			home = site = null; siteTask = null; homeReady = siteOn = homeOn = false; splash.Set(1); pos.Set(0); Invalidate(); Nav(false); SetTitle(App.Name, true); Web.Reset(); await Init(); if (url != null) Go_(url);
		}
		protected override void Dispose(bool d) { if (d) { barPoll.Dispose(); fade.Dispose(); idle.Dispose(); slide.Dispose(); } base.Dispose(d); }
	}

	// 面板里开的新窗口（远程页面、官网的条款这类）
	sealed class PopupForm : FrameForm {
		readonly Rules rules; readonly Action goHome; readonly WebView2 v; readonly BarBtn back, reload;
		public CoreWebView2 Core => v.CoreWebView2;
		public PopupForm(Rules r, Action h, Icon i, Form near) {
			rules = r; goHome = h; Icon = i; back = new BarBtn { Icon = Ic.Back, Tip = "返回", Click = () => { if (Core.CanGoBack) Core.GoBack(); }, On = false }; reload = new BarBtn { Icon = Ic.Refresh, Tip = "刷新", Click = () => Core.Reload() }; Btns.InsertRange(0, new[] { back, reload });
			var wa = Screen.FromControl(near).WorkingArea; int w = Math.Min(S(1000), wa.Width - S(60)), hh = Math.Min(S(720), wa.Height - S(60)); Bounds = new Rectangle(Math.Min(near.Left + S(36), wa.Right - w), Math.Min(near.Top + S(36), wa.Bottom - hh), w, hh); MinimumSize = new Size(360, 400);
			v = new WebView2 { DefaultBackgroundColor = Theme.Bg(Theme.Dark), AllowExternalDrop = false }; Controls.Add(v); SetTitle("", false);
		}
		public async Task Init() {
			await v.EnsureCoreWebView2Async(await Web.Env());
			Web.SetupSite(v, rules, () => { Close(); goHome(); }, async u => { var p = new PopupForm(rules, goHome, Icon, this); await p.Init(); return p.Core; }, () => BeginInvoke((Action)Close));
			Core.DocumentTitleChanged += (o, e) => { SetTitle(Core.DocumentTitle == "about:blank" ? "" : Core.DocumentTitle, false); }; Core.HistoryChanged += (o, e) => { if (back.On != Core.CanGoBack) { back.On = Core.CanGoBack; Place(); } }; Core.WindowCloseRequested += (o, e) => Close();
			Show(); Activate();
		}
		protected override void Place() { base.Place(); if (v != null) v.Bounds = new Rectangle(0, BarPx, ClientSize.Width, Math.Max(0, ClientSize.Height - BarPx)); }
		protected override void ThemeChanged() { v.DefaultBackgroundColor = Theme.Bg(Theme.Dark); SetBar(Theme.Bg(Theme.Dark)); }
		protected override void OnFormClosed(FormClosedEventArgs e) { base.OnFormClosed(e); Dispose(); }
	}

	// 托盘右键菜单，样子跟第一页一套
	static class TrayMenu {
		public static ContextMenuStrip Make(MainForm f) {
			var m = new ContextMenuStrip { ShowImageMargin = false, Renderer = new R(), AutoSize = false };
			void Add(string t, Action a, bool b = false) { var i = new ToolStripMenuItem(t) { AutoSize = false }; i.Click += (o, e) => a(); i.Tag = b; m.Items.Add(i); }
			Add("打开", f.Open, true); Add("路由器列表", f.ShowList); m.Items.Add(new ToolStripSeparator()); Add("检查更新", f.CheckUpdate); Add("设置", f.Settings); m.Items.Add(new ToolStripSeparator()); Add("退出", f.Quit);
			m.Opening += (o, e) => { // 大小自己算：按现在的缩放
				var d = Theme.Dark; float k = m.DeviceDpi / 96f; int w = (int)(180 * k), y = 0; m.SuspendLayout(); m.BackColor = Theme.Card(d); m.Padding = new Padding(0, (int)(6 * k), 0, (int)(6 * k));
				foreach (ToolStripItem i in m.Items) { i.Margin = Padding.Empty; i.AutoSize = false; if (i is ToolStripMenuItem) { i.Font = Theme.Font(13.5f * k, (bool)i.Tag); i.ForeColor = Theme.Text(d); i.Size = new Size(w, (int)(34 * k)); } else i.Size = new Size(w, (int)(11 * k)); y += i.Height; }
				m.Size = new Size(w, y + 2 * (int)(6 * k)); m.ResumeLayout(true);
			};
			m.Opened += (o, e) => { Win32.Dwm(m.Handle, 33, 2); Win32.Dwm(m.Handle, 20, Theme.Dark ? 1 : 0); }; // Windows 11 的圆角
			return m;
		}
		sealed class R : ToolStripRenderer {
			protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) { using (var b = new SolidBrush(Theme.Card(Theme.Dark))) e.Graphics.FillRectangle(b, e.AffectedBounds); }
			protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e) { if (Environment.OSVersion.Version.Build < 22000) using (var p = new Pen(Theme.Mix(Theme.Card(Theme.Dark), Theme.Text(Theme.Dark), .14f))) e.Graphics.DrawRectangle(p, 0, 0, e.ToolStrip.Width - 1, e.ToolStrip.Height - 1); }
			protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e) {
				if (!e.Item.Selected) return; var g = e.Graphics; g.SmoothingMode = System.Drawing.Drawing2D.SmoothingMode.AntiAlias; float k = e.ToolStrip.DeviceDpi / 96f;
				using (var p = Theme.Round(new RectangleF(6 * k, k, e.ToolStrip.Width - 12 * k - 1, e.Item.Height - 2 * k), 7 * k)) using (var b = new SolidBrush(Theme.Mix(Theme.Card(Theme.Dark), Theme.Text(Theme.Dark), .07f))) g.FillPath(b, p);
			}
			protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e) { float k = e.ToolStrip.DeviceDpi / 96f; TextRenderer.DrawText(e.Graphics, e.Text, e.TextFont, new Rectangle((int)(20 * k), 0, e.Item.Width - (int)(26 * k), e.Item.Height), e.Item.ForeColor, TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.NoPrefix); }
			protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e) { float k = e.ToolStrip.DeviceDpi / 96f; using (var p = new Pen(Theme.Mix(Theme.Card(Theme.Dark), Theme.Text(Theme.Dark), .1f))) e.Graphics.DrawLine(p, 16 * k, e.Item.Height / 2f, e.ToolStrip.Width - 16 * k, e.Item.Height / 2f); }
		}
	}
}
