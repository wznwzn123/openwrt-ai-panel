// 网址规则、列表存取的单元测试：Windows 上直接跑 unit.exe，云端 Linux 用 mono 跑（DPAPI 那几条只在 Windows 上跑）
using System;
using System.IO;
using System.Linq;
using RouterPanel;
static class Unit {
	static int ok, bad;
	static void T(string n, bool c) { if (c) ok++; else { bad++; Console.WriteLine("没过 " + n); } }
	static int Main() {
		Console.OutputEncoding = System.Text.Encoding.UTF8;
		var saved = new[] { "https://my.router.net/panel/", "https://p.router.net:8443/panel/", "http://192.168.1.1:906/panel/" };
		var r = new Rules("https://hub.test", () => saved);
		void N(string u, Go g) => T("网页跳 " + u + " → " + g + "，实际 " + r.Nav(u), r.Nav(u) == g);
		N("https://hub.test/app", Go.Inside); N("https://k7m3p9xa.hub.test/panel/?p=main", Go.Inside); N("https://HUB.test/app", Go.Inside);
		N("https://hub.test/app?ok=abcd2345", Go.Browser); N("https://hub.test/app?x=1&ok=abcd2345", Go.Browser); N("https://k7m3p9xa.hub.test/app?ok=abcd2345", Go.Inside);
		N("https://my.router.net/anything", Go.Inside); N("https://p.router.net:8443/panel/", Go.Inside); N("https://p.router.net/panel/", Go.Browser); // 端口不一样不算同一台
		N("http://192.168.1.1:906/panel/", Go.Inside); N("http://10.0.0.1/", Go.Inside); N("http://172.16.0.1/", Go.Inside); N("http://172.32.0.1/", Go.Browser); N("http://8.8.8.8/", Go.Browser); N("http://hub.test/app", Go.Browser);
		N("https://evil.com/", Go.Browser); N("https://hub.test.evil.com/", Go.Browser); N("https://evilhub.test/", Go.Browser); N("https://hub.test@evil.com/", Go.Block); N("https://a:b@hub.test/", Go.Block);
		N("routerpanel://home", Go.Home); N("routerpanel://widget?k=1", Go.Block); N("routerpanel://auth", Go.Block);
		foreach (var u in new[] { "file:///C:/Windows/System32/calc.exe", "file://evil/share/x.exe", "ms-settings:", "ms-msdt:/id", "search-ms:query=x", "javascript:alert(1)", "data:text/html,x", "vbscript:x", "shell:startup", "cmd:calc", "", null, "not a url", "\\\\evil\\share", "C:\\x.exe", "mailto:a@b.c", "tel:1" }) N(u, Go.Block);
		N("about:blank", Go.Inside); N("about:config", Go.Block); N("blob:https://k7m3p9xa.hub.test/1-2-3", Go.Inside); N("blob:https://evil.com/1", Go.Block); N("blob:null/1", Go.Block); N("blob:file:///x", Go.Block); N("edge://settings", Go.Block); N("view-source:https://hub.test/", Go.Block);
		// 第一页点的
		void H(string u, Go g) { var x = r.FromHome(u); T("第一页点 " + u + " → " + g + "，实际 " + x, x == g); }
		T("没开过的自建版：网页自己跳过去交给浏览器", r.Nav("https://new.router.org/panel/") == Go.Browser);
		H("https://new.router.org/panel/#login=abcdefghijklmnop", Go.Inside); N("https://new.router.org/panel/x", Go.Inside); N("https://new.router.org:444/panel/", Go.Browser);
		H("https://evil.com/", Go.Browser); H("https://evil.com/panelx", Go.Browser); H("http://192.168.1.1:906/panel/", Go.Inside); H("http://192.168.1.1/", Go.Browser); H("http://8.8.8.8/panel/", Go.Browser); H("file:///C:/x", Go.Block); H("https://hub.test/app?ok=abcd2345", Go.Browser);
		// 记进列表
		T("记到 /panel/ 为止", r.PanelKey("https://my.router.net/panel/index.html?p=main#login=SECRET") == "https://my.router.net/panel/");
		T("带端口", r.PanelKey("http://192.168.1.1:906/panel/") == "http://192.168.1.1:906/panel/");
		foreach (var u in new[] { "https://hub.test/panel/", "https://hub.test/app", "https://evil.com/panel/", "https://my.router.net/panelx/", "http://8.8.8.8/panel/", "about:blank" }) T("不记 " + u, r.PanelKey(u) == null);
		// 家里地址、http、权限
		foreach (var h in new[] { "10.1.2.3", "192.168.0.1", "172.16.0.1", "172.31.255.255" }) T("家里 " + h, Rules.LanHost(h));
		foreach (var h in new[] { "172.15.0.1", "172.32.0.1", "192.169.1.1", "127.0.0.1", "0.0.0.0", "10.1.2", "10.1.2.256", "10.1.2.3.evil.com", "localhost", "", null, "169.254.1.1" }) T("不是家里 " + h, !Rules.LanHost(h));
		T("http 请求：外面的不行", !Rules.HttpOk("http://evil.com/a.js")); T("http 请求：家里的行", Rules.HttpOk("http://192.168.1.1:906/a.js")); T("https 都行", Rules.HttpOk("https://x.com/a.js"));
		T("权限：面板", r.CanAsk("https://k7m3p9xa.hub.test/panel/")); T("权限：官网", r.CanAsk("https://hub.test/app")); T("权限：远程页面不行", !r.CanAsk("https://x1.hub.test/ui/")); T("权限：别的网站不行", !r.CanAsk("https://evil.com/panel/"));
		T("官网地址没写对时谁都不放行", new Rules("", () => new string[0]).Nav("https://hub.test/") == Go.Browser && new Rules("http://hub.test", () => new string[0]).Nav("https://hub.test/") == Go.Browser);
		// 网页交给程序的话
		T("官网说名字", r.Said("https://hub.test/app", "routerpanel://name?h=k7m3p9xa.hub.test&n=%E5%AE%B6%E9%87%8C") is var a1 && a1 != null && a1.Value.op == "name" && a1.Value.key == "https://k7m3p9xa.hub.test/panel/" && a1.Value.val == "家里");
		foreach (var u in new[] { "routerpanel://name?h=evil.com&n=x", "routerpanel://name?h=my.router.net&n=x", "routerpanel://name?h=hub.test&n=x", "routerpanel://name?h=a@evil.com&n=x", "routerpanel://name", "routerpanel://name?h=&n=" }) T("官网说别处的：不理 " + u, r.Said("https://hub.test/app", u) is var a2 && a2 != null && a2.Value.op == "");
		T("面板说名字：不理", r.Said("https://k7m3p9xa.hub.test/panel/", "routerpanel://name?h=k7m3p9xa.hub.test&n=x").Value.op == "");
		T("面板交钥匙：记在它自己名下", r.Said("https://k7m3p9xa.hub.test/panel/?p=main#x", "routerpanel://widget?k=abcd1234.x") is var a3 && a3 != null && a3.Value.op == "widget" && a3.Value.key == "https://k7m3p9xa.hub.test/panel/" && a3.Value.val == "abcd1234.x");
		foreach (var u in new[] { "https://hub.test/app", "https://evil.com/panel/", "https://k7m3p9xa.hub.test/ui/", "about:blank", "" }) T("别的网页交钥匙：不理 " + u, r.Said(u, "routerpanel://widget?k=abcd1234.x").Value.op == "");
		foreach (var u in new[] { "routerpanel://home", "https://hub.test/", "file:///c:/x", "", null }) T("不是交给程序的话 " + u, r.Said("https://hub.test/app", u) == null);
		// 在家直接连：只放行这两种
		string P32 = new string('a', 32); T("直连：带通行证的行", Lan.BodyOk("pass", "{\"method\":\"panel/live\",\"pass\":\"" + P32 + "\"}") && Lan.BodyOk("pass", "[{\"method\":\"panel/live\",\"pass\":\"" + P32 + "\"}]") && Lan.BodyOk("lan", "{\"method\":\"panel/lan_hi\"}"));
		foreach (var x in new[] { "{\"method\":\"panel/live\"}", "{\"method\":\"tools/call\",\"pass\":\"" + P32 + "\"}", "[]", "", "x", "[{\"method\":\"panel/live\",\"pass\":\"" + P32 + "\"},{\"method\":\"panel/live\"}]" }) T("直连：不放行 " + x, !Lan.BodyOk("pass", x)); T("直连：lan 只能问 lan_hi", !Lan.BodyOk("lan", "{\"method\":\"panel/lan_pw\"}") && !Lan.BodyOk("widget", "{\"method\":\"panel/lan_hi\"}"));
		T("直连：外面的地址不发", Lan.Ask("{\"id\":3,\"ip\":\"8.8.8.8\",\"port\":906,\"path\":\"lan\",\"body\":\"{\\\"method\\\":\\\"panel/lan_hi\\\"}\"}", "x").Result.Contains("\"st\":0")); T("直连：乱写的不理", Lan.Ask("xx", "x").Result == null);
		// 列表
		var l = Store.Clean("[{\"url\":\"https://a.b/panel/\",\"name\":\"家里\",\"at\":1767000000000},{\"url\":\"https://a.b/panel/\",\"name\":\"重复\"},{\"url\":\"https://a.b/panel/#login=x\"},{\"url\":\"https://a.b/\"},{\"url\":\"http://8.8.8.8/panel/\"},{\"url\":\"http://10.0.0.1:906/panel/\",\"name\":\"\"},{\"url\":\"file:///panel/\"},{\"url\":5},7,null]");
		T("列表只收对的 " + l.Count, l.Count == 2 && l[0].Name == "家里" && l[0].At == 1767000000000 && l[1].Name == "10.0.0.1");
		foreach (var s in new[] { "", null, "{}", "[", "5", "\"x\"" }) T("坏的当空的 " + s, Store.Clean(s).Count == 0);
		T("最多 50 台", Store.Clean("[" + string.Join(",", Enumerable.Range(0, 90).Select(i => "{\"url\":\"https://r" + i + ".x/panel/\"}")) + "]").Count == 50);
		T("名字最多 40 个字", Store.Clean("[{\"url\":\"https://a.b/panel/\",\"name\":\"" + new string('长', 99) + "\"}]")[0].Name.Length == 40);
		// 更新说明书
		T("版本比大小", UpdInfo.Newer("7.10.0", "7.9.9") && UpdInfo.Newer("7.2.1", "7.2.0") && !UpdInfo.Newer("7.2.0", "7.2.0") && !UpdInfo.Newer("7.1.9", "7.2.0") && !UpdInfo.Newer("8", "7.2.0") && !UpdInfo.Newer("8.0.0-x", "7.2.0") && !UpdInfo.Newer(null, "7.2.0"));
		if (Environment.OSVersion.Platform == PlatformID.Win32NT) using (var ec = System.Security.Cryptography.ECDsa.Create(System.Security.Cryptography.ECCurve.NamedCurves.nistP256)) {
			var q = ec.ExportParameters(false).Q; var pub = Convert.ToBase64String(q.X.Concat(q.Y).ToArray()); string sha = new string('a', 64);
			string Info(string v, string h = null, long z = 3000000) => Json.To(new System.Collections.Generic.Dictionary<string, object> { ["version"] = v, ["size"] = z, ["sha256"] = h ?? sha, ["notes"] = "- 更快" });
			string Sign(string info, string head = UpdInfo.Head) => Convert.ToBase64String(ec.SignData(System.Text.Encoding.UTF8.GetBytes(head + info), System.Security.Cryptography.HashAlgorithmName.SHA256));
			string Doc(string info, string sig) => Json.To(new System.Collections.Generic.Dictionary<string, object> { ["info"] = info, ["sig"] = sig });
			UpdInfo C(string info, string sig = null) => UpdInfo.Check(Doc(info, sig ?? Sign(info)), pub, "7.2.0");
			var u = C(Info("7.3.0")); T("对的收下", u != null && u.Ver == "7.3.0" && u.Size == 3000000 && u.Sha == sha && u.Notes == "- 更快");
			T("改过一个字：不收", C(Info("7.3.0").Replace("更快", "更慢"), Sign(Info("7.3.0"))) == null); T("换了 SHA-256：不收", C(Info("7.3.0", new string('b', 64)), Sign(Info("7.3.0"))) == null); T("旧版本：不收", C(Info("7.1.0")) == null); T("一样的版本：不收", C(Info("7.2.0")) == null);
			T("别处签的（没有前面那一行）：不收", C(Info("7.3.0"), Sign(Info("7.3.0"), "")) == null); T("没签名：不收", C(Info("7.3.0"), "") == null); T("大小不对：不收", C(Info("7.3.0", null, 5)) == null && C(Info("7.3.0", null, 900000000)) == null); T("SHA-256 写法不对：不收", C(Info("7.3.0", "xyz")) == null);
			using (var e2 = System.Security.Cryptography.ECDsa.Create(System.Security.Cryptography.ECCurve.NamedCurves.nistP256)) T("别人的钥匙签的：不收", UpdInfo.Check(Doc(Info("7.3.0"), Convert.ToBase64String(e2.SignData(System.Text.Encoding.UTF8.GetBytes(UpdInfo.Head + Info("7.3.0")), System.Security.Cryptography.HashAlgorithmName.SHA256))), pub, "7.2.0") == null);
			foreach (var x in new[] { "", "{}", "[]", null, "{\"info\":5,\"sig\":6}" }) T("坏的：不收 " + x, UpdInfo.Check(x, pub, "7.2.0") == null); T("没有公钥：不收", UpdInfo.Check(Doc(Info("7.3.0"), Sign(Info("7.3.0"))), "", "7.2.0") == null);
		}
		if (Environment.OSVersion.Platform == PlatformID.Win32NT) {
			var d = Path.Combine(Path.GetTempPath(), "rpunit" + Guid.NewGuid().ToString("N")); var st = new Store(d); T("新的是空的", st.Routers.Count == 0 && st.Close == "" && st.Bounds == null);
			st.Remember("https://a.b/panel/"); st.Remember("https://a.b/panel/"); st.Close = "tray"; st.Bounds = new[] { 1, 2, 1100, 760 }; st.Max = true; st.SaveSet();
			var s2 = new Store(d); T("存得住", s2.Routers.Count == 1 && s2.Routers[0].Url == "https://a.b/panel/" && s2.Close == "tray" && s2.Bounds[2] == 1100 && s2.Max); T("按网址找名字", s2.NameOf("https://a.b/panel/?p=x#y") == "a.b" && s2.NameOf("https://c.d/panel/") == null);
			var key = "abcd1234." + new string('k', 32); s2.SetKey("https://a.b/panel/", key); s2.SetKey("https://a.b/panel/", "乱写"); T("钥匙存得住，第一页拿不到", new Store(d).KeyOf("https://a.b/panel/") == key && !s2.RoutersJson().Contains("kkkk")); s2.SetRouters("[{\"url\":\"https://a.b/panel/\",\"name\":\"a.b\"}]"); T("第一页存回来：钥匙还在", s2.KeyOf("https://a.b/panel/") == key);
			T("官网的名字：换掉网址", s2.Named("https://a.b/panel/", "家里") && new Store(d).NameOf("https://a.b/panel/") == "家里"); T("自己改过名的不动", !s2.Named("https://a.b/panel/", "公司") && !s2.Named("https://c.d/panel/", "x"));
			T("硬盘上看不到网址", !System.Text.Encoding.UTF8.GetString(File.ReadAllBytes(Path.Combine(d, "routers.dat"))).Contains("a.b"));
			File.WriteAllBytes(Path.Combine(d, "routers.dat"), new byte[] { 1, 2, 3 }); File.WriteAllText(Path.Combine(d, "settings.json"), "{\"close\":\"x\",\"bounds\":[1,\"a\"]}"); var s3 = new Store(d); T("文件坏了当空的，不崩", s3.Routers.Count == 0 && s3.Close == "" && s3.Bounds == null); Directory.Delete(d, true);
		}
		Console.WriteLine($"过 {ok}，没过 {bad}"); return bad == 0 ? 0 : 1;
	}
}
