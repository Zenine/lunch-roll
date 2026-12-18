import { expect, test } from "bun:test";
import { needsResume } from "../src/client/sound";

test("暂停和被打断（iPhone 锁屏、来电、切后台）都要恢复", () => {
  expect(needsResume("suspended")).toBe(true);
  expect(needsResume("interrupted")).toBe(true);
  expect(needsResume("running")).toBe(false);
  expect(needsResume("closed")).toBe(false);
});
