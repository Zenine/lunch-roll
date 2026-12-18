import { shareDesc, SITE_TITLE, shareTitle } from "../shared/share";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

// 替换页面标题与分享预览 meta；roomName 为空时用默认标题。origin 用于 og:image/og:url 的绝对地址。
export function injectMeta(html: string, roomName: string | null, origin = "", path = "/", place: string | null = null): string {
  let out = html;
  if (roomName !== null) {
    const title = esc(shareTitle(roomName));
    const desc = esc(shareDesc(place));
    out = out
      .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`)
      .replace(/(<meta property="og:title" content=")[^"]*(")/, (_, a, b) => a + title + b)
      .replace(/(<meta property="og:description" content=")[^"]*(")/, (_, a, b) => a + desc + b)
      .replace(/(<meta name="description" content=")[^"]*(")/, (_, a, b) => a + desc + b);
  }
  return out.replaceAll("__ORIGIN__", esc(origin)).replaceAll("__PATH__", esc(path)).replaceAll("__SITE__", esc(SITE_TITLE));
}
