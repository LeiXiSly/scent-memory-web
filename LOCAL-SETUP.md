# 在本机打开气味记忆网站

需要 Node.js 22.13 或更新版本。

双击项目中的 `start-website.cmd`，等待终端显示服务器已启动，然后访问：

http://localhost:5173

保持启动窗口开启；关闭窗口会停止网站。首次使用会安装依赖，需要联网。

也可以在项目目录运行：

```powershell
npm run install:ci
npm run dev
```

## 功能

首页提供实时 3D 点云花园。点击顶部 World 可直接体验旋转、缩放、截图和 GLB 导出。通过 Begin → Season → Place → Scent → Compose 填写记忆。

真实 AI 生成需要你自己的 Meshy API 密钥。将 `.env.example` 复制为 `.env.local`，填写 `MESHY_API_KEY` 后重启网站。密钥仅放在服务器环境文件中，不要填写到网页或提交到 Git。生成任务会消耗 Meshy 账户额度；未配置密钥时仍可体验示例花园。

本地地址仅供当前电脑使用，不代表网站已经发布到互联网。

## 本地代理

如果直连 Meshy 超时，在 `.env.local` 中设置 `MESHY_PROXY_URL=http://127.0.0.1:7897`（端口以你的代理软件为准），重启网站并保持代理软件运行。此配置仅作用于本地开发时的 Meshy 接口和模型下载，不改变系统代理或线上部署。删除此项即可恢复直连。
