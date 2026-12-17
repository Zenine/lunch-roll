# 午饭 roll 点 实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 做出本地可运行、测试齐全的午饭 roll 点服务（饭局、加店、一票否决、服务端 roll、本机记忆与历史带入、高德周边搜索），部署留到域名确定后。

**Architecture:** 一个 Bun 进程跑 Hono 接口与静态页，`bun:sqlite` 存数据；纯逻辑（坐标、规则、本机记忆）放在 `src/shared` 与 `src/client`，服务端与前端共用；前端用 `bun build` 打包成一个 JS 文件。高德调用只在服务端，经缓存与限流。

**Tech Stack:** Bun 1.3（`bun:sqlite`、`bun test`）、Hono 4、TypeScript、原生 HTML/CSS。

**Spec:** `docs/superpowers/specs/2026-12-17-lunch-roll-design.md`

## Global Constraints

- 界面文字简体中文；中文与数字、英文之间不加空格。
- 日期一律按北京时间（UTC+8）计算“当天一轮”。
- 饭局 ID：8 位随机字符（`[a-z0-9]`），用加密安全随机数生成。
- 默认值：`radius_m=2000`，`rerolls_per_day=2`，轮询间隔 3 秒，高德搜索缓存 10 分钟，限流每饭局每分钟 20 次搜索，闲置 30 天清理。
- roll 权重：基础 1；最近 1 / 2 / 3 天吃过分别乘 0.2 / 0.5 / 0.8；用加密安全随机数（测试时可注入随机源）。
- 一票否决：当轮任一成员排除即排除。
- 距离只显示直线距离（米 / 公里），不估算步行时间，不为距离调用高德。
- 高德 Key 只从环境变量 `AMAP_KEY` 读取；不进仓库、不进前端、不写日志。
- 成员身份：请求头 `X-Member-Id`；所有写接口校验该成员属于该饭局。
- 用户定位只在浏览器本地使用；只有建局时把中心点（WGS84）发给服务端，服务端转 GCJ-02 存储。
- 提交信息不加 AI 署名或共同作者行。
- 测试不调用真实高德接口（注入 `fetch`），使用临时数据库。

## Review Focus

1. 排除后候选为空时点 roll：应返回 409 与提示“没有可 roll 的店”，不抛 500（Task 6 测试 `roll with no candidates returns 409`）。
2. 北京时间跨日（UTC 16:00 前后）：`2026-12-17T16:30:00Z` 应归到 `2026-12-18` 一轮（Task 3 测试）。
3. 重 roll 次数用尽后再 roll：返回 409，结果不变（Task 6 测试）。
4. 高德返回无 `photos` / `business` 字段或 `status!="1"`：搜索返回 502 友好提示；缺字段的店仍可加入，头像回落为首字（Task 5、Task 7 测试）。
5. 定位被拒或过期：前端用上次记录显示距离并标注“位置为 X 分钟前”，无任何记录则不显示距离（Task 7 `memory` 测试）。
6. 同一高德店重复加入同一饭局：幂等，不产生重复店铺（Task 4 测试）。

---

### Task 1: 项目骨架与验证入口

**Files:**
- Create: `package.json`、`tsconfig.json`、`.gitignore`、`scripts/verify.sh`、`README.md`、`AGENTS.md`
- Test: `tests/smoke.test.ts`

**Interfaces:**
- Produces: `bun run check`（`tsc --noEmit`）、`bun test`、`bash scripts/verify.sh`（依次 check、test、`bun run build:client`）。

- [ ] **Step 1:** 写 `tests/smoke.test.ts`：`expect(1+1).toBe(2)`，确认测试框架可跑。
- [ ] **Step 2:** `package.json` 依赖 `hono`；脚本 `dev`（`bun run src/server/main.ts`）、`check`、`test`、`build:client`（`bun build src/client/main.ts --outfile public/app.js --target browser`）。`.gitignore` 忽略 `node_modules/`、`data/`、`public/app.js`、`.env*`。`AGENTS.md` 写本项目规则：验证入口 `scripts/verify.sh`、Key 只从环境变量读、不加 AI 署名、北京时间口径。
- [ ] **Step 3:** 运行 `bash scripts/verify.sh`，期望通过（`build:client` 在 Task 7 前可先容忍入口不存在：脚本中对 `src/client/main.ts` 存在性做判断）。
- [ ] **Step 4:** Commit `chore: 项目骨架与验证入口`。

