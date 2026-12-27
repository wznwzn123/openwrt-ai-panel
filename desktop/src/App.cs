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
		public static readonly string Version = Meta("AppVer"), Hub = Meta("HubUrl").TrimEnd('/');
		public static readonly string DataDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), Name);
		static string Meta(string k) => typeof(App).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>().FirstOrDefault(a => a.Key == k)?.Value ?? "";
		public static string Res(string n) { using (var s = typeof(App).Assembly.GetManifestResourceStream(n)) using (var r = new StreamReader(s)) return r.ReadToEnd(); }

		[STAThread]
		static int Main(string[] args) {
			bool tray = args.Contains("--tray"); // 开机自动启动：只放托盘图标，不开窗口
			using (var one = new Mutex(false, @"Local\" + Id)) using (var show = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\" + Id + ".Show")) {
				bool mine; try { mine = one.WaitOne(0); } catch (AbandonedMutexException) { mine = true; }
				if (!mine) { if (!tray) { Win32.AllowSetForegroundWindow(-1); show.Set(); } return 0; } // 已经开着：叫它把窗口拿到前面
				Directory.CreateDirectory(DataDir); Log.File = Path.Combine(DataDir, "log.txt");
				Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
				Application.ThreadException += (s, e) => Log.Write("出错", e.Exception);
				AppDomain.CurrentDomain.UnhandledException += (s, e) => Log.Write("出错退出", e.ExceptionObject as Exception);
				Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
				try { ProfileOpt(); } catch { }
				var f = new MainForm(new Store(DataDir), tray);
				var reg = ThreadPool.RegisterWaitForSingleObject(show, (o, t) => { try { f.BeginInvoke((Action)f.Open); } catch { } }, null, -1, false);
				Application.Run(f.Context);
				reg.Unregister(null); try { one.ReleaseMutex(); } catch { }
			}
			return 0;
		}
		// 记住启动时用到哪些代码，下次提前编好，打开快一点
		static void ProfileOpt() { System.Runtime.ProfileOptimization.SetProfileRoot(DataDir); System.Runtime.ProfileOptimization.StartProfile("start.prof"); }

		// 交给系统浏览器：只放行 http、https；几秒内开太多个就不理（免得网页不停地弹）
		static readonly System.Collections.Generic.Queue<DateTime> outs = new System.Collections.Generic.Queue<DateTime>();
		public static void Browser(string url) {
			var u = Rules.Parse(url); if (!Rules.Outside(u)) return;
			while (outs.Count > 0 && (DateTime.UtcNow - outs.Peek()).TotalSeconds > 10) outs.Dequeue(); if (outs.Count >= 5) return; outs.Enqueue(DateTime.UtcNow);
			try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch (Exception e) { Log.Write("打不开浏览器", e); }
		}
	}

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
