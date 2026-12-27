// 在家里网络里找路由器面板：问一下网关的 906 端口（被占用时装在 9906、19906）。只发现，不登录。跟安卓 MainActivity.discover 一样
using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;

namespace RouterPanel {
	static class Discover {
		static readonly int[] Ports = { 906, 9906, 19906 };
		public static async Task<List<string>> Find() {
			var ips = new List<string>();
			try {
				foreach (var n in NetworkInterface.GetAllNetworkInterfaces()) {
					if (n.OperationalStatus != OperationalStatus.Up || n.NetworkInterfaceType == NetworkInterfaceType.Loopback || n.NetworkInterfaceType == NetworkInterfaceType.Tunnel || n.NetworkInterfaceType == NetworkInterfaceType.Ppp) continue;
					foreach (var g in n.GetIPProperties().GatewayAddresses) { var ip = g.Address.ToString(); if (Rules.LanHost(ip) && !ips.Contains(ip)) ips.Add(ip); }
				}
			} catch (Exception e) { Log.Write("找网关", e); }
			var r = await Task.WhenAll(ips.Take(4).Select(One)); return r.Where(x => x != null).ToList();
		}
		static async Task<string> One(string ip) { foreach (var p in Ports) if (await Probe(ip, p)) return "http://" + ip + ":" + p + "/panel/"; return null; }
		// 直接连端口要首页，看是不是路由器面板
		static async Task<bool> Probe(string ip, int port) {
			using (var c = new TcpClient()) {
				try {
					var t = c.ConnectAsync(ip, port); if (await Task.WhenAny(t, Task.Delay(1500)) != t) { t.ContinueWith(x => x.Exception, TaskContinuationOptions.OnlyOnFaulted).Forget(); return false; } await t;
					var s = c.GetStream(); var q = Encoding.ASCII.GetBytes($"GET /panel/ HTTP/1.0\r\nHost: {ip}:{port}\r\nConnection: close\r\n\r\n"); await s.WriteAsync(q, 0, q.Length);
					var b = new byte[65536]; int len = 0; var end = Task.Delay(2500);
					while (len < b.Length) { var rd = s.ReadAsync(b, len, b.Length - len); if (await Task.WhenAny(rd, end) != rd) { rd.ContinueWith(x => x.Exception, TaskContinuationOptions.OnlyOnFaulted).Forget(); break; } var n = await rd; if (n <= 0) break; len += n; }
					var h = Encoding.UTF8.GetString(b, 0, len); return h.StartsWith("HTTP/1.", StringComparison.Ordinal) && h.Contains("RP_EDGE");
				} catch { return false; }
			}
		}
	}
	static class TaskX { public static async void Forget(this Task t) { try { await t; } catch (Exception e) { Log.Write("后台的事", e); } } }
}
