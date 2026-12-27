// 自己更新。官网给一份说明书（版本、大小、SHA-256、更新内容）和签名；签名对、版本更新、安装包的 SHA-256 对，三样都过才装。
// 官网或者下载中转被人控制了，也没法让程序装上改过的安装包（私钥只在 GitHub 的发布配置里）
using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading.Tasks;

namespace RouterPanel {
	sealed class Updater {
		readonly string dir = Path.Combine(App.DataDir, "update"); Task<bool> dl; public UpdInfo New; public bool Ready;
		static readonly HttpClient http = new HttpClient { Timeout = TimeSpan.FromMinutes(20) };
		string FileOf(UpdInfo u) => Path.Combine(dir, "OpenWrt-AI-Panel-Setup-" + u.Ver + ".exe");
		// 问官网。连不上抛出去（手动查时要告诉用户）；没有新的返回 null
		public async Task<UpdInfo> Ask() {
			if (App.Hub == "" || App.UpdPub == "") return null;
			// 联网一律放到别的线程：第一次联网时系统要找代理，会停好几秒，放在界面线程上整个窗口就没反应了（12/28 自检抓到的）
			var t = await Task.Run(async () => {
				using (var c = new System.Threading.CancellationTokenSource(20000)) using (var r = await http.GetAsync(App.Hub + "/api/pc/version", HttpCompletionOption.ResponseHeadersRead, c.Token)) {
					if (r.StatusCode == System.Net.HttpStatusCode.NotFound) return null; r.EnsureSuccessStatusCode(); return r.Content.Headers.ContentLength > 65536 ? null : await r.Content.ReadAsStringAsync();
				}
			});
			if (t == null) return null; var u = UpdInfo.Check(t, App.UpdPub, App.Version, out var good); if (!good) throw new InvalidDataException(); if (u == null) return null; if (New == null || New.Ver != u.Ver || New.Sha != u.Sha) { New = u; Ready = false; dl = null; } return New;
		}
		public Task<bool> Fetch() { if (dl == null || (dl.IsCompleted && !(dl.Status == TaskStatus.RanToCompletion && dl.Result))) { var u = New; dl = Task.Run(() => Down(u)); } return dl; }
		async Task<bool> Down(UpdInfo u) {
			try {
				Directory.CreateDirectory(dir); var f = FileOf(u); foreach (var x in Directory.GetFiles(dir)) if (x != f) try { File.Delete(x); } catch { }
				if (File.Exists(f)) { using (var s = Open(f)) if (Same(s, u)) return Ready = true; File.Delete(f); }
				var part = f + ".part"; using (var r = await http.GetAsync(App.Hub + "/app/pc-setup.exe?v=" + u.Ver, HttpCompletionOption.ResponseHeadersRead)) {
					r.EnsureSuccessStatusCode(); using (var i = await r.Content.ReadAsStreamAsync()) using (var o = File.Create(part)) { var b = new byte[81920]; long n = 0; int k; while ((k = await i.ReadAsync(b, 0, b.Length)) > 0) { n += k; if (n > u.Size) throw new InvalidDataException(); await o.WriteAsync(b, 0, k); } }
				}
				using (var s = Open(part)) if (!Same(s, u)) throw new InvalidDataException(); File.Move(part, f); return Ready = true;
			} catch (Exception e) { Log.Write("下载更新", e); try { foreach (var x in Directory.GetFiles(dir)) File.Delete(x); } catch { } return false; }
		}
		static FileStream Open(string f) => new FileStream(f, FileMode.Open, FileAccess.Read, FileShare.Read); // 别的程序只能读，不能改、不能删
		static bool Same(FileStream s, UpdInfo u) { if (s.Length != u.Size) return false; s.Position = 0; using (var h = SHA256.Create()) return string.Concat(h.ComputeHash(s).Select(b => b.ToString("x2"))) == u.Sha; }
		// 开始装：再核对一遍，核对完一直锁着文件到安装程序跑起来。安装程序会叫我们退出，装完打开新的；它自己先结束了说明没装成
		public async Task<bool> Run() {
			var u = New; if (u == null || !Ready) return false;
			try {
				var p = await Task.Run(async () => { using (var s = Open(FileOf(u))) { if (!Same(s, u)) return null; var q = Process.Start(new ProcessStartInfo(FileOf(u), "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /UPDATE=1") { UseShellExecute = false }); await Task.Delay(1500); q.WaitForExit(); return q; } });
				if (p != null) Log.Write("安装程序提前结束 " + p.ExitCode); return false;
			} catch (Exception e) { Log.Write("装更新", e); return false; }
		}
		public void Clean() { try { if (Directory.Exists(dir)) Directory.Delete(dir, true); } catch { } }
	}
}
