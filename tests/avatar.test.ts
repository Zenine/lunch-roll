import { expect, test } from "bun:test";
import { avatarFor } from "../src/client/avatar";

test("first char and stable colour", () => {
  const a = avatarFor("老娘舅");
  expect(a.text).toBe("老");
  expect(avatarFor("老娘舅").color).toBe(a.color);
  expect(a.color).toMatch(/^#[0-9a-f]{6}$/i);
});
test("empty name", () => {
  expect(avatarFor("").text).toBe("?");
});
