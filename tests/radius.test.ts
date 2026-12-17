import { expect, test } from "bun:test";
import { RADII, parseRadius, radiusKm, nextRadius, noResultHint } from "../src/shared/radius";
import { isFarShop } from "../src/client/distance";
import { createMemory } from "../src/client/memory";

test("parseRadius only allows listed values", () => {
  expect(RADII).toEqual([1000, 2000, 3000, 5000]);
  expect(parseRadius("3000")).toBe(3000);
  for (const bad of ["", "abc", "1500", "0", "-1000", "10000", "2000.5"]) expect(parseRadius(bad)).toBeNull();
  expect(parseRadius(5000)).toBe(5000);
  expect(parseRadius(1234)).toBeNull();
  expect(parseRadius(undefined)).toBeNull();
});
test("radiusKm label", () => {
  expect(radiusKm(2000)).toBe("2");
  expect(radiusKm(5000)).toBe("5");
});
test("nextRadius steps up, null at max", () => {
  expect(nextRadius(1000)).toBe(2000);
  expect(nextRadius(2000)).toBe(3000);
  expect(nextRadius(3000)).toBe(5000);
  expect(nextRadius(5000)).toBeNull();
  expect(nextRadius(1500)).toBe(2000);
});
test("noResultHint text", () => {
  expect(noResultHint(2000, "面")).toBe("2 公里内没找到“面”，可以扩大范围，或手动添加（手动添加的店不显示距离）");
});
test("isFarShop compares distance from center with radius", () => {
  const c = { lat: 30.27, lng: 120.15 };
  expect(isFarShop({ lat: 30.271, lng: 120.151 }, c, 2000)).toBe(false);
  expect(isFarShop({ lat: 30.30, lng: 120.15 }, c, 2000)).toBe(true);
  expect(isFarShop({ lat: 30.30, lng: 120.15 }, c, 5000)).toBe(false);
  expect(isFarShop({ lat: null, lng: null }, c, 2000)).toBe(false);
  expect(isFarShop({ lat: 30.32, lng: 120.15 }, null, 2000)).toBe(false);
});
test("memory removeRoom keeps member id", () => {
  const m = new Map<string, string>();
  const mem = createMemory({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) });
  mem.rememberRoom({ id: "a", name: "A" });
  mem.rememberRoom({ id: "b", name: "B" });
  mem.removeRoom("a");
  expect(mem.rooms()).toEqual([{ id: "b", name: "B" }]);
});
