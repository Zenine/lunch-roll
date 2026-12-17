// 滑动窗口限流：每个 key 在 windowMs 内最多 limit 次。
export function createLimiter(o: { limit: number; windowMs: number }) {
  const hits = new Map<string, number[]>();
  return {
    // 允许返回 true 并记一次；超限返回 false（不记）
    hit(key: string, t: number): boolean {
      const recent = (hits.get(key) ?? []).filter((x) => t - x < o.windowMs);
      if (recent.length >= o.limit) { hits.set(key, recent); return false; }
      recent.push(t);
      hits.set(key, recent);
      return true;
    },
    sweep(t: number): void {
      for (const [k, v] of hits) {
        if (!v.some((x) => t - x < o.windowMs)) hits.delete(k);
      }
    },
    size: () => hits.size,
  };
}
