import { wrapLines, type PosterModel } from "./poster-model";

const W = 720, PAD = 48, SCALE = 1.5;
const FONT = '"PingFang SC","Hiragino Sans GB","Microsoft YaHei","Noto Sans CJK SC",sans-serif';
const font = (px: number, weight = 400) => `${weight} ${px}px ${FONT}`;

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// 画结果图片（Canvas），返回 PNG Blob；只用同源 logo，不画外链图片，避免画布被污染无法导出
export async function renderPoster(m: PosterModel): Promise<Blob> {
  const logo = await loadImage("/logo.svg");
  const probe = document.createElement("canvas").getContext("2d")!;
  const measureWith = (f: string) => (s: string) => { probe.font = f; return probe.measureText(s).width; };

  const cardX = PAD, cardW = W - PAD * 2, inner = cardW - 64, textX = cardX + 32;
  const nameLines = wrapLines(m.shopName, inner, measureWith(font(52, 700)), 2);
  const metaLines = wrapLines(m.meta, inner, measureWith(font(28)), 2);
  const addrLines = wrapLines(m.address, inner, measureWith(font(26)), 2);

  // 先排版算高度
  const cardY = 176;
  let y = cardY + 32;
  const badgeY = y; y += 44 + 28;
  const avatarY = y; y += 120 + 28;
  const nameY = y; y += nameLines.length * 66;
  const metaY = y + 8; y += 8 + metaLines.length * 40;
  const addrY = y + 4; y += addrLines.length ? 4 + addrLines.length * 38 : 0;
  const cardH = y + 32 - cardY;
  const H = cardY + cardH + 40 + 34 + PAD;

  const cv = document.createElement("canvas");
  cv.width = W * SCALE; cv.height = H * SCALE;
  const c = cv.getContext("2d")!;
  c.scale(SCALE, SCALE);
  c.textBaseline = "top";

  const bg = c.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#fff6e8"); bg.addColorStop(1, "#ffe6c2");
  c.fillStyle = bg; c.fillRect(0, 0, W, H);

  // 顶部：logo + 站名 + 饭局名
  if (logo) c.drawImage(logo, PAD, PAD, 64, 64);
  const headX = logo ? PAD + 80 : PAD;
  c.fillStyle = "#b54200"; c.font = font(30, 700); c.fillText("饭骰", headX, PAD + 2);
  c.fillStyle = "#5f5f59"; c.font = font(24);
  c.fillText(wrapLines(m.roomName, W - headX - PAD, measureWith(font(24)), 1)[0] ?? "", headX, PAD + 40);

  // 白卡
  c.save();
  c.shadowColor = "rgba(239,108,0,.22)"; c.shadowBlur = 28; c.shadowOffsetY = 10;
  roundRect(c, cardX, cardY, cardW, cardH, 28); c.fillStyle = "#fff"; c.fill();
  c.restore();

  // 徽章
  c.font = font(24, 700);
  const badge = "今天吃这家";
  const bw = c.measureText(badge).width + 40;
  roundRect(c, textX, badgeY, bw, 44, 22); c.fillStyle = "#c84b00"; c.fill();
  c.fillStyle = "#fff"; c.fillText(badge, textX + 20, badgeY + 9);

  // 首字色块
  roundRect(c, textX, avatarY, 120, 120, 24); c.fillStyle = m.avatar.color; c.fill();
  c.fillStyle = "#fff"; c.font = font(60, 700); c.textAlign = "center";
  c.fillText(m.avatar.text, textX + 60, avatarY + 28); c.textAlign = "left";

  c.fillStyle = "#1f1f1c"; c.font = font(52, 700);
  nameLines.forEach((l, i) => c.fillText(l, textX, nameY + i * 66));
  c.fillStyle = "#3d3d38"; c.font = font(28);
  metaLines.forEach((l, i) => c.fillText(l, textX, metaY + i * 40));
  c.fillStyle = "#5f5f59"; c.font = font(26);
  addrLines.forEach((l, i) => c.fillText(l, textX, addrY + i * 38));

  // 底部
  c.fillStyle = "#7a5a3a"; c.font = font(24); c.textAlign = "center";
  c.fillText(m.footer, W / 2, cardY + cardH + 40); c.textAlign = "left";

  return new Promise((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error("图片生成失败"))), "image/png"));
}
