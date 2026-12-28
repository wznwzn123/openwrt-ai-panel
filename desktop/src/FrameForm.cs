// 自己画顶栏的窗口：去掉 Windows 的标题栏，留着它的边框、阴影、贴边分屏、双击最大化、右键系统菜单。
// 顶栏直接画在窗口上（不是子控件），点在哪由 WM_NCHITTEST 告诉系统
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Linq;
using System.Windows.Forms;
using static RouterPanel.Win32;

namespace RouterPanel {
	enum Ic { Back, List, Refresh, Min, Max, Close }

	sealed class BarBtn {
		public Ic Icon; public string Tip, Text; // 有 Text 的是右边的小药丸（更新）
		public Action Click; public bool Caption; bool on = true;
		// 出来：等旧名字先淡掉（SetTitle 的前 40%）再淡入、往右滑一点；没了：马上淡掉（用户 12/28）
		public bool On { get => on; set { if (on == value) return; on = value; Vis.Run(on ? 1 : 0, on ? 250 : 90, on ? Late : (Func<float, float>)null); } }
		static readonly Func<float, float> Late = t => t < .4f ? 0 : Tween.Out((t - .4f) / .6f);
		public Rectangle R, D; // R 点得到的地方；D 画在哪（关掉以后 R 空了，淡出时还照 D 画）
		public readonly Tween Hover = new Tween(), Press = new Tween(), Vis = new Tween();
	}

	class FrameForm : Form {
		public const int BarH = 38;
		protected readonly List<BarBtn> Btns = new List<BarBtn>();
		readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 15 };
		readonly ToolTip tip = new ToolTip { InitialDelay = 500, ReshowDelay = 100 };
		BarBtn hot, down; bool ncTrack, active = true;
		Color barFrom, barTo; readonly Tween barMix = new Tween(); // 顶栏颜色跟着网页，换的时候平滑过去
		string title = "", oldTitle = ""; readonly Tween titleMix = new Tween(), titleX = new Tween(); float oldX; Image logo; bool showLogo, oldLogo;

