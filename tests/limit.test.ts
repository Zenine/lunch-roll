import { expect, test } from "bun:test";
import { createLimiter } from "../src/server/limit";

test("limiter allows up to limit per window then blocks, per key", () => {
  const l = createLimiter({ limit: 2, windowMs: 1000 });
  expect(l.hit("a", 0)).toBe(true);
  expect(l.hit("a", 10)).toBe(true);
  expect(l.hit("a", 20)).toBe(false);
  expect(l.hit("b", 20)).toBe(true);
  expect(l.hit("a", 1001)).toBe(true);
});
test("sweep removes expired keys", () => {
  const l = createLimiter({ limit: 2, windowMs: 1000 });
  l.hit("a", 0); l.hit("b", 500);
  l.sweep(1200);
  expect(l.size()).toBe(1);
  l.sweep(2000);
  expect(l.size()).toBe(0);
});
