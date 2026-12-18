import { expect, test } from "bun:test";
import { createMemory } from "../src/client/memory";
import type { ShopInput } from "../src/server/db";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};
const shop = (name: string, amapId: string | null = null): ShopInput => ({
  amapId, name, address: "", lat: 1, lng: 2, photoUrl: null, rating: null, cost: null,
});

test("nickname roundtrip and persistence", () => {
  const s = mem();
  expect(createMemory(s).getNickname()).toBeNull();
  createMemory(s).setNickname("小王");
  expect(createMemory(s).getNickname()).toBe("小王");
});
test("location age label", () => {
  const m = createMemory(mem());
  expect(m.locationAgeLabel(1_000_000)).toBeNull();
  m.setLocation({ lat: 1, lng: 2, at: 1_000_000 });
  expect(m.getLocation()).toEqual({ lat: 1, lng: 2, at: 1_000_000 });
  expect(m.locationAgeLabel(1_000_000 + 30_000)).toBeNull();
  expect(m.locationAgeLabel(1_000_000 + 12 * 60_000)).toBe("位置为 12 分钟前");
});
test("rooms deduped, most recent first", () => {
  const m = createMemory(mem());
  m.rememberRoom({ id: "a", name: "A" });
  m.rememberRoom({ id: "b", name: "B" });
  m.rememberRoom({ id: "a", name: "A2" });
  expect(m.rooms()).toEqual([{ id: "a", name: "A2" }, { id: "b", name: "B" }]);
});
test("member id per room", () => {
  const m = createMemory(mem());
  expect(m.getMemberId("a")).toBeNull();
  m.setMemberId("a", "xyz");
  expect(m.getMemberId("a")).toBe("xyz");
});
test("shops dedupe by amapId or name, cap 200", () => {
  const m = createMemory(mem());
  m.rememberShop(shop("A", "p1"));
  m.rememberShop(shop("A改名", "p1"));
  m.rememberShop(shop("手输"));
  m.rememberShop(shop("手输"));
  expect(m.myShops().length).toBe(2);
  for (let i = 0; i < 250; i++) m.rememberShop(shop("s" + i, "id" + i));
  expect(m.myShops().length).toBe(200);
  expect(m.myShops()[0]!.name).toBe("s249");
});
test("corrupt storage does not throw", () => {
  const s = mem();
  s.setItem("lr:shops", "{bad");
  expect(createMemory(s).myShops()).toEqual([]);
});

test("seen results recorded, deduped, capped at latest 100", () => {
  const st = mem();
  const m = createMemory(st);
  expect(m.hasSeen("r:d:0")).toBe(false);
  m.markSeen("r:d:0"); m.markSeen("r:d:0");
  expect(createMemory(st).hasSeen("r:d:0")).toBe(true);
  expect(JSON.parse(st.getItem("lr:seen")!)).toEqual(["r:d:0"]);
  for (let i = 1; i <= 105; i++) m.markSeen(`k${i}`);
  const list = JSON.parse(st.getItem("lr:seen")!) as string[];
  expect(list.length).toBe(100);
  expect(m.hasSeen("r:d:0")).toBe(false);
  expect(m.hasSeen("k105")).toBe(true);
  expect(m.hasSeen("k6")).toBe(true);
  expect(m.hasSeen("k5")).toBe(false);
});

test("muted defaults to false and persists", () => {
  const st = mem();
  expect(createMemory(st).isMuted()).toBe(false);
  createMemory(st).setMuted(true);
  expect(createMemory(st).isMuted()).toBe(true);
  createMemory(st).setMuted(false);
  expect(createMemory(st).isMuted()).toBe(false);
});

test("刚建好的饭局只提示分享一次，且只对该饭局", () => {
  const data = new Map<string, string>();
  const m = createMemory({ getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) });
  expect(m.takeJustCreated("a")).toBe(false);
  m.markJustCreated("a");
  expect(m.takeJustCreated("b")).toBe(false);
  expect(m.takeJustCreated("a")).toBe(true);
  expect(m.takeJustCreated("a")).toBe(false);
});

test("设备标识固定不变", () => {
  const s = mem();
  const id = createMemory(s).deviceId();
  expect(id).toMatch(/^[0-9a-f]{32}$/);
  expect(createMemory(s).deviceId()).toBe(id);
});
