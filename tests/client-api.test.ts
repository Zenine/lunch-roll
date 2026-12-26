import { expect, test } from "bun:test";
import { parseApiResponse } from "../src/client/api";

test("json ok", () => expect(parseApiResponse(200, '{"a":1}')).toEqual({ a: 1 }));
test("empty ok body", () => expect(parseApiResponse(204, "")).toBeNull());
test("json error uses server message", () => {
  expect(() => parseApiResponse(409, '{"error":"结果已更新，请刷新后再试"}')).toThrow("结果已更新，请刷新后再试");
});
test("non-json body shows friendly message", () => {
  expect(() => parseApiResponse(502, "<html>Bad Gateway</html>")).toThrow("服务暂不可用");
  expect(() => parseApiResponse(200, "oops")).toThrow("服务暂不可用");
});
test("json error without message", () => expect(() => parseApiResponse(500, "{}")).toThrow("请求失败"));
test("报错带状态码，便于区分饭局不存在", () => {
  try { parseApiResponse(404, '{"error":"饭局不存在"}'); expect.unreachable(); }
  catch (e) { expect((e as { status?: number }).status).toBe(404); }
});
