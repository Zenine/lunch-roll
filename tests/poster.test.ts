import { expect, test } from "bun:test";
import { posterModel, wrapLines, posterFileName } from "../src/client/poster-model";

const shop = { name: "老面馆", address: "文三路 1 号", rating: 4.5, cost: 40, lat: 30.28, lng: 120.15 };
const center = { lat: 30.28, lng: 120.16 };

test("海报内容：店名、指标、地址、日期与 roll 信息，不含任何链接", () => {
  const m = posterModel({ shop, roomName: "研发部", today: "2026-12-17", rolledBy: "小王", rerollCount: 1, center });
  expect(m.roomName).toBe("研发部");
  expect(m.shopName).toBe("老面馆");
  expect(m.meta).toBe("评分 4.5 · 人均 40 元 · 距中心 960米");
  expect(m.address).toBe("文三路 1 号");
  expect(m.footer).toBe("2026-12-17 · 小王 roll 的 · 今天第 2 次");
  expect(m.avatar.text).toBe("老");
  expect(JSON.stringify(m)).not.toMatch(/http|\/r\//);
});

test("缺评分、人均、坐标时只保留已有项", () => {
  const m = posterModel({ shop: { name: "食堂", address: "", rating: null, cost: null, lat: null, lng: null },
    roomName: "研发部", today: "2026-12-17", rolledBy: "小王", rerollCount: 0, center });
  expect(m.meta).toBe("手动添加");
  expect(m.address).toBe("");
  expect(m.footer).toBe("2026-12-17 · 小王 roll 的 · 今天第 1 次");
});

const measure = (s: string) => Array.from(s).length * 10; // 每字 10 像素

test("wrapLines 按宽度折行", () => {
  expect(wrapLines("一二三四五六七", 30, measure, 5)).toEqual(["一二三", "四五六", "七"]);
  expect(wrapLines("短", 30, measure, 2)).toEqual(["短"]);
  expect(wrapLines("", 30, measure, 2)).toEqual([]);
});

test("wrapLines 超出行数时末行加省略号且不超宽", () => {
  const out = wrapLines("一二三四五六七八九", 30, measure, 2);
  expect(out).toEqual(["一二三", "四五…"]);
  for (const l of out) expect(measure(l)).toBeLessThanOrEqual(30);
});

test("下载文件名只含日期", () => {
  expect(posterFileName("2026-12-17")).toBe("fanshai-2026-12-17.png");
});
