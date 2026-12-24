---
project: guideroom
status: active
language: TypeScript
stack: Next.js 16, LiveKit, Tailwind CSS v4
vps: frank
public_url: https://guideroom.zengsg.dpdns.org
github: https://github.com/zengtao227/guideroom
---

# GuideRoom

一键创建导游直播音频房间。访客扫描二维码，用自己的手机和耳机收听，无需安装任何 App。

## 架构

```
Browser (guide)  ──WSS──→  LiveKit Server (self-hosted, frank VPS :7880)
                                  ↕ WebRTC media (UDP 50000-60000)
Browser (listener) ←──audio──────┘
```

- **Next.js 16 App Router** (apps/web)，npm workspaces monorepo
- **LiveKit** 处理 WebRTC 音频 SFU；自建于 frank VPS，通过 Caddy 代理 WSS
- **房间存储**：单个 JSON 文件（`GUIDEROOM_ROOM_STORE_PATH`，生产在 Docker 卷 `/app/data/rooms.json`），无数据库；重启不丢
- **QR 码**：服务端生成 SVG（qrcode 包），base64 嵌入
- **多语言**：EN/ZH/DE/FR，默认跟随浏览器语言，手动选择后存 localStorage

## 路由

| 路径 | 说明 |
|------|------|
| `/` | 首页（跟随浏览器语言，右上角可切换） |
| `/guide/create` | 导游创建房间表单 |
| `/guide/room/[roomId]?guideToken=...` | 导游控制台（麦克风开关、QR 码、结束房间），需要私有导游 capability |
| `/listen/[listenerToken]` | 访客收听页（扫码后跳转），只暴露听众 capability |
| `/api/livekit-token` | 生成 LiveKit JWT token；guide 需 `roomId + guideToken`，listener 只接受 `listenerToken` |

## 环境变量

Server-side (in `.env.local` 或 `.env.production`，不入 git):
- `LIVEKIT_URL` — LiveKit Server WebSocket URL，生产用 `wss://livekit.zengsg.dpdns.org`
- `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` — 与 `/data/livekit/livekit.yaml` 的 keys 一致

Build-time (baked into client bundle):
- `NEXT_PUBLIC_APP_URL` — 生产值 `https://guideroom.zengsg.dpdns.org`（通过 docker-compose.prod.yml build arg 注入）

## 本地开发

```bash
cd apps/web
cp .env.example .env.local  # 填入 LiveKit 凭证
npm run dev  # localhost:3000
```

导游必须用 `localhost:3000`（getUserMedia 需要 secure context）；监听者可用局域网 IP。

## 生产部署（frank VPS）

```bash
# 首次部署
cd /data/projects/guideroom
git clone https://github.com/zengtao227/guideroom.git .
# 创建 .env.production（见上方环境变量）
sudo docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build

# 代码更新后重建
git pull
sudo docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

LiveKit Server（独立管理）：
```bash
cd /data/livekit
sudo docker compose up -d    # 启动
sudo docker compose down     # 停止
sudo docker compose logs -f  # 查看日志
```

## DNS（Cloudflare）

| 子域名 | 类型 | IP | 代理 |
|--------|------|-----|------|
| `guideroom.zengsg.dpdns.org` | A | `<服务器 IP>` | 橙色（proxied） |
| `livekit.zengsg.dpdns.org` | A | `<服务器 IP>` | 灰色（DNS-only）推荐 |

## Oracle Cloud Security List（需手动配置）

| 协议 | 端口 | 说明 |
|------|------|------|
| UDP | 50000-60000 | WebRTC 媒体流 |
| TCP | 7881 | WebRTC TCP 回退 |

## 关键设计决策

- **自建 LiveKit vs Cloud**：Cloud 约 $0.005/participant-minute；自建 frank VPS 后成本归零
- **host 网络模式**：LiveKit 容器使用 `network_mode: host` 避免 Docker NAT 影响 WebRTC ICE
- **JSON 文件存储**：MVP 阶段不用数据库，足够用于单次导览
- **麦克风默认关闭**：打开导游页不会自动开麦，必须点“开始讲话”
- **一个房间一个导游**：导游身份固定为 `guide-<roomId>`，在新窗口打开会顶掉旧窗口，避免两路声音
- **断开后不自动重连**：LiveKit 自身重试约 50 秒后放弃，页面显示“重连/重试”按钮；房间是否真的结束以 `/api/livekit-token` 的返回为准
- **到期只拦新加入的人**：已连接的人不会被踢；开始收费前再做强制断开
- **NEXT_PUBLIC_APP_URL 在构建时注入**：生产 URL baked 进 JS bundle，Dockerfile ARG 控制

---

## 微信小程序（已停用）

> 2026-12-24 起不再推进小程序，只做网页版。中继服务 `guideroom-relay` 已停止（`pm2 stop` + `pm2 save`），`/relay-api`、`/relay-ws` 返回 502 属正常。
> 以下内容仅作存档。若要恢复：先把 `server/` 的 `ws` 升到 8.23.0 以上；导游端录音格式 `aac` 不支持分片回调（微信官方只支持 mp3、pcm），需要改。

两套产品并行，互不干扰：

| 产品 | 目标市场 | 音频后端 | 服务器 |
|------|---------|---------|--------|
| Web app（现有） | 欧洲/全球 | LiveKit WebRTC | VPS :3001 |
| 微信小程序（新） | 中国 | WebSocket 音频中继 | VPS :3002/:3003（测试） → 国内 ECS（正式） |

### 中继服务器（`server/`）

| 端点 | 说明 |
|------|------|
| `POST /relay-api/rooms` | 创建房间，返回 `{ roomId, listenerToken, guideToken, expiresAt, title }` |
| `GET /relay-api/rooms/:listenerToken` | 用听众 capability 查询公开房间信息 |
| `wss://guideroom.zengsg.dpdns.org/relay-ws?roomId=X&guideToken=Y&role=guide` | 导游 WebSocket 音频发布，需要私有导游 capability |
| `wss://guideroom.zengsg.dpdns.org/relay-ws?listenerToken=Y&role=listener` | 听众 WebSocket 音频收听，只使用听众 capability |

