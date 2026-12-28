// 鼠标停在托盘图标上显示网速（用户 12/28）。用路由器发的只能看网速和在线设备数的钥匙（跟安卓桌面小组件一样），平时一次都不问，鼠标停上去才问
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Globalization;
using System.Linq;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace RouterPanel {
	sealed class Speed {
		readonly NotifyIcon tray; readonly Store store; readonly Timer t = new Timer { Interval = 2500 }; Point at; DateTime until; bool busy; int gen;
		static readonly HttpClient http = new HttpClient { Timeout = TimeSpan.FromSeconds(12) };
		public Speed(NotifyIcon n, Store s) { tray = n; store = s; n.MouseMove += (o, e) => Over(); t.Tick += (o, e) => { if (Cursor.Position != at || DateTime.UtcNow > until) Stop(); else Ask().Forget(); }; }
		// 鼠标在图标上动一下系统叫一次；停着不动时每 2.5 秒刷新，移开或者停了一分钟就不问了
		void Over() { at = Cursor.Position; until = DateTime.UtcNow.AddMinutes(1); if (t.Enabled) return; if (Pick() == null) return; t.Start(); Ask().Forget(); }
		void Stop() { t.Stop(); gen++; Set(App.Name); }
		Router Pick() => store.Routers.Where(r => Store.KeyOk(r.Key)).OrderByDescending(r => r.At).FirstOrDefault();
		async Task Ask() {
			if (busy) return; var r = Pick(); if (r == null) return; busy = true; int g = gen;
			try {
				var q = new HttpRequestMessage(HttpMethod.Post, r.Url.Substring(0, r.Url.Length - "/panel/".Length) + "/cgi-bin/mcp/widget") { Content = new StringContent(Json.To(new Dictionary<string, object> { ["jsonrpc"] = "2.0", ["id"] = 1, ["method"] = "panel/widget", ["params"] = new Dictionary<string, object> { ["k"] = r.Key }, ["client"] = "panel" }), Encoding.UTF8, "application/json") };
				q.Headers.TryAddWithoutValidation("User-Agent", "RouterPanelPC/" + App.Version + " widget"); var b = await Task.Run(async () => { using (var s = await http.SendAsync(q)) return s.IsSuccessStatusCode ? await s.Content.ReadAsStringAsync() : null; }); if (b == null || g != gen) return;
				var o = Json.From(b) as Dictionary<string, object>; object e = null, v = null; if (o == null) return; if (o.TryGetValue("error", out e) && e != null) { if (Json.Str(e, "message").Contains("失效")) store.SetKey(r.Url, "-"); Set(App.Name); return; } // 在「已登录的设备」里移除了：记下来，不再自己要
				if (o.TryGetValue("result", out v)) Set(Text(r.Name, Val(v, "rx"), Val(v, "tx")));
			} catch { if (g == gen) Set(App.Name); } finally { busy = false; }
		}
		static double Val(object o, string k) { try { return o is Dictionary<string, object> d && d.TryGetValue(k, out var v) && v != null ? Convert.ToDouble(v, CultureInfo.InvariantCulture) : -1; } catch { return -1; } }
		// 跟面板首页一个写法：Mbps、Kbps
		public static string Fmt(double b) { if (b < 0) return "—"; var k = b * 8 / 1000; return k >= 1000 ? (k / 1000).ToString(k >= 100000 ? "0" : "0.0", CultureInfo.InvariantCulture) + " Mbps" : Math.Round(k).ToString("0", CultureInfo.InvariantCulture) + " Kbps"; }
		public static string Text(string name, double rx, double tx) { if (rx < 0 && tx < 0) return App.Name; if (name.Length > 24) name = name.Substring(0, 23) + "…"; return name + "\n↓ " + Fmt(rx) + "  ↑ " + Fmt(tx); }
		void Set(string s) { try { if (s.Length > 63) s = s.Substring(0, 63); if (tray.Text != s) tray.Text = s; } catch { } }
	}
}
