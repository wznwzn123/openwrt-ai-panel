# 安装教程：AI 版 · 精简版

> 用 Claude、ChatGPT 等 AI 中文对话管理路由器，同时有手机控制面板和本地看门狗。不需要 Cloudflare 账号也能装（用临时隧道）。

安装包：**`openwrt-claude-panel.tar.gz`**（所有版本通用，在 [Releases](https://github.com/wznwzn123/openwrt-ai-panel/releases/latest) 页面下载，安装时在终端里选版本）

其他版本的教程：[AI 版 · 完整版](install-ai-full.md) · [纯面板版 · 精简版](install-noai-lite.md) · [纯面板版 · 完整版](install-noai-full.md)


## 你需要准备

- 一台 **OpenWrt 22.03 或更新**的路由器（Kwrt、ImmortalWrt 等也可以，18.06、21.02 这类老固件安装时自动补运行环境），并且能上网
- 一台电脑，用来登录路由器的命令行（Windows 10/11、macOS 自带 `ssh` 和 `scp`，不用另装软件）。**只有手机也行**，见下面「只用手机装」
- 路由器闪存剩余空间 **40 MB 以上**（主要是 Cloudflare 隧道程序）；大多数家用路由器的闪存是压缩的（UBIFS、JFFS2），剩 **22 MB** 以上就行（6.0 起）。登录路由器后运行 `df -h /overlay` 看 `Available` 一列
- 一个能添加远程 MCP 连接器的 **AI 应用**：Claude（自定义连接器）、ChatGPT（自定义 MCP 服务器），或者 Cherry Studio 这类客户端（接 DeepSeek、通义千问等）

> **只用手机装：** 手机连上家里 Wi-Fi，打开路由器后台「服务 → 终端」（或手机 SSH 软件），粘贴下面这条命令（**所有版本都是这一条，不用改**），选版本时第一个问题输 **1**、第二个问题输 **1**，然后从第 3 步接着看。详细步骤见 [📱 手机教程](install-phone.md)。
>
> ```sh
> cd /tmp && wget -O p.tar.gz https://yrlove520.com/dl/openwrt-claude-panel.tar.gz && tar xzf p.tar.gz && cd openwrt-claude-panel && sh install.sh
> ```

下面的命令里，`192.168.1.1` 换成你路由器的地址，`router.example.com` 换成你自己的域名。

## 第 1 步：下载安装包

打开 [Releases](https://github.com/wznwzn123/openwrt-ai-panel/releases/latest)，在 **Assets** 里下载 **`openwrt-claude-panel.tar.gz`**（所有自建版都是这一个包，版本在安装时选），放到电脑的「下载」文件夹。

## 第 2 步：传到路由器并安装

在电脑上打开终端（Windows：开始菜单搜「PowerShell」；macOS：「终端」），先进入下载文件夹：

```sh
cd ~/Downloads
```

把安装包传到路由器（会让你输入路由器的 root 密码，和登录 LuCI 的密码一样）：

```sh
scp openwrt-claude-panel.tar.gz root@192.168.1.1:/tmp/
```

> 如果提示 `scp: ... sftp-server: not found`，在 scp 后面加 `-O`：`scp -O openwrt-claude-panel.tar.gz root@192.168.1.1:/tmp/`

登录路由器，解压并运行安装脚本：

```sh
ssh root@192.168.1.1
cd /tmp && tar xzf openwrt-claude-panel.tar.gz && cd openwrt-claude-panel
sh install.sh
```

安装开始后终端会问两个问题，装「AI 版 · 精简版」这样选：

```
  装哪个版本？
  1) AI 版：手机面板 + 能用 Claude、ChatGPT 等 AI 对话管理路由器
  2) 纯面板版：只有手机面板，自己动手管理，不接 AI
输入 1 或 2，回车 [1]：1

  装精简版还是完整版？
  1) 精简版：手机面板 + 本地看门狗（不需要 Cloudflare 账号）
  2) 完整版：再加 Cloudflare 云端（手机/微信推送、云端备份、断电断网判断，需要先部署 Worker）
输入 1 或 2，回车 [1]：1
```

- 第一个问题输 **1**（AI 版），第二个问题输 **1**（精简版）
- 输错了也没关系：再运行一次安装命令，重新选就行，设置都保留

安装脚本会自动补装缺少的软件（ucode、uhttpd、curl、cloudflared），然后问你隧道的设置，见下一步。

## 第 3 步：设置 Cloudflare 隧道（让手机在外面也能打开）

面板只在路由器内部运行，靠 Cloudflare 隧道从外网访问：**不用公网 IP、不用开端口**。安装脚本会问：

```
隧道 token（可留空）：
```

**方式 A：临时隧道（最简单）** —— 直接按回车。会得到一个 `xxx.trycloudflare.com` 的地址。缺点：**路由器每次重启地址都会变**，变了要重新查（见文末常见问题）。

**方式 B：自己的域名（推荐长期使用）** —— 按下面的步骤拿到隧道 token 再填：

1. 登录 https://dash.cloudflare.com ，左侧进入 **Zero Trust**（第一次进要选免费套餐）
2. **Networks → Tunnels → Create a tunnel**，类型选 **Cloudflared**，名字随便填（比如 `router`）
3. 下一页会显示安装命令，复制命令里 `--token` 后面那一长串（以 `eyJ` 开头），这就是隧道 token
4. 继续到 **Public Hostname**：Subdomain 填 `router`，Domain 选你的域名，Service 选 **HTTP**，URL 填 **`127.0.0.1:18765`**，保存
5. 回到路由器，把 token 粘贴进去，再按提示填域名 `router.example.com`


## 第 4 步：记下登录地址

安装完成后会显示：

```
已安装：AI版·精简版

手机面板：https://router.example.com/panel/

登录地址（第一次打开面板时粘贴）：
  https://router.example.com/cgi-bin/mcp/xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx

AI 连接器地址（在 AI 应用里添加连接器时填它，比如 Claude「设置 → 连接器 → 添加自定义连接器」；只给 AI 用，打不开面板）：
  https://router.example.com/cgi-bin/mcp/yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy
```

**把登录地址和 AI 连接器地址复制保存好**（比如存到密码管理器）。⚠️ 地址里带着密钥，拿到它就等于拿到路由器的最高权限：**不要发给别人，也不要截图分享**。

## 第 5 步：在手机上打开面板

1. 手机浏览器打开 `https://router.example.com/panel/`（临时隧道就是 `https://xxx.trycloudflare.com/panel/`）
2. 粘贴上一步的**登录地址**，点登录
3. 添加到主屏幕，以后就像 App 一样打开：
   - **安卓**（Chrome / Edge）：右上角菜单 → 「添加到主屏幕」或「安装应用」
   - **iPhone**（Safari）：底部分享按钮 → 「添加到主屏幕」
4. 建议打开**面板锁**：侧边栏「系统操作」→「面板锁」，设一个密码，支持指纹解锁，离开 5 分钟自动上锁（6.0 起密码由路由器核对）。担心登录地址泄露的话，再在「我的主页 → 敏感信息」里打开「登录验证后台密码」：之后新手机光有登录地址进不来
5. 家里其他手机：在已经登录的手机上打开「我的主页 → 敏感信息」，输路由器后台密码验证后点「添加新手机」，用新手机扫码就直接登录，不用再粘贴地址

> 也可以直接在手机上打开安装完成时显示的 `https://…/panel/#login=…` 链接，自动登录。
>
> 打开面板菜单「AI 助手」，可以直接跟かぐや说话管理路由器，比如「网好慢」「暂停平板半小时」「改 Wi-Fi 密码」，不需要 API Key，不收费（7.1.1）。路由器离线时也能说，恢复后自动执行；自建版和本地版需要保持面板打开。

## 第 6 步：连接 AI

1. 打开你用的 AI 应用，添加连接器：
   - **Claude**（网页版 https://claude.ai 或 App）→ **设置 → 连接器 → 添加自定义连接器**
   - **ChatGPT**：chatgpt.com/plugins 点「+」→ Add custom MCP server，认证选 No authentication
   - **豆包**（电脑版）：「技能 · 连接器 · 伙伴」→ 新建 → 新建自定义连接器，传输类型 HTTP
   - **千问办公**（电脑版）：连接器 → 添加 → 手动填写配置，类型 Streamable HTTP
   - **Cherry Studio 等支持 MCP 的客户端**：添加 MCP 服务器，类型选 Streamable HTTP
   - 每个 AI 怎么填，面板菜单「AI 助手 → 接入 AI」里一步一步写着
2. 名称填「我的路由器」，URL 填 **AI 连接器地址**（第 4 步显示的，不是登录地址；忘了在面板「我的主页 → 敏感信息」（验证后）的「AI 连接器地址」里复制），不用填 OAuth，保存
3. 新开一个对话，试试：

   - 「看看路由器现在的状态」
   - 「谁在占网速？」
   - 「把节点切到延迟最低的日本节点」
   - 「OpenClash 最近有什么报错？」

会断网的操作（改网络、重启路由器、重启 OpenClash）AI 会先说明影响，等你确认才执行；改设置前会自动备份，可以让它回滚。

**AI 把网改断会自动恢复（7.1.1）**：改完路由器自己测，原来能上网、90 秒内没有恢复，或者修改 Wi-Fi、局域网后 3 分钟内没有设备连接，就恢复原来的设置并推送。在外面让 AI 修改 Wi-Fi 密码时，请在面板弹出的卡片上点「保留」。


**危险操作要你在手机上点「允许」（6.0）**：查看状态、换节点、测速照常；重启路由器、改设置、装卸软件、改代理规则、执行会改东西的命令，AI 会先推送到手机，你在面板里点「允许」才执行（只看的命令，比如 `cat`、`logread`、`uci show`，直接执行）。在面板「我的主页 → 敏感信息 → AI 连接器地址」里还能改成「只读」（只能查看）或「完全放开」（跟以前一样）。确认卡上还能点「始终允许这一类」（以后同一类不再问）或「始终允许全部」（等于完全放开，要先验证本人），在同一个地方能收回。这样连接器地址万一泄露，别人也做不了危险操作。

## 第 7 步：完成 🎉 日常使用小贴士

- **看门狗**会每 30 秒检查宽带、DNS、隧道、OpenClash，出问题自动修复，记录在「断线记录」页
- 每天 9:00 自动**体检**一次，结果在「断线记录」页查看
- 「设备」页可以给孩子的设备设**定时断网**（比如每天 23:00–07:00）
- OpenClash 的节点、订阅、规则、覆写都能在面板里改，不用再开电脑
- 想换个样子：「系统操作」→「主题与背景」，可以选预设背景或手机相册里的图片，调模糊和明暗；手机比较卡的话可以关掉玻璃效果
- 有新版本时面板「概览」页会提示，点「**一键更新**」，设置都保留、不会断网，装不好会自动退回
- 手机不用了：侧边栏最下面「**退出登录**」

## 升级 / 卸载

**升级**：面板「概览」页提示有新版时点「一键更新」（v2.0.2 起；v2.0.1 及更早的版本先用下面的办法手动升级一次）；或者把上面那条安装命令再运行一次（选版本时直接回车，默认就是现在装的），登录地址和所有设置都会保留。

**卸载**：

```sh
cd /tmp/openwrt-claude-panel
sh uninstall.sh          # 保留设置和记录，以后重装还能接着用
sh uninstall.sh --purge  # 全部删掉
```

分流加进代理插件的规则一起删掉（只删面板加的）。删完问一次要不要重启插件，会断网 10 到 30 秒，直接回车不重启。

（`/tmp` 重启后会清空，到时候重新解压一次安装包即可。）

## 常见问题

**临时隧道的地址变了，怎么查新地址？** 登录路由器运行：

```sh
grep -o "https://[a-z0-9-]*\.trycloudflare\.com" /tmp/claude-mcp-tunnel.log | tail -1
```

登录地址里 `/cgi-bin/mcp/` 后面的密钥不会变，只要把前面的域名换成新的，AI 应用里的连接器地址也要一起改域名。长期使用建议换成自己的域名：重新运行 `sh install.sh --tunnel-token <token> --domain router.example.com`。

**手机打不开面板？** 先确认路由器能上网；登录路由器运行 `/etc/init.d/claude-mcp restart`，再看 `logread | grep -E "uhttpd|cloudflared"` 有没有报错。

**登录地址泄露了怎么办？** 面板「我的主页 → 敏感信息」（验证后）的「更换登录密钥」，旧的登录地址立刻失效，原版页面的门禁钥匙也一起换；已经登录的手机照常能用，以后加新手机用新地址。AI 连接器地址是另一把钥匙，不受影响；它泄露了在「我的主页 → 敏感信息」里的「AI 连接器地址」里换一个。

**「终端」是哪个？** 安装、升级都在**路由器后台的终端**（LuCI「服务 → 终端」或 SSH，用户名 `root`、密码是后台密码）里做。手机面板里也有个终端，它已经是 root，不用登录（输 `password` 会提示 command not found，因为那不是命令）。

**连着家里的 Wi-Fi 时面板打不开，换成手机流量就好？** 打开面板的流量经过了 OpenClash 的代理节点，节点卡了就打不开。面板每 3 分钟自动检查，代理打不开会自动改走直连（需要先在面板「不走代理」里启用过一次规则集）。

**没装 OpenClash 能用吗？** 能。节点、订阅、规则这些 OpenClash 功能用不了，其他功能都正常。

**以后不想用 AI 了？** 把安装命令再运行一次，第一个问题输 **2**（纯面板版），AI 就连不上了，面板照常用。

**以后想要推送和云端备份？** 把安装命令再运行一次，第二个问题输 **2**（完整版），再按[完整版教程](install-ai-full.md)部署云端，设置都会保留。

