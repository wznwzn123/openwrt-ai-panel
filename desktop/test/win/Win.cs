// 测试用的手：真的动鼠标、按键盘、截屏。从标准输入一行一条命令，回一行结果
using System; using System.Collections.Generic; using System.Drawing; using System.Drawing.Imaging; using System.Linq; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Windows.Forms;
static class Win {
	[DllImport("user32.dll")] static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] static extern void mouse_event(int f, int x, int y, int d, IntPtr e); [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr v);
	delegate bool EP(IntPtr h, IntPtr l); [DllImport("user32.dll")] static extern bool EnumWindows(EP p, IntPtr l); [DllImport("user32.dll")] static extern int GetWindowThreadProcessId(IntPtr h, out int pid); [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n); [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h, out R r); [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l); [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, int f); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessageTimeout(IntPtr h, int m, IntPtr w, string l, int f, int t, out IntPtr r); [DllImport("user32.dll")] static extern bool IsZoomed(IntPtr h); [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out R r, int n);
	[DllImport("user32.dll")] static extern int GetSystemMetrics(int i); static Rectangle Scr => new Rectangle(0, 0, GetSystemMetrics(0), GetSystemMetrics(1)); // Screen 会记着改分辨率以前的大小
	struct R { public int L, T, Rr, B; }
	[StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct DM { [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string n; public short a, b, size, extra; public int fields, x, y, o, fo; public short c, d, yr, tt, col; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string form; public short lp; public int bpp, w, h, fl, hz, i1, i2, i3, i4, i5, i6, i7, i8; }
	[DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern bool EnumDisplaySettings(string d, int i, ref DM m); [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int ChangeDisplaySettings(ref DM m, int f);
	static void Shot(Rectangle r, string f) { using (var b = new Bitmap(r.Width, r.Height)) { using (var g = Graphics.FromImage(b)) g.CopyFromScreen(r.Location, Point.Empty, r.Size); b.Save(f, ImageFormat.Png); } }
	[STAThread] static void Main() {
		SetProcessDpiAwarenessContext((IntPtr)(-4)); Console.OutputEncoding = new UTF8Encoding(false); Console.InputEncoding = new UTF8Encoding(false); string l;
		var guard = new Thread(() => { for (; ; ) { Thread.Sleep(400); try { EnumWindows((h, x) => { var s = new StringBuilder(80); GetWindowText(h, s, 80); var n = s.ToString(); if (n == "System Properties" || n == "Performance Options") { GetWindowThreadProcessId(h, out var p); System.Diagnostics.Process.GetProcessById(p).Kill(); } return true; }, IntPtr.Zero); } catch { } } }) { IsBackground = true }; guard.Start(); // GitHub 的机器自己会弹一个「System Properties」，挡住截图、抢走按键，出来就关
		while ((l = Console.ReadLine()) != null) { string o = "ok"; try { o = Do(l.Split('\t')) ?? "ok"; } catch (Exception e) { o = "err " + e.Message.Replace('\n', ' '); } Console.WriteLine(o); Console.Out.Flush(); }
	}
	/* 改屏幕缩放（跟「设置 → 屏幕 → 缩放」一样马上生效） */
	[StructLayout(LayoutKind.Sequential)] struct LUID { public uint lo; public int hi; } [StructLayout(LayoutKind.Sequential)] struct HD { public int type, size; public LUID a; public uint id; }
	[StructLayout(LayoutKind.Sequential)] struct GD { public HD h; public int min, cur, max; } [StructLayout(LayoutKind.Sequential)] struct SD { public HD h; public int rel; }
	[DllImport("user32.dll")] static extern int GetDisplayConfigBufferSizes(uint f, out uint p, out uint m); [DllImport("user32.dll")] static extern int QueryDisplayConfig(uint f, ref uint np, byte[] p, ref uint nm, byte[] m, IntPtr t);
	[DllImport("user32.dll")] static extern int DisplayConfigGetDeviceInfo(ref GD d); [DllImport("user32.dll")] static extern int DisplayConfigSetDeviceInfo(ref SD d);
	static readonly int[] Pct = { 100, 125, 150, 175, 200, 225, 250, 300, 350, 400, 450, 500 };
	static string Dpi(int want) {
		GetDisplayConfigBufferSizes(2, out var np, out var nm); var p = new byte[np * 72]; var m = new byte[nm * 64]; int c = QueryDisplayConfig(2, ref np, p, ref nm, m, IntPtr.Zero); if (c != 0 || np == 0) return "err 读不到屏幕 " + c;
		var h = new HD { type = -3, size = 32, a = new LUID { lo = BitConverter.ToUInt32(p, 0), hi = BitConverter.ToInt32(p, 4) }, id = BitConverter.ToUInt32(p, 8) }; var g = new GD { h = h }; c = DisplayConfigGetDeviceInfo(ref g); if (c != 0) return "err 读不到缩放 " + c;
		int rec = -g.min, i = Array.IndexOf(Pct, want); if (want > 0) { if (i < 0 || i - rec > g.max) return "err 这个分辨率最大 " + Pct[Math.Min(rec + g.max, 11)]; h.type = -4; h.size = 24; var s = new SD { h = h, rel = i - rec }; c = DisplayConfigSetDeviceInfo(ref s); if (c != 0) return "err 改不了 " + c; }
		return "ok 推荐 " + Pct[rec] + " 最大 " + Pct[Math.Min(rec + g.max, 11)] + " 原来 " + Pct[rec + Math.Max(g.min, Math.Min(g.cur, g.max))];
	}
	[DllImport("user32.dll")] static extern bool SystemParametersInfo(int a, int b, IntPtr v, int f); [DllImport("user32.dll")] static extern bool SystemParametersInfo(int a, int b, ref int v, int f); [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
	[StructLayout(LayoutKind.Sequential)] struct AI { public int cb, on; } [DllImport("user32.dll")] static extern bool SystemParametersInfo(int a, int b, ref AI v, int f);
	static int I(string s) => (int)Math.Round(double.Parse(s, System.Globalization.CultureInfo.InvariantCulture));
	static string Do(string[] a) {
		switch (a[0]) {
			case "move": SetCursorPos(I(a[1]), I(a[2])); mouse_event(1, 0, 0, 0, IntPtr.Zero); return null;
			case "glide": { // 像真的鼠标那样从别处滑过去停下（任务栏只认真的输入，直接改位置它当没看见）
				int x = I(a[1]), y = I(a[2]); for (int i = 20; i >= 0; i--) { mouse_event(0x8001, (int)((x - i * 9) * 65535L / (Scr.Width - 1)), (int)((y - i * 7) * 65535L / (Scr.Height - 1)), 0, IntPtr.Zero); Thread.Sleep(15); } for (int i = 0; i < 4; i++) { mouse_event(1, i % 2 == 0 ? 1 : -1, 0, 0, IntPtr.Zero); Thread.Sleep(60); } return null; }
			case "down": mouse_event(2, 0, 0, 0, IntPtr.Zero); return null; case "up": mouse_event(4, 0, 0, 0, IntPtr.Zero); return null; case "rclick": mouse_event(8, 0, 0, 0, IntPtr.Zero); Thread.Sleep(40); mouse_event(16, 0, 0, 0, IntPtr.Zero); return null;
			case "key": SendKeys.SendWait(a[1]); return null;
			case "shot": { var b = Scr; if (a.Length > 2) b = Rectangle.Intersect(b, new Rectangle(I(a[2]), I(a[3]), I(a[4]), I(a[5]))); Shot(b, a[1]); return null; }
			case "wins": { int pid = I(a[1]); var L = new List<string>(); EnumWindows((h, x) => { GetWindowThreadProcessId(h, out var p); if ((pid == 0 || p == pid) && IsWindowVisible(h)) { var s = new StringBuilder(300); GetWindowText(h, s, 300); GetWindowRect(h, out var r); if (DwmGetWindowAttribute(h, 9, out var q, 16) == 0) r = q; L.Add($"{{\"h\":{h.ToInt64()},\"pid\":{p},\"t\":\"{s.ToString().Replace("\\", "\\\\").Replace("\"", "\\\"")}\",\"x\":{r.L},\"y\":{r.T},\"w\":{r.Rr - r.L},\"hh\":{r.B - r.T},\"max\":{(IsZoomed(h) ? 1 : 0)},\"front\":{(h == GetForegroundWindow() ? 1 : 0)}}}"); } return true; }, IntPtr.Zero); return "[" + string.Join(",", L) + "]"; }
			case "dpi": return Dpi(I(a[1]));
			case "anim": { int v = 0; SystemParametersInfo(0x1042, 0, ref v, 0); string r = "ok 控件动画 " + v + " 菜单 " + SystemInformation.IsMenuAnimationEnabled + " 效果 " + SystemInformation.UIEffectsEnabled; var on = (IntPtr)I(a[1]); SystemParametersInfo(0x1043, 0, on, 2); SystemParametersInfo(0x1003, 0, on, 2); SystemParametersInfo(0x103F, 0, on, 2); var ai = new AI { cb = 8 }; SystemParametersInfo(0x48, 8, ref ai, 0); r += " 窗口 " + ai.on; ai.on = I(a[1]); SystemParametersInfo(0x49, 8, ref ai, 2); return r; } // 0x49：最小化、打开、关闭窗口时的动画
			case "send": return "ok " + SendMessage((IntPtr)long.Parse(a[1]), I(a[2]), (IntPtr)long.Parse(a[3]), (IntPtr)long.Parse(a[4]));
			case "burst": { // 连着截 n 张：文件名开头 n x y w h，回每张隔了几毫秒
				int n = I(a[2]); var r = Rectangle.Intersect(Scr, new Rectangle(I(a[3]), I(a[4]), I(a[5]), I(a[6]))); var L = new List<Bitmap>(); var T = new List<long>(); var sw = System.Diagnostics.Stopwatch.StartNew(); if (a.Length > 7) mouse_event(4, 0, 0, 0, IntPtr.Zero); // 边松开鼠标边截
				for (int i = 0; i < n; i++) { var b = new Bitmap(r.Width, r.Height, PixelFormat.Format24bppRgb); using (var g = Graphics.FromImage(b)) g.CopyFromScreen(r.Location, Point.Empty, r.Size); T.Add(sw.ElapsedMilliseconds); L.Add(b); Thread.Sleep(5); }
				for (int i = 0; i < n; i++) { L[i].Save(a[1] + "-" + i.ToString("00") + ".jpg", ImageFormat.Jpeg); L[i].Dispose(); } return "ok " + string.Join(" ", T);
			}
			case "post": PostMessage((IntPtr)long.Parse(a[1]), I(a[2]), (IntPtr)long.Parse(a[3]), (IntPtr)long.Parse(a[4])); return null;
			case "show": ShowWindow((IntPtr)long.Parse(a[1]), I(a[2])); return null; case "front": SetForegroundWindow((IntPtr)long.Parse(a[1])); return null; case "place": SetWindowPos((IntPtr)long.Parse(a[1]), IntPtr.Zero, I(a[2]), I(a[3]), I(a[4]), I(a[5]), 0x14); return null;
			case "uia": { // 在某个窗口类里按名字找控件，回它的位置
				var root = System.Windows.Automation.AutomationElement.RootElement; var tops = root.FindAll(System.Windows.Automation.TreeScope.Children, new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.ClassNameProperty, a[2])); if (tops.Count == 0) return "none 没有窗口 " + a[2];
				foreach (System.Windows.Automation.AutomationElement top in tops) foreach (System.Windows.Automation.AutomationElement x in top.FindAll(System.Windows.Automation.TreeScope.Descendants, System.Windows.Automation.Condition.TrueCondition)) if (x.Current.Name.Trim().StartsWith(a[1], StringComparison.OrdinalIgnoreCase) && x.Current.BoundingRectangle.Width > 4 && !x.Current.IsOffscreen && !(a.Length > 3 && !x.Current.ClassName.Contains(a[3]))) { if (a[1] == "OpenWrt AI Panel" && a[2] == "Shell_TrayWnd" && !x.Current.AutomationId.Contains("NotifyItem")) continue; var r = x.Current.BoundingRectangle; return $"{(int)r.X} {(int)r.Y} {(int)r.Width} {(int)r.Height}"; }
				return "none";
			}
			case "names": { // 某个窗口类里看得见的控件：名字、类型、位置（找不到按钮时看）
				var root = System.Windows.Automation.AutomationElement.RootElement; var o = new List<string>();
				foreach (System.Windows.Automation.AutomationElement top in root.FindAll(System.Windows.Automation.TreeScope.Children, new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.ClassNameProperty, a[1]))) foreach (System.Windows.Automation.AutomationElement x in top.FindAll(System.Windows.Automation.TreeScope.Descendants, System.Windows.Automation.Condition.TrueCondition)) { var c = x.Current; if (c.Name.Trim() == "" || c.IsOffscreen || c.BoundingRectangle.Width < 5) continue; var r = c.BoundingRectangle; o.Add($"{c.Name.Trim().Replace("\n", " ").Replace("\r", "")} [{c.ControlType.ProgrammaticName.Replace("ControlType.", "")} {(int)r.X},{(int)r.Y} {(int)r.Width}x{(int)r.Height}]"); if (o.Count > 160) break; }
				return string.Join(" ; ", o);
			}
			case "tips": { // 托盘上每个图标现在写着什么
				var root = System.Windows.Automation.AutomationElement.RootElement; var top = root.FindFirst(System.Windows.Automation.TreeScope.Children, new System.Windows.Automation.PropertyCondition(System.Windows.Automation.AutomationElement.ClassNameProperty, "Shell_TrayWnd")); var o = new List<string>(); if (top == null) return "none";
				foreach (System.Windows.Automation.AutomationElement x in top.FindAll(System.Windows.Automation.TreeScope.Descendants, System.Windows.Automation.Condition.TrueCondition)) if (x.Current.AutomationId.Contains("NotifyItem")) o.Add(x.Current.Name.Trim().Replace("\r", "").Replace("\n", " / ")); return string.Join(" | ", o);
			}
			case "theme": Microsoft.Win32.Registry.SetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", a[1] == "dark" ? 0 : 1); Microsoft.Win32.Registry.SetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "SystemUsesLightTheme", a[1] == "dark" ? 0 : 1); SendMessageTimeout((IntPtr)0xffff, 0x1A, IntPtr.Zero, "ImmersiveColorSet", 2, 500, out _); return null;
			case "res": { var m = new DM(); m.size = (short)Marshal.SizeOf(typeof(DM)); var all = new List<string>(); DM best = m; bool got = false; for (int i = 0; EnumDisplaySettings(null, i, ref m); i++) { var k = m.w + "x" + m.h; if (!all.Contains(k)) all.Add(k); if (m.w == I(a[1]) && m.h == I(a[2]) && m.bpp == 32) { best = m; got = true; } } int c = -9; if (got) { best.fields = 0x180000; c = ChangeDisplaySettings(ref best, 0); } Thread.Sleep(800); return c + " " + Scr.Width + "x" + Scr.Height + " 能用的 " + string.Join(" ", all); }
		}
		return "err 不认识 " + a[0];
	}
}
