// 测试默认不许连外网（#113，11/29：test_hot 删掉本地补丁后 cmcp-hot 去了真的 GitHub，下回来真的旧补丁 hot-6.0.0-9，测试结果跟本地文件对不上）
// 放在测试文件最前面 import：
//   · 测试跑起来的路由器程序（sh、ucode 里的 curl / wget / uclient-fetch）：代理设成一个没人听的本机端口，连外网马上失败；本机地址不走代理
//   · 测试进程里的 fetch：只许连本机，连别处直接报错（测试自己把 fetch 换成假的不受影响）
// 真要连外网的测试（目前没有）：运行时加 CMCP_TEST_NET=1
const DEAD = 'http://127.0.0.1:9';
const LOCAL = '127.0.0.1,localhost,::1,[::1]';
export const NONET = process.env.CMCP_TEST_NET !== '1';
if (NONET) {
	for (const k of ['http_proxy', 'https_proxy', 'HTTP_PROXY', 'HTTPS_PROXY', 'all_proxy', 'ALL_PROXY', 'ftp_proxy']) process.env[k] = DEAD;
	process.env.no_proxy = process.env.NO_PROXY = LOCAL;
	const real = globalThis.fetch;
	if (real && !real.__nonet) {
		const guard = async (input, init) => {
			const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input?.url;
			let h = '';
			try { h = new URL(url).hostname; } catch (e) {}
			if (h && !['127.0.0.1', 'localhost', '::1', '[::1]'].includes(h)) throw new Error('测试不许连外网：' + url + '（要连就加 CMCP_TEST_NET=1）');
			return real(input, init);
		};
		guard.__nonet = true;
		globalThis.fetch = guard;
	}
}
