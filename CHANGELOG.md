# CHANGELOG
- 2026-12-27 删除已修复的数据库备份审阅：`docs/archive/reviews/2026-12-19-数据库备份审阅.md`。
- 2026-12-27 布局检查默认自起临时服务、数据只放内存，不再往线上库建局；清掉线上223个测试局（`check_layout.py`、README）。
- 2026-12-26 分享其他饭局改用服务端名称，失效饭局给出提示并可移除，系统分享被拒时改为复制（`client/share-room.ts`、`main.ts`、`api.ts`、测试）。
- 2026-12-26 首页连点不再重复建饭局，定位失败后保留已填地址（`client/main.ts`）。
- 2026-12-26 转发头只在信任代理时读取，饭局名里的占位符文字原样显示（`app.ts`、`page.ts`、测试、README）。
- 2026-12-26 合并高德每日计数与单饭局限流的重复代码，分享卡片字体检查改用实际标题文字（`amap.ts`、`build_og.py`）。
- 2026-12-20 `scripts/backup_db.ts` 拒绝空饭局快照顶掉有数据的备份，先拦零字节库，测试与 README 同步。
- 2026-12-20 修正 `scripts/backup_db.ts`，拒绝缺少业务表的快照并保留原有备份。
- 2026-12-19 复现空源库覆盖当天备份，记录 backup_db.ts 的校验缺口与回归条件。
- 2026-12-18 邀请卡、邀请文字、链接预览与加入页写明饭局定位（`client/invite.ts`、`share.ts`、`page.ts`、`app.ts`、`client/main.ts`、测试、README）。
- 2026-12-18 修复加回旧店可突破 5 公里：太远的旧店折叠且不可加，其余按远近排，服务端同样拦截（`shared/radius.ts`、`add-state.ts`、`app.ts`、`client/main.ts`、测试、README）。
- 2026-12-18 店铺卡片照片由竖图改为正方形，减少左右裁切（`style.css`）。
- 2026-12-18 全站按钮收成主、次、弱三种并补图标与按下反馈，分布图底图清晰度翻倍（`style.css`、`client/main.ts`、`shared/map-view.ts`、`check_contrast.py`、`check_layout.py`）。
- 2026-12-18 “地图看分布”改为本页地图，画三个距离圈并给店铺编号（`shared/map-view.ts`、`amap.ts`、`app.ts`、`client/main.ts`、测试、README）。
- 2026-12-18 店铺卡片的“排除”“移除”合成上下两格的整体，尺寸、字号、图标统一（`style.css`）。
- 2026-12-18 点地址打开高德地图，新增“地图看分布”一次标出定位与候选店铺（`client/amap-link.ts`、`main.ts`、`style.css`、测试、README）。
- 2026-12-18 店铺卡片加图标、放大照片、标出今天吃的那家，标题改写可选与被排除家数（`client/main.ts`、`style.css`）。
- 2026-12-18 自己的名字排在最前并可直接点击修改，去掉单独的“改我的名字”（`client/main.ts`、`style.css`）。
- 2026-12-18 全站对齐：顶部按钮同宽、店铺卡片等大、同行控件等高，并加入自动对齐检查（`style.css`、`client/main.ts`、`check_layout.py`）。
- 2026-12-18 第二轮美化：全站暖色、首页与加入页重做、转盘定格显示完整店名、票根与邀请卡重画（`style.css`、`client/`、`check_contrast.py`）。
- 2026-12-18 距离单独高亮并写明从哪里算，结果图片与饭局页重排减少空白（`client/poster*.ts`、`distance.ts`、`main.ts`、`style.css`、测试）。
- 2026-12-18 去掉页面顶部的静音按钮，只在转盘动画里显示（`client/main.ts`、`style.css`、`check_layout.py`、README）。
- 2026-12-18 定位显示地名并写入图片距离，30 天没打开的成员自动移出，转发与保存按钮合并（`amap.ts`、`db.ts`、`app.ts`、`client/`、测试、README）。
- 2026-12-18 同一设备在一个饭局只算一个人，加入按钮防连点，可改自己的名字（`db.ts`、`app.ts`、`client/main.ts`、`memory.ts`、测试、README）。
- 2026-12-18 分享饭局改为可长按转发的邀请卡图片，复制链接附带说明文字（`client/invite.ts`、`canvas.ts`、`qr.ts`、`share.ts`、测试、README）。
- 2026-12-18 结果图片放入店铺照片并重做票根样式，放大饭局名，图片页加转发、保存等按钮，注明“距中心”含义，新增照片中转接口（`server/photo.ts`、`client/poster.ts`、测试、README）。
- 2026-12-18 新增数据库每日备份脚本（一致快照、校验、保留 7 份），待定项收口（`scripts/backup_db.ts`、测试、README、TODO、设计文档）。
- 2026-12-18 README 与页面文案不再限定午饭和同事，结果图片文件名改为 `fantou-日期.png`（README、`client/main.ts`、`poster-model.ts`、测试）。
- 2026-12-18 roll 音效调大并加限幅，锁屏或来电后可恢复，开声音时响一声确认（`client/sound.ts`、测试）。
- 2026-12-18 加店改为连续添加：加完不关抽屉、可撤销、标出已在列表、搜索栏固定并保留上次搜索（`client/main.ts`、`add-state.ts`、`style.css`、测试、README）。
- 2026-12-18 建好饭局后自动弹出分享面板，“分享饭局”按钮移到饭局名右侧（`client/main.ts`、`memory.ts`、`style.css`、测试、README）。
- 2026-12-18 候选 3 家以上时重 roll 避开刚才那家，不再连出同一家（`shared/rules.ts`、`server/app.ts`、测试、README、设计文档）。
- 2026-12-18 “我的饭局”每个饭局新增分享按钮（复制链接、二维码、系统分享），布局检查同步新站名（`client/main.ts`、`shared/share.ts`、`check_layout.py`、测试）。
- 2026-12-17 新增 MIT 许可证，仓库历史压为单次提交后公开（`LICENSE`、README）。
- 2026-12-17 邀请二维码静区加到 4 格并改为白卡片样式，AGY 清单第 22、23 条定为不做（`client/qr.ts`、`style.css`、测试、审阅归档）。
- 2026-12-17 结果卡新增“生成图片”：本机 Canvas 画结果图（不含链接），微信长按转发、系统分享或下载（`client/poster*.ts`、`client/main.ts`、`style.css`、测试、README）。
- 2026-12-17 按 AGY 清单落地界面美化第 1–21 条：深橙主按钮与对比度、骨架屏与加载转圈、结果卡、转盘滚筒、彩纸侧喷、桌面双栏与居中弹窗，新增对比度核对（`style.css`、`client/main.ts`、`confetti.ts`、`scripts/check_contrast.py`）。
- 2026-12-17 静音按钮从悬浮改为头部同行靠右的流式元素，遮罩内与“跳过”并排；布局检查扩到四种状态×四宽度的点击元素互不重叠（`style.css`、`client/main.ts`、`scripts/check_layout.py`）。
- 2026-12-17 加店抽屉适配手机：打开时隐藏悬浮静音、窄屏搜索行分两行、表单字号 16px、长店名地址换行、宽屏两列（`style.css`、`client/main.ts`、`scripts/check_layout.py`）。
- 2026-12-17 转盘滚动序列任意连续 3 格不重复（候选少于 3 家时仅保证相邻不同），改为以结果为中心向前后生成（`client/reel.ts`、测试）。
- 2026-12-17 roll 定格后约 200ms 上下相邻格淡出收起，只留中间结果格放大发光（`client/reel.ts`、`client/slot.ts`、`style.css`）。

