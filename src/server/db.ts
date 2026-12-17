import { Database } from "bun:sqlite";
import { randomBytes } from "node:crypto";

export type Room = {
  id: string; name: string; centerLat: number; centerLng: number;
  radiusM: number; rerollsPerDay: number; createdAt: number; lastActiveAt: number;
};
export type Member = { roomId: string; memberId: string; nickname: string; joinedAt: number };
export type ShopInput = {
  amapId: string | null; name: string; address: string; lat: number | null; lng: number | null;
  photoUrl: string | null; rating: number | null; cost: number | null;
};
export type Shop = ShopInput & { id: number; roomId: string; addedBy: string; createdAt: number; archived: boolean };
export type Round = {
  id: number; roomId: string; date: string; resultShopId: number | null;
  rolledAt: number | null; rolledBy: string | null; rerollCount: number;
};

const SCHEMA = `
create table if not exists rooms (
  id text primary key, name text not null, center_lat real not null, center_lng real not null,
  radius_m integer not null default 2000, rerolls_per_day integer not null default 2,
  created_at integer not null, last_active_at integer not null);
create table if not exists members (
  room_id text not null references rooms(id) on delete cascade, member_id text not null,
  nickname text not null, joined_at integer not null, primary key (room_id, member_id));
create table if not exists shops (
  id integer primary key autoincrement,
  room_id text not null references rooms(id) on delete cascade,
  amap_id text, name text not null, address text not null default '', lat real, lng real,
  photo_url text, rating real, cost real, added_by text not null, created_at integer not null,
  archived integer not null default 0);
create index if not exists shops_room on shops(room_id);
create table if not exists rounds (
  id integer primary key autoincrement,
  room_id text not null references rooms(id) on delete cascade, date text not null,
  result_shop_id integer references shops(id) on delete set null,
  rolled_at integer, rolled_by text, reroll_count integer not null default 0,
  unique (room_id, date));
create table if not exists exclusions (
  round_id integer not null references rounds(id) on delete cascade,
  shop_id integer not null references shops(id) on delete cascade,
  member_id text not null, primary key (round_id, shop_id, member_id));
`;

