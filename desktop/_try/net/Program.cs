using System; using System.Drawing; using System.IO; using System.Windows.Forms; using Microsoft.Web.WebView2.Core; using Microsoft.Web.WebView2.WinForms;
static class P {
	[STAThread] static void Main() {
		Application.EnableVisualStyles();
		var f = new Form { Text = "TryNet", ClientSize = new Size(1000, 680), StartPosition = FormStartPosition.CenterScreen, Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath) };
		var tray = new NotifyIcon { Icon = f.Icon, Text = "TryNet", Visible = true };
		// 跟安卓一样两个网页窗口叠着
		var home = new WebView2 { Dock = DockStyle.Fill }; var site = new WebView2 { Dock = DockStyle.Fill, Visible = false }; f.Controls.Add(home); f.Controls.Add(site);
		f.Load += async (s, e) => {
			var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TryNet"));
			await home.EnsureCoreWebView2Async(env); await site.EnsureCoreWebView2Async(env);
			home.CoreWebView2.NavigateToString(new StreamReader(typeof(P).Assembly.GetManifestResourceStream("home.html")).ReadToEnd());
			site.CoreWebView2.NavigateToString("<h1>site</h1>");
		};
		Application.Run(f); tray.Dispose();
	}
}