### Task 2: 坐标与距离（共享）

**Files:**
- Create: `src/shared/geo.ts`
- Test: `tests/geo.test.ts`

**Interfaces:**
- Produces: `wgs84ToGcj02(lat: number, lng: number): { lat: number; lng: number }`；`haversineMeters(a: {lat:number;lng:number}, b: {lat:number;lng:number}): number`；`formatDistance(m: number): string`（<1000 显示 `"850米"`，否则保留一位小数 `"1.2公里"`）。

- [ ] **Step 1:** 写测试：
  - 杭州 `wgs84ToGcj02(30.274085, 120.155070)` 与 GCJ 结果的偏移在 400–700 米之间（用 `haversineMeters` 量），且境外点（如 `40.7128, -74.0060`）原样返回。
  - `haversineMeters` 同点为 0；纬度相差 0.01 度约 1112 米（±5）。
  - `formatDistance(850) === "850米"`，`formatDistance(1234) === "1.2公里"`。
- [ ] **Step 2:** 跑测试确认失败。
- [ ] **Step 3:** 实现：GCJ-02 用公开通行的偏移算法（椭球参数 a=6378245.0，ee=0.00669342162296594323，境外判断按经度 72.004–137.8347、纬度 0.8293–55.8271）。
- [ ] **Step 4:** 跑测试通过；Commit `feat: 坐标转换与直线距离`。

### Task 3: 规则（纯函数）

**Files:**
- Create: `src/shared/rules.ts`
- Test: `tests/rules.test.ts`

**Interfaces:**
- Produces:
  - `beijingDate(now: Date): string`（`YYYY-MM-DD`）
  - `candidateShopIds(shopIds: number[], excludedIds: number[]): number[]`
  - `recencyWeight(shopId: number, history: {date: string; shopId: number}[], today: string): number`
  - `pickWeighted(ids: number[], weights: number[], rand: () => number): number`
  - `daysBetween(a: string, b: string): number`

- [ ] **Step 1:** 写测试：
  - `beijingDate(new Date("2026-12-17T16:30:00Z")) === "2026-12-18"`；`"2026-12-17T15:59:00Z"` → `"2026-12-17"`。
  - `candidateShopIds([1,2,3],[2]) → [1,3]`；全部排除 → `[]`。
  - `recencyWeight`：昨天吃过 0.2、前天 0.5、3 天前 0.8、4 天前与从未吃过 1。
  - `pickWeighted([1,2],[1,0], () => 0.99) === 1`；`rand` 返回 0 时取第一个权重非 0 的。
- [ ] **Step 2:** 跑测试确认失败。
- [ ] **Step 3:** 实现；`pickWeighted` 用累积权重区间。
- [ ] **Step 4:** 跑测试通过；Commit `feat: 否决、近期权重与加权抽样规则`。

### Task 4: 数据库与仓储

**Files:**
- Create: `src/server/db.ts`
- Test: `tests/db.test.ts`

**Interfaces:**
- Consumes: `beijingDate`（Task 3）。
- Produces（均同步，参数首位为 `db: Database`）：
  - `openDb(path: string): Database`（建表、开启外键与 WAL）
  - `createRoom(db, {name, centerLat, centerLng}): Room`、`getRoom(db, id): Room | null`、`touchRoom(db, id, now)`
  - `joinRoom(db, roomId, nickname): Member`、`isMember(db, roomId, memberId): boolean`
  - `addShop(db, roomId, memberId, shop: ShopInput): Shop`（同一 `amap_id` 已存在则返回原记录并取消归档；无 `amap_id` 的按名称去重）
  - `archiveShop(db, roomId, shopId)`、`listShops(db, roomId, {includeArchived})`
  - `ensureRound(db, roomId, date): Round`、`setExclusion(db, roundId, shopId, memberId, on: boolean)`、`listExclusions(db, roundId)`
  - `recordRoll(db, roundId, shopId, memberId, now): Round`（首次设结果；之后 `reroll_count+1`）
  - `historyFor(db, roomId, beforeDate): {date, shopId}[]`（最近 7 天的最终结果）
  - `purgeIdle(db, now, days=30): number`
  - 类型 `Room`、`Member`、`Shop`、`ShopInput`、`Round` 导出于此文件。

