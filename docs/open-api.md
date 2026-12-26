# 开放 API（7.1.1 起）

让 Home Assistant、手机快捷指令和自己写的程序查看路由器状态、暂停设备上网、切换节点。

- 仅主账号可以新建密钥，没有密钥时这个地址是关闭的
- 只在有程序来问时运行，不常驻内存
- 自建版、本地版、托管版都能用，不需要装 AI 版

## 1. 新建密钥

1. 打开面板「工具 → 开放 API」，点「新建密钥」
2. 填名称，写用在哪里，比如 `Home Assistant`、`我的 iPhone`。每个程序单独一把，不用了只删那一把
3. 选权限：
   - **仅查看**：只能看状态和设备
   - **可以操作**：还能暂停上网、切换节点。重启路由器、启动停止代理每次都要在手机上点「允许」
4. 选使用范围：
   - **在家和在外**：在外面也能用
   - **仅在家**：只有连着家里网络的程序能用。Home Assistant 在家里时选这个更安全
5. 验证身份后显示密钥，点「复制密钥」，复制的是 `Bearer` 开头的一整段。**密钥只显示这一次**，忘记了就删除重建
6. 同一个窗口里点「Home Assistant」「iPhone 快捷指令」或「安卓桌面按钮」，面板上有下面这些步骤，要粘贴的内容都已经填好

## 2. 地址

| 在哪里用 | 地址 |
|---|---|
| 家里 | `http://路由器地址:906/cgi-bin/mcp/api/命令` |
| 外面 | `https://你的面板网址/cgi-bin/mcp/api/命令` |

面板上会显示自己的完整地址，直接复制。家里的程序用家里的地址，速度快，宽带断了也能用。

密钥放在请求头里：

```
Authorization: Bearer rp_xxxxxxxx_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

不要把密钥写在网址里，路由器不接受这种写法。

先试一次，返回 `"ok": true` 就是成功：

```sh
curl -H 'Authorization: Bearer 密钥' http://192.168.1.1:906/cgi-bin/mcp/api/status
```

## 3. 接 Home Assistant

### 准备

Home Assistant 装在 NAS、旧电脑或小主机上，需要约 2 GB 内存，不装在路由器里。

灯、空调这些设备先接进 Home Assistant。小米设备用官方插件 [Xiaomi Home](https://github.com/XiaoMi/ha_xiaomi_home)：装好后在「设置 → 设备与服务 → 添加集成」搜索 `Xiaomi Home`，登录小米账号，设备会自动出现。灯、风扇、插座由 Home Assistant 自己识别，路由器只告诉它谁在线。

### 粘贴配置

新建密钥后点「Home Assistant → 复制 Home Assistant 配置」，选择要判断在不在家的手机。复制的内容如下，地址、密钥和手机已经填好：

```yaml
rest:
  - resource: http://192.168.1.1:906/cgi-bin/mcp/api/status
    headers:
      Authorization: Bearer 密钥
    scan_interval: 60
    timeout: 30
    sensor:
      - name: 路由器在线设备
        value_template: "{{ value_json.online }}"
        unit_of_measurement: 台
      - name: 路由器温度
        value_template: "{{ value_json.temp }}"
        availability: "{{ value_json.temp is not none }}"
        unit_of_measurement: °C
    binary_sensor:
      - name: 路由器宽带
        value_template: "{{ value_json.wan }}"
        device_class: connectivity
  - resource: http://192.168.1.1:906/cgi-bin/mcp/api/devices
    headers:
      Authorization: Bearer 密钥
    scan_interval: 30
    timeout: 30
    binary_sensor:
      - name: 我的手机在家
        value_template: "{{ value_json.devices | selectattr('mac', 'eq', 'aa:bb:cc:dd:ee:ff') | selectattr('online') | list | count > 0 }}"
        device_class: presence

rest_command:
  router:
    url: "http://192.168.1.1:906/cgi-bin/mcp/api/{{ cmd }}"
    method: post
    headers:
      Authorization: Bearer 密钥
    content_type: application/json
    payload: "{{ args | default({}) | to_json }}"
    timeout: 30
```

1. 打开 Home Assistant 的 `configuration.yaml`，粘贴到最后。文件里已经有 `rest:` 或 `rest_command:` 时，把内容合并到原来的下面，不要写两个
2. 以后想多加一台设备，复制 `- name: 我的手机在家` 开始的三行，改名称和 MAC。MAC 在面板「设备」页面里
3. 「开发者工具 → YAML → 检查配置」，没有报错后重新启动 Home Assistant
4. 「设置 → 设备与服务 → 实体」搜索「路由器」，能看到在线设备数量就是接好了

### 到家开灯

1. 「设置 → 自动化与场景 → 创建自动化 → 创建新的自动化」
2. 「当」添加触发条件：实体选「我的手机在家」，从「关闭」变为「打开」
3. 「就执行」添加动作：选灯，动作选「打开」
4. 保存

### 全家出门关灯

复制配置时选择两台以上手机，会多一个实体「家里有人」，其中任何一台连着 Wi-Fi 就算有人。只看选中的手机，电视、摄像头一直在线也没有影响。

触发条件选「家里有人」，从「打开」变为「关闭」，**持续时间填 5 分钟**。手机锁屏后会暂时断开 Wi-Fi，不填持续时间容易误关。

手机没电或关闭 Wi-Fi 时会当成出门，手机留在家里时会当成在家。

### 晚上 10 点暂停孩子的平板

密钥要选「可以操作」。新建自动化，点右上角「以 YAML 编辑」，粘贴：

```yaml
alias: 晚上 10 点暂停平板
triggers:
  - trigger: time
    at: "22:00:00"
