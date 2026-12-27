// 存在这台电脑上的东西：路由器列表（DPAPI 加密，只有这个 Windows 用户能解开）、设置、窗口位置。登录密钥不在这里
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Web.Script.Serialization;

namespace RouterPanel {
	static class Json {
		public static string To(object o) => new JavaScriptSerializer { MaxJsonLength = 4 << 20 }.Serialize(o);
		public static object From(string s) { try { return new JavaScriptSerializer { MaxJsonLength = 4 << 20, RecursionLimit = 20 }.DeserializeObject(s ?? ""); } catch { return null; } }
		public static string Str(object o, string k) => o is Dictionary<string, object> d && d.TryGetValue(k, out var v) ? v as string ?? "" : "";
		public static long Num(object o, string k) { try { return o is Dictionary<string, object> d && d.TryGetValue(k, out var v) && v != null && !(v is string) ? Convert.ToInt64(v) : 0; } catch { return 0; } }
		public static bool Is(object o, string k) => o is Dictionary<string, object> d && d.TryGetValue(k, out var v) && v is bool b && b;
	}

	sealed class Router { public string Url, Name; public long At; }

	sealed class Store {
		static readonly byte[] Salt = Encoding.UTF8.GetBytes("OpenWrt AI Panel routers v1");
		readonly string dir; List<Router> list;
		public Store(string dataDir) { dir = dataDir; Directory.CreateDirectory(dir); Load(); LoadSet(); }
		public static long Now => DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();

		/* ---------- 路由器列表 ---------- */
		public IReadOnlyList<Router> Routers => list;
		void Load() {
			try { list = Clean(Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(P("routers.dat")), Salt, DataProtectionScope.CurrentUser))); }
			catch { list = new List<Router>(); }
		}
		// 第一页存回来的、硬盘上读出来的都过一遍：只收 https 的 /panel/ 和家里地址的 /panel/，名字最多 40 个字，最多 50 台
		public static List<Router> Clean(string json) {
			var o = new List<Router>();
			foreach (var x in (Json.From(json) as object[] ?? new object[0]).Take(200)) {
				var u = Rules.Parse(Json.Str(x, "url")); if (u == null || !(u.Scheme == "https" || Rules.LanUrl(u)) || u.AbsolutePath != "/panel/" || u.Query != "" || u.Fragment != "") continue;
				var url = Rules.Origin(u) + "/panel/"; if (o.Any(r => r.Url == url)) continue;
				var n = Json.Str(x, "name").Trim(); if (n.Length > 40) n = n.Substring(0, 40);
				o.Add(new Router { Url = url, Name = n == "" ? u.Host : n, At = Json.Num(x, "at") });
				if (o.Count >= 50) break;
			}
			return o;
		}
		public string RoutersJson() => Json.To(list.Select(r => new Dictionary<string, object> { ["url"] = r.Url, ["name"] = r.Name, ["at"] = r.At }).ToArray());
		public void SetRouters(string json) { list = Clean(json); SaveRouters(); }
		// 打开过的面板记进列表；已经有的只更新时间
		public void Remember(string key) {
			var r = list.FirstOrDefault(x => x.Url == key);
			if (r != null) r.At = Now; else { if (list.Count >= 50) return; list.Add(new Router { Url = key, Name = new Uri(key).Host, At = Now }); }
			SaveRouters();
		}
		public string NameOf(string url) { var u = Rules.Parse(url); return u == null ? null : list.FirstOrDefault(r => r.Url == Rules.Origin(u) + "/panel/")?.Name; }
		void SaveRouters() => Write("routers.dat", ProtectedData.Protect(Encoding.UTF8.GetBytes(RoutersJson()), Salt, DataProtectionScope.CurrentUser));

		/* ---------- 设置 ---------- */
		public string Close = "";            // 关闭窗口时：tray 最小化到托盘，exit 退出程序，空的是还没问过
		public int[] Bounds; public bool Max; // 窗口上次的位置
		void LoadSet() {
			object s = null; try { s = Json.From(File.ReadAllText(P("settings.json"))); } catch { }
			var c = Json.Str(s, "close"); Close = c == "tray" || c == "exit" ? c : ""; Max = Json.Is(s, "max");
			if (s is Dictionary<string, object> d && d.TryGetValue("bounds", out var b) && b is object[] a && a.Length == 4 && a.All(x => x is int)) Bounds = a.Cast<int>().ToArray();
		}
		public void SaveSet() => Write("settings.json", Encoding.UTF8.GetBytes(Json.To(new Dictionary<string, object> { ["close"] = Close, ["max"] = Max, ["bounds"] = Bounds })));

		string P(string f) => Path.Combine(dir, f);
		// 先写到旁边再换过去：写到一半断电也不会丢原来的
		void Write(string f, byte[] b) {
			try { var t = P(f + ".tmp"); File.WriteAllBytes(t, b); if (File.Exists(P(f))) File.Replace(t, P(f), null); else File.Move(t, P(f)); }
			catch (Exception e) { Log.Write("存不了 " + f, e); }
		}
	}

	static class Log {
		public static string File;
		// 只记出错的种类和位置，不记网址（专属网址、登录密钥都在网址里）
		public static void Write(string what, Exception e = null) {
			try { if (File == null) return; var fi = new FileInfo(File); if (fi.Exists && fi.Length > 200000) fi.Delete(); System.IO.File.AppendAllText(File, $"{DateTime.Now:yyyy-MM-dd HH:mm:ss} {what}{(e == null ? "" : " " + e.GetType().Name + " " + e.HResult.ToString("X8") + " " + new System.Diagnostics.StackTrace(e, false).ToString().Split('\n')[0].Trim())}\r\n"); } catch { }
		}
	}
}
