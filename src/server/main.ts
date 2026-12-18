import { Hono } from "hono";
import { serveStatic } from "hono/bun";
import { randomInt } from "node:crypto";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createApp } from "./app";
import { createAmapClient } from "./amap";
import { createTipsClient } from "./tips";
import { openDb, purgeIdle, purgeIdleMembers } from "./db";

const port = Number(process.env.PORT ?? 18620);
const host = process.env.HOST ?? "127.0.0.1";
const dbPath = process.env.DB_PATH ?? "data/lunch.db";
const key = process.env.AMAP_KEY ?? "";
if (!key) console.warn("未设置 AMAP_KEY，搜索功能不可用");

if (dbPath !== ":memory:") mkdirSync(dirname(dbPath), { recursive: true });
const db = openDb(dbPath);
const amap = createAmapClient({ key });
const tips = createTipsClient({ key });
// 加密安全随机数，取 [0,1) 的 53 位精度
const rand = () => (randomInt(0, 2 ** 32) * 2 ** 21 + randomInt(0, 2 ** 21)) / 2 ** 53;
const api = createApp({ db, amap, tips, place: key ? amap.placeName : undefined, staticMap: key ? amap.staticMap : undefined, now: () => new Date(), rand, trustProxy: process.env.TRUST_PROXY === "1", publicOrigin: process.env.PUBLIC_ORIGIN });

const root = new Hono();
root.route("/", api);
root.use("/*", serveStatic({ root: "./public" }));

setInterval(() => { amap.sweep(); tips.sweep(); }, 60_000);
setInterval(() => {
  const n = purgeIdle(db, new Date());
  const m = purgeIdleMembers(db, new Date());
  if (n + m > 0) console.log(`清理闲置饭局 ${n} 个、成员 ${m} 个`);
}, 3600_000);

Bun.serve({ hostname: host, port, fetch: root.fetch });
console.log(`lunch-roll 监听 ${host}:${port}`);
