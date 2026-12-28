// 哪些网址能在程序里打开、哪些交给系统浏览器、哪些一律不开。只有规则，不碰界面和系统，test/unit 里逐条测
using System;
using System.Collections.Generic;
using System.Linq;
using System.Text.RegularExpressions;

namespace RouterPanel {
	enum Go { Inside, Browser, Home, Block }

	sealed class Rules {
		public const string HomeHost = "home.invalid", HomeUrl = "https://home.invalid/";
		readonly string hub;                       // 官网域名
		readonly Func<IEnumerable<string>> saved;  // 已保存的路由器网址
		readonly HashSet<string> opened = new HashSet<string>(StringComparer.OrdinalIgnoreCase); // 这次运行里从第一页点开的（新加的自建版，还没存进列表）

		public Rules(string hubUrl, Func<IEnumerable<string>> savedRouters) { hub = Uri.TryCreate(hubUrl ?? "", UriKind.Absolute, out var u) && u.Scheme == "https" ? u.IdnHost.ToLowerInvariant() : null; saved = savedRouters; }

		// 家里局域网的私有地址（只认写成 IPv4 的）
		public static bool LanHost(string h) {
			var m = Regex.Match(h ?? "", @"^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$"); if (!m.Success) return false;
			var p = Enumerable.Range(1, 4).Select(i => int.Parse(m.Groups[i].Value)).ToArray(); if (p.Any(x => x > 255)) return false;
			return p[0] == 10 || (p[0] == 192 && p[1] == 168) || (p[0] == 172 && p[1] >= 16 && p[1] <= 31);
		}
		// 带用户名密码的网址（https://官网@坏网站/）一律当没写对
		public static Uri Parse(string s) => Uri.TryCreate((s ?? "").Trim(), UriKind.Absolute, out var u) && string.IsNullOrEmpty(u.UserInfo) ? u : null;
		public static string Origin(Uri u) => u.Scheme + "://" + u.Authority;

		public bool IsHub(Uri u) => u != null && hub != null && u.Scheme == "https" && u.IsDefaultPort && u.IdnHost.ToLowerInvariant() == hub;
		public bool Allowed(Uri u) {
			if (u == null || u.Scheme != "https") return false;
			var h = u.IdnHost.ToLowerInvariant();
			if (hub != null && (h == hub || h.EndsWith("." + hub, StringComparison.Ordinal))) return true;
			if (opened.Contains(Origin(u))) return true;
			return saved().Select(Parse).Any(x => x != null && x.Scheme == "https" && string.Equals(Origin(x), Origin(u), StringComparison.OrdinalIgnoreCase));
		}
		public static bool LanUrl(Uri u) => u != null && u.Scheme == "http" && LanHost(u.Host);
		static bool PanelPath(Uri u) => u.AbsolutePath == "/panel" || u.AbsolutePath.StartsWith("/panel/", StringComparison.Ordinal);

		// 官网的「允许 App 登录」页：一定在系统浏览器里打开（那里有登录状态，程序里没有密码框）
		bool AuthPage(Uri u) => IsHub(u) && u.AbsolutePath == "/app" && Regex.IsMatch(u.Query, @"[?&]ok=");

		// 网页自己要跳的（面板、官网里点的链接）
		public Go Nav(string url) {
			if (url == "about:blank") return Go.Inside; // 面板开「远程页面」时先开一个空白窗口，几秒后再跳
			if ((url ?? "").StartsWith("blob:", StringComparison.Ordinal)) { var o = Parse(url.Substring(5)); return Allowed(o) || LanUrl(o) ? Go.Inside : Go.Block; } // 网页自己生成的文件，看是哪个网站的
			var u = Parse(url); if (u == null) return Go.Block;
			if (u.Scheme == "routerpanel") return u.Host == "home" ? Go.Home : Go.Block; // 面板侧边栏「切换路由器」
			if (AuthPage(u)) return Go.Browser;
			if (Allowed(u) || LanUrl(u)) return Go.Inside;
			return Outside(u) ? Go.Browser : Go.Block;
		}
		// 网页交给程序的话（routerpanel://name、widget）。只有官网能说名字，只有面板能交钥匙；说的只能是自己管得着的那台。不是这种返回 null
		public (string op, string key, string val)? Said(string from, string url) {
			var u = Parse(url); if (u == null || u.Scheme != "routerpanel" || (u.Host != "name" && u.Host != "widget")) return null; var f = Parse(from);
			string Q(string k) { var m = Regex.Match(u.Query, "[?&]" + k + "=([^&]*)"); return m.Success ? Uri.UnescapeDataString(m.Groups[1].Value.Replace('+', ' ')) : ""; }
			if (u.Host == "name" && IsHub(f)) { var k = PanelKey("https://" + Q("h") + "/panel/"); return k == null || !new Uri(k).Host.EndsWith("." + hub, StringComparison.OrdinalIgnoreCase) ? ("", "", "") : ("name", k, Q("n")); }
			if (u.Host == "widget") { var k = PanelKey(from); if (k != null) return ("widget", k, Q("k")); }
			return ("", "", "");
		}
		// 第一页点的（人点的，比网页自己跳的宽一点：还没存过的面板地址也能开，开了记住这一次）
		public Go FromHome(string url) {
			var u = Parse(url); if (u == null) return Go.Block;
			if (AuthPage(u)) return Go.Browser;
			if (Allowed(u) || (LanUrl(u) && PanelPath(u))) return Go.Inside;
			if (u.Scheme == "https" && PanelPath(u)) { opened.Add(Origin(u)); return Go.Inside; }
			return Outside(u) ? Go.Browser : Go.Block;
		}
		// 能交给系统浏览器的只有 http 和 https：file:、ms-settings: 这类会打开电脑上的东西，一律不行
		public static bool Outside(Uri u) => u != null && (u.Scheme == "https" || u.Scheme == "http") && u.Host.Length > 0;

		// 要不要记进列表：面板页面打开成功以后，只记到 /panel/ 为止（后面的登录密钥不记）。不该记的返回 null
		public string PanelKey(string url) {
			var u = Parse(url); if (u == null || !PanelPath(u) || !(Allowed(u) || LanUrl(u)) || IsHub(u)) return null;
			return Origin(u) + "/panel/";
		}
		// http 请求（图片、接口都算）：只给家里的地址
		public static bool HttpOk(string url) { var u = Parse(url); return u != null && (u.Scheme != "http" || LanHost(u.Host)); }
		// 定位、剪贴板、通知：只有面板和官网能问
		public bool CanAsk(string url) { var u = Parse(url); return Allowed(u) && (IsHub(u) || PanelPath(u)); }
	}
}
