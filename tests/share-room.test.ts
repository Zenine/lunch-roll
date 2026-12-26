import { expect, test } from "bun:test";
import { ApiError } from "../src/client/api";
import { inviteTarget, tryShare } from "../src/client/share-room";

const server = (...replies: (Error | { name: string; place: string | null })[]) => {
  const calls = { n: 0, waits: 0 };
  const get = async () => {
    const r = replies[Math.min(calls.n++, replies.length - 1)]!;
    if (r instanceof Error) throw r;
    return { name: r.name, center: { name: r.place } };
  };
  return { calls, get, wait: async () => { calls.waits++; } };
};

test("分享其他饭局：名称和地名以服务端为准，没有地名也只查一次", async () => {
  const s = server({ name: "新名", place: null });
  expect(await inviteTarget({ ...s, name: "旧名" })).toEqual({ name: "新名", place: null });
  expect(s.calls).toEqual({ n: 1, waits: 0 });
});

test("分享其他饭局：服务端已没有时返回 null", async () => {
  expect(await inviteTarget({ ...server(new ApiError("饭局不存在", 404)), name: "旧名" })).toBeNull();
});

test("网络出错时沿用本机名称，仍能分享", async () => {
  expect(await inviteTarget({ ...server(new Error("服务暂不可用")), name: "旧名" })).toEqual({ name: "旧名", place: null });
});

test("刚建好的饭局等地名，最多查三次", async () => {
  const ok = server({ name: "局", place: null }, { name: "局", place: "西湖" });
  expect(await inviteTarget({ ...ok, name: "局", waitPlace: true })).toEqual({ name: "局", place: "西湖" });
  expect(ok.calls).toEqual({ n: 2, waits: 1 });
  const none = server({ name: "局", place: null });
  expect(await inviteTarget({ ...none, name: "局", waitPlace: true })).toEqual({ name: "局", place: null });
  expect(none.calls).toEqual({ n: 3, waits: 2 });
});

test("系统分享：成功和主动取消都算完成，被拒绝时交给调用方改用复制", async () => {
  const fail = (name: string) => async () => { throw Object.assign(new Error("x"), { name }); };
  expect(await tryShare(async () => {}, {})).toBe(true);
  expect(await tryShare(fail("AbortError"), {})).toBe(true);
  expect(await tryShare(fail("NotAllowedError"), {})).toBe(false);
});