- [ ] **Step 1:** 写测试（内存库 `:memory:`）：建局 ID 为 8 位 `[a-z0-9]`；重复 `addShop` 同 `amap_id` 只有一条；归档后 `listShops` 默认不含、`includeArchived` 含；`ensureRound` 同日同局返回同一轮；排除开关幂等；`purgeIdle` 删掉 31 天未活跃的局及其数据、保留 29 天的。
- [ ] **Step 2:** 跑测试确认失败。
- [ ] **Step 3:** 实现；写操作放事务内。
- [ ] **Step 4:** 跑测试通过；Commit `feat: SQLite 数据模型与仓储`。

### Task 5: 高德周边搜索（缓存与限流）

**Files:**
- Create: `src/server/amap.ts`
- Test: `tests/amap.test.ts`

**Interfaces:**
- Produces:
  - `type AmapPoi = { amapId: string; name: string; address: string; lat: number; lng: number; photoUrl: string | null; rating: number | null; cost: number | null }`
  - `createAmapClient(opts: { key: string; fetchImpl?: typeof fetch; now?: () => number }): { searchAround(roomId: string, center: {lat:number;lng:number}, q: string, radius: number): Promise<AmapPoi[]> }`
  - 抛出 `AmapError`（`status: "rate_limited" | "upstream"`）。
- 请求：`GET https://restapi.amap.com/v5/place/around`，参数 `key`、`location=lng,lat`、`keywords=q`、`radius`、`page_size=10`、`show_fields=photos,business`、`types=050000`（餐饮）。

- [ ] **Step 1:** 写测试（注入 `fetchImpl`）：
  - 正常响应映射字段（`location` 拆成 lat/lng；`business.rating`、`business.cost` 转数字；无 `photos` → `photoUrl=null`）。
  - 同参数 10 分钟内第二次不再调用 `fetch`；超过 10 分钟重新调用。
  - 同一饭局第 21 次搜索在一分钟内抛 `rate_limited`。
  - 上游 `status:"0"` 抛 `upstream`；错误信息不含 Key。
- [ ] **Step 2:** 跑测试确认失败。
- [ ] **Step 3:** 实现；缓存键 `roomId|q|radius|center`。
- [ ] **Step 4:** 跑测试通过；Commit `feat: 高德周边搜索代理（缓存与限流）`。

### Task 6: 接口服务

**Files:**
- Create: `src/server/app.ts`、`src/server/main.ts`
- Test: `tests/api.test.ts`

**Interfaces:**
- Consumes: Task 2–5 全部导出。
- Produces: `createApp(deps: { db: Database; amap: ReturnType<typeof createAmapClient>; now: () => Date; rand: () => number }): Hono`；`main.ts` 读 `PORT`（默认 18620）、`DB_PATH`（默认 `data/lunch.db`）、`AMAP_KEY`，绑定 `127.0.0.1`，静态目录 `public/`，每小时调一次 `purgeIdle`。
- 路由与响应（JSON）：
  - `POST /api/rooms` `{name, lat, lng}`（WGS84）→ `{roomId}`；建局人随后走 join。
  - `POST /api/rooms/:id/join` `{nickname}` → `{memberId}`。
  - `GET /api/rooms/:id` → `{room:{id,name,center,rerollsPerDay}, today, shops:[...], excluded:[shopId], excludedBy:{shopId:[nickname]}, result:{shopId, rolledBy, rerollCount}|null, members:[nickname], history:[...]}`；顺带 `touchRoom`。
  - `GET /api/rooms/:id/search?q=` → `{pois:AmapPoi[]}`；`rate_limited`→429，`upstream`→502 `{error:"地图服务暂时不可用"}`。
  - `GET /api/rooms/:id/archived` → 归档店铺列表（历史带入用）。
  - `POST /api/rooms/:id/shops` `ShopInput` → `{shop}`；`DELETE /api/rooms/:id/shops/:sid` → 204。
  - `POST /api/rooms/:id/exclude` `{shopId}`；`DELETE /api/rooms/:id/exclude/:sid`。
  - `POST /api/rooms/:id/roll` → `{result}`；候选为空 409 `{error:"没有可 roll 的店"}`；重 roll 用尽 409 `{error:"今天的重 roll 次数用完了"}`。
  - 写接口缺 `X-Member-Id` 或非本局成员 → 403；饭局不存在 → 404。

