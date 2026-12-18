import { expect, test } from "bun:test";
import { shopKey, addState, addSummary, reusableShops } from "../src/client/add-state";

const poi = { amapId: "B1", name: "老面馆" };
const manual = { amapId: null, name: "老面馆" };
const none = { pending: new Set<string>(), added: new Map<string, number>() };

test("高德店按 id、手动店按名称区分", () => {
  expect(shopKey(poi)).not.toBe(shopKey(manual));
  expect(shopKey(poi)).toBe(shopKey({ amapId: "B1", name: "改过名" }));
});

test("按钮状态：可加入、提交中、本次加入、已在列表", () => {
  const key = shopKey(poi);
  expect(addState(poi, [], none)).toBe("add");
  expect(addState(poi, [], { ...none, pending: new Set([key]) })).toBe("pending");
  expect(addState(poi, [{ id: 7, ...poi }], none)).toBe("listed");
  expect(addState(poi, [{ id: 7, ...poi }], { ...none, added: new Map([[key, 7]]) })).toBe("added");
});

test("本次加入的店在轮询同步前仍显示已加入；被同事移除后可再加", () => {
  const added = new Map([[shopKey(poi), 7]]);
  expect(addState(poi, [], { ...none, added })).toBe("added");
  expect(addState(poi, [], { ...none, added, synced: new Set([7]) })).toBe("add");
});

test("底部汇总", () => {
  expect(addSummary(6, 0)).toBe("已有 6 家");
  expect(addSummary(6, 3)).toBe("已有 6 家，这次加了 3 家");
});

test("可加回的店：只留定位 5 公里内的，近的在前，没有位置的放最后", () => {
  const c = { lat: 30, lng: 120 }, at = (name: string, km: number | null) => ({ amapId: name, name, lat: km === null ? null : 30 + km / 111.195, lng: km === null ? null : 120 });
  const r = reusableShops([at("远", 5.4), at("手动", null), at("三", 3), at("外地", 160), at("一", 1), at("边上", 5.02)], c);
  expect(r.shops.map((s) => s.name)).toEqual(["一", "三", "边上", "手动"]);
  expect(r.tooFar.map((s) => s.name)).toEqual(["远", "外地"]);
});
