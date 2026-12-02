// 等条件成立就往下走，最多等 ms（第 3 条：把写死的「等几秒」换成「等某样东西出现」，用户 12/02 22:5x）
// until(() => 计数 > n, 6000)：Node 这边的条件（模拟路由器收到的请求数等），每 50 毫秒看一次
// 到点还没成立不报错，照常往下走，后面的检查会照实报错（跟以前写死等待的行为一样）
const until = async (fn, ms = 10000, every = 50) => {
	const t0 = Date.now();
	for (;;) {
		try { if (await fn()) return true; } catch (e) {}
		if (Date.now() - t0 >= ms) return false;
		await new Promise((r) => setTimeout(r, every));
	}
};
module.exports = { until };
