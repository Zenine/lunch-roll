import { expect, test } from "bun:test";
import { fetchPhoto } from "../src/server/photo";

const img = (n = 10, type = "image/jpeg") => new Response(new Uint8Array(n), { headers: { "content-type": type } });
const run = (res: () => Response | Promise<Response>, url = "http://store.is.autonavi.com/a", calls: any[] = []) =>
  fetchPhoto(url, { fetchImpl: (async (u: any, o: any) => { calls.push([String(u), o]); return res(); }) as any, maxBytes: 100 });

test("取高德图片：升级 https、不跟随跳转", async () => {
  const calls: any[] = [];
  const r = await run(() => img(), undefined, calls);
  expect(r?.type).toBe("image/jpeg");
  expect(r?.bytes.length).toBe(10);
  expect(calls[0][0]).toBe("https://store.is.autonavi.com/a");
  expect(calls[0][1].redirect).toBe("error");
});

test("非图片、SVG、过大、失败一律返回空", async () => {
  expect(await run(() => img(10, "text/html"))).toBeNull();
  expect(await run(() => img(10, "image/svg+xml"))).toBeNull();
  expect(await run(() => img(101))).toBeNull();
  expect(await run(() => new Response("", { status: 404 }))).toBeNull();
  expect(await run(() => { throw new Error("网络断开"); })).toBeNull();
});