- 2026-12-17 取消每天重 roll 次数上限，页面改显示“今天已 roll N 次”（`app.ts`、`client/main.ts`、测试、README、设计文档）。
- 2026-12-17 新增 roll 动画音效（Web Audio 合成滚动嗒声、停下叮声、彩纸噗声）与顶部、遮罩内静音开关，状态存本机（`client/sound.ts`、`reel.ts`、`memory.ts`、`slot.ts`）。
- 2026-12-17 新增饭局改名接口与按钮、Logo、favicon 全套与 manifest、重绘分享卡片及生成脚本（`app.ts`、`public/`、`scripts/build_*.py`）。
- 2026-12-17 动画改为按本机“已看过”记录播放（新打开页面也播一次、后台等回前台、右上角跳过）（`client/reel.ts`、`memory.ts`、`slot.ts`）。
- 2026-12-17 新增 roll 老虎机转盘动画（约 3 秒、彩纸、震动、减弱动效降级、他人结果同步播放）及纯函数测试（`client/reel.ts`、`client/slot.ts`、`style.css`）。

- 2026-12-17 新增“新开饭局”“我的饭局”入口、搜索半径选择与范围提示、默认半径设置接口、店铺“较远”标记（`app.ts`、`client/main.ts`）。
- 2026-12-17 新增邀请同事面板（链接、二维码、系统分享）、结果分享、链接预览标题与 og 图、加入前饭局预览。
- 2026-12-17 部署到 VPS：用户级 systemd 服务（127.0.0.1:18620）、反向代理与 Let's Encrypt 证书。
## 2026-12-27

- 删除已落实的实施计划与审阅报告3份：`docs/`。

## 2026-12-17

- 新增项目骨架、验证脚本 `scripts/verify.sh` 与 `AGENTS.md`。
- 新增坐标转换、直线距离与否决、近期权重、加权抽样规则（`src/shared`）。
- 新增 SQLite 数据模型与仓储（`src/server/db.ts`）。
- 新增高德周边搜索代理，含缓存与限流（`src/server/amap.ts`）。
- 新增饭局接口与服务入口（`src/server/app.ts`、`main.ts`）。
- 新增移动端页面、本机记忆与历史带入（`public/`、`src/client/`）。
- 新增按 IP 限流（建局、加入、搜索）与 `TRUST_PROXY` 反代 IP 识别（`src/server/limit.ts`、`app.ts`）。
- 修复 roll 并发：请求带 `expectedRerollCount`，不一致返回 409（`app.ts`、`client/main.ts`）。
- 高德每日计数改北京时间，新增 5 秒超时、缓存上限与定期清理（`amap.ts`）。
- 新增请求体 16KB 上限；去掉自定义店标链接，店标仅接受高德图片域名。
- 手动添加的店坐标存空并带库迁移；重复添加返回 `existed`；非 JSON 响应提示“服务暂不可用”。
- 新增地址候选定位（`/api/geo/tips`）、重设中心点（`PATCH /api/rooms/:id/center`）、“距中心”距离标签；`HOST` 可配、端口默认 18620。
