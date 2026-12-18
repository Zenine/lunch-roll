// 结果图片与邀请卡共用的画布工具
export const BG = "#fff3e0", INK = "#1f1f1c", BRAND = "#a83c00";
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
export const font = (px: number, weight = 400) => `${weight} ${px}px ${FONT}`;
export type Ctx = CanvasRenderingContext2D;

let probe: Ctx | null = null;
export const measureWith = (f: string) => (s: string): number => {
  probe ??= document.createElement("canvas").getContext("2d")!;
  probe.font = f;
  return probe.measureText(s).width;
};

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });
}

export function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// 五点骰子，背景装饰
export function dice(c: Ctx, x: number, y: number, size: number, angle: number, alpha: number) {
  c.save();
  c.translate(x, y); c.rotate(angle); c.globalAlpha = alpha;
  roundRect(c, -size / 2, -size / 2, size, size, size * 0.2); c.fillStyle = "#fff"; c.fill();
  c.fillStyle = "#ef6c00";
  for (const [dx, dy] of [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]] as const) {
    c.beginPath(); c.arc(dx * size * 0.25, dy * size * 0.25, size * 0.09, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}
