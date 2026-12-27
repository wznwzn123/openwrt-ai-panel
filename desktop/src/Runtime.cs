// 电脑上缺 WebView2（多半是精简过的 Windows 10）：用安装包里带的微软安装程序补上
using System;
using System.Diagnostics;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace RouterPanel {
	static class Runtime {
		static string Setup => Path.Combine(Path.GetDirectoryName(Application.ExecutablePath), "MicrosoftEdgeWebview2Setup.exe");
		public static bool Has { get { try { return !string.IsNullOrEmpty(CoreWebView2Environment.GetAvailableBrowserVersionString()); } catch { return false; } } }
		public static async Task<bool> Fix(MainForm f) {
			for (; ; ) {
				f.Note = "正在安装系统组件…"; f.Invalidate();
				bool ok = false; try { if (File.Exists(Setup)) ok = await Task.Run(() => { using (var p = Process.Start(new ProcessStartInfo(Setup, "/silent /install") { UseShellExecute = false })) { p.WaitForExit(); return Has; } }); } catch (Exception e) { Log.Write("系统组件", e); }
				f.Note = ""; f.Invalidate(); if (ok) return true;
				if (CardDialog.Ask(f, "系统组件安装失败", "请连接网络后重试", ("退出程序", "exit", false), ("重试", "again", true)) != "again") return false;
			}
		}
	}
}
