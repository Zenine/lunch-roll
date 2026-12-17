import { expect, test } from "bun:test";
import { CONFETTI_COLORS, makeParticles, shapeFor } from "../src/client/confetti";

const win = { left: 40, right: 340, top: 200, bottom: 464 };

test("emits from both sides of the window, upward, in theme colours", () => {
  const ps = makeParticles(win, 80, () => 0.5);
  expect(ps.length).toBe(80);
  const left = ps.filter((p) => p.x === win.left), right = ps.filter((p) => p.x === win.right);
  expect(left.length + right.length).toBe(80);
  expect(left.length).toBeGreaterThan(0);
  expect(right.length).toBeGreaterThan(0);
  for (const p of ps) {
    expect(p.vy).toBeLessThan(0);
    expect(CONFETTI_COLORS).toContain(p.c);
  }
  expect(left.every((p) => p.vx <= right[0]!.vx)).toBe(true);
});

test("mixes ribbon, dot and rect shapes", () => {
  expect(new Set([0.1, 0.5, 0.9].map(shapeFor))).toEqual(new Set(["rect", "ribbon", "dot"]));
});

test("particles start at window vertical centre", () => {
  for (const p of makeParticles(win, 10)) expect(p.y).toBe(332);
});
