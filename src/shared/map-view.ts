import type { LatLng } from "./geo";

// 店铺分布图：以定位点为中心的方形底图，上面画三个距离圈和店铺编号
const RING_SETS = [[100, 300, 500], [300, 500, 1000], [500, 1000, 2000], [1000, 2000, 3000], [1000, 3000, 5000]];
const MARGIN = 1.16; // 图边到外圈留一点空
const MAX_SIZE = 640; // 图宽 704–1280 像素，高清手机上不糊
const EARTH_M = 2 * Math.PI * 6371000; // 与距离计算用同一个地球半径

// 取能装下最远那家店的最小一组圈；都装不下时用最大一组
export function mapRings(distances: number[]): number[] {
  const far = Math.max(0, ...distances);
  return RING_SETS.find((r) => r[2]! >= far) ?? RING_SETS.at(-1)!;
}
export function parseMapOuter(v: string | undefined): number | null {
  return RING_SETS.find((r) => String(r[2]) === v)?.[2] ?? null;
}

export type MapSpec = { zoom: number; size: number; world: number; ring: (m: number) => number };
// 高德静态图在 scale=2 时，缩放级 z 的全球宽度实测为 256·2^(z+2) 像素，图宽为 2·size 像素
export function mapSpec(lat: number, outer: number): MapSpec {
  const cos = Math.cos((lat * Math.PI) / 180);
  for (let zoom = 17; ; zoom--) {
    const worldPx = 256 * 2 ** (zoom + 2);
    const pxPerM = worldPx / (EARTH_M * cos);
    const size = Math.ceil(outer * MARGIN * pxPerM);
    if (size > MAX_SIZE && zoom > 3) continue;
    const s = Math.min(size, 1024);
    return { zoom, size: s, world: worldPx / (2 * s), ring: (m) => (m * pxPerM) / (2 * s) };
  }
}

// 坐标转成图上位置，左上角 (0,0)、右下角 (1,1)
export function project(center: LatLng, p: LatLng, spec: MapSpec): { x: number; y: number } {
  const my = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
  return { x: 0.5 + ((p.lng - center.lng) / 360) * spec.world, y: 0.5 - (my(p.lat) - my(center.lat)) * spec.world };
}

// 编号圆点挨太近时互相推开；avoid 是定位点，不能被盖住
export function separate(points: { x: number; y: number }[], gap: number, avoid: { x: number; y: number }): { x: number; y: number }[] {
  const out = points.map((p) => ({ ...p }));
  const clamp = (v: number) => Math.min(1 - gap / 2, Math.max(gap / 2, v));
  for (let round = 0; round < 300; round++) {
    let moved = false;
    const push = (a: { x: number; y: number }, b: { x: number; y: number }, both: boolean, seed: number) => {
      let dx = a.x - b.x, dy = a.y - b.y, d = Math.hypot(dx, dy);
      if (d >= gap * 0.98) return;
      if (d < 1e-6) { dx = Math.cos(seed * 2.4); dy = Math.sin(seed * 2.4); d = 1; } // 完全重合：按序号选方向
      const real = Math.hypot(a.x - b.x, a.y - b.y), need = (gap - real) / (both ? 2 : 1);
      a.x += (dx / d) * need; a.y += (dy / d) * need;
      if (both) { b.x -= (dx / d) * need; b.y -= (dy / d) * need; }
      moved = true;
    };
    out.forEach((a, i) => { for (let j = i + 1; j < out.length; j++) push(a, out[j]!, true, i + j); push(a, avoid, false, i + 1); });
    if (!moved) break;
    for (const p of out) { p.x = clamp(p.x); p.y = clamp(p.y); }
  }
  return out;
}
