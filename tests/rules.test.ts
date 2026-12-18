import { expect, test } from "bun:test";
import { beijingDate, candidateShopIds, recencyWeight, pickWeighted, daysBetween, rerollCandidates } from "../src/shared/rules";

test("beijingDate crosses at UTC 16:00", () => {
  expect(beijingDate(new Date("2026-12-17T16:30:00Z"))).toBe("2026-12-18");
  expect(beijingDate(new Date("2026-12-17T15:59:00Z"))).toBe("2026-12-17");
});
test("candidates", () => {
  expect(candidateShopIds([1, 2, 3], [2])).toEqual([1, 3]);
  expect(candidateShopIds([1, 2], [1, 2])).toEqual([]);
});
test("daysBetween", () => {
  expect(daysBetween("2026-12-16", "2026-12-17")).toBe(1);
  expect(daysBetween("2026-11-30", "2026-12-02")).toBe(2);
});
test("recencyWeight", () => {
  const today = "2026-12-17";
  const h = (d: string) => [{ date: d, shopId: 1 }];
  expect(recencyWeight(1, h("2026-12-16"), today)).toBe(0.2);
  expect(recencyWeight(1, h("2026-12-15"), today)).toBe(0.5);
  expect(recencyWeight(1, h("2026-12-14"), today)).toBe(0.8);
  expect(recencyWeight(1, h("2026-12-13"), today)).toBe(1);
  expect(recencyWeight(2, h("2026-12-16"), today)).toBe(1);
  expect(recencyWeight(1, [], today)).toBe(1);
});
test("pickWeighted", () => {
  expect(pickWeighted([1, 2], [1, 0], () => 0.99)).toBe(1);
  expect(pickWeighted([1, 2], [0, 1], () => 0)).toBe(2);
  expect(pickWeighted([1, 2], [1, 1], () => 0.5)).toBe(2);
});

test("重 roll 避开刚才那家，只剩两家时不避开", () => {
  expect(rerollCandidates([1, 2, 3], 2)).toEqual([1, 3]);
  expect(rerollCandidates([1, 2], 2)).toEqual([1, 2]);
  expect(rerollCandidates([1], 1)).toEqual([1]);
  expect(rerollCandidates([1, 2, 3], null)).toEqual([1, 2, 3]); // 当天首次
  expect(rerollCandidates([1, 2, 3], 9)).toEqual([1, 2, 3]); // 刚才那家已被排除或移除
});
