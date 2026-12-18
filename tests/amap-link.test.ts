import { expect, test } from "bun:test";
import { shopMapUrl, spreadMap } from "../src/client/amap-link";

const shop = (id: number, lng: number, o: object = {}) => ({ id, amapId: `B${id}`, name: `店${id}`, lat: 30, lng, ...o });
const center = { lat: 30, lng: 120, name: "西湖文化广场" };
const markers = (url: string) => new URL(url).searchParams.get("markers")!.split("|");

test("单店：用坐标和店名打开，没有位置不给链接", () => {
  const a = new URL(shopMapUrl(shop(1, 120.1), false)!);
  expect(a.origin + a.pathname).toBe("https://uri.amap.com/marker");
  expect(a.searchParams.get("position")).toBe("120.1,30"); // 经度在前
  expect(a.searchParams.get("name")).toBe("店1");
  expect(a.searchParams.has("poiid")).toBe(false); // 用店铺编号打开会弹滑块验证
  expect(a.searchParams.get("callnative")).toBe("0");
  expect(new URL(shopMapUrl(shop(1, 120.1), true)!).searchParams.get("callnative")).toBe("1");
  expect(shopMapUrl(shop(1, 0, { lat: null, lng: null }), false)).toBeNull();
});

test("分布图：定位点在最前，店名里的分隔符去掉", () => {
  const r = spreadMap([shop(1, 120.1, { name: "A,B|C(分店)" }), shop(2, 0, { lat: null, lng: null })], center, false)!;
  expect(markers(r.url)).toEqual(["120,30,定位：西湖文化广场", "120.1,30,A B C(分店)"]);
  expect(r).toMatchObject({ shown: 1, total: 1 });
});

test("分布图最多 10 个点：取离定位最近的 9 家", () => {
  const r = spreadMap(Array.from({ length: 14 }, (_, i) => shop(i + 1, 120 + (14 - i) * 0.01)), center, false)!;
  const m = markers(r.url);
  expect(m.length).toBe(10);
  expect(m[1]).toContain("店14");
  expect(m.some((x) => x.endsWith("店1"))).toBe(false);
  expect(r).toMatchObject({ shown: 9, total: 14 });
  expect(spreadMap([shop(1, 0, { lat: null, lng: null })], center, false)).toBeNull();
});
