export type GeoTip = { name: string; address: string; gcjLat: number; gcjLng: number };

export class TipsError extends Error {}

const CACHE_MS = 10 * 60_000;
const CACHE_MAX = 500;

const str = (v: unknown): string => (typeof v === "string" ? v : "");

function mapTip(t: any): GeoTip | null {
  const [lngS, latS] = str(t?.location).split(",");
  const lat = Number(latS), lng = Number(lngS);
  if (!t?.name || !latS || !lngS || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { name: String(t.name), address: (str(t.district) + str(t.address)).slice(0, 200), gcjLat: lat, gcjLng: lng };
}

// 高德输入提示：建局前按地址或地标取候选（坐标已是 GCJ-02）
export function createTipsClient(opts: { key: string; fetchImpl?: typeof fetch; now?: () => number; timeoutMs?: number }) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = opts.now ?? (() => Date.now());
  const timeoutMs = opts.timeoutMs ?? 5000;
  const cache = new Map<string, { at: number; tips: GeoTip[] }>();

  const sweep = () => {
    const t = now();
    for (const [k, v] of cache) if (t - v.at > CACHE_MS) cache.delete(k);
  };

  return {
    sweep,
    async search(q: string): Promise<GeoTip[]> {
      const t = now();
      const c = cache.get(q);
      if (c && t - c.at <= CACHE_MS) return c.tips;
      const url = new URL("https://restapi.amap.com/v3/assistant/inputtips");
      url.searchParams.set("key", opts.key);
      url.searchParams.set("keywords", q);
      url.searchParams.set("city", "");
      url.searchParams.set("datatype", "all");
      let body: any;
      try {
        const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
        body = await res.json();
      } catch {
        throw new TipsError("地图服务暂时不可用");
      }
      if (!body || body.status !== "1") throw new TipsError("地图服务暂时不可用");
      const tips = (Array.isArray(body.tips) ? body.tips : []).map(mapTip).filter((x: GeoTip | null): x is GeoTip => x !== null);
      if (cache.size >= CACHE_MAX) {
        sweep();
        while (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
      }
      cache.set(q, { at: t, tips });
      return tips;
    },
  };
}
