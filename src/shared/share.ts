export const SITE_TITLE = "饭骰";
export const SHARE_DESC = "今天吃什么？点进来一起 roll";

export const shareTitle = (roomName: string): string => `${roomName} · ${SITE_TITLE}`;

export function inviteShareData(roomName: string, url: string) {
  return { title: shareTitle(roomName), text: SHARE_DESC, url };
}

export function resultShareText(shop: { name: string; address: string }, roomName: string, url: string): string {
  return `今天吃：${shop.name}（${shop.address || "手动添加"}）——来自 ${roomName} 的 roll 点 ${url}`;
}
