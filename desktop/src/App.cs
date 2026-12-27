using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace RouterPanel {
	static class App {
		public const string Name = "OpenWrt AI Panel", Id = "OpenWrtAIPanel";
		public static readonly string Version = Meta("AppVer"), Hub = Meta("HubUrl").TrimEnd('/'), UpdPub = Meta("UpdPub").Trim();
		public static readonly string DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Name);
		static string Meta(string k) => typeof(App).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == k)?.Value ?? "";
		public static System.Drawing.Icon Ico(string n, int px) { using (var r = typeof(App).Assembly.GetManifestResourceStream(n)) return new System.Drawing.Icon(r, px, px); } // 挑最合适的那一张
		public static string Res(string n) { using (var s = typeof(App).Assembly.GetManifestResourceStream(n)) using (var r = new StreamReader(s)) return r.ReadToEnd(); }

		[STAThread]
		static int Main(string[] args) {
			bool tray = args.Contains("--tray"); // 开机自动启动：只放托盘图标，不开窗口
			if (args.Contains("--runtime")) return Runtime.Has ? 0 : 3;   // 安装程序问：电脑上有没有 WebView2
			if (args.Contains("--quit")) return QuitRunning();             // 安装、卸载以前叫开着的退出
			try { Win32.SetCurrentProcessExplicitAppUserModelID("wznwzn123.OpenWrtAIPanel"); } catch { }
			using (var one = new Mutex(false, @"Local\" + Id)) using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\" + Id + ".Show")) using (var bye = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\" + Id + ".Quit")) {
				bool mine; try { mine = one.WaitOne(0); } catch (AbandonedMutexException) { mine = true; }
				if (!mine) { if (!tray) { Win32.AllowSetForegroundWindow(-1); show.Set(); } return 0; } // 已经开着：叫它把窗口拿到前面
				Directory.CreateDirectory(DataDir); Log.File = Path.Combine(DataDir, "log.txt");
				Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
				Application.ThreadException += (s, e) => Log.Write("出错", e.Exception);
				AppDomain.CurrentDomain.UnhandledException += (s, e) => Log.Write("出错退出", e.ExceptionObject as Exception);
				Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
				try { ProfileOpt(); } catch { }
				var f = new MainForm(new Store(DataDir), tray, args.Contains("--updfail"));
				var reg = ThreadPool.RegisterWaitForSingleObject(show, (o, t) => { try { f.BeginInvoke((Action)f.Open); } catch { } }, null, -1, false);
				var reg2 = ThreadPool.RegisterWaitForSingleObject(bye, (o, t) => { try { f.BeginInvoke((Action)f.Quit); } catch { } }, null, -1, false);
#if PCTEST
				Stuck.Watch(f);
#endif
				Application.Run(f.Context);
				reg.Unregister(null); reg2.Unregister(null); try { one.ReleaseMutex(); } catch { }
			}
			return 0;
		}
		static int QuitRunning() {
			try { using (var bye = EventWaitHandle.OpenExisting(@"Local\" + Id + ".Quit")) bye.Set(); } catch { return 0; }
			try { using (var one = Mutex.OpenExisting(@"Local\" + Id)) { bool got; try { got = one.WaitOne(8000); } catch (AbandonedMutexException) { got = true; } if (got) { one.ReleaseMutex(); Thread.Sleep(300); return 0; } } } catch { return 0; }
			foreach (var p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(Application.ExecutablePath))) try { if (p.Id != Process.GetCurrentProcess().Id && p.SessionId == Process.GetCurrentProcess().SessionId) { p.Kill(); p.WaitForExit(3000); } } catch { } // 8 秒还没退：卡住了，关掉它
			return 0;
		}
		// 记住启动时用到哪些代码，下次提前编好，打开快一点
		static void ProfileOpt() { System.Runtime.ProfileOptimization.SetProfileRoot(DataDir); System.Runtime.ProfileOptimization.StartProfile("start.prof"); }

		// 交给系统浏览器：只放行 http、https；几秒内开太多个就不理（免得网页不停地弹）
		static readonly System.Collections.Generic.Queue<DateTime> outs = new System.Collections.Generic.Queue<DateTime>();
		public static void Browser(string url) {
			var u = Rules.Parse(url); if (!Rules.Outside(u)) return;
			while (outs.Count > 0 && (DateTime.UtcNow - outs.Peek()).TotalSeconds > 10) outs.Dequeue(); if (outs.Count >= 5) return; outs.Enqueue(DateTime.UtcNow);
			System.Threading.Tasks.Task.Run(() => { try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (Exception e) { Log.Write("打不开浏览器", e); } });
		}
	}

#if PCTEST
	// 只有自检的包有：界面 2 秒没反应就把它正卡在哪一行记下来
	static class Stuck {
		public static void Watch(System.Windows.Forms.Form f) {
			var ui = Thread.CurrentThread; var t = new Thread(() => {
				for (; ; ) {
					Thread.Sleep(500); var ok = new ManualResetEvent(false); try { f.BeginInvoke((Action)(() => ok.Set())); } catch { return; } if (ok.WaitOne(2000)) continue;
					string at = ""; try {
#pragma warning disable 618
						ui.Suspend(); try { at = new StackTrace(ui, false).ToString(); } finally { ui.Resume(); }
#pragma warning restore 618
					} catch (Exception e) { at = e.Message; }
					var sw = Stopwatch.StartNew(); ok.WaitOne(60000); File.AppendAllText(Path.Combine(App.DataDir, "stuck.txt"), DateTime.Now.ToString("HH:mm:ss.fff") + " 卡住 " + (2000 + sw.ElapsedMilliseconds) + " 毫秒\r\n" + at + "\r\n");
				}
			}) { IsBackground = true }; t.Start();
		}
	}
#endif

	// 开机自动启动：当前用户的 Run。在任务管理器「启动应用」里关掉的，这边也显示关着
	static class AutoStart {
		const string Run = @"Software\Microsoft\Windows\CurrentVersion\Run", Ok = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
		static string Cmd => "\"" + Application.ExecutablePath + "\" --tray";
		public static bool On {
			get {
				try {
					using (var k = Registry.CurrentUser.OpenSubKey(Run)) if (!string.Equals(k?.GetValue(App.Name) as string, Cmd, StringComparison.OrdinalIgnoreCase)) return false;
					using (var k = Registry.CurrentUser.OpenSubKey(Ok)) return !(k?.GetValue(App.Name) is byte[] b && b.Length > 0 && (b[0] & 1) == 1);
				} catch { return false; }
			}
			set {
				try {
					using (var k = Registry.CurrentUser.CreateSubKey(Run)) if (value) k.SetValue(App.Name, Cmd); else k.DeleteValue(App.Name, false);
					using (var k = Registry.CurrentUser.OpenSubKey(Ok, true)) k?.DeleteValue(App.Name, false);
				} catch (Exception e) { Log.Write("开机自动启动没改成", e); }
			}
		}
	}
}