actions:
  - action: rest_command.router
    data:
      cmd: pause
      args:
        device: 孩子平板
        minutes: 540
```

## 4. 放到 iPhone 桌面

以「暂停孩子平板 1 小时」为例，密钥要选「可以操作」。

1. 打开「快捷指令」App，点右上角「+」，搜索并添加「获取 URL 内容」
2. URL 粘贴面板上的地址，在最后加上 `/pause`
3. 点展开箭头，「方法」选 `POST`
4. 「头部 → 添加新头部」：键填 `Authorization`，文本粘贴面板上复制的密钥（`Bearer` 开头的一整段）
5. 「请求体」选 `JSON`，添加两个字段：
   - 文本：键 `device`，值「孩子平板」
   - 数字：键 `minutes`，值 `60`
6. 点右下角运行，返回 `"msg": "已暂停「孩子平板」上网 60 分钟"` 就是成功
7. 改好名称，点「共享 → 添加到主屏幕」。也可以对 Siri 说这个名称

## 5. 放到安卓桌面

1. 安装免费的 [HTTP Shortcuts](https://http-shortcuts.rmy.ch/)，新建一个「HTTP 快捷方式」
2. 方法选 `POST`，URL 粘贴面板上的地址，在最后加上 `/pause`
3. 请求头添加 `Authorization`，值粘贴面板上复制的密钥
4. 请求体类型填 `application/json`，内容填 `{"device":"孩子平板","minutes":60}`
5. 保存后点一次试运行，再长按它放到桌面

## 6. 命令

查看类用 `GET`，操作类用 `POST`，参数写成 JSON。设备可以写名称、MAC 或 IP。

### 查看

| 命令 | 内容 | 参数 |
|---|---|---|
| `status` | 型号、系统、温度、内存、宽带、在线设备数、网速、代理状态 | |
| `speed` | 当前网速，单位字节每秒 | |
| `devices` | 所有设备：是否在线、是否暂停、限速 | |
| `device` | 一台设备 | `?device=名称` |
| `traffic` | 今日流量，总共和每台设备 | |
| `outages` | 最近 7 天的断网、插件停止和意外重启记录 | |
| `proxy` | 代理插件、模式、当前节点 | |
| `nodes` | 所有节点和延迟 | |
| `subs` | 订阅剩余流量和到期时间，每小时更新一次 | |
| `guest` | 访客 Wi-Fi 是否开启 | |
| `speedtest` | 上次测速结果 | |

### 操作

| 命令 | 做什么 | 参数 |
|---|---|---|
| `pause` | 暂停上网 | `device`，`minutes`（选填，不写就一直暂停） |
| `resume` | 恢复上网 | `device` |
| `limit` | 限速 | `device`，`down`、`up`（Mbps，0 为不限） |
| `bypass` | 设置不走代理 | `device`，`on`：`true` 或 `false` |
| `node` | 切换节点 | `node`，`group`（选填） |
| `fastest` | 切换到延迟最低的节点 | |
| `mode` | 切换代理模式 | `mode`：`rule`、`global`、`direct` |
| `sub_update` | 更新订阅 | |
| `guest_set` | 开关访客 Wi-Fi | `on`，`hours`：2、24、168，0 为一直开启 |
| `led` | 开关指示灯 | `on` |
| `speedtest_run` | 开始测速，约 20 秒后用 `speedtest` 查看 | `kind`：`direct` 或 `proxy`（选填） |

### 每次要在手机上点「允许」

| 命令 | 做什么 | 影响 |
|---|---|---|
| `reboot` | 重启路由器 | 全家断网 1–3 分钟 |
| `proxy_restart` | 重启代理 | 全家断网十几秒 |
| `proxy_stop` | 停止代理 | 全家断网十几秒，海外网站无法打开 |
| `proxy_start` | 启动代理 | 全家断网十几秒 |

返回 `202` 表示已发送到手机，5 分钟内点「允许」后执行。

## 7. 出错时

| 返回 | 原因 | 怎么办 |
|---|---|---|
| 401 | 密钥错误或已删除 | 检查 `Bearer` 和密钥中间的空格，或者重新新建 |
| 403 | 密钥仅可查看、仅限在家，或者托管服务到期 | 在面板「工具 → 开放 API」中修改 |
| 403「已在手机上拒绝」 | 刚在手机上点过「拒绝」 | 10 分钟后可再次请求 |
| 404 | 命令写错了，或者一把密钥都没有 | 对照上面的表 |
| 405 | 操作类命令用了 GET | 改成 POST |
| 400 | 参数有问题 | 看返回的 `error`，写明了原因 |
| 429 | 请求过于频繁，或者密钥连续输错 | 按返回的时间等待 |

每把密钥每分钟最多 120 次，其中操作最多 20 次。密钥连续输错 10 次，暂停 15 分钟并推送到手机。

**一直显示不在家**：手机的「私有 Wi-Fi 地址」选「固定」或关闭，不然换一次地址就变成新设备，需要重新复制配置。

## 8. 安全

- 路由器只保存密钥的哈希，删除后马上失效
- 不能查看 Wi-Fi 密码、宽带账号和公网 IP，不能执行命令、修改网络设置、安装软件
- 每次操作都记录是哪把密钥做的，在「工具 → 开放 API」中查看
- 在「我的主页 → 敏感信息 → 已登录的设备」中移除其他设备时，所有密钥一起删除。更换主账号、在官网退出所有设备后，以前的密钥也会失效
- 密钥泄露时，在面板中删除那一把
