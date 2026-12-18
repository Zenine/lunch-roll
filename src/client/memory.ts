import type { ShopInput } from "../server/db";

export type Loc = { lat: number; lng: number; at: number };
type Store = Pick<Storage, "getItem" | "setItem">;

const MAX_SHOPS = 200;
const MAX_SEEN = 100;

export function createMemory(storage: Store) {
  const read = <T>(key: string, fallback: T): T => {
    try {
      const v = storage.getItem(key);
      return v === null ? fallback : (JSON.parse(v) as T);
    } catch {
      return fallback;
    }
  };
  const write = (key: string, v: unknown) => {
    try { storage.setItem(key, JSON.stringify(v)); } catch { /* 存储满或被禁用时忽略 */ }
  };

  return {
    getNickname: (): string | null => read<string | null>("lr:nickname", null),
    setNickname: (n: string) => write("lr:nickname", n),
    // 随机生成的设备标识：同一设备重复加入同一饭局只算一个人
    deviceId(): string {
      const old = read<string | null>("lr:device", null);
      if (typeof old === "string" && /^[0-9a-f]{32}$/.test(old)) return old;
      const id = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
      write("lr:device", id);
      return id;
    },
    clearMemberId: (roomId: string) => write(`lr:member:${roomId}`, null),
    getLocation: (): Loc | null => read<Loc | null>("lr:location", null),
    setLocation: (l: Loc) => write("lr:location", l),
    rooms: (): { id: string; name: string }[] => read("lr:rooms", []),
    rememberRoom(r: { id: string; name: string }) {
      const rest = read<{ id: string; name: string }[]>("lr:rooms", []).filter((x) => x.id !== r.id);
      write("lr:rooms", [r, ...rest].slice(0, 50));
    },
    removeRoom(id: string) {
      write("lr:rooms", read<{ id: string; name: string }[]>("lr:rooms", []).filter((x) => x.id !== id));
    },
    getMemberId: (roomId: string): string | null => read<string | null>(`lr:member:${roomId}`, null),
    setMemberId: (roomId: string, id: string) => write(`lr:member:${roomId}`, id),
    myShops: (): ShopInput[] => read("lr:shops", []),
    rememberShop(s: ShopInput) {
      const same = (x: ShopInput) => (s.amapId ? x.amapId === s.amapId : !x.amapId && x.name === s.name);
      const rest = read<ShopInput[]>("lr:shops", []).filter((x) => !same(x));
      write("lr:shops", [s, ...rest].slice(0, MAX_SHOPS));
    },
    hasSeen: (key: string): boolean => read<string[]>("lr:seen", []).includes(key),
    markSeen(key: string) {
      const rest = read<string[]>("lr:seen", []).filter((k) => k !== key);
      write("lr:seen", [...rest, key].slice(-MAX_SEEN));
    },
    // 刚建好的饭局：进入后自动弹一次分享面板
    markJustCreated: (roomId: string) => write("lr:just-created", roomId),
    takeJustCreated(roomId: string): boolean {
      if (read<string | null>("lr:just-created", null) !== roomId) return false;
      write("lr:just-created", null);
      return true;
    },
    isMuted: (): boolean => read<boolean>("lr:muted", false) === true,
    setMuted: (m: boolean) => write("lr:muted", m),
    locationAgeLabel(now: number): string | null {
      const loc = read<Loc | null>("lr:location", null);
      if (!loc) return null;
      const sec = (now - loc.at) / 1000;
      if (sec <= 60) return null;
      const min = Math.floor(sec / 60);
      return min >= 60 ? `位置为 ${Math.floor(min / 60)} 小时前` : `位置为 ${min} 分钟前`;
    },
  };
}
