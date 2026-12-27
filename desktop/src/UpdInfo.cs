// 更新说明书：核对签名、版本、写法。只有规则，不碰网络和文件
using System;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace RouterPanel {
	sealed class UpdInfo {
		public string Ver, Sha, Notes, Min; public long Size;
		public const string Head = "openwrt-ai-panel pc update v1\n"; // 签名前面固定加这一行：别处用同一种办法签的东西拿来这里用不了
		public static int[] Num(string v) => Regex.IsMatch(v ?? "", @"^\d{1,4}\.\d{1,4}\.\d{1,4}$") ? v.Split('.').Select(int.Parse).ToArray() : null;
		public static bool Newer(string a, string b) { int[] x = Num(a), y = Num(b); if (x == null || y == null) return false; for (int i = 0; i < 3; i++) if (x[i] != y[i]) return x[i] > y[i]; return false; }
		// 对了才返回；签名不对、写错、不比现在的新，一律返回 null。good：签名对不对（对了但不比现在的新 = 已是最新）
		public static UpdInfo Check(string json, string pub, string now) => Check(json, pub, now, out _);
		public static UpdInfo Check(string json, string pub, string now, out bool good) {
			good = false;
			try {
				var o = Json.From(json); string info = Json.Str(o, "info"), sig = Json.Str(o, "sig"); byte[] k = Convert.FromBase64String(pub), s = Convert.FromBase64String(sig); if (k.Length != 64 || s.Length != 64 || info.Length > 20000) return null;
				using (var ec = ECDsa.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = new ECPoint { X = k.Take(32).ToArray(), Y = k.Skip(32).ToArray() } })) if (!ec.VerifyData(Encoding.UTF8.GetBytes(Head + info), s, HashAlgorithmName.SHA256)) return null; good = true;
				var j = Json.From(info); var u = new UpdInfo { Ver = Json.Str(j, "version"), Sha = Json.Str(j, "sha256"), Size = Json.Num(j, "size"), Notes = Json.Str(j, "notes"), Min = Json.Str(j, "min") };
				return Newer(u.Ver, now) && Regex.IsMatch(u.Sha, "^[0-9a-f]{64}$") && u.Size > 100000 && u.Size < 200000000 ? u : null;
			} catch { return null; }
		}
	}
}
