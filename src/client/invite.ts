import { BG, BRAND, dice, font, INK, loadImage, measureWith, roundRect, type Ctx } from "./canvas";
import { balancedLines, wrapLines } from "./poster-model";
import { qrMatrix } from "./qr";

const W = 720, HERO = 372, CARD_X = 36, CARD_Y = 284, SCALE = 1.5;

// 二维码：标准方格加深色定位框，只把外角稍微磨圆。试过圆点加彩色定位框，部分解码器完全识别不了
function drawQr(c: Ctx, text: string, x: number, y: number, size: number, logo: HTMLImageElement | null) {
  const m = qrMatrix(text), n = m.length, u = size / n;
  const inFinder = (r: number, k: number) => (r < 7 && (k < 7 || k >= n - 7)) || (r >= n - 7 && k < 7);
  const hole = logo ? 3 : 0, mid = (n - 1) / 2; // Logo 占 7×7 格，约 5%，在 H 级容错范围内
  const dark = "#2b1a0c";
  c.fillStyle = dark;
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) {
    if (!m[r]![k] || inFinder(r, k) || (hole && Math.abs(r - mid) <= hole && Math.abs(k - mid) <= hole)) continue;
    c.fillRect(x + k * u, y + r * u, u + 0.4, u + 0.4); // 略微重叠，避免格子间出现细缝
  }
  for (const [r, k] of [[0, 0], [0, n - 7], [n - 7, 0]] as const) {
    const fx = x + k * u, fy = y + r * u;
    roundRect(c, fx, fy, 7 * u, 7 * u, u); c.fillStyle = dark; c.fill();
    roundRect(c, fx + u, fy + u, 5 * u, 5 * u, 0.6 * u); c.fillStyle = "#fff"; c.fill();
    roundRect(c, fx + 2 * u, fy + 2 * u, 3 * u, 3 * u, 0.5 * u); c.fillStyle = dark; c.fill();
  }
  if (logo) { const s = 6.4 * u; c.drawImage(logo, x + size / 2 - s / 2, y + size / 2 - s / 2, s, s); }
}

// 邀请卡：写清是什么、哪个饭局、谁喊的、在哪一带，带二维码。返回 PNG，保证二维码边缘清晰
export async function renderInvite(p: { roomName: string; nickname: string | null; url: string; place: string | null }): Promise<Blob> {
  const logo = await loadImage("/logo.svg");
  const px = measureWith(font(58, 700))(p.roomName) <= W - 96 ? 58 : 42;
  const nameLines = balancedLines(p.roomName, W - 96, measureWith(font(px, 700)), 2);
  const QR = 372, cardW = W - CARD_X * 2, placeH = p.place ? 62 : 0, cardH = 590 + placeH, H = CARD_Y + cardH + 52;

  const cv = document.createElement("canvas");
  cv.width = W * SCALE; cv.height = H * SCALE;
  const c = cv.getContext("2d")!;
  c.scale(SCALE, SCALE); c.textBaseline = "top";
  c.fillStyle = BG; c.fillRect(0, 0, W, H);
  const g = c.createLinearGradient(0, 0, W, HERO);
  g.addColorStop(0, "#cf4600"); g.addColorStop(1, "#a83c00");
  c.fillStyle = g; c.fillRect(0, 0, W, HERO);
  dice(c, 664, 190, 110, 0.3, 0.15); dice(c, 56, 190, 110, -0.3, 0.15);

  // 品牌一行，居中
  const brandW = 48 + 14 + measureWith(font(30, 700))("饭骰") + 16 + measureWith(font(23))("今天吃什么，大家一起 roll");
  let bx = (W - brandW) / 2;
  c.fillStyle = "#fff"; c.textBaseline = "middle";
  if (logo) c.drawImage(logo, bx, 34, 48, 48);
  bx += 62; c.font = font(30, 700); c.fillText("饭骰", bx, 59);
  bx += measureWith(font(30, 700))("饭骰") + 16; c.font = font(23); c.fillText("今天吃什么，大家一起 roll", bx, 60);
  c.strokeStyle = "rgba(255,255,255,.3)"; c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(W / 2 - 60, 106); c.lineTo(W / 2 + 60, 106); c.stroke();
  c.textAlign = "center"; c.font = font(28, 500);
  c.fillText(wrapLines(p.nickname ? `${p.nickname} 喊你一起选饭` : "喊你一起选饭", W - 96, measureWith(font(28, 500)), 1)[0]!, W / 2, 144);
  c.font = font(px, 700);
  nameLines.forEach((l, k) => c.fillText(l, W / 2, (nameLines.length > 1 ? 196 : 214) + k * 52));
  c.textAlign = "left"; c.textBaseline = "top";

  c.save();
  c.shadowColor = "rgba(90,45,0,.22)"; c.shadowBlur = 30; c.shadowOffsetY = 10;
  roundRect(c, CARD_X, CARD_Y, cardW, cardH, 30); c.fillStyle = "#fff"; c.fill();
  c.restore();

  drawQr(c, p.url, (W - QR) / 2, CARD_Y + 46, QR, logo);

  c.textAlign = "center";
  c.fillStyle = INK; c.font = font(30, 700); c.fillText("长按或扫码，进来一起选", W / 2, CARD_Y + 456);
  // 定位一行：图标加地名
  if (p.place) {
    const f = font(27, 600), t = wrapLines(`${p.place}附近`, cardW - 130, measureWith(f), 1)[0]!, tw = measureWith(f)(t), pw = tw + 74;
    const px0 = (W - pw) / 2, cy = CARD_Y + 532;
    roundRect(c, px0, cy - 25, pw, 50, 25); c.fillStyle = "#ffe3bf"; c.fill();
    const ix = px0 + 33;
    c.fillStyle = "#ef6c00"; c.beginPath(); c.arc(ix, cy - 4, 9.5, Math.PI * 0.86, Math.PI * 2.14); c.lineTo(ix, cy + 14); c.closePath(); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(ix, cy - 4, 3.6, 0, Math.PI * 2); c.fill();
    c.fillStyle = BRAND; c.font = f; c.textBaseline = "middle"; c.textAlign = "left"; c.fillText(t, px0 + 52, cy + 1); c.textAlign = "center";
  }
  // 三步说明
  c.font = font(24, 500); c.textBaseline = "middle";
  const steps = ["加想吃的店", "不想吃就排除", "roll 出一家"], gap = 34;
  const w = measureWith(font(24, 500)), ws = steps.map((s) => w(s) + 32);
  let x = (W - ws.reduce((a, b) => a + b, 0) - gap * 2) / 2;
  steps.forEach((s, i) => {
    roundRect(c, x, CARD_Y + 516 + placeH, ws[i]!, 42, 21); c.fillStyle = BG; c.fill();
    c.fillStyle = BRAND; c.fillText(s, x + ws[i]! / 2, CARD_Y + 538 + placeH);
    if (i < steps.length - 1) c.fillText("›", x + ws[i]! + gap / 2, CARD_Y + 536 + placeH);
    x += ws[i]! + gap;
  });

  return new Promise((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error("图片生成失败"))), "image/png"));
}
