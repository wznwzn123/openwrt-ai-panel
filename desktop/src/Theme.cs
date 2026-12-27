using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Windows.Forms;
using Microsoft.Win32;

namespace RouterPanel {
	// 颜色跟第一页一套（home.html 的「石墨」）；跟着 Windows 的浅色、深色走
	static class Theme {
		public static bool Dark { get { try { return Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "AppsUseLightTheme", 1) is int v && v == 0; } catch { return false; } } }
		public static Color Bg(bool d) => d ? Color.FromArgb(0x0b, 0x0c, 0x0f) : Color.FromArgb(0xec, 0xee, 0xf2);
		public static Color Card(bool d) => d ? Color.FromArgb(0x15, 0x17, 0x1c) : Color.White;
		public static Color Text(bool d) => d ? Color.FromArgb(0xee, 0xf0, 0xf4) : Color.FromArgb(0x11, 0x15, 0x1c);
		public static Color Muted(bool d) => d ? Color.FromArgb(0x8b, 0x93, 0xa1) : Color.FromArgb(0x6b, 0x72, 0x80);
		public static bool IsDark(Color c) => (0.299 * c.R + 0.587 * c.G + 0.114 * c.B) / 255 <= 0.6;
		public static Color Mix(Color a, Color b, float t) => Color.FromArgb((int)(a.R + (b.R - a.R) * t), (int)(a.G + (b.G - a.G) * t), (int)(a.B + (b.B - a.B) * t));
		public static bool Calm => !SystemInformation.IsMenuAnimationEnabled || !SystemInformation.UIEffectsEnabled || !Anim; // 系统里关了动画效果就不动
		static bool Anim { get { try { int v = 1; SystemParametersInfo(0x1042, 0, ref v, 0); return v != 0; } catch { return true; } } }
		[System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool SystemParametersInfo(int a, int b, ref int v, int f);

		public static GraphicsPath Round(RectangleF r, float d) {
			var p = new GraphicsPath(); d = Math.Min(d * 2, Math.Min(r.Width, r.Height)); if (d < 1) { p.AddRectangle(r); return p; }
			p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p;
		}
		public static Font Font(float px, bool bold = false) => new Font("Microsoft YaHei UI", px, bold ? FontStyle.Bold : FontStyle.Regular, GraphicsUnit.Pixel);
	}

	// 一个数从现在的值平滑走到目标值；全部归零时停掉计时器
	sealed class Tween {
		public float V, To; float from; long t0; int ms = 1; Func<float, float> ease;
		public bool Run(float to, int dur, Func<float, float> e = null) { if (To == to && V == to) return false; if (Theme.Calm) { V = To = to; return true; } from = V; To = to; ms = Math.Max(1, dur); ease = e ?? Out; t0 = Now; return true; }
		public void Set(float v) { V = To = v; }
		public bool Step() { if (V == To) return false; var p = Math.Min(1f, (Now - t0) / (float)ms); V = p >= 1 ? To : from + (To - from) * ease(p); return true; }
		static long Now => System.Diagnostics.Stopwatch.GetTimestamp() * 1000 / System.Diagnostics.Stopwatch.Frequency;
		public static float Out(float t) => 1 - (float)Math.Pow(1 - t, 3);
		public static float Spring(float t) => 1 - (float)(Math.Exp(-6.5 * t) * Math.Cos(9 * t)) * (1 - t); // 松开时回弹一点
	}
}
