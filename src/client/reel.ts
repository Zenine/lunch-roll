// 老虎机转盘的纯函数：序列生成、停止位置、速度曲线、他人结果是否播放

export type ReelOpts = { minLength?: number; rand?: () => number; visible?: number };

// 生成滚动序列：以结果为中心，向后补 2 格、向前补到 minLength-1 格；
// 任意连续 visible（默认 3，即窗口可见格数）格互不相同；候选数 n 小于 visible 时只保证相邻不同（n=1 时只能重复）
export function buildReel(ids: number[], winnerId: number, opts: ReelOpts = {}): { items: number[]; stopIndex: number } {
  const minLength = opts.minLength ?? 30;
  const rand = opts.rand ?? Math.random;
  const pool = [...new Set(ids)];
  if (!pool.includes(winnerId)) pool.push(winnerId);
  const w = Math.min(opts.visible ?? 3, pool.length); // 实际需要互不相同的窗口大小
  const pick = (avoid: number[]): number => {
    const c = pool.filter((x) => !avoid.includes(x));
    const src = c.length ? c : pool;
    return src[Math.min(src.length - 1, Math.floor(rand() * src.length))]!;
  };
  const items = [winnerId];
  const near = w - 1;
  for (let i = 0; i < 2; i++) items.push(pick(near ? items.slice(-near) : []));
  while (items.length < minLength + 2) items.unshift(pick(near ? items.slice(0, near) : []));
  return { items, stopIndex: items.length - 3 };
}

// 停止位置：窗口显示 1 项，第 stopIndex 项对齐窗口需要上移的像素
export function stopOffset(stopIndex: number, itemHeight: number): number {
  return stopIndex * itemHeight;
}

// 位置进度 t∈[0,1] → [0,1]：前 15% 二次加速，之后三次缓出，速度在衔接处连续
export function reelProgress(t: number, accelEnd = 0.15): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const a = accelEnd;
  const pa = (3 * a) / (2 + a);
  if (t < a) return pa * (t / a) ** 2;
  const s = (t - a) / (1 - a);
  return pa + (1 - pa) * (1 - (1 - s) ** 3);
}

// 本机“已看过”记录的键：房间 + 日期 + 重 roll 次数
export const seenKey = (roomId: string, roundDate: string, rerollCount: number) => `${roomId}:${roundDate}:${rerollCount}`;

type Res = { shopId: number; rolledBy: string; rerollCount: number };

// 是否播放动画：有结果、本机没看过、页面在前台
export function shouldPlayResult(p: { result: Res | null; seen: boolean; hidden: boolean }): boolean {
  return !!p.result && !p.seen && !p.hidden;
}

// 滚动音触发时刻：第 k 项（k=1..count）经过窗口的时间（毫秒），按 reelProgress 位置曲线二分求解，随减速变疏
export function tickTimes(count: number, durationMs: number): number[] {
  const out: number[] = [];
  for (let k = 1; k <= count; k++) {
    let lo = 0, hi = 1;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (reelProgress(mid) * count < k) lo = mid; else hi = mid;
    }
    out.push(hi * durationMs);
  }
  return out;
}

// 定格后上下相邻格淡出收起的延迟（毫秒）
export const SOLO_DELAY_MS = 200;

// 定格后窗口收成一格高：结果格原在窗口中间格，整体再上移一格高，让它对齐收拢后的窗口
export function soloOffset(stopIndex: number, itemHeight: number): number {
  return -(stopOffset(stopIndex, itemHeight) + itemHeight);
}
