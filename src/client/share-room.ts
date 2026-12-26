import { ApiError } from "./api";

type RoomInfo = { name: string; center: { name: string | null } };

// 取分享用的饭局名和地名，以服务端为准；饭局已不存在返回 null，网络出错沿用本机名称。
// waitPlace：刚建好时服务端还在查地名，隔一会儿再取，最多三次。
export async function inviteTarget(o: { get: () => Promise<RoomInfo>; name: string; waitPlace?: boolean; wait?: () => Promise<unknown> }): Promise<{ name: string; place: string | null } | null> {
  const wait = o.wait ?? (() => new Promise((r) => setTimeout(r, 700)));
  let name = o.name;
  for (let left = o.waitPlace ? 3 : 1; left > 0; left--) {
    try {
      const room = await o.get();
      name = room.name;
      if (room.center.name) return { name, place: room.center.name };
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) return null;
      break;
    }
    if (left > 1) await wait();
  }
  return { name, place: null };
}

// 调系统分享；分享成功或用户主动取消返回 true，被浏览器拒绝返回 false
export async function tryShare(share: (d: ShareData) => Promise<void>, data: ShareData): Promise<boolean> {
  try { await share(data); return true; } catch (e) { return (e as Error).name === "AbortError"; }
}
