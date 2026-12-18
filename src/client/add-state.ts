import { haversineMeters, type LatLng } from "../shared/geo";
import { tooFarToAdd } from "../shared/radius";

// 加店抽屉里每家店的按钮状态
export type ShopRef = { amapId: string | null; name: string };
export type AddState = "add" | "pending" | "added" | "listed";
export type AddSession = {
  pending: Set<string>;        // 正在提交
  added: Map<string, number>;  // 本次加入：店铺键 → 店铺 id（撤销用）
  synced?: Set<number>;        // 已在轮询结果里出现过的本次加入店铺，之后消失说明被移除
};

export const shopKey = (s: ShopRef): string => (s.amapId ? `a:${s.amapId}` : `m:${s.name}`);

export function addState(s: ShopRef, roomShops: (ShopRef & { id: number })[], session: AddSession): AddState {
  const key = shopKey(s);
  if (session.pending.has(key)) return "pending";
  const listed = roomShops.some((x) => shopKey(x) === key);
  const id = session.added.get(key);
  if (id !== undefined && (listed || !session.synced?.has(id))) return "added";
  return listed ? "listed" : "add";
}

export const addSummary = (total: number, added: number): string =>
  added ? `已有 ${total} 家，这次加了 ${added} 家` : `已有 ${total} 家`;

// 可加回的旧店：去掉离当前定位太远的（可能来自别的饭局），近的在前，没有位置的放最后
export function reusableShops<T extends { lat: number | null; lng: number | null }>(shops: T[], center: LatLng): { shops: T[]; tooFar: T[] } {
  const m = (s: T) => (s.lat === null || s.lng === null ? Number.MAX_VALUE : haversineMeters(center, { lat: s.lat, lng: s.lng }));
  const sorted = [...shops].sort((a, b) => m(a) - m(b));
  return { shops: sorted.filter((s) => !tooFarToAdd(s, center)), tooFar: sorted.filter((s) => tooFarToAdd(s, center)) };
}
