import { avatarFor } from "./avatar";
import { distanceTag, shortPlace } from "./distance";
import type { LatLng } from "../shared/geo";

// 结果图片的文字内容：只放结果，不放链接或二维码（图片会被转发，不带入口）
export type PosterInput = {
  shop: { name: string; address: string; rating: number | null; cost: number | null; lat: number | null; lng: number | null };
  roomName: string; today: string; rolledBy: string; rerollCount: number; center: (LatLng & { name?: string | null }) | null;
};
export type PosterModel = {
  roomName: string; shopName: string; chips: string[]; address: string; footer: string;
  avatar: { text: string; color: string };
};

export function posterModel(p: PosterInput): PosterModel {
  const bits: string[] = [];
  if (p.shop.rating !== null) bits.push(`评分 ${p.shop.rating}`);
  if (p.shop.cost !== null) bits.push(`人均 ${p.shop.cost} 元`);
  // 图片给整个群看，距离统一从饭局定位点算，不用个人定位，并写明是哪里；没有坐标的店不写距离
  const d = distanceTag(p.shop, null, p.center);
  if (d) bits.push(p.center?.name ? d.replace("定位点", shortPlace(p.center.name)) : d);
  return {
    roomName: p.roomName,
    shopName: p.shop.name,
    chips: bits,
    address: p.shop.address,
    footer: `${dayLabel(p.today)} · ${p.rolledBy} roll 的 · 第 ${p.rerollCount + 1} 次`,
    avatar: avatarFor(p.shop.name),
  };
}

// 按像素宽度逐字折行；超出 maxLines 时末行截断加省略号
export function wrapLines(text: string, maxWidth: number, measure: (s: string) => number, maxLines: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const ch of Array.from(text)) {
    if (cur && measure(cur + ch) > maxWidth) { lines.push(cur); cur = ch; }
    else cur += ch;
  }
  if (cur) lines.push(cur);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  let last = kept[maxLines - 1]!;
  while (last && measure(last + "…") > maxWidth) last = Array.from(last).slice(0, -1).join("");
  kept[maxLines - 1] = last + "…";
  return kept;
}

export const posterFileName = (today: string): string => `fantou-${today}.jpg`;

export function dayLabel(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${d.getUTCMonth() + 1} 月 ${d.getUTCDate()} 日 周${"日一二三四五六"[d.getUTCDay()]}`;
}

// 照片居中裁剪，铺满 w×h 的画框
export function coverCrop(iw: number, ih: number, w: number, h: number): { sx: number; sy: number; sw: number; sh: number } {
  const k = Math.min(iw / w, ih / h);
  const sw = w * k, sh = h * k;
  return { sx: (iw - sw) / 2, sy: (ih - sh) / 2, sw, sh };
}
