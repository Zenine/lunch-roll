import { haversineMeters } from "../shared/geo";

// 高德网页跳转链接（URI API，不需要 Key）：坐标为 GCJ-02，经度在前
type Place = { name: string; lat: number | null; lng: number | null };
const BASE = "https://uri.amap.com/marker";
const MAX = 10; // 高德限制一次最多标 10 个点
const build = (p: Record<string, string>, openApp: boolean) => `${BASE}?${new URLSearchParams({ ...p, src: "fantou", callnative: openApp ? "1" : "0" })}`;

// 用坐标而不用店铺编号（poiid）：实测后者会弹滑块验证，电脑上还要登录
export function shopMapUrl(s: Place, openApp: boolean): string | null {
  if (s.lat === null || s.lng === null) return null;
  return build({ position: `${s.lng},${s.lat}`, name: s.name, coordinate: "gaode" }, openApp);
}

// 店铺分布图：定位点加离它最近的店，按编号标在同一张地图上
export function spreadMap(
  shops: Place[], center: { lat: number; lng: number; name: string | null }, openApp: boolean,
): { url: string; shown: number; total: number } | null {
  const clean = (n: string) => n.replace(/[,|]/g, " "); // 这两个字符是高德的分隔符
  const all = shops.filter((s): s is Place & { lat: number; lng: number } => s.lat !== null && s.lng !== null)
    .sort((a, b) => haversineMeters(center, a) - haversineMeters(center, b));
  if (!all.length) return null;
  const pick = all.slice(0, MAX - 1);
  const markers = [`${center.lng},${center.lat},定位${center.name ? `：${clean(center.name)}` : ""}`, ...pick.map((s) => `${s.lng},${s.lat},${clean(s.name)}`)];
  return { url: build({ markers: markers.join("|") }, openApp), shown: pick.length, total: all.length };
}
