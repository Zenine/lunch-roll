import { expect, test } from "bun:test";
import { mapRings, mapSpec, project, separate, parseMapOuter } from "../src/shared/map-view";

const c = { lat: 30.2741, lng: 120.1551 };

test("按最远的店选三个圈，超过 5 公里封顶", () => {
  expect(mapRings([])).toEqual([100, 300, 500]);
  expect(mapRings([120, 480])).toEqual([100, 300, 500]);
  expect(mapRings([120, 501])).toEqual([300, 500, 1000]);
  expect(mapRings([1800])).toEqual([500, 1000, 2000]);
  expect(mapRings([2600])).toEqual([1000, 2000, 3000]);
  expect(mapRings([9000, 300])).toEqual([1000, 3000, 5000]);
});

test("外圈只接受固定几档", () => {
  expect(parseMapOuter("2000")).toBe(2000);
  for (const v of ["1234", "", undefined, "2000a", "-500"]) expect(parseMapOuter(v)).toBeNull();
});

test("底图尺寸在高德允许范围内，且外圈完整落在图内", () => {
  for (const outer of [500, 1000, 2000, 3000, 5000]) {
    const s = mapSpec(c.lat, outer);
    expect(s.size).toBeGreaterThan(340); expect(s.size).toBeLessThanOrEqual(640);
    expect(Number.isInteger(s.size)).toBe(true);
    expect(s.ring(outer)).toBeGreaterThan(0.4); expect(s.ring(outer)).toBeLessThan(0.45); // 半径占图宽的比例
  }
});

test("投影：定位点在正中，北上东右，距离与圈一致", () => {
  const s = mapSpec(c.lat, 1000);
  expect(project(c, c, s)).toEqual({ x: 0.5, y: 0.5 });
  const north = project(c, { lat: c.lat + 1000 / 111195, lng: c.lng }, s), east = project(c, { lat: c.lat, lng: c.lng + 0.005 }, s);
  expect(0.5 - north.y).toBeCloseTo(s.ring(1000), 2);
  expect(north.x).toBeCloseTo(0.5, 6);
  expect(east.x).toBeGreaterThan(0.5);
});

test("挨太近的编号互相推开，位置相同也能分开，且不出图", () => {
  const pts = [{ x: 0.6, y: 0.5 }, { x: 0.6, y: 0.5 }, { x: 0.61, y: 0.5 }, { x: 0.5, y: 0.5 }];
  const out = separate(pts, 0.08, { x: 0.5, y: 0.5 });
  out.forEach((a, i) => {
    expect(a.x).toBeGreaterThanOrEqual(0.04); expect(a.x).toBeLessThanOrEqual(0.96);
    expect(Math.hypot(a.x - 0.5, a.y - 0.5)).toBeGreaterThan(0.075); // 不盖住定位点
    out.slice(i + 1).forEach((b) => expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(0.075));
  });
  expect(separate([{ x: 0.2, y: 0.2 }], 0.08, { x: 0.5, y: 0.5 })).toEqual([{ x: 0.2, y: 0.2 }]);
});
