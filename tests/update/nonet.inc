# 测试默认不许连外网（#113）：被测的路由器程序里的 curl / wget 走一个没人听的本机端口，连外网马上失败；本机地址和 file:// 不受影响
# 每个测试开头 . "$(dirname "$0")/nonet.inc"；真要连外网加 CMCP_TEST_NET=1
if [ "${CMCP_TEST_NET:-}" != 1 ]; then
	for k in http_proxy https_proxy HTTP_PROXY HTTPS_PROXY all_proxy ALL_PROXY ftp_proxy; do export "$k=http://127.0.0.1:9"; done
	export no_proxy='127.0.0.1,localhost,::1' NO_PROXY='127.0.0.1,localhost,::1'
fi
