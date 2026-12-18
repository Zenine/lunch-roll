import { expect, test } from "bun:test";
import { createApp } from "../src/server/app";
import { openDb, purgeIdleMembers } from "../src/server/db";
import { AmapError } from "../src/server/amap";

function setup(opts: { rand?: () => number; amap?: any; trustProxy?: boolean; tips?: any; photo?: any; place?: any; staticMap?: any } = {}) {
  const clock = { t: new Date("2026-12-17T04:00:00Z") };
  const db = openDb(":memory:");
  const amap = opts.amap ?? {
    searchAround: async () => [{ amapId: "B1", name: "面馆", address: "x", lat: 30, lng: 120, photoUrl: null, rating: null, cost: null }],
  };
  const app = createApp({ db, amap, tips: opts.tips, photo: opts.photo, place: opts.place, staticMap: opts.staticMap, now: () => clock.t, rand: opts.rand ?? (() => 0), trustProxy: opts.trustProxy });
  const call = async (method: string, path: string, body?: unknown, member?: string, ip?: string) => {
    const res = await app.request(path, {
      method,
      headers: { "content-type": "application/json", ...(member ? { "x-member-id": member } : {}), ...(ip ? { "x-real-ip": ip } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    return { status: res.status, json: text ? JSON.parse(text) : null };
  };
  return { clock, call, app, db };
}
const shopBody = (n: string, amapId: string | null = null) => ({
  amapId, name: n, address: "", lat: 30.2741, lng: 120.1551, photoUrl: null, rating: null, cost: null,
});
async function room(s: ReturnType<typeof setup>, nick = "甲") {
  const { json } = await s.call("POST", "/api/rooms", { name: "测试局", lat: 30.274085, lng: 120.15507 });
  expect(json.roomId).toBeTruthy();
  const roomId = json.roomId as string;
  const j = await s.call("POST", `/api/rooms/${roomId}/join`, { nickname: nick });
  return { roomId, memberId: j.json.memberId as string };
}
async function addShops(s: ReturnType<typeof setup>, r: { roomId: string; memberId: string }, names: string[]) {
  const ids: number[] = [];
  for (const n of names) {
    const x = await s.call("POST", `/api/rooms/${r.roomId}/shops`, shopBody(n), r.memberId);
    ids.push(x.json.shop.id);
  }
  return ids;
}

test("full flow: exclude then roll never picks excluded", async () => {
  const s = setup({ rand: () => 0 });
  const r = await room(s);
  const [a, b, c] = await addShops(s, r, ["A", "B", "C"]);
  const ex = await s.call("POST", `/api/rooms/${r.roomId}/exclude`, { shopId: a }, r.memberId);
  expect(ex.status).toBe(200);
  const roll = await s.call("POST", `/api/rooms/${r.roomId}/roll`, { expectedRerollCount: -1 }, r.memberId);
  expect(roll.status).toBe(200);
  expect(roll.json.result.shopId).toBe(b);
  const st = await s.call("GET", `/api/rooms/${r.roomId}`);
  expect(st.json.room.name).toBe("测试局");
  expect(st.json.today).toBe("2026-12-17");
  expect(st.json.excluded).toEqual([a]);
  expect(st.json.myExcluded).toEqual([]);
  expect((await s.call("GET", `/api/rooms/${r.roomId}`, undefined, r.memberId)).json.myExcluded).toEqual([a]);
  expect(st.json.excludedBy[a]).toEqual(["甲"]);
  expect(st.json.result.shopId).toBe(b);
  expect(st.json.result.rolledBy).toBe("甲");
  expect(st.json.members).toEqual(["甲"]);
  expect(st.json.shops.length).toBe(3);
  void c;
});

test("one vote veto across members", async () => {
  const s = setup({ rand: () => 0 });
  const r = await room(s);
  const m2 = (await s.call("POST", `/api/rooms/${r.roomId}/join`, { nickname: "乙" })).json.memberId;
  const [a, b] = await addShops(s, r, ["A", "B"]);
  await s.call("POST", `/api/rooms/${r.roomId}/exclude`, { shopId: a }, m2);
  const roll = await s.call("POST", `/api/rooms/${r.roomId}/roll`, { expectedRerollCount: -1 }, r.memberId);
  expect(roll.json.result.shopId).toBe(b);
  await s.call("DELETE", `/api/rooms/${r.roomId}/exclude/${a}`, undefined, m2);
  const st = await s.call("GET", `/api/rooms/${r.roomId}`);
  expect(st.json.excluded).toEqual([]);
});

test("roll with no candidates returns 409", async () => {
  const s = setup();
  const r = await room(s);
  const [a] = await addShops(s, r, ["A"]);
  await s.call("POST", `/api/rooms/${r.roomId}/exclude`, { shopId: a }, r.memberId);
  const roll = await s.call("POST", `/api/rooms/${r.roomId}/roll`, { expectedRerollCount: -1 }, r.memberId);
  expect(roll.status).toBe(409);
  expect(roll.json.error).toBe("没有可 roll 的店");
  const empty = await room(s, "丙");
  expect((await s.call("POST", `/api/rooms/${empty.roomId}/roll`, { expectedRerollCount: -1 }, empty.memberId)).status).toBe(409);
});

test("rerolls unlimited: 10 consecutive rolls succeed with incrementing count", async () => {
  const s = setup();
  const r = await room(s);
  await addShops(s, r, ["A", "B"]);
  const p = `/api/rooms/${r.roomId}/roll`;
  for (let i = 0; i < 10; i++) {
    const x = await s.call("POST", p, { expectedRerollCount: i - 1 }, r.memberId);
    expect(x.status).toBe(200);
    expect(x.json.result.rerollCount).toBe(i);
  }
  const st = await s.call("GET", `/api/rooms/${r.roomId}`);
  expect(st.json.result.rerollCount).toBe(9);
  expect(st.json.room.rerollsPerDay).toBeNull();
});

test("non-members and missing room", async () => {
  const s = setup();
  const r = await room(s);
  const other = await room(s, "乙");
  const base = `/api/rooms/${r.roomId}`;
  expect((await s.call("POST", `${base}/shops`, shopBody("A"))).status).toBe(403);
  expect((await s.call("POST", `${base}/shops`, shopBody("A"), other.memberId)).status).toBe(403);
  expect((await s.call("POST", `${base}/roll`, { expectedRerollCount: -1 }, other.memberId)).status).toBe(403);
  expect((await s.call("POST", `${base}/exclude`, { shopId: 1 })).status).toBe(403);
  expect((await s.call("DELETE", `${base}/shops/1`, undefined, other.memberId)).status).toBe(403);
  expect((await s.call("GET", `${base}/search?q=面`)).status).toBe(403);
  expect((await s.call("GET", "/api/rooms/zzzzzzzz")).status).toBe(404);
  expect((await s.call("POST", "/api/rooms/zzzzzzzz/join", { nickname: "x" })).status).toBe(404);
});

test("new day clears exclusions and result, keeps shops", async () => {
  const s = setup({ rand: () => 0 });
  const r = await room(s);
  const [a] = await addShops(s, r, ["A", "B"]);
  await s.call("POST", `/api/rooms/${r.roomId}/exclude`, { shopId: a }, r.memberId);
  await s.call("POST", `/api/rooms/${r.roomId}/roll`, { expectedRerollCount: -1 }, r.memberId);
  s.clock.t = new Date("2026-12-17T16:30:00Z");
  const st = await s.call("GET", `/api/rooms/${r.roomId}`);
  expect(st.json.today).toBe("2026-12-18");
  expect(st.json.excluded).toEqual([]);
  expect(st.json.result).toBeNull();
  expect(st.json.shops.length).toBe(2);
  expect(st.json.history.length).toBe(1);
});

test("recency weighting via fixed rand", async () => {
  let rv = 0;
  const s = setup({ rand: () => rv });
  const r = await room(s);
  const [a, b] = await addShops(s, r, ["A", "B"]);
  expect((await s.call("POST", `/api/rooms/${r.roomId}/roll`, { expectedRerollCount: -1 }, r.memberId)).json.result.shopId).toBe(a);
  s.clock.t = new Date("2026-12-18T04:00:00Z");
  rv = 0.2; // target=0.24，A 区间 [0,0.2)，落在 B
  const x = await s.call("POST", `/api/rooms/${r.roomId}/roll`, { expectedRerollCount: -1 }, r.memberId);
  expect(x.json.result.shopId).toBe(b);
});

test("shops: idempotent add, archive, archived list, validation", async () => {
  const s = setup();
  const r = await room(s);
  const base = `/api/rooms/${r.roomId}`;
  const a1 = await s.call("POST", `${base}/shops`, shopBody("A", "p1"), r.memberId);
  const a2 = await s.call("POST", `${base}/shops`, shopBody("A", "p1"), r.memberId);
  expect(a2.json.shop.id).toBe(a1.json.shop.id);
  expect((await s.call("DELETE", `${base}/shops/${a1.json.shop.id}`, undefined, r.memberId)).status).toBe(204);
  expect((await s.call("GET", base)).json.shops.length).toBe(0);
  expect((await s.call("GET", `${base}/archived`, undefined, r.memberId)).json.shops.length).toBe(1);
  expect((await s.call("POST", `${base}/shops`, { name: "" }, r.memberId)).status).toBe(400);
  expect((await s.call("POST", `${base}/shops`, { ...shopBody("X"), photoUrl: "javascript:alert(1)" }, r.memberId)).json.shop.photoUrl).toBeNull();
  expect((await s.call("POST", `${base}/exclude`, { shopId: 9999 }, r.memberId)).status).toBe(404);
  expect((await s.call("POST", "/api/rooms", { name: "", lat: 1, lng: 1 })).status).toBe(400);
  expect((await s.call("POST", `${base}/join`, { nickname: "" })).status).toBe(400);
});

test("search: ok, rate limited 429, upstream 502", async () => {
  const mk = (err?: AmapError) => setup({ amap: { searchAround: async () => { if (err) throw err; return [{ amapId: "B1", name: "面馆", address: "", lat: 1, lng: 2, photoUrl: null, rating: null, cost: null }]; } } });
  let s = mk();
  let r = await room(s);
  const ok = await s.call("GET", `/api/rooms/${r.roomId}/search?q=${encodeURIComponent("面")}`, undefined, r.memberId);
  expect(ok.json.pois.length).toBe(1);
  expect((await s.call("GET", `/api/rooms/${r.roomId}/search?q=`, undefined, r.memberId)).status).toBe(400);
  s = mk(new AmapError("rate_limited", "x")); r = await room(s);
  expect((await s.call("GET", `/api/rooms/${r.roomId}/search?q=a`, undefined, r.memberId)).status).toBe(429);
  s = mk(new AmapError("upstream", "x")); r = await room(s);
  const u = await s.call("GET", `/api/rooms/${r.roomId}/search?q=a`, undefined, r.memberId);
  expect(u.status).toBe(502);
  expect(u.json.error).toBe("地图服务暂时不可用");
});

test("room center stored in GCJ-02", async () => {
  const s = setup();
  const r = await room(s);
  const st = await s.call("GET", `/api/rooms/${r.roomId}`);
  expect(st.json.room.center.lat).not.toBe(30.274085);
  expect(Math.abs(st.json.room.center.lat - 30.274085)).toBeLessThan(0.01);
});

const ROLL = (id: string) => `/api/rooms/${id}/roll`;

test("roll: two simultaneous first rolls, only one succeeds", async () => {
  const s = setup();
  const r = await room(s);
  const m2 = (await s.call("POST", `/api/rooms/${r.roomId}/join`, { nickname: "乙" })).json.memberId;
  await addShops(s, r, ["A", "B"]);
  const [x, y] = await Promise.all([
    s.call("POST", ROLL(r.roomId), { expectedRerollCount: -1 }, r.memberId),
    s.call("POST", ROLL(r.roomId), { expectedRerollCount: -1 }, m2),
  ]);
  expect([x.status, y.status].sort()).toEqual([200, 409]);
  const bad = x.status === 409 ? x : y;
  expect(bad.json.error).toBe("结果已更新，请刷新后再试");
  expect((await s.call("GET", `/api/rooms/${r.roomId}`)).json.result.rerollCount).toBe(0);
});

test("roll: double click does not burn extra rerolls; stale and missing expected", async () => {
  const s = setup();
  const r = await room(s);
  await addShops(s, r, ["A", "B"]);
  expect((await s.call("POST", ROLL(r.roomId), { expectedRerollCount: -1 }, r.memberId)).status).toBe(200);
  expect((await s.call("POST", ROLL(r.roomId), { expectedRerollCount: 0 }, r.memberId)).status).toBe(200);
  const dup = await s.call("POST", ROLL(r.roomId), { expectedRerollCount: 0 }, r.memberId);
  expect(dup.status).toBe(409);
  expect(dup.json.error).toBe("结果已更新，请刷新后再试");
  expect((await s.call("POST", ROLL(r.roomId), { expectedRerollCount: -1 }, r.memberId)).status).toBe(409);
  expect((await s.call("GET", `/api/rooms/${r.roomId}`)).json.result.rerollCount).toBe(1);
  expect((await s.call("POST", ROLL(r.roomId), {}, r.memberId)).status).toBe(400);
  expect((await s.call("POST", ROLL(r.roomId), { expectedRerollCount: 0 }, r.memberId)).status).toBe(409);
});

test("roll: expected 0 without a result is rejected", async () => {
  const s = setup();
  const r = await room(s);
  await addShops(s, r, ["A"]);
  expect((await s.call("POST", ROLL(r.roomId), { expectedRerollCount: 0 }, r.memberId)).status).toBe(409);
});

test("ip limits: create 10/hour, join 20/min, search 30/min, 429 message", async () => {
  const s = setup({ trustProxy: true });
  const create = (ip: string) => s.call("POST", "/api/rooms", { name: "x", lat: 30, lng: 120 }, undefined, ip);
  let roomId = "", memberId = "";
  for (let i = 0; i < 10; i++) {
    const x = await create("1.1.1.1");
    expect(x.status).toBe(200);
    roomId = x.json.roomId;
  }
  const over = await create("1.1.1.1");
  expect(over.status).toBe(429);
  expect(over.json.error).toBe("操作太频繁，稍后再试");
  expect((await create("2.2.2.2")).status).toBe(200);
  s.clock.t = new Date(s.clock.t.getTime() + 3600_001);
  expect((await create("1.1.1.1")).status).toBe(200);

  // 加入：20/分钟/IP（每饭局每分钟限制由 amap 层负责，这里是 IP 层）
  for (let i = 0; i < 20; i++) {
    const j = await s.call("POST", `/api/rooms/${roomId}/join`, { nickname: "n" }, undefined, "3.3.3.3");
    expect(j.status).toBe(200);
    memberId = j.json.memberId;
  }
  expect((await s.call("POST", `/api/rooms/${roomId}/join`, { nickname: "n" }, undefined, "3.3.3.3")).status).toBe(429);
  expect((await s.call("POST", `/api/rooms/${roomId}/join`, { nickname: "n" }, undefined, "4.4.4.4")).status).toBe(200);

  for (let i = 0; i < 30; i++) {
    expect((await s.call("GET", `/api/rooms/${roomId}/search?q=a`, undefined, memberId, "5.5.5.5")).status).toBe(200);
  }
  const sr = await s.call("GET", `/api/rooms/${roomId}/search?q=a`, undefined, memberId, "5.5.5.5");
  expect(sr.status).toBe(429);
  expect(sr.json.error).toBe("操作太频繁，稍后再试");
  s.clock.t = new Date(s.clock.t.getTime() + 60_001);
  expect((await s.call("GET", `/api/rooms/${roomId}/search?q=a`, undefined, memberId, "5.5.5.5")).status).toBe(200);
});

test("X-Real-IP ignored without TRUST_PROXY", async () => {
  const s = setup();
  for (let i = 0; i < 10; i++) {
    expect((await s.call("POST", "/api/rooms", { name: "x", lat: 30, lng: 120 }, undefined, `9.9.9.${i}`)).status).toBe(200);
  }
  expect((await s.call("POST", "/api/rooms", { name: "x", lat: 30, lng: 120 }, undefined, "9.9.9.99")).status).toBe(429);
});

test("body over 16KB returns 413", async () => {
  const s = setup();
  const x = await s.call("POST", "/api/rooms", { name: "x", lat: 30, lng: 120, pad: "a".repeat(17 * 1024) });
  expect(x.status).toBe(413);
});

test("photoUrl only accepted from amap hosts", async () => {
  const s = setup();
  const r = await room(s);
  const add = async (n: string, photoUrl: string) =>
    (await s.call("POST", `/api/rooms/${r.roomId}/shops`, { ...shopBody(n, "p" + n), photoUrl }, r.memberId)).json.shop.photoUrl;
  expect(await add("a", "http://store.is.autonavi.com/showpic/x.jpg")).toBe("http://store.is.autonavi.com/showpic/x.jpg");
  expect(await add("b", "https://aos-comment.amap.com/x.jpg")).toBe("https://aos-comment.amap.com/x.jpg");
  expect(await add("c", "https://evil.com/x.jpg")).toBeNull();
  expect(await add("d", "https://autonavi.com.evil.com/x.jpg")).toBeNull();
  expect(await add("e", "https://evilautonavi.com/x.jpg")).toBeNull();
  expect(await add("f", "https://u:p@evil.com@a.amap.com/x.jpg")).toBeNull();
});

test("re-adding returns existed / restored flags", async () => {
  const s = setup();
  const r = await room(s);
  const base = `/api/rooms/${r.roomId}`;
  const a1 = await s.call("POST", `${base}/shops`, shopBody("A", "p1"), r.memberId);
  expect(a1.json.existed).toBeUndefined();
  const a2 = await s.call("POST", `${base}/shops`, shopBody("A", "p1"), r.memberId);
  expect(a2.json.existed).toBe(true);
  expect(a2.json.restored).toBeUndefined();
  await s.call("DELETE", `${base}/shops/${a1.json.shop.id}`, undefined, r.memberId);
  const a3 = await s.call("POST", `${base}/shops`, shopBody("A", "p1"), r.memberId);
  expect(a3.json.existed).toBe(true);
  expect(a3.json.restored).toBe(true);
});

test("manual shop (no amapId) stores null coordinates", async () => {
  const s = setup();
  const r = await room(s);
  const x = await s.call("POST", `/api/rooms/${r.roomId}/shops`,
    { amapId: null, name: "手输店", address: "", lat: null, lng: null, photoUrl: null, rating: null, cost: null }, r.memberId);
  expect(x.status).toBe(200);
  expect(x.json.shop.lat).toBeNull();
  expect(x.json.shop.lng).toBeNull();
  const y = await s.call("POST", `/api/rooms/${r.roomId}/shops`, { ...shopBody("手输2"), lat: 31, lng: 121 }, r.memberId);
  expect(y.json.shop.lat).toBeNull();
  expect((await s.call("POST", `/api/rooms/${r.roomId}/shops`, { ...shopBody("P", "pp"), lat: null, lng: null }, r.memberId)).status).toBe(400);
});

const tipsStub = (calls: string[] = []) => ({
  search: async (q: string) => { calls.push(q); return [{ name: "西湖", address: "杭州", gcjLat: 30.24, gcjLng: 120.15 }]; },
});

test("create room with gcj coordinates stores them unconverted", async () => {
  const s = setup();
  const r = await s.call("POST", "/api/rooms", { name: "局", gcjLat: 30.24, gcjLng: 120.15 });
  expect(r.status).toBe(200);
  const st = await s.call("GET", `/api/rooms/${r.json.roomId}`);
  expect(st.json.room.center).toEqual({ lat: 30.24, lng: 120.15, name: null });
});

test("create room rejects both, neither, or out of range", async () => {
  const s = setup();
  expect((await s.call("POST", "/api/rooms", { name: "局", lat: 30, lng: 120, gcjLat: 30, gcjLng: 120 })).status).toBe(400);
  expect((await s.call("POST", "/api/rooms", { name: "局" })).status).toBe(400);
  expect((await s.call("POST", "/api/rooms", { name: "局", gcjLat: 95, gcjLng: 120 })).status).toBe(400);
  expect((await s.call("POST", "/api/rooms", { name: "局", gcjLat: 30 })).status).toBe(400);
});

test("geo tips endpoint proxies, validates and rate limits per IP", async () => {
  const calls: string[] = [];
  const s = setup({ tips: tipsStub(calls), trustProxy: true });
  const ok = await s.call("GET", "/api/geo/tips?q=%E8%A5%BF%E6%B9%96", undefined, undefined, "1.1.1.1");
  expect(ok.status).toBe(200);
  expect(ok.json.tips[0].gcjLat).toBe(30.24);
  expect((await s.call("GET", "/api/geo/tips?q=", undefined, undefined, "1.1.1.1")).status).toBe(400);
  for (let i = 0; i < 18; i++) await s.call("GET", "/api/geo/tips?q=a", undefined, undefined, "1.1.1.1");
  expect((await s.call("GET", "/api/geo/tips?q=a", undefined, undefined, "1.1.1.1")).status).toBe(429);
  expect((await s.call("GET", "/api/geo/tips?q=a", undefined, undefined, "2.2.2.2")).status).toBe(200);
});

test("geo tips upstream error returns 502 without key", async () => {
  const s = setup({ tips: { search: async () => { throw new Error("boom"); } } });
  const r = await s.call("GET", "/api/geo/tips?q=x");
  expect(r.status).toBe(502);
});

test("reset center: members only, visible in state, validated", async () => {
  const s = setup();
  const r = await room(s);
  const noAuth = await s.call("PATCH", `/api/rooms/${r.roomId}/center`, { gcjLat: 30.1, gcjLng: 120.1 });
  expect(noAuth.status).toBe(403);
  const other = await s.call("PATCH", `/api/rooms/${r.roomId}/center`, { gcjLat: 30.1, gcjLng: 120.1 }, "bogus");
  expect(other.status).toBe(403);
  expect((await s.call("PATCH", `/api/rooms/${r.roomId}/center`, { gcjLat: 99, gcjLng: 120.1 }, r.memberId)).status).toBe(400);
  expect((await s.call("PATCH", `/api/rooms/${r.roomId}/center`, {}, r.memberId)).status).toBe(400);
  expect((await s.call("PATCH", `/api/rooms/nope0000/center`, { gcjLat: 30, gcjLng: 120 }, r.memberId)).status).toBe(404);
  const ok = await s.call("PATCH", `/api/rooms/${r.roomId}/center`, { gcjLat: 30.1, gcjLng: 120.1 }, r.memberId);
  expect(ok.status).toBe(200);
  const st = await s.call("GET", `/api/rooms/${r.roomId}`);
  expect(st.json.room.center).toEqual({ lat: 30.1, lng: 120.1, name: null });
  // WGS84 input is converted
  await s.call("PATCH", `/api/rooms/${r.roomId}/center`, { lat: 30.274085, lng: 120.15507 }, r.memberId);
  const st2 = await s.call("GET", `/api/rooms/${r.roomId}`);
  expect(st2.json.room.center.lat).not.toBe(30.274085);
});

test("search radius param: whitelist, passed to amap, default room radius", async () => {
  const seen: number[] = [];
  const s = setup({ amap: { searchAround: async (_r: string, _c: any, _q: string, radius: number) => { seen.push(radius); return []; } } });
  const r = await room(s);
  expect((await s.call("GET", `/api/rooms/${r.roomId}/search?q=面`, undefined, r.memberId)).status).toBe(200);
  expect((await s.call("GET", `/api/rooms/${r.roomId}/search?q=面&radius=5000`, undefined, r.memberId)).status).toBe(200);
  for (const bad of ["1500", "abc", "0", "99999", ""]) {
    expect((await s.call("GET", `/api/rooms/${r.roomId}/search?q=面&radius=${bad}`, undefined, r.memberId)).status).toBe(400);
  }
  expect(seen).toEqual([2000, 5000]);
});
test("amap cache key includes radius", async () => {
  const { createAmapClient } = await import("../src/server/amap");
  let n = 0;
  const f = (async () => { n++; return new Response(JSON.stringify({ status: "1", pois: [] })); }) as any;
  const c = createAmapClient({ key: "k", fetchImpl: f });
  const ctr = { lat: 30, lng: 120 };
  await c.searchAround("r", ctr, "面", 2000);
  await c.searchAround("r", ctr, "面", 2000);
  await c.searchAround("r", ctr, "面", 3000);
  expect(n).toBe(2);
});
test("PATCH radius: members only, whitelist, visible in state", async () => {
  const s = setup();
  const r = await room(s);
  expect((await s.call("GET", `/api/rooms/${r.roomId}`)).json.room.radiusM).toBe(2000);
  expect((await s.call("PATCH", `/api/rooms/${r.roomId}/radius`, { radiusM: 3000 })).status).toBe(403);
  expect((await s.call("PATCH", `/api/rooms/${r.roomId}/radius`, { radiusM: 3000 }, "bogus")).status).toBe(403);
  for (const bad of [1500, "3000", null, 0]) {
    expect((await s.call("PATCH", `/api/rooms/${r.roomId}/radius`, { radiusM: bad }, r.memberId)).status).toBe(400);
  }
  expect((await s.call("PATCH", `/api/rooms/${r.roomId}/radius`, {}, r.memberId)).status).toBe(400);
  expect((await s.call("PATCH", `/api/rooms/nope0000/radius`, { radiusM: 3000 }, r.memberId)).status).toBe(404);
  expect((await s.call("PATCH", `/api/rooms/${r.roomId}/radius`, { radiusM: 3000 }, r.memberId)).status).toBe(200);
  expect((await s.call("GET", `/api/rooms/${r.roomId}`)).json.room.radiusM).toBe(3000);
});

test("PATCH name: members only, trimmed 1-30, visible in state and page meta", async () => {
  const s = setup();
  const r = await room(s);
  const url = `/api/rooms/${r.roomId}/name`;
  expect((await s.call("PATCH", url, { name: "新名" })).status).toBe(403);
  for (const bad of ["", "   ", "x".repeat(31), 5, null]) {
    expect((await s.call("PATCH", url, { name: bad }, r.memberId)).status).toBe(400);
  }
  expect((await s.call("PATCH", url, {}, r.memberId)).status).toBe(400);
  expect((await s.call("PATCH", `/api/rooms/nope0000/name`, { name: "新名" }, r.memberId)).status).toBe(404);
  expect((await s.call("PATCH", url, { name: "  周五聚餐  " }, r.memberId)).status).toBe(200);
  expect((await s.call("GET", `/api/rooms/${r.roomId}`)).json.room.name).toBe("周五聚餐");
  expect((await s.call("PATCH", url, { name: "x".repeat(30) }, r.memberId)).status).toBe(200);
});

test("page title follows renamed room", async () => {
  const s = setup();
  const r = await room(s);
  await s.call("PATCH", `/api/rooms/${r.roomId}/name`, { name: "改后的名" }, r.memberId);
  const html = await (await (s as any).app.request(`/r/${r.roomId}`)).text();
  expect(html).toContain("<title>改后的名 · 饭骰</title>");
});

test("三家以上连续重 roll 不会连出同一家", async () => {
  const s = setup({ rand: () => 0 }); // 固定随机源：不避开时每次都会是第一家
  const r = await room(s);
  await addShops(s, r, ["A", "B", "C"]);
  const got: number[] = [];
  for (let i = 0; i < 6; i++) {
    const x = await s.call("POST", ROLL(r.roomId), { expectedRerollCount: i - 1 }, r.memberId);
    expect(x.status).toBe(200);
    got.push(x.json.result.shopId);
  }
  for (let i = 1; i < got.length; i++) expect(got[i]).not.toBe(got[i - 1]);
});

test("店铺照片中转：仅成员可取，只取本饭局高德店的照片", async () => {
  const got: string[] = [];
  const s = setup({ photo: async (u: string) => { got.push(u); return { type: "image/jpeg", bytes: new Uint8Array([1, 2, 3]) }; } });
  const r = await room(s), other = await room(s, "乙");
  const url = "https://store.is.autonavi.com/showpic/x";
  const withPic = (await s.call("POST", `/api/rooms/${r.roomId}/shops`, { ...shopBody("A", "B1"), photoUrl: url }, r.memberId)).json.shop.id;
  const noPic = (await s.call("POST", `/api/rooms/${r.roomId}/shops`, { ...shopBody("B"), photoUrl: url }, r.memberId)).json.shop.id;
  const get = (room: string, id: number, mid?: string) => s.app.request(`/api/rooms/${room}/shops/${id}/photo`, { headers: mid ? { "X-Member-Id": mid } : {} });
  const ok = await get(r.roomId, withPic, r.memberId);
  expect(ok.status).toBe(200);
  expect(ok.headers.get("content-type")).toBe("image/jpeg");
  expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
  expect((await ok.arrayBuffer()).byteLength).toBe(3);
  expect((await get(r.roomId, withPic)).status).toBe(403);
  expect((await get(r.roomId, noPic, r.memberId)).status).toBe(404);
  expect((await get(other.roomId, withPic, other.memberId)).status).toBe(404);
  expect(got).toEqual([url]);
});

const DEV = (c: string) => c.repeat(32);
const names = async (s: ReturnType<typeof setup>, r: { roomId: string; memberId: string }) => (await s.call("GET", `/api/rooms/${r.roomId}`, undefined, r.memberId)).json;

test("同一设备重复加入只算一个人，名字以最后一次为准；不同设备可以同名", async () => {
  const s = setup();
  const { roomId } = (await s.call("POST", "/api/rooms", { name: "局", lat: 30, lng: 120 })).json;
  const join = (nickname: string, deviceId?: unknown) => s.call("POST", `/api/rooms/${roomId}/join`, { nickname, deviceId });
  const got = await Promise.all([join("小王", DEV("a")), join("小王", DEV("a")), join("小王", DEV("a"))]);
  const memberId = got[0]!.json.memberId;
  expect(new Set(got.map((x) => x.json.memberId)).size).toBe(1);
  expect((await join("老王", DEV("a"))).json.memberId).toBe(memberId);
  expect((await join("老王", DEV("b"))).json.memberId).not.toBe(memberId);
  expect((await names(s, { roomId, memberId })).members).toEqual(["老王", "老王"]);
  expect((await join("小李", "不合法")).status).toBe(400);
  expect((await join("旧页面")).status).toBe(200); // 没刷新的旧页面不带设备标识，仍可加入
});

test("同一设备在不同饭局互不影响", async () => {
  const s = setup();
  const a = await room(s), b = await room(s);
  const j = async (id: string) => (await s.call("POST", `/api/rooms/${id}/join`, { nickname: "小王", deviceId: DEV("c") })).json.memberId;
  expect(await j(a.roomId)).not.toBe(await j(b.roomId));
});

test("改自己的名字：只改本人，已有的 roll 和排除记录跟着变", async () => {
  const s = setup();
  const r = await room(s, "甲");
  const other = (await s.call("POST", `/api/rooms/${r.roomId}/join`, { nickname: "乙" })).json.memberId;
  const [a] = await addShops(s, r, ["A", "B"]);
  await s.call("POST", `/api/rooms/${r.roomId}/exclude`, { shopId: a }, r.memberId);
  await s.call("POST", ROLL(r.roomId), { expectedRerollCount: -1 }, r.memberId);
  const path = `/api/rooms/${r.roomId}/me`;
  expect((await s.call("PATCH", path, { nickname: " 甲哥 " }, r.memberId)).status).toBe(200);
  const st = await names(s, r);
  expect(st.members).toEqual(["甲哥", "乙"]);
  expect(st.me).toBe(0);
  expect(st.result.rolledBy).toBe("甲哥");
  expect(st.excludedBy[a!]).toEqual(["甲哥"]);
  expect((await names(s, { roomId: r.roomId, memberId: other })).me).toBe(1);
  expect((await s.call("PATCH", path, { nickname: "  " }, r.memberId)).status).toBe(400);
  expect((await s.call("PATCH", path, { nickname: "x" })).status).toBe(403);
});

test("定位地名：选地址时用所选名称，用手机定位时查地图，查不到留空", async () => {
  const asked: number[][] = [];
  const s = setup({ place: async (la: number, ln: number) => { asked.push([la, ln]); return "示例大厦"; } });
  const picked = (await s.call("POST", "/api/rooms", { name: "局", gcjLat: 30, gcjLng: 120, placeName: " 西湖文化广场 " })).json.roomId;
  expect((await s.call("GET", `/api/rooms/${picked}`)).json.room.center.name).toBe("西湖文化广场");
  expect(asked.length).toBe(0);
  const r = await room(s); // 手机定位
  await Bun.sleep(5);
  expect((await s.call("GET", `/api/rooms/${r.roomId}`)).json.room.center.name).toBe("示例大厦");
  expect(asked.length).toBe(1);
  await s.call("PATCH", `/api/rooms/${r.roomId}/center`, { gcjLat: 31, gcjLng: 121, placeName: "上海中心" }, r.memberId);
  expect((await s.call("GET", `/api/rooms/${r.roomId}`)).json.room.center.name).toBe("上海中心");
});

test("老饭局没有地名：打开时补查；查询失败不影响使用，也不会每次轮询都重查", async () => {
  let n = 0;
  const s = setup({ place: async () => { n++; throw new Error("地图不可用"); } });
  const r = await room(s);
  await Bun.sleep(5);
  for (let i = 0; i < 5; i++) expect((await s.call("GET", `/api/rooms/${r.roomId}`)).json.room.center.name).toBeNull();
  expect(n).toBe(1);
  s.clock.t = new Date(s.clock.t.getTime() + 11 * 60_000);
  await s.call("GET", `/api/rooms/${r.roomId}`);
  expect(n).toBe(2);
});

test("30 天没打开过的成员移出，打开过的留下", async () => {
  const s = setup();
  const r = await room(s, "常来");
  await s.call("POST", `/api/rooms/${r.roomId}/join`, { nickname: "不来了" });
  const t0 = Date.now();
  for (let d = 0; d <= 31; d += 1) {
    s.clock.t = new Date(t0 + d * 86400_000);
    await s.call("GET", `/api/rooms/${r.roomId}`, undefined, r.memberId);
  }
  expect(purgeIdleMembers(s.db, s.clock.t)).toBe(1);
  expect((await s.call("GET", `/api/rooms/${r.roomId}`, undefined, r.memberId)).json.members).toEqual(["常来"]);
});

test("分布图底图：仅成员可取，范围只收固定几档，以饭局定位为中心", async () => {
  const got: any[] = [];
  const s = setup({ staticMap: async (c: any, outer: number) => { got.push([c, outer]); return outer === 500 ? null : { type: "image/png", bytes: new Uint8Array([1, 2]) }; } });
  const r = await room(s);
  const get = (q: string, mid?: string) => s.app.request(`/api/rooms/${r.roomId}/map${q}`, { headers: mid ? { "X-Member-Id": mid } : {} });
  expect((await get("?outer=1000")).status).toBe(403);
  expect((await get("?outer=1234", r.memberId)).status).toBe(400);
  expect(got.length).toBe(0);
  const ok = await get("?outer=1000", r.memberId);
  expect(ok.status).toBe(200);
  expect(ok.headers.get("content-type")).toBe("image/png");
  const center = (await s.call("GET", `/api/rooms/${r.roomId}`, undefined, r.memberId)).json.room.center;
  expect(got[0]).toEqual([{ lat: center.lat, lng: center.lng }, 1000]);
  expect((await get("?outer=500", r.memberId)).status).toBe(502);
  for (let i = 0; i < 18; i++) await get("?outer=1000", r.memberId);
  expect((await get("?outer=1000", r.memberId)).status).toBe(429);
});

test("离定位超过 5 公里的店加不进来，归档后改了定位也加不回", async () => {
  const s = setup(); const r = await room(s); const base = `/api/rooms/${r.roomId}`;
  const far = await s.call("POST", `${base}/shops`, { ...shopBody("外地店", "F1"), lat: 31.23, lng: 121.47 }, r.memberId);
  expect(far.status).toBe(400);
  expect(far.json.error).toContain("5 公里");
  const near = { ...shopBody("附近店", "N1"), lat: 30.2741, lng: 120.1551 };
  const id = (await s.call("POST", `${base}/shops`, near, r.memberId)).json.shop.id;
  await s.call("DELETE", `${base}/shops/${id}`, undefined, r.memberId);
  await s.call("PATCH", `${base}/center`, { gcjLat: 31.23, gcjLng: 121.47 }, r.memberId);
  expect((await s.call("POST", `${base}/shops`, near, r.memberId)).status).toBe(400);
  expect((await s.call("POST", `${base}/shops`, shopBody("手动店"), r.memberId)).status).toBe(200); // 手动添加的没有位置，不受限
});