### 中继服务器管理（VPS）

```bash
ssh frank "pm2 status guideroom-relay"
ssh frank "pm2 logs guideroom-relay --lines 50"
ssh frank "pm2 restart guideroom-relay"
```

pm2 已配置开机自启（`pm2-opc.service` systemd unit，`pm2 save` 已保存进程列表）。

### 部署中继服务器（首次）

```bash
ssh frank "cd /data/projects/guideroom && git pull && cd server && npm install && npm run build"
ssh frank "pm2 start /data/projects/guideroom/server/ecosystem.config.js && pm2 save"
```

更新代码后重启：
```bash
ssh frank "cd /data/projects/guideroom && git pull && cd server && npm run build && pm2 restart guideroom-relay"
```

### Caddy 配置（需手动更新一次）

将 `/etc/caddy/Caddyfile` 中的 guideroom 块改为：
```
guideroom.zengsg.dpdns.org {
    reverse_proxy /relay-api/* localhost:4002
    reverse_proxy /relay-ws    localhost:4003
    reverse_proxy *            localhost:3001
}
```

### 小程序发布前提条件

- 注册微信小程序开发者账号（企业主体）
- 将 `miniprogram/project.config.json` 中 `YOUR_APPID_HERE` 替换为真实 AppID
- 在微信公众平台后台将 `guideroom.zengsg.dpdns.org` 加入合法域名白名单
- 正式对中国用户上线时，将中继服务器迁移至国内 ECS

---

## 开发路线图

### 已完成

- [x] Web 版：首页、创建房间、导游控制台、听众收听（EN/ZH/DE/FR）
- [x] LiveKit 自建于 VPS，WebRTC 音频正常
- [x] 微信小程序：三页骨架（index/guide/listener）
- [x] 中继服务器：HTTP API + WebSocket 音频广播，部署于 VPS (PM2, port 4002/4003)
- [x] Caddy 路由更新，公网 HTTPS 接口验证通过
- [x] relay server：30s server-side ping（防 Cloudflare 100s 超时）
- [x] relay server：导游断线 10 分钟宽限期，断线时通知听众倒计时，重连时自动恢复
- [x] relay server：文字/二进制消息分离转发（支持 mimeType 协商）
- [x] 删除公开浏览器中继测试页 `/relay-test.html`，避免公开页面绕过正式 capability 流程
- [x] pm2 开机自启（pm2-opc.service systemd）

### 待完成

- [ ] 网页版真机测试：导游锁屏或切到别的 App 后声音是否中断
- [ ] 网页版真机测试：听众锁屏后能否继续收听
- [ ] 网页版真机测试：iPhone Safari 出声
- [ ] 网页版真机测试：微信内扫网页二维码收听
