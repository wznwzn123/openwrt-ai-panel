using System;
using System.Drawing;
using System.Runtime.InteropServices;

namespace RouterPanel {
	static class Win32 {
		public const int WM_NCCALCSIZE = 0x83, WM_NCHITTEST = 0x84, WM_NCACTIVATE = 0x86, WM_NCMOUSEMOVE = 0xA0, WM_NCLBUTTONDOWN = 0xA1, WM_NCLBUTTONUP = 0xA2, WM_NCMOUSELEAVE = 0x2A2, WM_NCLBUTTONDBLCLK = 0xA3, WM_SETTINGCHANGE = 0x1A, WM_DPICHANGED = 0x2E0, WM_SIZE = 5, WM_SYSCOMMAND = 0x112, WM_DWMCOMPOSITIONCHANGED = 0x31E;
		public const int HTCLIENT = 1, HTCAPTION = 2, HTMAXBUTTON = 9, HTTOP = 12, HTTOPLEFT = 13, HTTOPRIGHT = 14;
		[StructLayout(LayoutKind.Sequential)] public struct RECT { public int L, T, R, B; }
		[StructLayout(LayoutKind.Sequential)] public struct POINT { public int X, Y; }
		[StructLayout(LayoutKind.Sequential)] public struct SIZE { public int W, H; }
		[StructLayout(LayoutKind.Sequential)] public struct MARGINS { public int L, R, T, B; }
		[StructLayout(LayoutKind.Sequential)] public struct WINDOWPLACEMENT { public int length, flags, showCmd; public POINT min, max; public RECT normal; }
		[StructLayout(LayoutKind.Sequential)] public struct TRACKMOUSEEVENT { public int cbSize, dwFlags; public IntPtr hwnd; public int dwHoverTime; }
		[StructLayout(LayoutKind.Sequential, Pack = 1)] public struct BLEND { public byte op, flags, alpha, format; }
		[DllImport("dwmapi.dll")] public static extern int DwmExtendFrameIntoClientArea(IntPtr h, ref MARGINS m);
		[DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int n);
		public static void Dwm(IntPtr h, int attr, int v) { try { DwmSetWindowAttribute(h, attr, ref v, 4); } catch { } }
		[DllImport("shell32.dll", CharSet = CharSet.Unicode)] public static extern int SetCurrentProcessExplicitAppUserModelID(string id);
		[DllImport("user32.dll")] public static extern IntPtr DefWindowProc(IntPtr h, int m, IntPtr w, IntPtr l);
		[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
		[DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
		[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
		[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
		[DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int pid);
		[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
		[DllImport("user32.dll")] public static extern bool GetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT p);
		[DllImport("user32.dll")] public static extern bool SetWindowPlacement(IntPtr h, ref WINDOWPLACEMENT p);
		[DllImport("user32.dll")] public static extern bool TrackMouseEvent(ref TRACKMOUSEEVENT t);
		[DllImport("user32.dll")] public static extern int GetSystemMetrics(int i);
		[DllImport("user32.dll")] static extern int GetSystemMetricsForDpi(int i, uint dpi);
		[DllImport("user32.dll")] public static extern IntPtr GetDC(IntPtr h);
		[DllImport("user32.dll")] public static extern int ReleaseDC(IntPtr h, IntPtr dc);
		[DllImport("gdi32.dll")] public static extern IntPtr CreateCompatibleDC(IntPtr dc);
		[DllImport("gdi32.dll")] public static extern bool DeleteDC(IntPtr dc);
		[DllImport("gdi32.dll")] public static extern IntPtr SelectObject(IntPtr dc, IntPtr o);
		[DllImport("gdi32.dll")] public static extern bool DeleteObject(IntPtr o);
		[DllImport("user32.dll")] public static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref POINT p, ref SIZE s, IntPtr src, ref POINT sp, int key, ref BLEND b, int f);
		// 窗口边框多厚（最大化时窗口会伸出屏幕这么多，要让回来）；1607 以前的 Windows 10 没有按缩放算的那个
		public static int Frame(int dpi) { try { return GetSystemMetricsForDpi(33, (uint)dpi) + GetSystemMetricsForDpi(92, (uint)dpi); } catch { return GetSystemMetrics(33) + GetSystemMetrics(92); } }
		public static Point Pt(IntPtr l) { long v = l.ToInt64(); return new Point((short)(v & 0xffff), (short)((v >> 16) & 0xffff)); }
	}
}
