<p align="center"><img src="docs/images/hero.webp" alt="饭骰：大家围着饭碗老虎机 roll 吃什么" width="760"></p>

<h1 align="center">饭骰</h1>
<p align="center">今天吃什么？大家把想去的店丢进同一个碗里，不想吃的一票否决，剩下的 roll 一下。</p>

饭骰是一个给同事、朋友、家人用的选店小工具，工作日午饭、下班聚餐、周末下馆子都能用：开一个长期饭局，把链接或二维码发到群里，每个人在手机上加店、排除，最后由服务端 roll 出一家，所有人同时看到同一个结果。微信里直接打开就能用，不用装 App，不用登录。

## 怎么用

| 1. 把想去的店加进来 | 2. 不想吃就一票否决 | 3. roll 出今天吃哪家 |
|:---:|:---:|:---:|
| <img src="docs/images/step-add.webp" width="220" alt="加店"> | <img src="docs/images/step-veto.webp" width="220" alt="一票否决"> | <img src="docs/images/step-roll.webp" width="220" alt="roll"> |
| 搜高德周边的店，或手动输入店名 | 当天任何一人排除，这家就不参加 roll | 老虎机转盘动画，结果所有人同步 |

## 功能

- **长期饭局**：一个链接长期使用，每天（北京时间）自动开新一轮；饭局可改名，30 天没人用自动清理，30 天没打开过的成员自动移出。
- **加店**：从饭局定位点搜高德周边（1/2/3/5 公里可选），显示门头照、评分、人均和直线距离；也可手动添加没有坐标的店；可一口气连续加多家，加错了就地撤销；以前加过或归档过的店可直接加回。有位置的店离饭局定位不能超过 5 公里。
- **地图**：点店铺地址在高德地图打开，可看路线和导航；“地图看分布”在本页打开一张地图，以定位为中心画三个距离圈（按最远的店自动选 500 米到 5 公里），没被排除的店按远近编号，点编号或列表互相对应。
- **一票否决**：当轮任何一人排除即不参加 roll，卡片上显示谁不想吃。
- **roll**：服务端用安全随机数抽取，最近几天吃过的店权重降低；候选有 3 家以上时，重 roll 不会连着出同一家；不限 roll 次数，页面显示“今天已 roll N 次”。
- **转盘动画**：约 3 秒老虎机动画、音效（动画界面右上角可静音，会记住选择）、彩纸；后打开页面的人也会看到一次；系统开启“减少动态效果”时自动降级。
- **分享**：建好饭局后自动弹出分享面板，饭局名旁常驻“分享饭局”按钮；分享用邀请卡图片（饭局名、邀请人、定位地名、二维码，可长按转发）或带说明的邀请链接，“我的饭局”里可直接分享任意一个饭局；结果可发文字，也可在本机生成一张带门头照的结果图片（不含链接和二维码，微信里长按转发；没有照片的店用首字大图）。
- **本机记忆**：昵称、定位、去过的饭局存在浏览器本地，下次自动带入。同一设备在一个饭局里只算一个人，可以改自己的名字。
- **适配**：手机优先，电脑上店铺两列、加店改为居中弹窗。

## 隐私与数据

- 不需要账号。服务端只存饭局名、昵称、店铺信息、排除记录、roll 结果，以及一个随机生成、用来避免重复加入的设备标识（不含设备信息，清除浏览器数据后会换新的）。
- 个人定位只在浏览器里用来算“距你”多远，不上传；只有建饭局、更改定位时会把坐标发给服务端；服务端用它向高德查出地名，显示在饭局页和结果图片上。
- 日志不记录昵称以外的个人信息，也不记录完整坐标。
- 高德 Key 只从服务端环境变量读取，不会出现在前端代码、仓库或日志里。

## 自己部署

