import { expect, test } from "bun:test";
import { wgs84ToGcj02, haversineMeters, formatDistance } from "../src/shared/geo";

test("hangzhou offset 400-700m", () => {
  const p = { lat: 30.274085, lng: 120.15507 };
  const g = wgs84ToGcj02(p.lat, p.lng);
  const d = haversineMeters(p, g);
  expect(d).toBeGreaterThan(400);
  expect(d).toBeLessThan(700);
});
test("outside China unchanged", () => {
  expect(wgs84ToGcj02(40.7128, -74.006)).toEqual({ lat: 40.7128, lng: -74.006 });
});
test("haversine", () => {
  const a = { lat: 30, lng: 120 };
  expect(haversineMeters(a, a)).toBe(0);
  expect(Math.abs(haversineMeters(a, { lat: 30.01, lng: 120 }) - 1112)).toBeLessThan(5);
});
test("formatDistance", () => {
  expect(formatDistance(850)).toBe("850米");
  expect(formatDistance(1234)).toBe("1.2公里");
});
