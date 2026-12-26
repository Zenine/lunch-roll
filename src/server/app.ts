import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { getConnInfo } from "hono/bun";
import type { Database } from "bun:sqlite";
import {
  createRoom, setRoomCenter, setCenterName, touchMember, setRoomRadius, setRoomName, getRoom, touchRoom, joinRoom, renameMember, isMember, listMembers, addShopEx, archiveShop, listShops, getShop,
  ensureRound, setExclusion, listExclusions, recordRoll, historyFor, type ShopInput, type Room, type Round,
} from "./db";
import { AmapError, type createAmapClient } from "./amap";
import type { createTipsClient } from "./tips";
import { createLimiter } from "./limit";
import { fetchPhoto, type Photo } from "./photo";
import { injectMeta } from "./page";
import { parseRadius, tooFarToAdd } from "../shared/radius";
import { parseMapOuter } from "../shared/map-view";
import { wgs84ToGcj02 } from "../shared/geo";
import { beijingDate, candidateShopIds, rerollCandidates, recencyWeight, pickWeighted } from "../shared/rules";

export type Deps = {
  db: Database;
  amap: Pick<ReturnType<typeof createAmapClient>, "searchAround">;
  tips?: Pick<ReturnType<typeof createTipsClient>, "search">;
  now: () => Date;
  rand: () => number;
  trustProxy?: boolean; // 仅当前面有可信反代时为 true，才读取 X-Real-IP 和 X-Forwarded-*
  indexPath?: string; // 前端入口 html，默认 ./public/index.html
  photo?: (url: string) => Promise<Photo | null>; // 取店铺照片，测试时注入
  place?: (lat: number, lng: number) => Promise<string | null>; // 坐标（GCJ-02）查地名
  staticMap?: (center: { lat: number; lng: number }, outer: number) => Promise<Photo | null>; // 分布图底图
  publicOrigin?: string; // 对外地址（如 https://lunch.example.com），不设则按请求头推断
};

const isStr = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optNum = (v: unknown): number | null => (isNum(v) ? v : null);

// 店标只接受高德图片域名（来自搜索结果），其他一律丢弃
function amapPhoto(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.username || u.password) return null;
    const host = u.hostname.toLowerCase();
    const ok = ["autonavi.com", "amap.com"].some((d) => host === d || host.endsWith("." + d));
    return ok ? v : null;
  } catch { return null; }
}

function parseShop(b: any): ShopInput | null {
  if (!b || !isStr(b.name, 100)) return null;
  const amapId = typeof b.amapId === "string" && b.amapId && b.amapId.length <= 64 ? b.amapId : null;
  let lat: number | null = null, lng: number | null = null;
  if (amapId) {
    if (!isNum(b.lat) || !isNum(b.lng) || b.lat < -90 || b.lat > 90 || b.lng < -180 || b.lng > 180) return null;
    lat = b.lat; lng = b.lng;
  } // 手动添加的店没有高德结果：坐标一律存空
  return {
    amapId, name: b.name.trim(), address: typeof b.address === "string" ? b.address.slice(0, 200) : "",
    lat, lng, photoUrl: amapId ? amapPhoto(b.photoUrl) : null, rating: optNum(b.rating), cost: optNum(b.cost),
  };
}