export function openDb(path: string): Database {
  const db = new Database(path);
  db.exec("pragma foreign_keys = on");
  if (path !== ":memory:") db.exec("pragma journal_mode = WAL");
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

// 旧库 shops.lat/lng 为 not null：重建表使其可空（手动添加的店没有坐标）
function migrate(db: Database): void {
  const cols = db.query("pragma table_info(shops)").all() as { name: string; notnull: number }[];
  if (!cols.some((c) => (c.name === "lat" || c.name === "lng") && c.notnull === 1)) return;
  db.exec("pragma foreign_keys = off");
  try {
    db.transaction(() => {
      db.exec(`
create table shops_new (
  id integer primary key autoincrement,
  room_id text not null references rooms(id) on delete cascade,
  amap_id text, name text not null, address text not null default '', lat real, lng real,
  photo_url text, rating real, cost real, added_by text not null, created_at integer not null,
  archived integer not null default 0);
insert into shops_new select id,room_id,amap_id,name,address,lat,lng,photo_url,rating,cost,added_by,created_at,archived from shops;
drop table shops;
alter table shops_new rename to shops;
create index if not exists shops_room on shops(room_id);`);
    })();
  } finally {
    db.exec("pragma foreign_keys = on");
  }
}

const ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";
function randomId(len: number): string {
  // 256 % 36 != 0，丢弃 >= 252 的字节避免取模偏差
  let out = "";
  while (out.length < len) {
    for (const b of randomBytes(len * 2)) {
      if (b < 252 && out.length < len) out += ID_CHARS[b % 36];
    }
  }
  return out;
}

const toRoom = (r: any): Room => ({
  id: r.id, name: r.name, centerLat: r.center_lat, centerLng: r.center_lng, radiusM: r.radius_m,
  rerollsPerDay: r.rerolls_per_day, createdAt: r.created_at, lastActiveAt: r.last_active_at,
});
const toShop = (r: any): Shop => ({
  id: r.id, roomId: r.room_id, amapId: r.amap_id, name: r.name, address: r.address, lat: r.lat, lng: r.lng,
  photoUrl: r.photo_url, rating: r.rating, cost: r.cost, addedBy: r.added_by, createdAt: r.created_at,
  archived: !!r.archived,
});
const toRound = (r: any): Round => ({
  id: r.id, roomId: r.room_id, date: r.date, resultShopId: r.result_shop_id,
  rolledAt: r.rolled_at, rolledBy: r.rolled_by, rerollCount: r.reroll_count,
});

export function createRoom(db: Database, i: { name: string; centerLat: number; centerLng: number }): Room {
  const now = Date.now();
  const id = randomId(8);
  db.query("insert into rooms (id,name,center_lat,center_lng,created_at,last_active_at) values (?,?,?,?,?,?)")
    .run(id, i.name, i.centerLat, i.centerLng, now, now);
  return getRoom(db, id)!;
}
export function getRoom(db: Database, id: string): Room | null {
  const r = db.query("select * from rooms where id=?").get(id);
  return r ? toRoom(r) : null;
}
export function setRoomCenter(db: Database, id: string, lat: number, lng: number): void {
  db.query("update rooms set center_lat=?, center_lng=? where id=?").run(lat, lng, id);
}
export function setRoomName(db: Database, id: string, name: string): void {
  db.query("update rooms set name=? where id=?").run(name, id);
}
export function setRoomRadius(db: Database, id: string, radiusM: number): void {
  db.query("update rooms set radius_m=? where id=?").run(radiusM, id);
}
export function touchRoom(db: Database, id: string, now: Date): void {
  db.query("update rooms set last_active_at=? where id=?").run(now.getTime(), id);
}

export function joinRoom(db: Database, roomId: string, nickname: string): Member {
  const memberId = randomBytes(16).toString("hex");
  const joinedAt = Date.now();
  db.query("insert into members (room_id,member_id,nickname,joined_at) values (?,?,?,?)")
    .run(roomId, memberId, nickname, joinedAt);
  return { roomId, memberId, nickname, joinedAt };
}
export function isMember(db: Database, roomId: string, memberId: string): boolean {
  return !!db.query("select 1 from members where room_id=? and member_id=?").get(roomId, memberId);
}
export function listMembers(db: Database, roomId: string): Member[] {
  return (db.query("select * from members where room_id=? order by joined_at").all(roomId) as any[]).map((r) => ({
    roomId: r.room_id, memberId: r.member_id, nickname: r.nickname, joinedAt: r.joined_at,
  }));
}

export function addShop(db: Database, roomId: string, memberId: string, s: ShopInput): Shop {
  return addShopEx(db, roomId, memberId, s).shop;
}
// existed：此前已有这家店；restored：它此前处于归档状态，已恢复
export function addShopEx(
  db: Database, roomId: string, memberId: string, s: ShopInput,
): { shop: Shop; existed: boolean; restored: boolean } {
  return db.transaction(() => {
    const existing: any = s.amapId
      ? db.query("select * from shops where room_id=? and amap_id=?").get(roomId, s.amapId)
      : db.query("select * from shops where room_id=? and amap_id is null and name=?").get(roomId, s.name);
    if (existing) {
      const restored = !!existing.archived;
      if (restored) db.query("update shops set archived=0 where id=?").run(existing.id);
      return { shop: toShop(db.query("select * from shops where id=?").get(existing.id)), existed: true, restored };
    }
    const res = db.query(
      "insert into shops (room_id,amap_id,name,address,lat,lng,photo_url,rating,cost,added_by,created_at) values (?,?,?,?,?,?,?,?,?,?,?)",
    ).run(roomId, s.amapId, s.name, s.address, s.lat, s.lng, s.photoUrl, s.rating, s.cost, memberId, Date.now());
    return { shop: toShop(db.query("select * from shops where id=?").get(Number(res.lastInsertRowid))), existed: false, restored: false };
  })();
}
export function archiveShop(db: Database, roomId: string, shopId: number): void {
  db.query("update shops set archived=1 where room_id=? and id=?").run(roomId, shopId);
}
export function listShops(db: Database, roomId: string, o: { includeArchived: boolean }): Shop[] {
  const sql = o.includeArchived
    ? "select * from shops where room_id=? order by id"
    : "select * from shops where room_id=? and archived=0 order by id";
  return (db.query(sql).all(roomId) as any[]).map(toShop);
}
export function getShop(db: Database, roomId: string, shopId: number): Shop | null {
  const r = db.query("select * from shops where room_id=? and id=?").get(roomId, shopId);
  return r ? toShop(r) : null;
}

export function ensureRound(db: Database, roomId: string, date: string): Round {
  db.query("insert or ignore into rounds (room_id,date) values (?,?)").run(roomId, date);
  return toRound(db.query("select * from rounds where room_id=? and date=?").get(roomId, date));
}
export function getRound(db: Database, id: number): Round {
  return toRound(db.query("select * from rounds where id=?").get(id));
}
export function setExclusion(db: Database, roundId: number, shopId: number, memberId: string, on: boolean): void {
  if (on) db.query("insert or ignore into exclusions (round_id,shop_id,member_id) values (?,?,?)").run(roundId, shopId, memberId);
  else db.query("delete from exclusions where round_id=? and shop_id=? and member_id=?").run(roundId, shopId, memberId);
}
export function listExclusions(db: Database, roundId: number): { shopId: number; memberId: string }[] {
  return (db.query("select shop_id, member_id from exclusions where round_id=?").all(roundId) as any[]).map((r) => ({
    shopId: r.shop_id, memberId: r.member_id,
  }));
}

export function recordRoll(db: Database, roundId: number, shopId: number, memberId: string, now: Date): Round {
  return db.transaction(() => {
    const cur = getRound(db, roundId);
    if (cur.resultShopId === null) {
      db.query("update rounds set result_shop_id=?, rolled_at=?, rolled_by=? where id=?")
        .run(shopId, now.getTime(), memberId, roundId);
    } else {
      db.query("update rounds set result_shop_id=?, rolled_at=?, rolled_by=?, reroll_count=reroll_count+1 where id=?")
        .run(shopId, now.getTime(), memberId, roundId);
    }
    return getRound(db, roundId);
  })();
}

export function historyFor(db: Database, roomId: string, beforeDate: string): { date: string; shopId: number }[] {
  const from = new Date(Date.parse(beforeDate + "T00:00:00Z") - 7 * 86400000).toISOString().slice(0, 10);
  return (db.query(
    "select date, result_shop_id from rounds where room_id=? and result_shop_id is not null and date<? and date>=? order by date",
  ).all(roomId, beforeDate, from) as any[]).map((r) => ({ date: r.date, shopId: r.result_shop_id }));
}

export function purgeIdle(db: Database, now: Date, days = 30): number {
  const cutoff = now.getTime() - days * 86400000;
  return db.transaction(() => {
    const n = (db.query("select count(*) c from rooms where last_active_at < ?").get(cutoff) as any).c as number;
    db.query("delete from rooms where last_active_at < ?").run(cutoff);
    return n;
  })();
}
