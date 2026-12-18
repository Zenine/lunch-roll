// 取高德门头照并由本站转发：图片源不允许跨域，浏览器直接画进结果图会导不出来
export type Photo = { type: string; bytes: Uint8Array };
const TYPES = ["image/jpeg", "image/png", "image/webp"]; // 不含 SVG，避免带脚本

export async function fetchPhoto(url: string, opts: { fetchImpl?: typeof fetch; maxBytes?: number; timeoutMs?: number } = {}): Promise<Photo | null> {
  const max = opts.maxBytes ?? 4 * 1024 * 1024;
  try {
    // 不跟随跳转：域名在入库时已校验，跳转可能指向别处
    const res = await (opts.fetchImpl ?? fetch)(url.replace(/^http:\/\//i, "https://"), { redirect: "error", signal: AbortSignal.timeout(opts.timeoutMs ?? 6000) });
    const type = (res.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
    if (!res.ok || !res.body || !TYPES.includes(type) || Number(res.headers.get("content-length") ?? 0) > max) return null;
    const parts: Uint8Array[] = [];
    let size = 0;
    for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
      size += part.length;
      if (size > max) return null; // 没给长度时边读边限
      parts.push(part);
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const part of parts) { bytes.set(part, at); at += part.length; }
    return { type, bytes };
  } catch { return null; }
}
