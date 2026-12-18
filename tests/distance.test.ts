import { expect, test } from "bun:test";
import { distanceTag } from "../src/client/distance";

const center = { lat: 30.27, lng: 120.15 };
const shop = { lat: 30.271, lng: 120.151 };

test("with own location shows 距你", () => {
  const t = distanceTag(shop, { lat: 30.2689, lng: 120.1450 }, center);
  expect(t).toMatch(/^距你 /);
});
test("no location falls back to 距定位点", () => {
  expect(distanceTag(shop, null, center)).toMatch(/^距定位点 \d/);
});
test("manual shop without coords shows nothing", () => {
  expect(distanceTag({ lat: null, lng: null }, null, center)).toBeNull();
  expect(distanceTag({ lat: null, lng: null }, { lat: 30, lng: 120 }, center)).toBeNull();
});
