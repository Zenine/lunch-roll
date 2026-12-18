export const SITE_TITLE = "饭骰";
export const SHARE_DESC = "今天吃什么？点进来一起 roll";
export const shareDesc = (place?: string | null): string => (place ? `在${place}附近吃什么？点进来一起 roll` : SHARE_DESC);

export const shareTitle = (roomName: string): string => `${roomName} · ${SITE_TITLE}`;

export function inviteShareData(roomName: string, url: string, place?: string | null) {
  return { title: shareTitle(roomName), text: shareDesc(place), url };
}

export function resultShareText(shop: { name: string; address: string }, roomName: string, url: string): string {
  return `今天吃：${shop.name}（${shop.address || "手动添加"}）——来自 ${roomName} 的 roll 点 ${url}`;
}

export const roomUrl = (origin: string, roomId: string): string => `${origin}/r/${roomId}`;

// 微信右上角菜单转发的是当前打开的页面，所以只在分享当前饭局时提示
export function inviteHint(p: { inWeChat: boolean; isCurrent: boolean }): string {
  const base = "链接即入口，拿到的人都能加入。";
  return p.inWeChat && p.isCurrent ? `也可以点右上角“···”发送给朋友。${base}` : base;
}

// 复制出去的邀请：先说清是什么，链接单独占最后一行，免得微信把旁边的中文也认成链接
export const inviteText = (roomName: string, url: string, place?: string | null): string =>
  `【饭骰】${roomName}\n${place ? `定位：${place}附近\n` : ""}今天吃什么？点开链接加上想吃的店，不想吃的排除掉，再一起 roll 一家：\n${url}`;
