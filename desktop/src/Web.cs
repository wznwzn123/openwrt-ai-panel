// 网页窗口的统一设置：第一页、面板和官网、弹出来的小窗口都从这里过。远程网页（site）碰不到程序和电脑上的任何东西
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace RouterPanel {
	static class Web {
		static Task<CoreWebView2Environment> env;
		public static Task<CoreWebView2Environment> Env() => env ?? (env = Make());
		public static void Reset() { env = null; }
		// 上一次的网页程序卡着不退，占住了我们的数据目录：只关掉用我们这个目录的那几个（同一时间只会有一个本程序在跑）
		public static void Free() {
			try {
				var dir = Path.Combine(App.DataDir, "web") + "\\"; using (var q = new System.Management.ManagementObjectSearcher("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name='msedgewebview2.exe'")) foreach (System.Management.ManagementObject o in q.Get()) using (o) {
					if ((o["CommandLine"] as string ?? "").IndexOf(dir, StringComparison.OrdinalIgnoreCase) < 0) continue;
					try { using (var p = System.Diagnostics.Process.GetProcessById(Convert.ToInt32(o["ProcessId"]))) p.Kill(); } catch { }
				}
			} catch (Exception e) { Log.Write("关掉旧的网页程序", e); }
		}
		static async Task<CoreWebView2Environment> Make() {
			var o = new CoreWebView2EnvironmentOptions(null, "zh-CN"); // 下载、右键菜单、权限询问用中文
			try { o.EnableTrackingPrevention = false; } catch { }
			try { o.ScrollBarStyle = CoreWebView2ScrollbarStyle.FluentOverlay; } catch { } // 细的滚动条，不占地方
			try { o.IsCustomCrashReportingEnabled = true; } catch { } // 崩溃记录留在自己电脑上，不发给微软
#if PCTEST
			o.AdditionalBrowserArguments = "--remote-debugging-port=9222"; // 只有自检的包有，正式包里没有这一句
#endif
			return await CoreWebView2Environment.CreateAsync(null, Path.Combine(App.DataDir, "web"), o);
		}
		static void Try(Action a) { try { a(); } catch (Exception e) when (e is NotImplementedException || e is InvalidCastException || e is System.Runtime.InteropServices.COMException) { } } // 电脑上的 WebView2 太旧，没有这一项

		static void Common(WebView2 v) {
			var w = v.CoreWebView2; var s = w.Settings;
			s.AreHostObjectsAllowed = false; s.AreDevToolsEnabled = false; s.IsStatusBarEnabled = false; s.IsBuiltInErrorPageEnabled = false;
			Try(() => s.IsPasswordAutosaveEnabled = false); Try(() => s.IsGeneralAutofillEnabled = false); Try(() => s.IsSwipeNavigationEnabled = false);
			Try(() => s.IsReputationCheckingRequired = false); // 不把打开的网址（路由器专属网址）发给微软检查，程序里本来就只开名单里的网站
			Scheme(v);
			w.ServerCertificateErrorDetected += (o, e) => e.Action = CoreWebView2ServerCertificateErrorAction.Cancel;
			Try(() => w.LaunchingExternalUriScheme += (o, e) => e.Cancel = true); // mailto:、ms-settings: 这类一律不启动
			Try(() => w.ContextMenuRequested += Menu);
		}
		// 网页的浅色、深色跟着 Windows（面板自己选过的以面板为准）
		public static void Scheme(WebView2 v) { Try(() => v.CoreWebView2.Profile.PreferredColorScheme = Theme.Dark ? CoreWebView2PreferredColorScheme.Dark : CoreWebView2PreferredColorScheme.Light); }
		// 右键菜单只留复制、粘贴这类，去掉「查看源代码」「另存为」「打印」；没东西可点时不弹
		static readonly HashSet<string> Keep = new HashSet<string> { "undo", "redo", "cut", "copy", "paste", "pasteAndMatchStyle", "selectAll", "copyLinkLocation", "copyImage", "saveImageAs" };
		static void Menu(object o, CoreWebView2ContextMenuRequestedEventArgs e) {
			var t = e.ContextMenuTarget; if (!t.IsEditable && !t.HasSelection && !t.HasLinkUri && !t.HasSourceUri) { e.Handled = true; return; }
			var m = e.MenuItems; for (int i = m.Count - 1; i >= 0; i--) if (!Keep.Contains(m[i].Name)) m.RemoveAt(i); if (m.Count == 0) e.Handled = true;
		}

		/* ---------- 第一页：内容编在程序里，用一个不会真的存在的地址给它 ---------- */
		public static void SetupHome(WebView2 v, Func<string> state, Action<object> msg, Action<string> outside) {
			Common(v); var w = v.CoreWebView2; var s = w.Settings; s.IsWebMessageEnabled = true; Try(() => s.AreBrowserAcceleratorKeysEnabled = false); s.IsZoomControlEnabled = false;
			string html = App.Res("home.html"), csp = App.Res("home.csp");
			w.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
			w.WebResourceRequested += (o, e) => {
				if (e.Request.Uri != Rules.HomeUrl) { e.Response = w.Environment.CreateWebResourceResponse(null, 404, "Not Found", ""); return; }
				var page = html.Replace("/*STATE*/", state().Replace("<", "\\u003c")); // 列表里的名字带 < 也跳不出去
				e.Response = w.Environment.CreateWebResourceResponse(new MemoryStream(Encoding.UTF8.GetBytes(page)), 200, "OK", "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: no-referrer\r\nContent-Security-Policy: " + csp);
			};
			w.NavigationStarting += (o, e) => { if (e.Uri == Rules.HomeUrl) return; e.Cancel = true; outside(e.Uri); };
			w.NewWindowRequested += (o, e) => { e.Handled = true; outside(e.Uri); };
			w.PermissionRequested += (o, e) => e.State = e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead && e.Uri.StartsWith(Rules.HomeUrl, StringComparison.Ordinal) ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny; // 「粘贴登录地址」
			w.DownloadStarting += (o, e) => e.Cancel = true;
			w.WebMessageReceived += (o, e) => { if (e.Source != Rules.HomeUrl) return; var m = Json.From(e.WebMessageAsJson); if (m is Dictionary<string, object>) msg(m); };
		}

		/* ---------- 面板、官网、小窗口 ---------- */
		// said：网页交给程序的话；lan：在家直接连路由器，只有主窗口开
		public static void SetupSite(WebView2 v, Rules rules, Action goHome, Func<string, Task<CoreWebView2>> popup, Action emptied, Action<string, string, string> said = null) {
			Common(v); var w = v.CoreWebView2; var s = w.Settings; s.IsWebMessageEnabled = said != null; string ua = s.UserAgent + " RouterPanelPC/" + App.Version; s.UserAgent = ua;
			if (said != null) {
				w.AddScriptToExecuteOnDocumentCreatedAsync(Lan.Js).Forget();
				w.WebMessageReceived += async (o, e) => { // 只认面板的专属网址（主页面，里面嵌的网页到不了这里）
					var f = Rules.Parse(e.Source); if (f == null || f.Scheme != "https" || rules.PanelKey(e.Source) == null) return; string m = null; try { m = Json.Str(Json.From(e.WebMessageAsJson), "lan"); } catch { } if (string.IsNullOrEmpty(m)) return;
					var r = await Lan.Ask(m, ua); if (r != null) try { if (Rules.Parse(w.Source) is Uri n && Rules.Origin(n) == Rules.Origin(f)) w.PostWebMessageAsJson(Json.To(new Dictionary<string, object> { ["lan"] = r })); } catch { }
				};
			}
			bool any = false; // 这个窗口里打开过东西没有
			w.NavigationStarting += (o, e) => {
				var y = rules.Said(w.Source, e.Uri); if (y != null) { e.Cancel = true; if (y.Value.op != "") said?.Invoke(y.Value.op, y.Value.key, y.Value.val); return; }
				var g = rules.Nav(e.Uri); if (g == Go.Inside) { if (e.Uri != "about:blank") any = true; s.UserAgent = ua; Try(() => e.RequestHeaders.SetHeader("User-Agent", ua)); return; } // 新开的小窗口第一次会用回浏览器自己的标识，这里再写一次
				e.Cancel = true; if (g == Go.Home) goHome(); else if (g == Go.Browser) App.Browser(e.Uri);
				if (!any) emptied?.Invoke();
			};
			w.NewWindowRequested += async (o, e) => {
				var g = rules.Nav(e.Uri); e.Handled = true; if (g == Go.Browser) App.Browser(e.Uri); else if (g == Go.Home) goHome(); if (g != Go.Inside) return;
				var d = e.GetDeferral(); try { var n = await popup(e.Uri); if (n != null) e.NewWindow = n; } catch (Exception x) { Log.Write("开不了小窗口", x); } finally { d.Complete(); }
			};
			w.AddWebResourceRequestedFilter("http://*", CoreWebView2WebResourceContext.All); // http 只给家里的地址
			w.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.Document); // 整页跳走的：上面取消了，请求可能已经开始发了，这里再拦一道（12/28 自检看到的）
			w.WebResourceRequested += (o, e) => { if (!Rules.HttpOk(e.Request.Uri) || (e.ResourceContext == CoreWebView2WebResourceContext.Document && rules.Nav(e.Request.Uri) != Go.Inside)) e.Response = w.Environment.CreateWebResourceResponse(null, 403, "Forbidden", ""); };
			w.PermissionRequested += (o, e) => {
				var k = e.PermissionKind; bool can = k == CoreWebView2PermissionKind.Geolocation || k == CoreWebView2PermissionKind.ClipboardRead || k == CoreWebView2PermissionKind.Notifications || (int)k == 7; // 7：一次下载好几个文件
				if (!can || !rules.CanAsk(w.Source) || Rules.Parse(e.Uri) == null || Rules.Origin(Rules.Parse(e.Uri)) != Rules.Origin(Rules.Parse(w.Source))) e.State = CoreWebView2PermissionState.Deny; // 能问的照样弹窗问一次
			};
		}
	}
}
