import { beijingDate } from "../shared/rules";
import { mapSpec } from "../shared/map-view";
import { fetchPhoto, type Photo } from "./photo";

export type AmapPoi = {
  amapId: string; name: string; address: string; lat: number; lng: number;
  photoUrl: string | null; rating: number | null; cost: number | null;
};

export class AmapError extends Error {
  constructor(public status: "rate_limited" | "upstream", message: string) {
    super(message);
  }
}

const CACHE_MS = 10 * 60_000;
const WINDOW_MS = 60_000;
const PER_ROOM_PER_WINDOW = 20;
const CACHE_MAX = 1000;
const MAP_CACHE_MS = 60 * 60_000;
const MAP_CACHE_MAX = 20; // 每张约 0.5–1.5 MB，控制内存

function num(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null; // 高德无数据时可能返回 [] 或空串
}
function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

function mapPoi(p: any): AmapPoi | null {
  const [lngS, latS] = str(p?.location).split(",");
  const lat = num(latS), lng = num(lngS);
  if (!p?.id || !p?.name || lat === null || lng === null) return null;
  const photo = Array.isArray(p.photos) ? p.photos[0]?.url : null;
  return {
    amapId: String(p.id), name: String(p.name), address: str(p.address), lat, lng,
    photoUrl: typeof photo === "string" && photo ? photo : null,
    rating: num(p.business?.rating), cost: num(p.business?.cost),
  };
}

export function createAmapClient(opts: {
  key: string; fetchImpl?: typeof fetch; now?: () => number; dailyLimit?: number; timeoutMs?: number;
}) {
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = opts.now ?? (() => Date.now());
  const dailyLimit = opts.dailyLimit ?? 4000;
  const cache = new Map<string, { at: number; pois: AmapPoi[] }>();
  const hits = new Map<string, number[]>();
  const timeoutMs = opts.timeoutMs ?? 5000;
  const maps = new Map<string, { at: number; img: Photo }>();
  let day = "", dayCount = 0;

  const sweep = () => {
    const t = now();
    for (const [k, v] of cache) if (t - v.at > CACHE_MS) cache.delete(k);
    for (const [k, v] of maps) if (t - v.at > MAP_CACHE_MS) maps.delete(k);
    for (const [k, v] of hits) if (!v.some((x) => t - x < WINDOW_MS)) hits.delete(k);
  };

  return {
    sweep,
    stats: () => ({ cache: cache.size, hits: hits.size }),
    async searchAround(roomId: string, center: { lat: number; lng: number }, q: string, radius: number): Promise<AmapPoi[]> {
      const t = now();
      const loc = `${center.lng},${center.lat}`;
      const ck = `${roomId}|${q}|${radius}|${loc}`;
      const c = cache.get(ck);
      if (c && t - c.at <= CACHE_MS) return c.pois;

      // 限流只计真正打到高德的请求（缓存命中不消耗额度）
      const recent = (hits.get(roomId) ?? []).filter((x) => t - x < WINDOW_MS);
      if (recent.length >= PER_ROOM_PER_WINDOW) throw new AmapError("rate_limited", "搜索太频繁，请稍后再试");
      const d = beijingDate(new Date(t));
      if (d !== day) { day = d; dayCount = 0; }
      if (dayCount >= dailyLimit) throw new AmapError("rate_limited", "今天的搜索额度用完了");
      recent.push(t);
      hits.set(roomId, recent);
      dayCount++;

      const url = new URL("https://restapi.amap.com/v5/place/around");
      url.searchParams.set("key", opts.key);
      url.searchParams.set("location", loc);
      url.searchParams.set("keywords", q);
      url.searchParams.set("radius", String(radius));
      url.searchParams.set("page_size", "10");
      url.searchParams.set("show_fields", "photos,business");
      url.searchParams.set("types", "050000");

      let body: any;
      try {
        const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
        body = await res.json();
      } catch {
        throw new AmapError("upstream", "地图服务暂时不可用");
      }
      if (!body || body.status !== "1") throw new AmapError("upstream", "地图服务暂时不可用");
      const pois = (Array.isArray(body.pois) ? body.pois : []).map(mapPoi).filter((p: AmapPoi | null): p is AmapPoi => p !== null);
      if (cache.size >= CACHE_MAX) {
        sweep();
        while (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!);
      }
      cache.set(ck, { at: t, pois });
      return pois;
    },
    // 以定位点为中心的底图，外圈 outer 米完整落在图内；取不到返回 null
    async staticMap(center: { lat: number; lng: number }, outer: number): Promise<Photo | null> {
      const t = now(), loc = `${center.lng.toFixed(6)},${center.lat.toFixed(6)}`, ck = `${loc}|${outer}`;
      const c = maps.get(ck);
      if (c && t - c.at <= MAP_CACHE_MS) return c.img;
      const d = beijingDate(new Date(t));
      if (d !== day) { day = d; dayCount = 0; }
      if (dayCount >= dailyLimit) return null;
      dayCount++;
      const { zoom, size } = mapSpec(center.lat, outer);
      const url = new URL("https://restapi.amap.com/v3/staticmap");
      for (const [k, v] of Object.entries({ key: opts.key, location: loc, zoom: String(zoom), size: `${size}*${size}`, scale: "2" })) url.searchParams.set(k, v);
      const img = await fetchPhoto(String(url), { fetchImpl, timeoutMs }); // 出错时高德返回 JSON，这里会得到 null
      if (!img) return null;
      while (maps.size >= MAP_CACHE_MAX) maps.delete(maps.keys().next().value!);
      maps.set(ck, { at: t, img });
      return img;
    },
    // 坐标（GCJ-02）查地名：所在楼宇或园区 → 路名门牌 → 最近地点；查不到返回 null
    async placeName(lat: number, lng: number): Promise<string | null> {
      const d = new Date(now() + 8 * 3600_000).toISOString().slice(0, 10);
      if (d !== day) { day = d; dayCount = 0; }
      if (dayCount >= dailyLimit) return null;
      dayCount++;
      const url = new URL("https://restapi.amap.com/v3/geocode/regeo");
      for (const [k, v] of Object.entries({ key: opts.key, location: `${lng.toFixed(6)},${lat.toFixed(6)}`, extensions: "all", radius: "200" })) url.searchParams.set(k, v);
      try {
        const body: any = await (await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) })).json();
        if (body?.status !== "1") return null;
        const g = body.regeocode, sn = g?.addressComponent?.streetNumber;
        const road = str(sn?.street) && str(sn?.number) ? str(sn.street) + str(sn.number) : "";
        const name = (str(g?.aois?.[0]?.name) || road || str(g?.pois?.[0]?.name)).replace(/[(（][^()（）]*[)）]$/, "").trim();
        return name ? name.slice(0, 60) : null;
      } catch { return null; }
    },
  };
}
