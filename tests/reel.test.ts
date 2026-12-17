import { expect, test } from "bun:test";
import { buildReel, stopOffset, reelProgress, seenKey, shouldPlayResult } from "../src/client/reel";

const seq = (n: number) => { let i = 0; return () => ((i++ * 7919) % 1000) / 1000 + n * 0; };

test("buildReel ends on the winner and pads short lists", () => {
  const r = buildReel([1, 2], 2, { minLength: 24, rand: seq(0) });
  expect(r.items.length).toBeGreaterThanOrEqual(24);
  expect(r.items[r.stopIndex]).toBe(2);
  expect(r.items.length - 1 - r.stopIndex).toBeGreaterThanOrEqual(2);
  expect(new Set(r.items)).toEqual(new Set([1, 2]));
});
test("buildReel keeps at least 2 items after the stop position", () => {
  for (const ids of [[1], [1, 2], [1, 2, 3, 4]]) {
    const r = buildReel(ids, ids[0]!, { minLength: 10 });
    expect(r.items[r.stopIndex]).toBe(ids[0]!);
    expect(r.items.length - 1 - r.stopIndex).toBeGreaterThanOrEqual(2);
  }
});
test("buildReel single candidate", () => {
  const r = buildReel([5], 5, { minLength: 10 });
  expect(r.items.every((x) => x === 5)).toBe(true);
  expect(r.items[r.stopIndex]).toBe(5);
});
test("buildReel winner not in candidates is still appended", () => {
  const r = buildReel([1, 2, 3], 9, { minLength: 12 });
  expect(r.items[r.stopIndex]).toBe(9);
});
test("buildReel avoids immediate repeats", () => {
  const r = buildReel([1, 2, 3, 4], 3, { minLength: 40, rand: seq(1) });
  for (let i = 1; i < r.items.length; i++) expect(r.items[i]).not.toBe(r.items[i - 1]);
});
const lcg = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const noWindowDup = (items: number[], k: number) => {
  for (let i = 0; i + k <= items.length; i++) expect(new Set(items.slice(i, i + k)).size).toBe(k);
};
test("buildReel: no duplicate within any k-window when n >= k", () => {
  for (const n of [3, 4, 7, 20]) {
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    for (let seed = 1; seed <= 40; seed++) {
      for (const k of [3, 2]) {
        const winner = ids[seed % n]!;
        const r = buildReel(ids, winner, { minLength: 40, rand: lcg(seed), visible: k });
        noWindowDup(r.items, k);
        expect(r.items[r.stopIndex]).toBe(winner);
        expect(r.items.length - 1 - r.stopIndex).toBeGreaterThanOrEqual(2);
        expect(r.items.length).toBeGreaterThanOrEqual(40);
      }
    }
    noWindowDup(buildReel(ids, ids[0]!, { minLength: 40 }).items, 3);
  }
});
test("buildReel: sequences differ across seeds", () => {
  const ids = [1, 2, 3, 4, 5, 6, 7];
  const a = buildReel(ids, 3, { rand: lcg(1) }).items.join();
  const b = buildReel(ids, 3, { rand: lcg(2) }).items.join();
  expect(a).not.toBe(b);
});
test("buildReel: n=2 alternates, n=1 does not throw", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const r = buildReel([1, 2], 1 + (seed % 2), { rand: lcg(seed) });
    for (let i = 1; i < r.items.length; i++) expect(r.items[i]).not.toBe(r.items[i - 1]);
    expect(r.items[r.stopIndex]).toBe(1 + (seed % 2));
    expect(r.items.length - 1 - r.stopIndex).toBeGreaterThanOrEqual(2);
  }
  const one = buildReel([7], 7, { rand: lcg(3) });
  expect(one.items.every((x) => x === 7)).toBe(true);
});
test("stopOffset", () => {
  expect(stopOffset(10, 80)).toBe(800);
  expect(stopOffset(0, 80)).toBe(0);
});
test("reelProgress monotonic, 0 to 1, accelerates then decelerates", () => {
  expect(reelProgress(0)).toBe(0);
  expect(reelProgress(1)).toBe(1);
  expect(reelProgress(2)).toBe(1);
  expect(reelProgress(-1)).toBe(0);
  let prev = 0;
  for (let i = 1; i <= 100; i++) { const p = reelProgress(i / 100); expect(p).toBeGreaterThanOrEqual(prev); prev = p; }
  const v = (t: number) => reelProgress(t + 0.01) - reelProgress(t);
  expect(v(0.1)).toBeGreaterThan(v(0));
  expect(v(0.9)).toBeLessThan(v(0.3));
});
test("seenKey", () => {
  expect(seenKey("r1", "2026-12-17", 2)).toBe("r1:2026-12-17:2");
});
test("shouldPlayResult", () => {
  const a = { shopId: 1, rolledBy: "x", rerollCount: 0 };
  expect(shouldPlayResult({ result: null, seen: false, hidden: false })).toBe(false);
  expect(shouldPlayResult({ result: a, seen: false, hidden: false })).toBe(true);
  expect(shouldPlayResult({ result: a, seen: true, hidden: false })).toBe(false);
  expect(shouldPlayResult({ result: a, seen: false, hidden: true })).toBe(false);
});

import { tickTimes } from "../src/client/reel";

test("tickTimes: one tick per item, increasing, within duration, slowing down", () => {
  const ts = tickTimes(30, 3000);
  expect(ts.length).toBe(30);
  for (let i = 1; i < ts.length; i++) expect(ts[i]!).toBeGreaterThan(ts[i - 1]!);
  expect(ts[0]!).toBeGreaterThan(0);
  expect(ts[29]!).toBeLessThanOrEqual(3000);
  expect(ts[29]! - ts[28]!).toBeGreaterThan(ts[10]! - ts[9]!);
});

test("tickTimes: zero items gives empty list", () => {
  expect(tickTimes(0, 3000)).toEqual([]);
});

test("soloOffset 定格收拢后结果格对齐单格窗口", async () => {
  const { soloOffset, SOLO_DELAY_MS } = await import("../src/client/reel");
  expect(soloOffset(10, 88)).toBe(-(10 * 88 + 88));
  expect(soloOffset(10, 88)).toBe(-stopOffset(10, 88) - 88);
  expect(SOLO_DELAY_MS).toBe(200);
});
