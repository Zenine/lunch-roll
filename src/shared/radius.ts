import { haversineMeters, type LatLng } from "./geo";

export const RADII = [1000, 2000, 3000, 5000] as const;

// 店离饭局定位的上限：等于最大搜索半径，留 2% 余量给高德与本地的距离算法差异
export const MAX_SHOP_M = 5000;
export const tooFarToAdd = (shop: { lat: number | null; lng: number | null }, center: LatLng): boolean =>
  shop.lat !== null && shop.lng !== null && haversineMeters(center, { lat: shop.lat, lng: shop.lng }) > MAX_SHOP_M * 1.02;

// 只接受白名单半径（数字或数字字符串），其余返回 null
export function parseRadius(v: unknown): number | null {
  const n = typeof v === "string" && /^\d+$/.test(v) ? Number(v) : v;
  return typeof n === "number" && (RADII as readonly number[]).includes(n) ? n : null;
}
export const radiusKm = (m: number): string => String(m / 1000);
export function nextRadius(m: number): number | null {
  return RADII.find((r) => r > m) ?? null;
}
export const noResultHint = (m: number, kw: string): string =>
  `${radiusKm(m)} 公里内没找到“${kw}”，可以扩大范围，或手动添加（手动添加的店不显示距离）`;
