export const RADII = [1000, 2000, 3000, 5000] as const;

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