需要 [Bun](https://bun.sh)（开发与线上用 1.3）和一个[高德开放平台](https://lbs.amap.com) Web 服务 Key。

```bash
bun install
bun run build:client          # 生成 public/app.js
AMAP_KEY=<你的高德 Web 服务 Key> bun run dev
```

然后打开 http://127.0.0.1:18620 。

| 环境变量 | 默认值 | 说明 |
|---|---|---|
| `AMAP_KEY` | 无 | 高德 Web 服务 Key，只在服务端读取；不设则搜索不可用 |
| `HOST` | 127.0.0.1 | 监听地址 |
| `PORT` | 18620 | 监听端口 |
| `DB_PATH` | `data/lunch.db` | SQLite 文件，目录不存在会自动创建 |
| `PUBLIC_ORIGIN` | 无 | 对外地址，如 `https://lunch.example.com`，用于分享卡片的绝对地址；不设则按请求头推断 |
| `TRUST_PROXY` | 无 | 设为 `1` 时信任反向代理传来的 `X-Real-IP`（限流 IP）和 `X-Forwarded-Proto`、`X-Forwarded-Host`（推断对外地址）；只在反向代理后面设置 |

上线建议：

- **一定要 HTTPS**。浏览器只在 HTTPS（或 localhost）页面给定位；没有 HTTPS 时，建饭局会改为“输入地址或地标”，距离显示“距定位点”。
- 用用户级 systemd 服务常驻，前面挂 nginx 或 Apache 反向代理，并设置 `TRUST_PROXY=1`、`PUBLIC_ORIGIN`。
- 在高德控制台给 Key 设服务器出口 IP 白名单。服务端自带限流：建饭局每 IP 每小时 10 次，搜索每 IP 每分钟 30 次、每饭局每分钟 20 次，结果缓存 10 分钟，每天最多调用高德 4000 次。
- 中国大陆服务器使用域名需要 ICP 备案。

### 备份

`DB_PATH=<数据库> BACKUP_DIR=<备份目录> bun run scripts/backup_db.ts` 生成当天的一致快照（不用停服务），检查五张业务表和数据库完整性，零字节文件或缺表时保留原备份。新快照一个饭局都没有、而最近一份备份有饭局时（多半是数据盘没挂上、路径配错或库被删后服务重建了空表），脚本报错退出，不覆盖也不清理旧备份；确认库本来就是空的，设 `BACKUP_ALLOW_EMPTY=1` 重跑一次。校验通过后只保留最近 7 份，份数可用 `BACKUP_KEEP` 调整。建议用定时任务每天跑一次。恢复时停掉服务，删掉旧库的 `-wal`、`-shm` 文件，用备份文件替换 `DB_PATH`，再启动。

## 分享卡片与图标

- 服务端返回页面时，把标题和 `og:title`/`og:description` 换成“<饭局名> · 饭骰”（已转义），`og:image` 指向 `/og.png`（1200×630）。飞书、钉钉、Telegram、iMessage 等会显示卡片；微信聊天里的链接样式由微信决定，自定义卡片需要公众号 JS-SDK 和备案域名，这里不做。
- Logo 是 `public/logo.svg`（碗加骰子）。`python3 scripts/build_icons.py` 由它生成 favicon 与 App 图标；`python3 scripts/build_og.py` 重绘分享卡片，中文字体不进仓库，用 `OG_FONT` 指定 Noto Sans CJK SC Bold 路径（未指定时用 `fc-match` 查找）。两个脚本依赖 Python Playwright。
- 二维码在前端生成，使用 [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator)（MIT）。

## 开发与验证

- `bash scripts/verify.sh`：类型检查、单元测试、前端打包、颜色对比度检查。测试不调用真实高德接口。
- `python3 scripts/check_layout.py`：在 320–1280 六种宽度下检查无横向滚动、可点元素不重叠（自己起临时服务，数据只在内存里；需要环境变量 `AMAP_KEY` 和已构建的 `public/app.js`）。
- 技术栈：Bun + Hono + `bun:sqlite`，前端为原生 TypeScript，由 `bun build` 打包，无前端框架。
- 设计文档：`docs/superpowers/specs/2026-12-17-lunch-roll-design.md`。

## 接口一览

写接口与搜索需请求头 `X-Member-Id`（加入饭局时返回）。

| 方法与路径 | 说明 |
|---|---|
| `POST /api/rooms` | 建饭局 `{name,gcjLat,gcjLng}`（地址候选，GCJ-02）或 `{name,lat,lng}`（WGS84，服务端转换），二选一，返回 `{roomId}` |
| `GET /api/geo/tips?q=` | 地址或地标候选（高德输入提示；按 IP 每分钟 20 次，缓存 10 分钟） |
| `PATCH /api/rooms/:id/center` | 更改定位，入参同建饭局，可带 `placeName` 地名，仅成员可改 |
| `POST /api/rooms/:id/join` | 加入 `{nickname, deviceId?}`，返回 `{memberId}`；同一设备重复加入返回原身份并更新名字 |
| `PATCH /api/rooms/:id/me` | 改自己在本饭局的名字 `{nickname}`，仅成员 |
| `GET /api/rooms/:id` | 饭局状态（店铺、当轮排除、结果、成员），前端每 3 秒轮询 |
| `GET /api/rooms/:id/search?q=&radius=` | 高德周边搜索（缓存 10 分钟，键含半径，限流每饭局每分钟 20 次）；`radius` 可选，只允许 1000/2000/3000/5000（米），缺省用饭局半径，其它值 400 |
| `PATCH /api/rooms/:id/name` | 饭局改名 `{name}`，去首尾空格后 1–30 字，仅成员 |
| `PATCH /api/rooms/:id/radius` | 改饭局默认搜索半径 `{radiusM}`（1000/2000/3000/5000），仅成员 |
| `GET /api/rooms/:id/archived` | 本饭局归档过的店 |
| `POST /api/rooms/:id/shops` | 加店，离饭局定位超过 5 公里返回 400；`DELETE /api/rooms/:id/shops/:sid` 归档 |
| `GET /api/rooms/:id/shops/:sid/photo` | 中转该店的高德照片供结果图片使用；仅成员，按 IP 每分钟 30 次，单张上限 4 MB |
| `GET /api/rooms/:id/map?outer=` | 分布图底图（高德静态地图，以饭局定位为中心）；`outer` 是外圈米数，只允许 500/1000/2000/3000/5000；仅成员，按 IP 每分钟 20 次，缓存 1 小时 |
| `POST /api/rooms/:id/exclude` | 排除 `{shopId}`；`DELETE /api/rooms/:id/exclude/:sid` 取消 |
| `POST /api/rooms/:id/roll` | roll；无候选返回 409；重 roll 不限次数 |

## 许可证

[MIT](LICENSE)。