		public FrameForm() {
			SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.ResizeRedraw, true);
			AutoScaleMode = AutoScaleMode.None; StartPosition = FormStartPosition.Manual; KeyPreview = true;
			barFrom = barTo = BackColor = Theme.Bg(Theme.Dark); barMix.Set(1); titleMix.Set(1);
			Btns.Add(new BarBtn { Icon = Ic.Min, Tip = "最小化", Caption = true, Click = () => ShowWindow(Handle, 6) });
			Btns.Add(new BarBtn { Icon = Ic.Max, Tip = "最大化", Caption = true, Click = ToggleMax });
			Btns.Add(new BarBtn { Icon = Ic.Close, Tip = "关闭", Caption = true, Click = () => Close() });
			tick.Tick += (s, e) => { bool go = barMix.Step() | titleMix.Step(); go |= titleX.Step(); foreach (var b in Btns) go |= b.Hover.Step() | b.Press.Step() | b.Vis.Step(); if (go) Invalidate(Bar); else tick.Stop(); };
		}
		protected float K => DeviceDpi / 96f;
		protected int S(float v) => (int)Math.Round(v * K);
		protected int BarPx => S(BarH);
		Rectangle Bar => new Rectangle(0, 0, ClientSize.Width, BarPx);
		protected bool Zoomed => IsHandleCreated && IsZoomed(Handle);
		void ToggleMax() => ShowWindow(Handle, Zoomed ? 9 : 3);
		void Go() { if (Theme.Calm) { foreach (var b in Btns) { b.Hover.Step(); b.Press.Step(); } Invalidate(Bar); } else tick.Start(); }

		/* ---------- 名字和颜色 ---------- */
		public void SetTitle(string t, bool withLogo) {
			t = t ?? ""; Text = withLogo ? "OpenWrt AI Panel" : t + " - OpenWrt AI Panel"; if (t == title && withLogo == showLogo) return;
			oldTitle = title; oldLogo = showLogo; oldX = titleX.V; title = t; showLogo = withLogo; Place(); titleX.Set(titleX.To); if (IsHandleCreated) { titleMix.Set(0); titleMix.Run(1, 250); Go(); }
		}
		public Color BarColor => Theme.Mix(barFrom, barTo, barMix.V);
		public void SetBar(Color c) {
			if (barTo.ToArgb() == c.ToArgb()) return;
			barFrom = BarColor; barTo = c; barMix.Set(0); barMix.Run(1, 250); BackColor = c; if (IsHandleCreated) { Dwm(Handle, 20, Theme.IsDark(c) ? 1 : 0); Go(); }
		}
		public Image Logo { get => logo; set { logo = value; } }

		/* ---------- 摆放 ---------- */
		protected virtual void Place() {
			int r = ClientSize.Width, h = BarPx, x = S(6);
			foreach (var b in Btns.Where(b => b.Caption).Reverse()) { b.R = new Rectangle(r - S(46), 0, S(46), h); r -= S(46); }
			foreach (var b in Btns.Where(b => b.Text != null)) { if (!b.On) { b.R = Rectangle.Empty; continue; } using (var f = Theme.Font(S(12), true)) { int tw = TextRenderer.MeasureText(b.Text, f, Size.Empty, TextFormatFlags.NoPadding).Width + S(24); r -= tw + S(8); b.R = new Rectangle(r, (h - S(24)) / 2, tw, S(24)); } }
			foreach (var b in Btns.Where(b => !b.Caption && b.Text == null)) { if (!b.On) { b.R = Rectangle.Empty; continue; } b.R = new Rectangle(x, S(4), S(36), h - S(8)); x += S(38); }
			var m = Btns.First(b => b.Icon == Ic.Max); m.Tip = Zoomed ? "还原" : "最大化"; foreach (var b in Btns) if (b.On) b.D = b.R;
			float tx = Btns.Where(b => !b.Caption && b.Text == null && b.On).Select(b => b.R.Right).DefaultIfEmpty(S(6)).Max() + S(8); if (tx != titleX.To) { if (!IsHandleCreated || titleMix.V < .4f) titleX.Set(tx); else titleX.Run(tx, 200); } // 名字跟着按钮让开；名字也在换的时候直接放到新地方淡入
			if (IsHandleCreated && Btns.Any(b => b.Vis.V != b.Vis.To)) Go();
			Invalidate(Bar);
		}
		protected override void OnSizeChanged(EventArgs e) { base.OnSizeChanged(e); if (IsHandleCreated && !IsIconic(Handle)) Place(); }

		/* ---------- 画 ---------- */
		protected override void OnPaintBackground(PaintEventArgs e) { }
		protected override void OnPaint(PaintEventArgs e) {
			var g = e.Graphics; var c = BarColor; bool dk = Theme.IsDark(c);
			using (var b = new SolidBrush(c)) g.FillRectangle(b, ClientRectangle);
			g.SmoothingMode = SmoothingMode.AntiAlias; g.PixelOffsetMode = PixelOffsetMode.HighQuality;
			var fg = Theme.Mix(Theme.Text(dk), c, active ? .18f : .5f);
			bool gone = titleMix.V < .4f && (oldTitle != "" || oldLogo); float tm = gone ? titleMix.V / .4f : titleMix.V >= 1 ? 1 : Math.Max(0, (titleMix.V - .4f) / .6f), x = gone ? oldX : titleX.V; // 旧的先淡掉，新的再出来；图标跟着名字一起
			if ((gone ? oldLogo : showLogo) && logo != null) { float a = oldLogo == showLogo && oldX == titleX.V ? 1 : gone ? 1 - tm : tm; var r = new RectangleF(x, (BarPx - S(18)) / 2f, S(18), S(18)); g.InterpolationMode = InterpolationMode.HighQualityBicubic; if (a >= 1) g.DrawImage(logo, r); else if (a > 0) using (var ia = new System.Drawing.Imaging.ImageAttributes()) { ia.SetColorMatrix(new System.Drawing.Imaging.ColorMatrix { Matrix33 = a }); g.DrawImage(logo, new[] { r.Location, new PointF(r.Right, r.Y), new PointF(r.X, r.Bottom) }, new RectangleF(0, 0, logo.Width, logo.Height), GraphicsUnit.Pixel, ia); } x += S(26); }
			float right = Btns.Where(b => b.Caption || (b.Text != null && b.On)).Min(b => b.R.Left) - S(10);
			if (gone) Title(g, oldTitle, x, right, Theme.Mix(fg, c, tm), -S(5) * tm, c); else Title(g, title, x, right, Theme.Mix(c, fg, tm), S(5) * (1 - tm), c);
			foreach (var b in Btns.Where(b => b.Vis.V > 0 && b.D.Width > 0)) Draw(g, b, c, fg, dk);
		}
		void Title(Graphics g, string t, float x, float right, Color c, float dy, Color bg) {
			if (right - x < S(20)) return;
			using (var f = Theme.Font(S(12.5f), true)) TextRenderer.DrawText(g, t, f, new Rectangle((int)x, (int)Math.Round(dy), (int)(right - x), BarPx), c, bg, TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.EndEllipsis | TextFormatFlags.NoPrefix | TextFormatFlags.SingleLine | TextFormatFlags.NoPadding);
		}
		void Draw(Graphics g, BarBtn b, Color bg, Color fg, bool dk) {
			float vis = b.Vis.V; var R = b.D; if (b.On && vis < 1 && b.Text == null) R.X -= (int)Math.Round(S(6) * (1 - vis)); fg = Theme.Mix(bg, fg, vis);
			if (b.Text != null) {
				var st0 = g.Save(); float s0 = (1 - .06f * b.Press.V) * (.9f + .1f * vis), mx = R.X + R.Width / 2f, my = R.Y + R.Height / 2f; g.TranslateTransform(mx, my); g.ScaleTransform(s0, s0); g.TranslateTransform(-mx, -my);
				var pc = Theme.Mix(bg, Theme.Mix(Theme.Text(dk), bg, .14f * b.Hover.V), vis); using (var p = Theme.Round(R, R.Height / 2f)) using (var br = new SolidBrush(pc)) g.FillPath(br, p); g.Restore(st0);
				using (var f = Theme.Font(S(12), true)) TextRenderer.DrawText(g, b.Text, f, R, Theme.Mix(pc, Theme.Card(dk), vis), pc, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding | TextFormatFlags.SingleLine); return;
			}
			var v = b.Hover.V * vis; bool close = b.Icon == Ic.Close;
			if (v > 0) {
				var hc = close ? Color.FromArgb((int)(255 * v), 0xd9, 0x2c, 0x20) : Color.FromArgb((int)((dk ? 30 : 20) * v + 12 * b.Press.V), dk ? Color.White : Color.Black);
				using (var br = new SolidBrush(hc)) if (b.Caption) { g.SmoothingMode = SmoothingMode.None; g.FillRectangle(br, R); g.SmoothingMode = SmoothingMode.AntiAlias; } else using (var p = Theme.Round(R, S(8))) g.FillPath(br, p);
				if (close) fg = Theme.Mix(fg, Color.White, v);
			}
			float cx = R.X + R.Width / 2f, cy = R.Y + R.Height / 2f, k = K * (1 - .12f * b.Press.V);
			var st = g.Save();
			if (b.Caption) { // 系统那三个：细线，对准像素
				float px = Math.Max(1f, (float)Math.Round(K)), o = px % 2 == 1 ? .5f : 0, n = (float)Math.Round(5 * K); cx = (float)Math.Floor(cx) + o; cy = (float)Math.Floor(cy) + o; g.PixelOffsetMode = PixelOffsetMode.None;
				using (var p = new Pen(fg, px)) {
					if (b.Icon == Ic.Min) { g.SmoothingMode = SmoothingMode.None; g.DrawLine(p, cx - n, cy, cx + n, cy); }
					else if (close) { using (var q = new Pen(fg, px * 1.1f)) { g.DrawLine(q, cx - n, cy - n, cx + n, cy + n); g.DrawLine(q, cx + n, cy - n, cx - n, cy + n); } }
					else if (Zoomed) { var a = n * .4f; using (var r1 = Theme.Round(new RectangleF(cx - n, cy - n + 2 * a, 2 * n - 2 * a, 2 * n - 2 * a), 1.5f * K)) g.DrawPath(p, r1); g.DrawLines(p, new[] { new PointF(cx - n + 2 * a, cy - n + a), new PointF(cx - n + 2 * a, cy - n), new PointF(cx + n, cy - n), new PointF(cx + n, cy + n - 2 * a), new PointF(cx + n - a, cy + n - 2 * a) }); }
					else using (var r1 = Theme.Round(new RectangleF(cx - n, cy - n, 2 * n, 2 * n), 1.8f * K)) g.DrawPath(p, r1);
				}
			} else { // 我们的：24 格的线条图标，跟第一页一个画法
				g.TranslateTransform(cx, cy); g.ScaleTransform(k * 17 / 24, k * 17 / 24); g.TranslateTransform(-12, -12);
				using (var p = new Pen(fg, 1.9f) { StartCap = LineCap.Round, EndCap = LineCap.Round, LineJoin = LineJoin.Round }) {
					if (b.Icon == Ic.Back) g.DrawLines(p, new[] { new PointF(15, 5), new PointF(8, 12), new PointF(15, 19) });
					else if (b.Icon == Ic.Refresh) { g.DrawArc(p, 5, 5, 14, 14, 0, 313); g.DrawLines(p, new[] { new PointF(19, 4), new PointF(19, 8), new PointF(15, 8) }); }
					else { using (var r1 = Theme.Round(new RectangleF(3.5f, 12.5f, 17, 7), 2)) g.DrawPath(p, r1); g.DrawLine(p, 7.5f, 16, 7.6f, 16); g.DrawLine(p, 10.7f, 16, 10.8f, 16); g.DrawLine(p, 14, 16, 17, 16); g.DrawArc(p, 7, 7.6f, 10, 10, 225, 90); g.DrawArc(p, 3.5f, 4.2f, 17, 17, 225, 90); }
				}
			}
			g.Restore(st);
		}

		/* ---------- 鼠标 ---------- */
		BarBtn At(Point p) => Btns.FirstOrDefault(b => b.On && b.R.Contains(p));
		void Hot(BarBtn b) {
			if (hot == b) return;
			if (hot != null) hot.Hover.Run(0, 180); hot = b; if (b != null) b.Hover.Run(1, 100);
			tip.Hide(this); tip.SetToolTip(this, b == null ? "" : b.Tip); Go();
		}
		void Down(BarBtn b) { down = b; if (b != null) { b.Press.Run(1, 80); Go(); } }
		void Up(BarBtn at) { var b = down; down = null; if (b == null) return; b.Press.Run(0, 420, Tween.Spring); Go(); if (at == b) b.Click?.Invoke(); }
		protected override void OnMouseMove(MouseEventArgs e) { Hot(At(e.Location)); base.OnMouseMove(e); }
		protected override void OnVisibleChanged(EventArgs e) { base.OnVisibleChanged(e); if (!Visible) { hot = down = null; foreach (var b in Btns) { b.Hover.Set(0); b.Press.Set(0); } } } // 收到托盘再打开：关闭按钮不要还红着
		protected override void OnMouseLeave(EventArgs e) { if (!ncTrack) Hot(null); base.OnMouseLeave(e); }
		protected override void OnMouseDown(MouseEventArgs e) { if (e.Button == MouseButtons.Left) Down(At(e.Location)); base.OnMouseDown(e); }
		protected override void OnMouseUp(MouseEventArgs e) { if (e.Button == MouseButtons.Left) Up(At(e.Location)); base.OnMouseUp(e); }

		/* ---------- 系统消息 ---------- */
		protected override void OnHandleCreated(EventArgs e) {
			base.OnHandleCreated(e);
			var m = new MARGINS { T = 1 }; DwmExtendFrameIntoClientArea(Handle, ref m); // 留住阴影
			Dwm(Handle, 20, Theme.IsDark(barTo) ? 1 : 0);
			SetWindowPos(Handle, IntPtr.Zero, 0, 0, 0, 0, 0x27); foreach (var b in Btns) b.Vis.Set(b.On ? 1 : 0); Place(); // 让系统按没有标题栏重新算一次大小
		}
		// 最大化、最小化以后还原：系统已经把大小放对了，WinForms 又按「有标题栏」算一遍再改一次，窗口就高出一截。这时它要改的一律不理
		bool inPos;
		protected override void SetBoundsCore(int x, int y, int w, int h, BoundsSpecified s) { if (!inPos) base.SetBoundsCore(x, y, w, h, s); }
		protected override void WndProc(ref Message m) {
			switch (m.Msg) {
				case 0x47: inPos = true; try { base.WndProc(ref m); } finally { inPos = false; } return; // WM_WINDOWPOSCHANGED
				case WM_NCCALCSIZE when m.WParam != IntPtr.Zero: {
					var r = (RECT)System.Runtime.InteropServices.Marshal.PtrToStructure(m.LParam, typeof(RECT)); int top = r.T;
					DefWindowProc(m.HWnd, m.Msg, m.WParam, m.LParam);
					r = (RECT)System.Runtime.InteropServices.Marshal.PtrToStructure(m.LParam, typeof(RECT)); r.T = top + (IsZoomed(m.HWnd) ? Frame(DeviceDpi) : 0); // 左右下的边框留给系统（能拖着改大小），上面的标题栏归我们
					System.Runtime.InteropServices.Marshal.StructureToPtr(r, m.LParam, false); m.Result = IntPtr.Zero; return;
				}
				case WM_NCHITTEST: {
					m.Result = DefWindowProc(m.HWnd, m.Msg, m.WParam, m.LParam); if (m.Result.ToInt32() != HTCLIENT) return;
					var p = PointToClient(Pt(m.LParam)); if (p.Y >= BarPx) return;
					var b = At(p); int f = S(5);
					if (!Zoomed && p.Y < f && !(b != null && b.Caption && p.Y > S(2))) { m.Result = (IntPtr)(p.X < f * 2 ? HTTOPLEFT : p.X > ClientSize.Width - f * 2 ? HTTOPRIGHT : HTTOP); return; }
					m.Result = (IntPtr)(b == null ? HTCAPTION : b.Icon == Ic.Max ? HTMAXBUTTON : HTCLIENT); return; // 说自己是最大化按钮，Windows 11 才会弹贴边分屏
				}
				case WM_NCMOUSEMOVE: {
					bool mx = m.WParam.ToInt32() == HTMAXBUTTON; Hot(mx ? Btns.First(b => b.Icon == Ic.Max) : null);
					if (mx && !ncTrack) { ncTrack = true; var t = new TRACKMOUSEEVENT { cbSize = System.Runtime.InteropServices.Marshal.SizeOf(typeof(TRACKMOUSEEVENT)), dwFlags = 0x12, hwnd = Handle }; TrackMouseEvent(ref t); }
					break;
				}
				case WM_NCMOUSELEAVE: ncTrack = false; Hot(null); break;
				case WM_NCLBUTTONDOWN when m.WParam.ToInt32() == HTMAXBUTTON: case WM_NCLBUTTONDBLCLK when m.WParam.ToInt32() == HTMAXBUTTON: Down(Btns.First(b => b.Icon == Ic.Max)); m.Result = IntPtr.Zero; return;
				case WM_NCLBUTTONUP when m.WParam.ToInt32() == HTMAXBUTTON: Up(Btns.First(b => b.Icon == Ic.Max)); m.Result = IntPtr.Zero; return;
				case WM_NCACTIVATE: active = m.WParam != IntPtr.Zero; Invalidate(Bar); m.LParam = (IntPtr)(-1); break; // -1：不让系统画它的标题栏
				case WM_SETTINGCHANGE: base.WndProc(ref m); if (System.Runtime.InteropServices.Marshal.PtrToStringUni(m.LParam) == "ImmersiveColorSet") ThemeChanged(); return;
				case WM_DPICHANGED: {
					base.WndProc(ref m); var r = (RECT)System.Runtime.InteropServices.Marshal.PtrToStructure(m.LParam, typeof(RECT));
					SetWindowPos(Handle, IntPtr.Zero, r.L, r.T, r.R - r.L, r.B - r.T, 0x14); Scaled(); Place(); return;
				}
			}
			base.WndProc(ref m);
		}
		protected virtual void ThemeChanged() { }
		protected virtual void Scaled() { }
		protected override void Dispose(bool d) { if (d) { tick.Dispose(); tip.Dispose(); } base.Dispose(d); }

		// 读屏软件能念出顶栏上的按钮
		protected override AccessibleObject CreateAccessibilityInstance() => new Acc(this);
		sealed class Acc : ControlAccessibleObject {
			readonly FrameForm f; public Acc(FrameForm o) : base(o) { f = o; }
			BarBtn[] B => f.Btns.Where(b => b.On).ToArray();
			public override int GetChildCount() => B.Length;
			public override AccessibleObject GetChild(int i) => i >= 0 && i < B.Length ? new One(f, B[i]) : null;
		}
		sealed class One : AccessibleObject {
			readonly FrameForm f; readonly BarBtn b; public One(FrameForm o, BarBtn x) { f = o; b = x; }
			public override string Name { get => b.Tip; set { } }
			public override AccessibleRole Role => AccessibleRole.PushButton;
			public override Rectangle Bounds => f.RectangleToScreen(b.R);
			public override AccessibleObject Parent => f.AccessibilityObject;
			public override string DefaultAction => "按"; public override void DoDefaultAction() => b.Click?.Invoke();
		}
	}
}
