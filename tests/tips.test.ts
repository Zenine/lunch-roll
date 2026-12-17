import { expect, test } from "bun:test";
import { createTipsClient, TipsError } from "../src/server/tips";

const okBody = {
  status: "1",
  tips: [
    { id: "T1", name: "西湖", district: "浙江省杭州市西湖区", address: "龙井路", location: "120.15,30.24" },
    { id: "T2", name: "无坐标", district: "x", address: [], location: [] },
    { id: "T3", name: "仅区", district: "浙江省杭州市", address: [], location: "120.2,30.3" },
  ],
};
function mk(body: unknown = okBody, now = { t: 0 }, fetchImpl?: typeof fetch) {
  const calls: string[] = [];
  const f = fetchImpl ?? ((async (url: any) => {
    calls.push(String(url));
    return new Response(JSON.stringify(body), { status: 200 });
  }) as unknown as typeof fetch);
  return { client: createTipsClient({ key: "SECRETKEY", fetchImpl: f, now: () => now.t, timeoutMs: 50 }), calls, now };
}

test("maps inputtips and skips tips without location", async () => {
  const { client, calls } = mk();
  const r = await client.search("西湖");
  expect(r).toEqual([
    { name: "西湖", address: "浙江省杭州市西湖区龙井路", gcjLat: 30.24, gcjLng: 120.15 },
    { name: "仅区", address: "浙江省杭州市", gcjLat: 30.3, gcjLng: 120.2 },
  ]);
  const u = new URL(calls[0]!);
  expect(u.pathname).toBe("/v3/assistant/inputtips");
  expect(u.searchParams.get("keywords")).toBe("西湖");
  expect(u.searchParams.get("datatype")).toBe("all");
  expect(u.searchParams.get("city")).toBe("");
});

test("caches for 10 minutes", async () => {
  const { client, calls, now } = mk();
  await client.search("西湖");
  now.t = 9 * 60_000;
  await client.search("西湖");
  expect(calls.length).toBe(1);
  now.t = 10 * 60_000 + 1;
  await client.search("西湖");
  expect(calls.length).toBe(2);
});

test("upstream failure and bad status give error without key", async () => {
  const bad = mk({ status: "0", info: "INVALID_USER_KEY SECRETKEY" });
  const e1 = await bad.client.search("x").catch((e) => e);
  expect(e1).toBeInstanceOf(TipsError);
  expect(String(e1.message)).not.toContain("SECRETKEY");
  const boom = mk(null, { t: 0 }, (async () => { throw new Error("fail SECRETKEY"); }) as unknown as typeof fetch);
  const e2 = await boom.client.search("x").catch((e) => e);
  expect(e2).toBeInstanceOf(TipsError);
  expect(String(e2.message)).not.toContain("SECRETKEY");
});

test("times out", async () => {
  const slow = (async (_u: any, init: any) => new Promise((_, rej) => {
    init.signal.addEventListener("abort", () => rej(new Error("aborted")));
  })) as unknown as typeof fetch;
  const { client } = mk(null, { t: 0 }, slow);
  const e = await client.search("x").catch((e) => e);
  expect(e).toBeInstanceOf(TipsError);
});
