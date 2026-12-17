// 彩纸粒子的纯函数：暖橙庆典配色、左右两侧斜向上喷射（不糊住中奖店名）
export const CONFETTI_COLORS = ["#ef6c00", "#ffb300", "#ffd54f", "#ff7043", "#fff3e0", "#26a69a"];
export type Shape = "rect" | "ribbon" | "dot";
export type Particle = { x: number; y: number; vx: number; vy: number; r: number; vr: number; tilt: number; vt: number; s: number; c: string; shape: Shape };
export type Box = { left: number; right: number; top: number; bottom: number };

export const shapeFor = (u: number): Shape => (u < 0.34 ? "rect" : u < 0.67 ? "ribbon" : "dot");

export function makeParticles(win: Box, count = 90, rand: () => number = Math.random): Particle[] {
  const y = (win.top + win.bottom) / 2;
  return Array.from({ length: count }, (_, i) => {
    const leftSide = i % 2 === 0;
    const up = 7 + rand() * 8;
    const out = 1 + rand() * 6;
    return {
      x: leftSide ? win.left : win.right, y,
      vx: leftSide ? -out + rand() * 2 : out - rand() * 2, vy: -up,
      r: rand() * Math.PI * 2, vr: (rand() - 0.5) * 0.3,
      tilt: rand() * Math.PI * 2, vt: 0.12 + rand() * 0.2,
      s: 5 + rand() * 6, c: CONFETTI_COLORS[Math.floor(rand() * CONFETTI_COLORS.length)]!,
      shape: shapeFor(rand()),
    };
  });
}
