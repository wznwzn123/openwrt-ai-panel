// 在家直接连路由器（跟安卓 MainActivity 的 RPLan 一样，用户 12/28）：面板开在专属网址（走隧道），电脑连着家里网络时，
// 面板把只读的请求交给这里，直接发到家里地址 http://路由器:906/cgi-bin/mcp/pass，少走一趟隧道。
// 是不是这台路由器、哪些能走家里，都由面板和路由器把关（30-core.js、36-lan.uc）。这里只管：
//   · 只认面板的专属网址（官网、远程页面、别的网站都不理）
//   · 只能发到家里局域网的私有地址，只能发 pass 和 lan 两个地址；pass 每一个都要带通行证，lan 只能问 lan_hi
//   · 不走系统代理；电脑没连着局域网时当场回连不上
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;

namespace RouterPanel {
	static class Lan {
		// 面板网页里的 window.RPLan：跟安卓那个用法一样，面板一行都不用分开写
		public const string Js = "(function(){if(window!==top||location.protocol!=='https:'||!/^\\/panel(\\/|$)/.test(location.pathname)||!window.chrome||!chrome.webview)return;var w=chrome.webview,p={onmessage:null,postMessage:function(s){w.postMessage({lan:String(s)})}};w.addEventListener('message',function(e){var d=e.data;if(d&&typeof d.lan==='string'&&p.onmessage)p.onmessage({data:d.lan})});Object.defineProperty(window,'RPLan',{value:p})})()";
		static Lan() { ServicePointManager.DefaultConnectionLimit = Math.Max(8, ServicePointManager.DefaultConnectionLimit); }

		// 电脑现在连着家里那种网络（Wi-Fi 或网线，网关是私有地址）
		public static bool Up() {
			try { return NetworkInterface.GetAllNetworkInterfaces().Any(n => n.OperationalStatus == OperationalStatus.Up && (n.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 || n.NetworkInterfaceType == NetworkInterfaceType.Ethernet || n.NetworkInterfaceType == NetworkInterfaceType.GigabitEthernet) && n.GetIPProperties().GatewayAddresses.Any(g => Rules.LanHost(g.Address.ToString()))); } catch { return false; }
		}
		public static bool BodyOk(string path, string body) {
			var o = Json.From(body); if (path == "lan") return Json.Str(o, "method") == "panel/lan_hi"; if (path != "pass") return false;
			var a = o as object[] ?? (o is Dictionary<string, object> ? new[] { o } : null); if (a == null || a.Length == 0 || a.Length > 30) return false;
			return a.All(x => Regex.IsMatch(Json.Str(x, "pass"), "^[a-z0-9]{32}$") && Json.Str(x, "method").StartsWith("panel/", StringComparison.Ordinal));
		}
		static string Out(long id, int st, string body) => Json.To(new Dictionary<string, object> { ["id"] = id, ["st"] = st, ["body"] = body });
		public static async Task<string> Ask(string msg, string ua) {
			var m = msg.Length > 300000 ? null : Json.From(msg); if (m == null) return null; long id = Json.Num(m, "id"); if (Json.Str(m, "op") == "wifi") { var w = await Task.Run((Func<bool>)Up); return Json.To(new Dictionary<string, object> { ["id"] = id, ["wifi"] = w }); }
			string ip = Json.Str(m, "ip"), path = Json.Str(m, "path"), body = Json.Str(m, "body"); long port = Json.Num(m, "port"), tmo = Math.Max(1000, Math.Min(30000, Json.Num(m, "tmo")));
			if (!Rules.LanHost(ip) || port <= 0 || port > 65535 || body.Length > 262144 || !BodyOk(path, body)) return Out(id, 0, "");
			return await Task.Run(() => Post(id, "http://" + ip + ":" + port + "/cgi-bin/mcp/" + path, body, (int)tmo, ua));
		}
		static string Post(long id, string url, string body, int tmo, string ua) {
			HttpWebRequest q = null; try {
				if (!Up()) return Out(id, 0, "");
				q = (HttpWebRequest)WebRequest.Create(url); q.Proxy = null; q.Method = "POST"; q.ContentType = "application/json"; q.Accept = "application/json"; q.UserAgent = ua; q.AllowAutoRedirect = false; q.Timeout = q.ReadWriteTimeout = tmo; q.ServicePoint.Expect100Continue = false;
				var b = Encoding.UTF8.GetBytes(body); q.ContentLength = b.Length; using (var o = q.GetRequestStream()) o.Write(b, 0, b.Length);
				HttpWebResponse r; try { r = (HttpWebResponse)q.GetResponse(); } catch (WebException e) when (e.Response is HttpWebResponse x) { r = x; }
				using (r) using (var s = r.GetResponseStream()) using (var t = new MemoryStream()) { var k = new byte[16384]; int n; while ((n = s.Read(k, 0, k.Length)) > 0) { t.Write(k, 0, n); if (t.Length > 4 << 20) { q.Abort(); return Out(id, 0, ""); } } return Out(id, (int)r.StatusCode, Encoding.UTF8.GetString(t.ToArray())); }
			} catch { try { q?.Abort(); } catch { } return Out(id, 0, ""); }
		}
	}
}
