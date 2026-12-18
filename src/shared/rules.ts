export type HistoryItem = { date: string; shopId: number };

export function beijingDate(now: Date): string {
  return new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);
}

export function candidateShopIds(shopIds: number[], excludedIds: number[]): number[] {
  const ex = new Set(excludedIds);
  return shopIds.filter((id) => !ex.has(id));
}

// 重 roll 时避开刚才的结果；候选不足 3 家不避开，否则两家会来回切换、没有随机可言。
export function rerollCandidates(cands: number[], lastId: number | null): number[] {
  return lastId === null || cands.length < 3 ? cands : cands.filter((id) => id !== lastId);
}

// 多次吃过时按最近一次计，不叠乘。
export function recencyWeight(shopId: number, history: HistoryItem[], today: string): number {
  let min = Infinity;
  for (const h of history) {
    if (h.shopId !== shopId) continue;
    const d = daysBetween(h.date, today);
    if (d >= 1 && d < min) min = d;
  }
  if (min === 1) return 0.2;
  if (min === 2) return 0.5;
  if (min === 3) return 0.8;
  return 1;
}

export function pickWeighted(ids: number[], weights: number[], rand: () => number): number {
  const total = weights.reduce((s, w) => s + w, 0);
  if (ids.length === 0 || total <= 0) throw new Error("no candidates");
  const target = rand() * total;
  let acc = 0;
  let last = ids[0]!;
  for (let i = 0; i < ids.length; i++) {
    if (weights[i]! <= 0) continue;
    acc += weights[i]!;
    last = ids[i]!;
    if (target < acc) return last;
  }
  return last;
}