// 中心点入参二选一：{gcjLat,gcjLng}（高德候选，GCJ-02）或 {lat,lng}（WGS84，服务端转换）
function parseCenter(b: any): { lat: number; lng: number } | null {
  const hasG = b?.gcjLat !== undefined || b?.gcjLng !== undefined;
  const hasW = b?.lat !== undefined || b?.lng !== undefined;
  if (hasG === hasW) return null;
  const [lat, lng] = hasG ? [b.gcjLat, b.gcjLng] : [b.lat, b.lng];
  if (!isNum(lat) || !isNum(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return hasG ? { lat, lng } : wgs84ToGcj02(lat, lng);
}

const placeNameOf = (b: any): string | null => (isStr(b?.placeName, 60) ? b.placeName.trim() : null);

export function createApp(deps: Deps): Hono {
  const { db, amap, now, rand } = deps;
  const app = new Hono();
  app.use("/api/*", bodyLimit({ maxSize: 16 * 1024, onError: (c) => c.json({ error: "请求内容过大" }, 413) }));

  const origin = (c: Context): string => {
    if (deps.publicOrigin) return deps.publicOrigin.replace(/\/$/, "");
    const url = new URL(c.req.url);
    const forwarded = (name: string) => (deps.trustProxy ? c.req.header(name)?.split(",")[0]?.trim() : undefined);
    const proto = forwarded("X-Forwarded-Proto")?.toLowerCase();
    const host = forwarded("X-Forwarded-Host") || c.req.header("Host") || url.host;
    return `${proto === "http" || proto === "https" ? proto : url.protocol.slice(0, -1)}://${host}`;
  };
  const indexHtml = () => Bun.file(deps.indexPath ?? "./public/index.html").text();
  const page = async (c: Context, roomName: string | null, path: string, place: string | null = null) =>
    c.html(injectMeta(await indexHtml(), roomName, origin(c), path, place));
  app.get("/", (c) => page(c, null, "/"));
  app.get("/index.html", (c) => page(c, null, "/"));
  app.get("/r/:id", (c) => {
    const id = c.req.param("id");
    const room = /^[a-z0-9]{8}$/.test(id) ? getRoom(db, id) : null;
    return page(c, room ? room.name : null, `/r/${id}`, room?.centerName ?? null);
  });

  const clientIp = (c: Context): string => {
    if (deps.trustProxy) {
      const ip = c.req.header("X-Real-IP")?.trim();
      if (ip) return ip;
    }
    try { return getConnInfo(c).remote.address ?? "unknown"; } catch { return "unknown"; }
  };
  const limiters = {
    create: createLimiter({ limit: 10, windowMs: 3600_000 }),
    join: createLimiter({ limit: 20, windowMs: 60_000 }),
    search: createLimiter({ limit: 30, windowMs: 60_000 }),
    tips: createLimiter({ limit: 20, windowMs: 60_000 }),
    photo: createLimiter({ limit: 30, windowMs: 60_000 }),
    map: createLimiter({ limit: 20, windowMs: 60_000 }),
  };
  let lastSweep = now().getTime();
  // 超限返回 429 响应，否则返回 null；顺带定期清理过期计数
  const ipLimit = (c: Context, kind: keyof typeof limiters): Response | null => {
    const t = now().getTime();
    if (t - lastSweep > 60_000) { for (const l of Object.values(limiters)) l.sweep(t); lastSweep = t; }
    return limiters[kind].hit(clientIp(c), t) ? null : c.json({ error: "操作太频繁，稍后再试" }, 429);
  };

  const body = async (c: Context): Promise<any> => {
    try { return await c.req.json(); } catch { return {}; }
  };
  const roomOr404 = (c: Context): Room | null => getRoom(db, c.req.param("id")!);
  // 校验饭局存在与成员身份；返回 [room, memberId] 或错误响应
  const guard = (c: Context): { room: Room; memberId: string } | Response => {
    const room = roomOr404(c);
    if (!room) return c.json({ error: "饭局不存在" }, 404);
    const memberId = c.req.header("X-Member-Id") ?? "";
    if (!memberId || !isMember(db, room.id, memberId)) return c.json({ error: "请先加入饭局" }, 403);
    return { room, memberId };
  };
  const todayRound = (room: Room): { today: string; round: Round } => {
    const today = beijingDate(now());
    return { today, round: ensureRound(db, room.id, today) };
  };

  // 后台补地名，不拖慢请求；失败后 10 分钟内不重查
  const asked = new Map<string, number>();
  const fillPlace = (room: Room) => {
    if (room.centerName || !deps.place) return;
    const key = `${room.id}:${room.centerLat},${room.centerLng}`, t = now().getTime();
    if (t - (asked.get(key) ?? -Infinity) < 600_000) return;
    for (const [k, at] of asked) if (t - at > 600_000) asked.delete(k);
    asked.set(key, t);
    deps.place(room.centerLat, room.centerLng)
      .then((name) => { if (name) setCenterName(db, room.id, room.centerLat, room.centerLng, name); })
      .catch(() => {});
  };

  app.post("/api/rooms", async (c) => {
    const lim = ipLimit(c, "create");
    if (lim) return lim;
    const b = await body(c);
    const center = parseCenter(b);
    if (!isStr(b.name, 30) || !center) return c.json({ error: "参数不正确" }, 400);
    const room = createRoom(db, { name: b.name.trim(), centerLat: center.lat, centerLng: center.lng, centerName: placeNameOf(b) });
    touchRoom(db, room.id, now());
    fillPlace(room);
    return c.json({ roomId: room.id });
  });

  app.get("/api/geo/tips", async (c) => {
    const lim = ipLimit(c, "tips");
    if (lim) return lim;
    const q = (c.req.query("q") ?? "").trim();
    if (!q || q.length > 50) return c.json({ error: "请输入地址或地标" }, 400);
    if (!deps.tips) return c.json({ error: "地图服务暂时不可用" }, 502);
    try {
      return c.json({ tips: await deps.tips.search(q) });
    } catch {
      return c.json({ error: "地图服务暂时不可用" }, 502);
    }
  });

  app.patch("/api/rooms/:id/center", async (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    const b = await body(c);
    const center = parseCenter(b);
    if (!center) return c.json({ error: "参数不正确" }, 400);
    setRoomCenter(db, g.room.id, center.lat, center.lng, placeNameOf(b));
    fillPlace(getRoom(db, g.room.id)!);
    touchRoom(db, g.room.id, now());
    return c.json({ ok: true });
  });

  app.patch("/api/rooms/:id/name", async (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    const v = (await body(c)).name;
    const name = typeof v === "string" ? v.trim() : "";
    if (name.length < 1 || name.length > 30) return c.json({ error: "饭局名需 1–30 字" }, 400);
    setRoomName(db, g.room.id, name);
    touchRoom(db, g.room.id, now());
    return c.json({ ok: true });
  });

  app.patch("/api/rooms/:id/radius", async (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    const v = (await body(c)).radiusM;
    const r = typeof v === "number" ? parseRadius(v) : null;
    if (r === null) return c.json({ error: "参数不正确" }, 400);
    setRoomRadius(db, g.room.id, r);
    touchRoom(db, g.room.id, now());
    return c.json({ ok: true });
  });

  app.post("/api/rooms/:id/join", async (c) => {
    const lim = ipLimit(c, "join");
    if (lim) return lim;
    const room = roomOr404(c);
    if (!room) return c.json({ error: "饭局不存在" }, 404);
    const b = await body(c);
    if (!isStr(b.nickname, 20)) return c.json({ error: "请输入昵称（20 字以内）" }, 400);
    if (b.deviceId !== undefined && !(typeof b.deviceId === "string" && /^[0-9a-f]{32}$/.test(b.deviceId))) return c.json({ error: "设备标识不正确" }, 400);
    const m = joinRoom(db, room.id, b.nickname.trim(), b.deviceId ?? null);
    touchMember(db, room.id, m.memberId, now());
    touchRoom(db, room.id, now());
    return c.json({ memberId: m.memberId });
  });

  app.patch("/api/rooms/:id/me", async (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    const b = await body(c);
    if (!isStr(b.nickname, 20)) return c.json({ error: "请输入昵称（20 字以内）" }, 400);
    renameMember(db, g.room.id, g.memberId, b.nickname.trim());
    return c.json({ ok: true });
  });

  app.get("/api/rooms/:id", (c) => {
    const room = roomOr404(c);
    if (!room) return c.json({ error: "饭局不存在" }, 404);
    touchRoom(db, room.id, now());
    touchMember(db, room.id, c.req.header("X-Member-Id") ?? "", now());
    fillPlace(room);
    const { today, round } = todayRound(room);
    const members = listMembers(db, room.id);
    const nick = new Map(members.map((m) => [m.memberId, m.nickname]));
    const excl = listExclusions(db, round.id);
    const excludedBy: Record<number, string[]> = {};
    for (const e of excl) (excludedBy[e.shopId] ??= []).push(nick.get(e.memberId) ?? "?");
    return c.json({
      room: { id: room.id, name: room.name, center: { lat: room.centerLat, lng: room.centerLng, name: room.centerName }, rerollsPerDay: null, radiusM: room.radiusM },
      today,
      shops: listShops(db, room.id, { includeArchived: false }),
      excluded: Object.keys(excludedBy).map(Number),
      excludedBy,
      myExcluded: excl.filter((e) => e.memberId === (c.req.header("X-Member-Id") ?? "")).map((e) => e.shopId),
      result: round.resultShopId === null ? null : {
        shopId: round.resultShopId, rolledBy: nick.get(round.rolledBy ?? "") ?? "", rerollCount: round.rerollCount,
      },
      members: members.map((m) => m.nickname),
      me: members.findIndex((m) => m.memberId === c.req.header("X-Member-Id")), // 不是成员时为 -1
      history: historyFor(db, room.id, today),
    });
  });

  app.get("/api/rooms/:id/search", async (c) => {
    const lim = ipLimit(c, "search");
    if (lim) return lim;
    const g = guard(c);
    if (g instanceof Response) return g;
    const q = (c.req.query("q") ?? "").trim();
    if (!q || q.length > 50) return c.json({ error: "请输入搜索关键词" }, 400);
    const rq = c.req.query("radius");
    const radius = rq === undefined ? g.room.radiusM : parseRadius(rq);
    if (radius === null) return c.json({ error: "搜索范围只能选 1/2/3/5 公里" }, 400);
    try {
      const pois = await amap.searchAround(g.room.id, { lat: g.room.centerLat, lng: g.room.centerLng }, q, radius);
      return c.json({ pois });
    } catch (e) {
      if (e instanceof AmapError && e.status === "rate_limited") return c.json({ error: "搜索太频繁，请稍后再试" }, 429);
      return c.json({ error: "地图服务暂时不可用" }, 502);
    }
  });

  app.get("/api/rooms/:id/archived", (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    return c.json({ shops: listShops(db, g.room.id, { includeArchived: true }).filter((s) => s.archived) });
  });

  app.post("/api/rooms/:id/shops", async (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    const input = parseShop(await body(c));
    if (!input) return c.json({ error: "店铺信息不正确" }, 400);
    if (tooFarToAdd(input, { lat: g.room.centerLat, lng: g.room.centerLng })) return c.json({ error: "离饭局定位超过 5 公里" }, 400);
    const r = addShopEx(db, g.room.id, g.memberId, input);
    return c.json({ shop: r.shop, ...(r.existed ? { existed: true } : {}), ...(r.restored ? { restored: true } : {}) });
  });

  app.get("/api/rooms/:id/shops/:sid/photo", async (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    const shop = getShop(db, g.room.id, Number(c.req.param("sid")));
    const url = amapPhoto(shop?.photoUrl);
    if (!url) return c.json({ error: "没有照片" }, 404);
    const over = ipLimit(c, "photo");
    if (over) return over;
    const photo = await (deps.photo ?? fetchPhoto)(url);
    if (!photo) return c.json({ error: "照片取不到" }, 502);
    return new Response(photo.bytes as unknown as BodyInit, { headers: {
      "Content-Type": photo.type, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=86400",
    } });
  });

  app.get("/api/rooms/:id/map", async (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    const outer = parseMapOuter(c.req.query("outer"));
    if (outer === null) return c.json({ error: "参数不正确" }, 400);
    const over = ipLimit(c, "map");
    if (over) return over;
    const img = await deps.staticMap?.({ lat: g.room.centerLat, lng: g.room.centerLng }, outer);
    if (!img) return c.json({ error: "地图服务暂时不可用" }, 502);
    return new Response(img.bytes as unknown as BodyInit, { headers: {
      "Content-Type": img.type, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", // 定位可能被更改
    } });
  });

  app.delete("/api/rooms/:id/shops/:sid", (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    archiveShop(db, g.room.id, Number(c.req.param("sid")));
    return c.body(null, 204);
  });

  app.post("/api/rooms/:id/exclude", async (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    const b = await body(c);
    const shop = isNum(b.shopId) ? getShop(db, g.room.id, b.shopId) : null;
    if (!shop) return c.json({ error: "店铺不存在" }, 404);
    setExclusion(db, todayRound(g.room).round.id, shop.id, g.memberId, true);
    return c.json({ ok: true });
  });

  app.delete("/api/rooms/:id/exclude/:sid", (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    setExclusion(db, todayRound(g.room).round.id, Number(c.req.param("sid")), g.memberId, false);
    return c.json({ ok: true });
  });

  app.post("/api/rooms/:id/roll", async (c) => {
    const g = guard(c);
    if (g instanceof Response) return g;
    const expected = (await body(c)).expectedRerollCount;
    if (!Number.isInteger(expected) || expected < -1) return c.json({ error: "参数不正确" }, 400);
    const out = db.transaction(() => {
      const { today, round } = todayRound(g.room);
      // 乐观并发：当轮无结果只接受 -1；有结果只接受当前重 roll 次数
      const current = round.resultShopId === null ? -1 : round.rerollCount;
      if (expected !== current) return { error: "结果已更新，请刷新后再试" };
      const ids = listShops(db, g.room.id, { includeArchived: false }).map((s) => s.id);
      const cands = rerollCandidates(candidateShopIds(ids, listExclusions(db, round.id).map((e) => e.shopId)), round.resultShopId);
      if (cands.length === 0) return { error: "没有可 roll 的店" };
      const history = historyFor(db, g.room.id, today);
      const weights = cands.map((id) => recencyWeight(id, history, today));
      const pick = pickWeighted(cands, weights, rand);
      const r = recordRoll(db, round.id, pick, g.memberId, now());
      return { result: { shopId: pick, rolledBy: listMembers(db, g.room.id).find((m) => m.memberId === g.memberId)?.nickname ?? "", rerollCount: r.rerollCount } };
    })();
    if ("error" in out) return c.json({ error: out.error }, 409);
    touchRoom(db, g.room.id, now());
    return c.json(out);
  });

  return app;
}
