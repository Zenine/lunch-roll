import { BG, BRAND, dice, font, INK, loadImage, measureWith, roundRect, type Ctx } from "./canvas";
import { coverCrop, wrapLines, type PosterModel } from "./poster-model";

const W = 720, HERO = 470, CARD_X = 36, CARD_Y = 420, SCALE = 1.5;

function drawHero(c: Ctx, m: PosterModel, photo: HTMLImageElement | null) {
  if (photo) {
    const k = coverCrop(photo.naturalWidth, photo.naturalHeight, W, HERO);
    c.drawImage(photo, k.sx, k.sy, k.sw, k.sh, 0, 0, W, HERO);
    // 顶部压暗，保证白字在任何照片上都看得清
    const g = c.createLinearGradient(0, 0, 0, 230);
    g.addColorStop(0, "rgba(0,0,0,.68)"); g.addColorStop(0.6, "rgba(0,0,0,.48)"); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.fillRect(0, 0, W, 230);
    return;
  }
  const g = c.createLinearGradient(0, 0, W, HERO);
  g.addColorStop(0, "#d95300"); g.addColorStop(1, "#b54200");
  c.fillStyle = g; c.fillRect(0, 0, W, HERO);
  dice(c, 610, 300, 170, 0.3, 0.16); dice(c, 96, 330, 110, -0.35, 0.14); dice(c, 560, 120, 64, -0.2, 0.12);
  c.fillStyle = "#fff"; c.font = font(170, 700); c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(m.avatar.text, W / 2, 272);
  c.textAlign = "left"; c.textBaseline = "top";
}

// 画结果图片（Canvas），返回 JPEG Blob。只能画同源图片，照片须先经本站中转，否则画布被污染无法导出
export async function renderPoster(m: PosterModel, photo: HTMLImageElement | null = null): Promise<Blob> {
  const logo = await loadImage("/logo.svg");

  const cardW = W - CARD_X * 2, x = CARD_X + 36, inner = cardW - 72;
  const nameLines = wrapLines(m.shopName, inner, measureWith(font(50, 700)), 3);
  const addrLines = wrapLines(m.address, inner - 34, measureWith(font(26)), 2);
  const footLines = wrapLines(m.footer, inner, measureWith(font(25)), 2);
  // 指标胶囊：一行放不下就换行
  const chipW = measureWith(font(26, 500));
  const chips: { t: string; x: number; row: number; w: number }[] = [];
  let cx = 0, row = 0;
  for (const t of m.chips) {
    const w = chipW(t) + 36;
    if (cx && cx + w > inner) { cx = 0; row++; }
    chips.push({ t, x: cx, row, w }); cx += w + 12;
  }

  // 先排版算高度
  let y = CARD_Y + 58;
  const nameY = y; y += nameLines.length * 64 + 14;
  const chipY = y; y += chips.length ? (row + 1) * 56 + 8 : 0;
  const addrY = y + 6; y += addrLines.length ? 6 + addrLines.length * 38 : 0;
  const cutY = y + 30;
  const footY = cutY + 28;
  const cardH = footY + footLines.length * 36 + 24 - CARD_Y;
  const H = CARD_Y + cardH + 92;

  const cv = document.createElement("canvas");
  cv.width = W * SCALE; cv.height = H * SCALE;
  const c = cv.getContext("2d")!;
  c.scale(SCALE, SCALE);
  c.textBaseline = "top";
  c.fillStyle = BG; c.fillRect(0, 0, W, H);
  drawHero(c, m, photo);

  // 顶部：饭局名作主标题，品牌放在它上面一行；名字长就缩小字号并折成两行
  const tx = logo ? 128 : 36, tw = W - 36 - tx;
  const big = measureWith(font(44, 700))(m.roomName) <= tw;
  const roomPx = big ? 44 : 32;
  if (logo) c.drawImage(logo, 36, 34, 76, 76);
  c.fillStyle = "#fff"; c.font = font(23, 500); c.fillText("饭骰", tx, 32);
  c.font = font(roomPx, 700);
  wrapLines(m.roomName, tw, measureWith(font(roomPx, 700)), 2).forEach((l, k) => c.fillText(l, tx, 62 + k * 40));

  // 白卡压住照片下沿，做成票根样式
  c.save();
  c.shadowColor = "rgba(90,45,0,.22)"; c.shadowBlur = 30; c.shadowOffsetY = 10;
  roundRect(c, CARD_X, CARD_Y, cardW, cardH, 30); c.fillStyle = "#fff"; c.fill();
  c.restore();
  c.fillStyle = BG;
  for (const nx of [CARD_X, CARD_X + cardW]) { c.beginPath(); c.arc(nx, cutY, 15, 0, Math.PI * 2); c.fill(); }
  c.save();
  c.setLineDash([9, 9]); c.strokeStyle = "#e3c9ab"; c.lineWidth = 2;
  c.beginPath(); c.moveTo(CARD_X + 28, cutY); c.lineTo(CARD_X + cardW - 28, cutY); c.stroke();
  c.restore();

  // 徽章骑在卡片上沿
  c.font = font(27, 700);
  const badge = "今天吃这家", bw = c.measureText(badge).width + 48;
  roundRect(c, x, CARD_Y - 27, bw, 54, 27); c.fillStyle = "#c84b00"; c.fill();
  c.fillStyle = "#fff"; c.textBaseline = "middle"; c.fillText(badge, x + 24, CARD_Y + 1);

  c.font = font(26, 500);
  for (const k of chips) {
    const top = chipY + k.row * 56;
    roundRect(c, x + k.x, top, k.w, 44, 22); c.fillStyle = BG; c.fill();
    c.fillStyle = BRAND; c.fillText(k.t, x + k.x + 18, top + 23);
  }
  c.textBaseline = "top";

  c.fillStyle = INK; c.font = font(50, 700);
  nameLines.forEach((l, i) => c.fillText(l, x, nameY + i * 64));
  if (addrLines.length) {
    // 定位针
    c.fillStyle = "#ef6c00"; c.beginPath(); c.arc(x + 11, addrY + 12, 10, Math.PI, 0);
    c.quadraticCurveTo(x + 20, addrY + 20, x + 11, addrY + 30); c.quadraticCurveTo(x + 2, addrY + 20, x + 1, addrY + 12); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(x + 11, addrY + 12, 4, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#5f5f59"; c.font = font(26);
    addrLines.forEach((l, i) => c.fillText(l, x + 34, addrY + i * 38));
  }
  c.fillStyle = "#7a5a3a"; c.font = font(25);
  footLines.forEach((l, i) => c.fillText(l, x, footY + i * 36));
  c.textAlign = "center"; c.font = font(23);
  c.fillText("今天吃什么？大家一起 roll", W / 2, CARD_Y + cardH + 34); c.textAlign = "left";

  return new Promise((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error("图片生成失败"))), "image/jpeg", 0.9));
}
