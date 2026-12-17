import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  openDb, createRoom, getRoom, touchRoom, joinRoom, isMember, addShop, archiveShop, listShops,
  ensureRound, setExclusion, listExclusions, recordRoll, historyFor, purgeIdle, type ShopInput,
} from "../src/server/db";

const shop = (n: string, amapId: string | null = null): ShopInput => ({
  amapId, name: n, address: "a", lat: 30, lng: 120, photoUrl: null, rating: null, cost: null,
});
const setup = () => {
  const db = openDb(":memory:");
  const room = createRoom(db, { name: "r", centerLat: 30, centerLng: 120 });
  const m = joinRoom(db, room.id, "甲");
  return { db, room, m };
};

test("room id format and defaults", () => {
  const { db, room } = setup();
  expect(room.id).toMatch(/^[a-z0-9]{8}$/);
  expect(room.radiusM).toBe(2000);
  expect(room.rerollsPerDay).toBe(2);
  expect(getRoom(db, room.id)?.name).toBe("r");
  expect(getRoom(db, "nope0000")).toBeNull();
});
test("membership", () => {
  const { db, room, m } = setup();
  expect(isMember(db, room.id, m.memberId)).toBe(true);
  expect(isMember(db, room.id, "x")).toBe(false);
});
test("addShop idempotent by amapId and by name", () => {
  const { db, room, m } = setup();
  const a = addShop(db, room.id, m.memberId, shop("A", "p1"));
  const b = addShop(db, room.id, m.memberId, shop("A2", "p1"));
  expect(b.id).toBe(a.id);
  const c = addShop(db, room.id, m.memberId, shop("手输"));
  const d = addShop(db, room.id, m.memberId, shop("手输"));
  expect(d.id).toBe(c.id);
  expect(listShops(db, room.id, { includeArchived: false }).length).toBe(2);
});
test("archive and re-add unarchives", () => {
  const { db, room, m } = setup();
  const a = addShop(db, room.id, m.memberId, shop("A", "p1"));
  archiveShop(db, room.id, a.id);
  expect(listShops(db, room.id, { includeArchived: false }).length).toBe(0);
  expect(listShops(db, room.id, { includeArchived: true }).length).toBe(1);
  const again = addShop(db, room.id, m.memberId, shop("A", "p1"));
  expect(again.id).toBe(a.id);
  expect(again.archived).toBe(false);
});
test("rounds, exclusions, roll", () => {
  const { db, room, m } = setup();
  const s = addShop(db, room.id, m.memberId, shop("A", "p1"));
  const r1 = ensureRound(db, room.id, "2026-12-17");
  expect(ensureRound(db, room.id, "2026-12-17").id).toBe(r1.id);
  setExclusion(db, r1.id, s.id, m.memberId, true);
  setExclusion(db, r1.id, s.id, m.memberId, true);
  expect(listExclusions(db, r1.id).length).toBe(1);
  setExclusion(db, r1.id, s.id, m.memberId, false);
  setExclusion(db, r1.id, s.id, m.memberId, false);
  expect(listExclusions(db, r1.id).length).toBe(0);
  const a = recordRoll(db, r1.id, s.id, m.memberId, new Date("2026-12-17T04:00:00Z"));
  expect(a.resultShopId).toBe(s.id);
  expect(a.rerollCount).toBe(0);
  expect(recordRoll(db, r1.id, s.id, m.memberId, new Date()).rerollCount).toBe(1);
});
test("historyFor last 7 days only results", () => {
  const { db, room, m } = setup();
  const s = addShop(db, room.id, m.memberId, shop("A", "p1"));
  for (const d of ["2026-12-05", "2026-12-12", "2026-12-16", "2026-12-17"]) {
    const r = ensureRound(db, room.id, d);
    recordRoll(db, r.id, s.id, m.memberId, new Date());
  }
  ensureRound(db, room.id, "2026-12-15");
  const h = historyFor(db, room.id, "2026-12-17");
  expect(h.map((x) => x.date).sort()).toEqual(["2026-12-12", "2026-12-16"]);
});
test("purgeIdle", () => {
  const db = openDb(":memory:");
  const now = new Date("2026-12-17T00:00:00Z");
  const old = createRoom(db, { name: "old", centerLat: 1, centerLng: 1 });
  const fresh = createRoom(db, { name: "fresh", centerLat: 1, centerLng: 1 });
  const m = joinRoom(db, old.id, "x");
  addShop(db, old.id, m.memberId, shop("A", "p"));
  touchRoom(db, old.id, new Date(now.getTime() - 31 * 86400000));
  touchRoom(db, fresh.id, new Date(now.getTime() - 29 * 86400000));
  expect(purgeIdle(db, now)).toBe(1);
  expect(getRoom(db, old.id)).toBeNull();
  expect(getRoom(db, fresh.id)).not.toBeNull();
  expect(db.query("select count(*) c from shops").get()).toEqual({ c: 0 });
});

test("migrates old shops table (lat/lng not null) keeping data", () => {
  const path = join(mkdtempSync(join(tmpdir(), "lr-")), "old.db");
  const old = new Database(path);
  old.exec(`
create table rooms (id text primary key, name text not null, center_lat real not null, center_lng real not null,
  radius_m integer not null default 2000, rerolls_per_day integer not null default 2,
  created_at integer not null, last_active_at integer not null);
create table members (room_id text not null references rooms(id) on delete cascade, member_id text not null,
  nickname text not null, joined_at integer not null, primary key (room_id, member_id));
create table shops (id integer primary key autoincrement, room_id text not null references rooms(id) on delete cascade,
  amap_id text, name text not null, address text not null default '', lat real not null, lng real not null,
  photo_url text, rating real, cost real, added_by text not null, created_at integer not null, archived integer not null default 0);
create index shops_room on shops(room_id);
create table rounds (id integer primary key autoincrement, room_id text not null references rooms(id) on delete cascade,
  date text not null, result_shop_id integer references shops(id) on delete set null,
  rolled_at integer, rolled_by text, reroll_count integer not null default 0, unique (room_id, date));
create table exclusions (round_id integer not null references rounds(id) on delete cascade,
  shop_id integer not null references shops(id) on delete cascade, member_id text not null, primary key (round_id, shop_id, member_id));
insert into rooms values ('room0001','r',30,120,2000,2,1,1);
insert into shops (room_id,amap_id,name,lat,lng,added_by,created_at) values ('room0001','p1','旧店',30.1,120.1,'m',1);
insert into rounds (room_id,date,result_shop_id) values ('room0001','2026-12-16',1);
insert into exclusions values (1,1,'m');
`);
  old.close();
  const db = openDb(path);
  const shops = listShops(db, "room0001", { includeArchived: true });
  expect(shops.length).toBe(1);
  expect(shops[0]!.name).toBe("旧店");
  expect(shops[0]!.lat).toBe(30.1);
  const m = joinRoom(db, "room0001", "甲");
  const manual = addShop(db, "room0001", m.memberId, { ...shop("手输"), lat: null, lng: null });
  expect(manual.lat).toBeNull();
  expect(listExclusions(db, 1).length).toBe(1);
  expect(historyFor(db, "room0001", "2026-12-17").length).toBe(1);
  expect(db.query("pragma foreign_key_check").all().length).toBe(0);
  db.close();
  expect(() => openDb(path).close()).not.toThrow(); // 再次打开不重复迁移
});
