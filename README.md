# 双人德州扑克网页应用

这是一个双人德州扑克 PWA。它可以本地运行，也可以部署到云端。部署到云端后，你和朋友都用手机打开固定网址即可创建房间、加入房间，不需要每次先在你电脑上启动服务器。

重要说明：双人联网牌局必须有一个服务器保存房间和同步状态。所谓“不用每次开服务器”，实际做法是把服务器放到云端常驻运行，而不是完全没有服务器。

## 本地运行

```bash
npm start
```

打开：

```text
http://localhost:3000
```

如果你继续使用 Cloudflare Tunnel 或 ngrok，可以启动时写入公网地址：

```powershell
$env:PUBLIC_URL="https://xxxx.trycloudflare.com"; node server.js
```

## 云端部署

这个项目已经补齐了部署文件：

- `Dockerfile`：通用 Docker 部署
- `.dockerignore`：避免把本地隧道程序等文件打进镜像
- `Procfile`：兼容部分 Node 托管平台
- `render.yaml`：Render Blueprint 示例
- `.github/workflows/test.yml`：GitHub 自动测试
- `/healthz`：健康检查接口

部署成功后，用云端给你的 `https://...` 固定网址打开应用。手机端可以添加到主屏幕，像应用一样启动。

详细步骤见 `GITHUB_DEPLOY.md`。

## 手机安装

- Android Chrome：打开云端网址后，点页面里的“安装到手机”。
- iPhone Safari：打开云端网址后，点分享按钮，选择“添加到主屏幕”。

注意：PWA 图标和外壳可以缓存，但牌局本身仍需要联网访问云端服务器。

## 当前规则

- 仅支持两名玩家。
- 每人初始 `1000` 筹码。
- 每手自动支付 `10` 底注。
- 操作支持过牌、跟注、固定加注 `20`、弃牌。
- 弃牌立即结算；河牌后摊牌结算。
- 服务端保存权威牌局状态，前端只负责渲染和发送动作。
- 实时同步使用 `EventSource`，并有 HTTP 轮询兜底。

## 测试

```bash
npm test
```

也可以直接运行：

```bash
node --test
```
