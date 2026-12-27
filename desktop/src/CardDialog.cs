// 盖在窗口上的小卡片（第一次关窗口问一次）。网页窗口上面盖不了网页，所以用系统的半透明窗口自己画，样子跟第一页的卡片一样。
// 不等网页：网页卡住了也能关窗口
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Linq;
using System.Windows.Forms;
using static RouterPanel.Win32;

namespace RouterPanel {
	sealed class CardDialog : Form {
		sealed class B { public string T, V; public bool Pri; public RectangleF R; public readonly Tween Hover = new Tween(), Press = new Tween(); }
		readonly string title, msg; readonly B[] btns; readonly bool dk = Theme.Dark; readonly Form main; readonly float k; int focus = -1; B down; bool closing;
		readonly Tween show = new Tween(); readonly System.Windows.Forms.Timer tick = new System.Windows.Forms.Timer { Interval = 12 };
		public string Result;

		CardDialog(Form f, string t, string m, (string t, string v, bool pri)[] b) {
			main = f; title = t; msg = m; btns = b.Select(x => new B { T = x.t, V = x.v, Pri = x.pri }).ToArray(); k = f.DeviceDpi / 96f;
			FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; Text = t; AccessibleName = t; AccessibleDescription = m; AccessibleRole = AccessibleRole.Dialog; KeyPreview = true;
			Bounds = f.RectangleToScreen(f.ClientRectangle);
			tick.Tick += (s, e) => { bool go = show.Step(); foreach (var x in btns) go |= x.Hover.Step() | x.Press.Step(); if (go) Render(); if (closing && show.V <= 0) { tick.Stop(); Close(); } else if (!go) tick.Stop(); };
		}
		public static string Ask(Form f, string t, string m, params (string t, string v, bool pri)[] b) { using (var d = new CardDialog(f, t, m, b)) { d.ShowDialog(f); return d.Result; } }
		protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80000 | 0x80; return p; } } // 半透明窗口，不进 Alt+Tab
		protected override void OnShown(EventArgs e) { base.OnShown(e); show.Run(1, 320); Go(); }
		void Go() { if (Theme.Calm) { show.Step(); foreach (var x in btns) { x.Hover.Step(); x.Press.Step(); } Render(); if (closing) Close(); } else { Render(); tick.Start(); } }
		void Done(string v) { if (closing) return; Result = v; closing = true; show.Run(0, 170); Go(); }

		void Render() {
			if (IsDisposed || Width < 1 || Height < 1) return;
			using (var bmp = new Bitmap(Width, Height, PixelFormat.Format32bppPArgb)) {
				using (var g = Graphics.FromImage(bmp)) Card(g, show.V);
				IntPtr sc = GetDC(IntPtr.Zero), mem = CreateCompatibleDC(sc), h = bmp.GetHbitmap(Color.FromArgb(0)), old = SelectObject(mem, h);
				try { var p = new POINT { X = Left, Y = Top }; var z = new SIZE { W = Width, H = Height }; var o = new POINT(); var bl = new BLEND { alpha = 255, format = 1 }; UpdateLayeredWindow(Handle, sc, ref p, ref z, mem, ref o, 0, ref bl, 2); }
				finally { SelectObject(mem, old); DeleteObject(h); DeleteDC(mem); ReleaseDC(IntPtr.Zero, sc); }
			}
		}
		void Card(Graphics g, float a) {
			g.SmoothingMode = SmoothingMode.AntiAlias; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.TextRenderingHint = a >= 1 && btns.All(b => b.Press.V == 0) ? TextRenderingHint.AntiAliasGridFit : TextRenderingHint.AntiAlias; // 停住以后对齐像素，字更清楚
			using (var b = new SolidBrush(Color.FromArgb((int)(107 * a), Color.Black))) g.FillRectangle(b, 0, 0, Width, Height);
			float w = Math.Min(380 * k, Width - 40 * k), h = 160 * k, x = (Width - w) / 2, y = (Height - h) / 2 + (closing ? 0 : 14 * k * (1 - a)), sc = closing ? .95f + .05f * a : .94f + .06f * a; int al = (int)(255 * a);
			g.TranslateTransform(Width / 2f, y + h / 2); g.ScaleTransform(sc, sc); g.TranslateTransform(-Width / 2f, -(y + h / 2));
			for (int i = 30; i > 0; i--) using (var p = Theme.Round(new RectangleF(x - i * k, y - i * .8f * k + 12 * k, w + i * 2 * k, h + i * 1.8f * k), (22 + i) * k)) using (var b = new SolidBrush(Color.FromArgb((int)Math.Round((i < 14 ? 3 : 2) * a), Color.Black))) g.FillPath(b, p); // 阴影
			using (var p = Theme.Round(new RectangleF(x, y, w, h), 22 * k)) using (var b = new SolidBrush(Color.FromArgb(al, Theme.Card(dk)))) { g.FillPath(b, p); if (dk) using (var q = new Pen(Color.FromArgb((int)(18 * a), Color.White), k)) g.DrawPath(q, p); }
			using (var f = new StringFormat { Alignment = StringAlignment.Center, LineAlignment = StringAlignment.Center, FormatFlags = StringFormatFlags.NoWrap }) {
				using (var ft = Theme.Font(19 * k, true)) using (var b = new SolidBrush(Color.FromArgb(al, Theme.Text(dk)))) g.DrawString(title, ft, b, new RectangleF(x, y + 20 * k, w, 28 * k), f);
				using (var ft = Theme.Font(14.5f * k)) using (var b = new SolidBrush(Color.FromArgb(al, Theme.Muted(dk)))) g.DrawString(msg, ft, b, new RectangleF(x, y + 50 * k, w, 24 * k), f);
				float gap = 10 * k, bw = (w - 36 * k - gap * (btns.Length - 1)) / btns.Length, bx = x + 18 * k;
				foreach (var it in btns) {
					it.R = new RectangleF(bx, y + 92 * k, bw, 50 * k); bx += bw + gap; var c = it.Pri ? Theme.Text(dk) : Theme.Mix(Theme.Card(dk), Theme.Text(dk), .06f + .05f * it.Hover.V); if (it.Pri) c = Theme.Mix(c, Theme.Card(dk), .12f * it.Hover.V);
					var st = g.Save(); float s2 = 1 - .03f * it.Press.V, mx = it.R.X + it.R.Width / 2, my = it.R.Y + it.R.Height / 2; g.TranslateTransform(mx, my); g.ScaleTransform(s2, s2); g.TranslateTransform(-mx, -my);
					using (var p = Theme.Round(it.R, 14 * k)) using (var b = new SolidBrush(Color.FromArgb(al, c))) { g.FillPath(b, p); if (focus >= 0 && btns[focus] == it) using (var ring = Theme.Round(RectangleF.Inflate(it.R, 3 * k, 3 * k), 17 * k)) using (var q = new Pen(Color.FromArgb(al, 0x2f, 0x5b, 0xea), 2 * k)) g.DrawPath(q, ring); }
					using (var ft = Theme.Font(16 * k, true)) using (var b = new SolidBrush(Color.FromArgb(al, it.Pri ? Theme.Card(dk) : Theme.Text(dk)))) g.DrawString(it.T, ft, b, it.R, f);
					g.Restore(st);
				}
			}
		}
		B At(Point p) => btns.FirstOrDefault(b => b.R.Contains(p));
		protected override void OnMouseMove(MouseEventArgs e) { var h = At(e.Location); foreach (var b in btns) b.Hover.Run(b == h ? 1 : 0, 140); Cursor = h != null ? Cursors.Hand : Cursors.Default; Go(); }
		protected override void OnMouseDown(MouseEventArgs e) { if (e.Button != MouseButtons.Left) return; down = At(e.Location); if (down != null) { down.Press.Run(1, 80); Go(); } }
		protected override void OnMouseUp(MouseEventArgs e) { if (down == null) return; var d = down; down = null; d.Press.Run(0, 380, Tween.Spring); Go(); if (At(e.Location) == d) Done(d.V); }
		protected override bool ProcessCmdKey(ref Message m, Keys key) {
			if (key == Keys.Escape) { Done(null); return true; }
			if (key == Keys.Tab || key == Keys.Right) { focus = (focus + 1) % btns.Length; Go(); return true; }
			if (key == (Keys.Tab | Keys.Shift) || key == Keys.Left) { focus = (Math.Max(focus, 0) + btns.Length - 1) % btns.Length; Go(); return true; }
			if (key == Keys.Enter || key == Keys.Space) { Done((focus >= 0 ? btns[focus] : btns.First(b => b.Pri)).V); return true; }
			return base.ProcessCmdKey(ref m, key);
		}
		protected override void OnFormClosing(FormClosingEventArgs e) { if (!closing && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Done(null); return; } base.OnFormClosing(e); }
		protected override void Dispose(bool d) { if (d) tick.Dispose(); base.Dispose(d); }
		protected override AccessibleObject CreateAccessibilityInstance() => new Acc(this);
		sealed class Acc : ControlAccessibleObject {
			readonly CardDialog f; public Acc(CardDialog o) : base(o) { f = o; }
			public override int GetChildCount() => f.btns.Length; public override AccessibleObject GetChild(int i) => i >= 0 && i < f.btns.Length ? new One(f, i) : null;
		}
		sealed class One : AccessibleObject {
			readonly CardDialog f; readonly int i; public One(CardDialog o, int n) { f = o; i = n; }
			public override string Name { get => f.btns[i].T; set { } } public override AccessibleRole Role => AccessibleRole.PushButton; public override AccessibleObject Parent => f.AccessibilityObject;
			public override Rectangle Bounds => f.RectangleToScreen(Rectangle.Round(f.btns[i].R)); public override string DefaultAction => "按"; public override void DoDefaultAction() => f.Done(f.btns[i].V);
		}
	}
}
