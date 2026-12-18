import { expect, test } from "bun:test";
import { createAmapClient, AmapError } from "../src/server/amap";

const center = { lat: 30.27, lng: 120.15 };
const okBody = {
  status: "1",
  pois: [
    { id: "B1", name: "面馆", address: "某路1号", location: "120.151,30.271",
      photos: [{ url: "http://img/1.jpg" }], business: { rating: "4.6", cost: "28.00" } },
    { id: "B2", name: "无字段", location: "120.152,30.272" },
  ],
};
function mk(body: unknown = okBody, now = { t: 0 }) {
  const calls: string[] = [];
  const fetchImpl = (async (url: any) => {
    calls.push(String(url));
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch;
  const client = createAmapClient({ key: "SECRETKEY", fetchImpl, now: () => now.t });
  return { client, calls, now };
}

test("maps fields", async () => {
  const { client, calls } = mk();
  const pois = await client.searchAround("r1", center, "面", 2000);
  expect(pois[0]).toEqual({ amapId: "B1", name: "面馆", address: "某路1号", lat: 30.271, lng: 120.151,
    photoUrl: "http://img/1.jpg", rating: 4.6, cost: 28 });
  expect(pois[1]!.photoUrl).toBeNull();
  expect(pois[1]!.rating).toBeNull();
  expect(pois[1]!.cost).toBeNull();
  expect(pois[1]!.address).toBe("");
  const u = new URL(calls[0]!);
  expect(u.pathname).toBe("/v5/place/around");
  expect(u.searchParams.get("location")).toBe("120.15,30.27");
  expect(u.searchParams.get("show_fields")).toBe("photos,business");
  expect(u.searchParams.get("types")).toBe("050000");
});
test("empty array fields from amap", async () => {
  const { client } = mk({ status: "1", pois: [{ id: "B3", name: "x", location: "1,2", photos: [], business: { rating: [], cost: [] } }] });
  const [p] = await client.searchAround("r1", center, "x", 1000);
  expect(p!.photoUrl).toBeNull();
  expect(p!.rating).toBeNull();
  expect(p!.cost).toBeNull();
});
test("cache 10 minutes", async () => {
  const { client, calls, now } = mk();
  await client.searchAround("r1", center, "面", 2000);
  now.t = 9 * 60_000;
  await client.searchAround("r1", center, "面", 2000);
  expect(calls.length).toBe(1);
  now.t = 10 * 60_000 + 1;
  await client.searchAround("r1", center, "面", 2000);
  expect(calls.length).toBe(2);
});
test("rate limit 20 per minute per room", async () => {
  const { client, now } = mk();
  for (let i = 0; i < 20; i++) await client.searchAround("r1", center, "q" + i, 2000);
  await expect(client.searchAround("r1", center, "q20", 2000)).rejects.toMatchObject({ status: "rate_limited" });
  await client.searchAround("r2", center, "q0", 2000);
  now.t = 61_000;
  await client.searchAround("r1", center, "q20", 2000);
});
test("upstream error without key", async () => {
  const { client } = mk({ status: "0", info: "INVALID_USER_KEY SECRETKEY" });
  try {
    await client.searchAround("r1", center, "面", 2000);
    throw new Error("should fail");
  } catch (e) {
    expect(e).toBeInstanceOf(AmapError);
    expect((e as AmapError).status).toBe("upstream");
    expect((e as Error).message).not.toContain("SECRETKEY");
  }
});
test("fetch throwing is upstream error without key", async () => {
  const client = createAmapClient({ key: "SECRETKEY", fetchImpl: (async (u: any) => { throw new Error("fail " + u); }) as any });
  await expect(client.searchAround("r", center, "面", 1000)).rejects.toMatchObject({ status: "upstream" });
  await client.searchAround("r", center, "面", 1000).catch((e) => expect(String(e.message)).not.toContain("SECRETKEY"));
});
test("daily cap", async () => {
  const calls: number[] = [];
  const client = createAmapClient({ key: "k", dailyLimit: 2, now: () => 0,
    fetchImpl: (async () => { calls.push(1); return new Response(JSON.stringify({ status: "1", pois: [] })); }) as any });
  await client.searchAround("a", center, "1", 1000);
  await client.searchAround("b", center, "2", 1000);
  await expect(client.searchAround("c", center, "3", 1000)).rejects.toMatchObject({ status: "rate_limited" });
});

test("daily cap resets at Beijing midnight", async () => {
  const now = { t: Date.parse("2026-12-17T15:00:00Z") }; // 北京 23:00
  const client = createAmapClient({ key: "k", dailyLimit: 1, now: () => now.t,
    fetchImpl: (async () => new Response(JSON.stringify({ status: "1", pois: [] }))) as any });
  await client.searchAround("a", center, "1", 1000);
  now.t = Date.parse("2026-12-17T15:59:00Z"); // 仍是北京 12-17（UTC 日期相同，不会区分）
  await expect(client.searchAround("a", center, "2", 1000)).rejects.toMatchObject({ status: "rate_limited" });
  now.t = Date.parse("2026-12-17T16:00:01Z"); // 北京 12-18 00:00，UTC 仍是 12-17
  await client.searchAround("a", center, "3", 1000);
});

test("upstream timeout becomes upstream error", async () => {
  const client = createAmapClient({ key: "k", timeoutMs: 20,
    fetchImpl: ((_u: any, init: any) => new Promise((_res, rej) => {
      init.signal.addEventListener("abort", () => rej(new Error("aborted")));
    })) as any });
  await expect(client.searchAround("a", center, "x", 1000)).rejects.toMatchObject({ status: "upstream" });
});

test("cache capped at 1000 entries and sweep drops expired", async () => {
  const now = { t: 0 };
  const client = createAmapClient({ key: "k", now: () => now.t, dailyLimit: 1e9,
    fetchImpl: (async () => new Response(JSON.stringify({ status: "1", pois: [] }))) as any });
  for (let i = 0; i < 1100; i++) {
    now.t = i * 1000; // 每秒一次；分散到多个饭局避开每饭局限流
    await client.searchAround("r" + i, center, "q", 1000);
  }
  expect(client.stats().cache).toBeLessThanOrEqual(1000);
  now.t = 10 * 60_000 + 2_000_000;
  client.sweep();
  expect(client.stats()).toEqual({ cache: 0, hits: 0 });
});

test("坐标查地名：先取所在地块，再取路名门牌，去掉括号说明；失败返回空", async () => {
  const mk = (regeocode: any, status = "1") => createAmapClient({ key: "k", fetchImpl: (async () => Response.json({ status, regeocode })) as any });
  expect(await mk({ aois: [{ name: "示例大厦(建设中)" }] }).placeName(30, 120)).toBe("示例大厦");
  expect(await mk({ aois: [], addressComponent: { streetNumber: { street: "长寿路", number: "344号" } }, pois: [{ name: "x" }] }).placeName(30, 120)).toBe("长寿路344号");
  expect(await mk({ aois: [], addressComponent: { streetNumber: { street: [], number: [] } }, pois: [{ name: "贝遨大厦" }] }).placeName(30, 120)).toBe("贝遨大厦");
  expect(await mk({}, "0").placeName(30, 120)).toBeNull();
  expect(await createAmapClient({ key: "k", fetchImpl: (async () => { throw new Error("x"); }) as any }).placeName(30, 120)).toBeNull();
});

test("静态底图：一小时内同一位置只取一次，高德报错时返回空且不缓存", async () => {
  const calls: URL[] = []; let bad = true; const now = { t: 0 };
  const client = createAmapClient({ key: "SECRETKEY", now: () => now.t, fetchImpl: (async (u: any) => {
    calls.push(new URL(String(u)));
    return bad ? new Response("{}", { headers: { "content-type": "application/json" } }) : new Response(new Uint8Array(9), { headers: { "content-type": "image/png;charset=UTF-8" } });
  }) as any });
  expect(await client.staticMap(center, 1000)).toBeNull();
  bad = false;
  expect((await client.staticMap(center, 1000))?.type).toBe("image/png");
  await client.staticMap(center, 1000);
  expect(calls.length).toBe(2);
  expect(calls[1]!.pathname).toBe("/v3/staticmap");
  expect(calls[1]!.searchParams.get("location")).toBe("120.150000,30.270000");
  expect(calls[1]!.searchParams.get("scale")).toBe("2");
  now.t = 61 * 60_000;
  await client.staticMap(center, 1000);
  expect(calls.length).toBe(3);
});
