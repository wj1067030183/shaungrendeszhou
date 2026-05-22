# 上传到 GitHub 并部署到 Render

GitHub Pages 只能托管静态网页，不能运行这个德州扑克应用需要的 Node 服务器。所以正确流程是：

1. 把代码上传到 GitHub。
2. 用 Render 从 GitHub 仓库部署 Node/Docker 服务。
3. 部署完成后，用 Render 给出的固定 HTTPS 地址在手机上打开。

## 方式一：网页上传 GitHub

本目录会生成一个干净压缩包：

```text
heads-up-holdem-github.zip
```

上传步骤：

1. 打开 GitHub，创建新仓库，例如 `heads-up-holdem`。
2. 进入新仓库，选择上传文件。
3. 解压 `heads-up-holdem-github.zip`。
4. 把解压后的文件拖进 GitHub 上传页。
5. 提交。

不要上传：

- `cloudflared.exe`
- `node_modules`
- `.env`

这些已经被 `.gitignore` 和 `.dockerignore` 排除。

## 方式二：如果之后安装了 git

```powershell
cd C:\Users\tiegun\Desktop\trash-isle-threejs
git init
git add .
git commit -m "Initial heads-up holdem app"
git branch -M main
git remote add origin https://github.com/你的用户名/heads-up-holdem.git
git push -u origin main
```

## 用 Render 部署

仓库根目录已经有 `render.yaml`。Render 官方文档说明，Blueprint 由仓库根目录里的 `render.yaml` 定义服务配置，Render 会读取它来创建服务。

操作步骤：

1. 打开 Render。
2. New -> Blueprint。
3. 连接并选择你刚上传的 GitHub 仓库。
4. Render 会读取 `render.yaml`，用 Dockerfile 构建并部署。
5. 部署完成后，Render 会给你一个 `https://...onrender.com` 地址。

以后你手机直接打开这个地址即可创建房间，朋友也打开这个地址或你生成的邀请链接。

## 手机安装

- Android Chrome：打开部署后的 HTTPS 地址，点击页面里的“安装到手机”。
- iPhone Safari：打开 HTTPS 地址，点分享按钮，选择“添加到主屏幕”。

## 注意

- 免费云平台可能会休眠，第一次打开会慢一点。
- 当前房间数据存在服务内存中，云服务重启后旧房间会失效。
- 只上传 GitHub 但不部署到 Render，手机不能直接玩，只能看到代码。
