import { avatarFor } from "./avatar";
import { distanceTag } from "./distance";
import type { LatLng } from "../shared/geo";

// 结果图片的文字内容：只放结果，不放链接或二维码（图片会被转发，不带入口）
export type PosterInput = {
  shop: { name: string; address: string; rating: number | null; cost: number | null; lat: number | null; lng: number | null };
  roomName: string; today: string; rolledBy: string; rerollCount: number; center: LatLng | null;
};
export type PosterModel = {
  roomName: string; shopName: string; meta: string; address: string; footer: string;
  avatar: { text: string; color: string };
};

export function posterModel(p: PosterInput): PosterModel {
  const bits: string[] = [];
  if (p.shop.rating !== null) bits.push(`评分 ${p.shop.rating}`);
  if (p.shop.cost !== null) bits.push(`人均 ${p.shop.cost} 元`);
  if (p.shop.lat === null || p.shop.lng === null) bits.push("手动添加");
  else {
    // 图片给整个群看，距离统一按饭局中心点算，不用个人定位
    const d = distanceTag(p.shop, null, p.center);
    if (d) bits.push(d);
  }
  return {
    roomName: p.roomName,
    shopName: p.shop.name,
    meta: bits.join(" · "),
    address: p.shop.address,
    footer: `${p.today} · ${p.rolledBy} roll 的 · 今天第 ${p.rerollCount + 1} 次`,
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

export const posterFileName = (today: string): string => `fanshai-${today}.png`;
