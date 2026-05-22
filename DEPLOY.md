# 部署成手机可直接访问的应用

## 推荐方式：云端部署

把这个项目部署到支持 Node 或 Docker 的平台。部署完成后，你会得到一个固定的 `https://...` 地址。以后你和朋友都用这个地址打开，不需要再启动本地 `node server.js` 或 `cloudflared`。

## 通用 Docker 部署

在服务器或 Docker 平台上构建：

```bash
docker build -t heads-up-holdem .
docker run -p 3000:3000 heads-up-holdem
```

访问：

```text
http://服务器地址:3000
```

如果平台提供 HTTPS 域名，直接使用平台域名即可。

## Render Blueprint

项目包含 `render.yaml`。把仓库上传到 GitHub 后，在 Render 中选择 Blueprint，指向这个仓库即可。

部署完成后，打开 Render 提供的 `https://...onrender.com` 地址。页面创建房间后会自动生成朋友可打开的邀请链接。

## 手机使用

1. 手机打开云端 HTTPS 地址。
2. 点击“创建房间”。
3. 复制邀请链接发给朋友。
4. Android Chrome 可点“安装到手机”；iPhone Safari 用“添加到主屏幕”。

## 限制

- 当前房间数据保存在服务进程内存里。
- 云服务重启后，旧房间会失效，需要重新创建房间。
- 免费云服务可能会休眠，第一次打开可能稍慢。