- [ ] **Step 1:** 写测试（`app.request` + 内存库 + 假高德 + 固定 `now`/`rand`）：建局→加入→加店×3→排除 1 家→roll 结果不在排除名单；全部排除后 roll 返回 409；重 roll 2 次后第 3 次 409；非成员写入 403；跨日（改 `now`）后排除与结果清空、店铺保留；昨天的结果使今天该店权重为 0.2（用 `rand` 固定验证选择）。
- [ ] **Step 2:** 跑测试确认失败。
- [ ] **Step 3:** 实现 `app.ts` 与 `main.ts`；roll 在事务中完成“取候选→算权重→抽取→记录”。
- [ ] **Step 4:** 跑测试通过；Commit `feat: 饭局接口`。

### Task 7: 前端页面与本机记忆

**Files:**
- Create: `public/index.html`、`public/style.css`、`src/client/memory.ts`、`src/client/avatar.ts`、`src/client/main.ts`
- Test: `tests/memory.test.ts`、`tests/avatar.test.ts`

**Interfaces:**
- Consumes: `wgs84ToGcj02`、`haversineMeters`、`formatDistance`（Task 2）；Task 6 接口。
- Produces:
  - `createMemory(storage: Pick<Storage,"getItem"|"setItem">)`：`getNickname()/setNickname()`、`getLocation(): {lat,lng,at:number}|null`、`setLocation(loc)`、`rooms(): {id,name}[]`、`rememberRoom(r)`、`myShops(): ShopInput[]`、`rememberShop(s)`（按 `amapId` 或名称去重，最多 200 条）、`locationAgeLabel(now:number): string|null`（如 `"位置为 12 分钟前"`，≤1 分钟返回 null）。
  - `avatarFor(name: string): { text: string; color: string }`（首字；颜色由名称哈希在固定 8 色中取，确定性）。
- 页面：路由 `/`（建局：取定位→填名称→创建→跳 `/r/:id`）与 `/r/:id`（未加入先填昵称，默认带入记忆；店铺卡片含门头照或头像、名称、地址、评分、人均、距离；“排除 / 取消排除”；“加店”抽屉先列“我加过的店”与“本饭局归档过的店”，再搜索；“roll”按钮与结果卡片，显示 roll 人与剩余重 roll 次数；每 3 秒轮询）。服务端对 `/r/*` 返回 `index.html`。

- [ ] **Step 1:** 写测试：`memory`（用内存版 storage）昵称读写、定位年龄标签（30 秒→null，12 分钟→“位置为 12 分钟前”）、店铺去重与上限 200；`avatarFor("老娘舅")` 首字“老”、同名颜色稳定。
- [ ] **Step 2:** 跑测试确认失败。
- [ ] **Step 3:** 实现模块与页面；定位失败时用记忆位置并显示年龄标签，无记忆则不显示距离；图片加载失败回落头像。
- [ ] **Step 4:** `bash scripts/verify.sh` 通过（含 `build:client`）；本地 `AMAP_KEY=... bun run dev` 后用 Playwright 手机视口走一遍：建局（模拟定位）→加入→搜索加店→排除→roll，截图存临时目录。
- [ ] **Step 5:** Commit `feat: 移动端页面与本机记忆`。

### Task 8: 收尾文档

**Files:**
- Modify: `README.md`、Create: `TODO.md`、`CHANGELOG.md`

- [ ] **Step 1:** README 写本地运行（环境变量、端口、数据目录）与接口一览；TODO 写部署待办（域名与 ICP 备案、HTTPS、nginx 反代需本人确认、systemd 用户服务 `MemoryMax=200M`、高德 Key IP 白名单、专用 Key）；CHANGELOG 记本次完成项。
- [ ] **Step 2:** `bash scripts/verify.sh` 通过；Commit `docs: 运行说明与部署待办`。
