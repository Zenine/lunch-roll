import { expect, test } from "bun:test";
import { posterModel, wrapLines, posterFileName, coverCrop, dayLabel, splitBranch, balancedLines } from "../src/client/poster-model";

const shop = { name: "老面馆", address: "文三路 1 号", rating: 4.5, cost: 40, lat: 30.28, lng: 120.15 };
const center = { lat: 30.28, lng: 120.16, name: "西湖文化广场" };

test("海报内容：店名、指标、地址、日期与 roll 信息，不含任何链接", () => {
  const m = posterModel({ shop, roomName: "研发部", today: "2026-12-17", rolledBy: "小王", rerollCount: 1, center });
  expect(m.roomName).toBe("研发部");
  expect(m.shopName).toBe("老面馆");
  expect(m.stats).toEqual([{ label: "评分", value: "4.5" }, { label: "人均", value: "40 元" }]);
  expect(m.distance).toEqual({ from: "西湖文化广场", value: "960 米" });
  expect(m.address).toBe("文三路 1 号");
  expect(m.footer).toBe("小王 roll 的 · 第 2 次");
  expect(m.day).toBe("12 月 17 日 周四");
  expect(m.avatar.text).toBe("老");
  expect(JSON.stringify(m)).not.toMatch(/http|\/r\//);
});

test("缺评分、人均、坐标时只保留已有项", () => {
  const m = posterModel({ shop: { name: "食堂", address: "", rating: null, cost: null, lat: null, lng: null },
    roomName: "研发部", today: "2026-12-17", rolledBy: "小王", rerollCount: 0, center });
  expect(m.stats).toEqual([]);
  expect(m.distance).toBeNull();
  expect(m.address).toBe("");
  expect(m.footer).toBe("小王 roll 的 · 第 1 次");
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
  expect(posterFileName("2026-12-17")).toBe("fantou-2026-12-17.jpg");
});

test("照片居中裁满画框，不变形", () => {
  expect(coverCrop(1000, 500, 100, 100)).toEqual({ sx: 250, sy: 0, sw: 500, sh: 500 });
  expect(coverCrop(500, 1000, 100, 50)).toEqual({ sx: 0, sy: 375, sw: 500, sh: 250 });
});

test("日期带星期", () => {
  expect(dayLabel("2026-12-20")).toBe("12 月 20 日 周日");
  expect(dayLabel("2027-01-01")).toBe("1 月 1 日 周五");
});

test("店名拆出分店，主名更醒目", () => {
  expect(splitBranch("久旦·鲜串烧鸟(湖墅南路店)")).toEqual({ main: "久旦·鲜串烧鸟", branch: "湖墅南路店" });
  expect(splitBranch("星巴克（文化广场店）")).toEqual({ main: "星巴克", branch: "文化广场店" });
  expect(splitBranch("老面馆")).toEqual({ main: "老面馆", branch: "" });
  expect(splitBranch("(无名)")).toEqual({ main: "(无名)", branch: "" });
});

test("折行时两行尽量等长，不留孤字", () => {
  expect(balancedLines("一二三四五六七", 60, measure, 2)).toEqual(["一二三四", "五六七"]);
  expect(balancedLines("一二三", 60, measure, 2)).toEqual(["一二三"]);
  expect(balancedLines("一二三四五六七八九十甲乙丙", 60, measure, 2)).toEqual(["一二三四五六", "七八九十甲…"]);
});
