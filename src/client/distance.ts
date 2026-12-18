import { wgs84ToGcj02, haversineMeters, formatDistance, type LatLng } from "../shared/geo";

// 距离标签：有本机定位（WGS84）显示“距你”；否则显示到饭局定位点（GCJ-02）的“距定位点”；无坐标的店不显示。
export function distanceTag(
  shop: { lat: number | null; lng: number | null },
  myLoc: LatLng | null,
  center: LatLng | null,
): string | null {
  if (shop.lat === null || shop.lng === null) return null;
  const p = { lat: shop.lat, lng: shop.lng };
  if (myLoc) return `距你 ${formatDistance(haversineMeters(wgs84ToGcj02(myLoc.lat, myLoc.lng), p))}`;
  if (center) return `距定位点 ${formatDistance(haversineMeters(center, p))}`;
  return null;
}

// 店在定位点半径之外（如定位被更改后）；无坐标的店不判断
export function isFarShop(shop: { lat: number | null; lng: number | null }, center: LatLng | null, radiusM: number): boolean {
  if (shop.lat === null || shop.lng === null || !center) return false;
  return haversineMeters(center, { lat: shop.lat, lng: shop.lng }) > radiusM;
}

// 图片上空间有限，地名过长时截断
export const shortPlace = (name: string, max = 12): string => {
  const a = Array.from(name);
  return a.length > max ? a.slice(0, max - 1).join("") + "…" : name;
};
