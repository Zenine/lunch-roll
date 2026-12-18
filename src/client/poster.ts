import { BG, BRAND, dice, font, INK, loadImage, measureWith, roundRect, type Ctx } from "./canvas";
import { balancedLines, coverCrop, splitBranch, wrapLines, type PosterModel } from "./poster-model";

const W = 720, HERO = 470, CARD_X = 36, CARD_Y = 420, SCALE = 1.5;

function drawHero(c: Ctx, m: PosterModel, photo: HTMLImageElement | null) {
  if (photo) {
    const k = coverCrop(photo.naturalWidth, photo.naturalHeight, W, HERO);
    c.drawImage(photo, k.sx, k.sy, k.sw, k.sh, 0, 0, W, HERO);
    // 顶部压暗，保证白字在任何照片上都看得清
    const g = c.createLinearGradient(0, 0, 0, 230);
    g.addColorStop(0, "rgba(0,0,0,.68)"); g.addColorStop(0.6, "rgba(0,0,0,.48)"); g.addColorStop(1, "rgba(0,0,0,0)");
    c.fillStyle = g; c.fillRect(0, 0, W, 230);
    const b = c.createLinearGradient(0, HERO - 130, 0, HERO);
    b.addColorStop(0, "rgba(36,20,6,0)"); b.addColorStop(1, "rgba(36,20,6,.3)");
    c.fillStyle = b; c.fillRect(0, HERO - 130, W, 130);
    return;
  }
  const g = c.createLinearGradient(0, 0, W, HERO);
  g.addColorStop(0, "#cf4600"); g.addColorStop(1, "#a83c00");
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
  // 店名：主名尽量一行放下，放不下再折成长度相近的两行；分店另起一行小字
  const { main, branch } = splitBranch(m.shopName);
  const namePx = [58, 52, 46, 42].find((px) => measureWith(font(px, 700))(main) <= inner) ?? 46;
  const nameLines = balancedLines(main, inner, measureWith(font(namePx, 700)), 2);
  const nameLH = Math.round(namePx * 1.26);
  const branchLine = wrapLines(branch, inner, measureWith(font(28)), 1)[0] ?? "";
  const addrLines = balancedLines(m.address, inner - 34, measureWith(font(26)), 2);

  // 先排版算高度
  let y = CARD_Y + 54;
  const nameY = y; y += nameLines.length * nameLH;
  const branchY = y; y += branchLine ? 42 : 0;
  y += 16;
  const statY = y; y += m.stats.length ? 92 + 12 : 0;
  const distY = y; y += m.distance ? 84 + 12 : 0;
  const addrY = y + 8; y += addrLines.length ? 8 + addrLines.length * 38 : 0;
  const cutY = y + 26;
  const footY = cutY + 28;
  const cardH = footY + 36 + 24 - CARD_Y;
  const H = CARD_Y + cardH + 86;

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
  c.save();
  c.shadowColor = "rgba(0,0,0,.4)"; c.shadowBlur = 8; c.shadowOffsetY = 2;
  c.fillStyle = "#fff"; c.font = font(23, 500); c.fillText("饭骰", tx, 32);
  c.font = font(roomPx, 700);
  wrapLines(m.roomName, tw, measureWith(font(roomPx, 700)), 2).forEach((l, k) => c.fillText(l, tx, 62 + k * 40));
  c.restore();

  // 白卡压住照片下沿，做成票根样式。缺口和卡片画成同一条轮廓，投影才不会露出圆斑
  const R = 30, N = 15, x1 = CARD_X + cardW, y1 = CARD_Y + cardH;
  c.save();
  c.shadowColor = "rgba(90,45,0,.22)"; c.shadowBlur = 30; c.shadowOffsetY = 10;
  c.beginPath();
  c.moveTo(CARD_X + R, CARD_Y);
  c.arcTo(x1, CARD_Y, x1, CARD_Y + R, R);
  c.lineTo(x1, cutY - N); c.arc(x1, cutY, N, -Math.PI / 2, Math.PI / 2, true);
  c.arcTo(x1, y1, x1 - R, y1, R);
  c.arcTo(CARD_X, y1, CARD_X, y1 - R, R);
  c.lineTo(CARD_X, cutY + N); c.arc(CARD_X, cutY, N, Math.PI / 2, -Math.PI / 2, true);
  c.arcTo(CARD_X, CARD_Y, CARD_X + R, CARD_Y, R);
  c.closePath(); c.fillStyle = "#fff"; c.fill();
  c.restore();
  c.save();
  c.setLineDash([9, 9]); c.strokeStyle = "#e3c9ab"; c.lineWidth = 2;
  c.beginPath(); c.moveTo(CARD_X + 28, cutY); c.lineTo(CARD_X + cardW - 28, cutY); c.stroke();
  c.restore();

  // 徽章骑在卡片上沿
  c.font = font(27, 700);
  const badge = "今天吃这家", bw = c.measureText(badge).width + 48;
  roundRect(c, x - 3, CARD_Y - 30, bw + 6, 60, 30); c.fillStyle = "#fff"; c.fill();
  roundRect(c, x, CARD_Y - 27, bw, 54, 27); c.fillStyle = "#c84a00"; c.fill();
  c.fillStyle = "#fff"; c.textBaseline = "middle"; c.fillText(badge, x + 24, CARD_Y + 1);

  // 评分、人均：平分整行
  const gap = 12, sw = (inner - gap * (m.stats.length - 1)) / Math.max(1, m.stats.length);
  m.stats.forEach((k, i) => {
    const sx = x + i * (sw + gap);
    roundRect(c, sx, statY, sw, 92, 18); c.fillStyle = "#f8f2e9"; c.fill();
    c.strokeStyle = "#ebdfce"; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = "#6b5f52"; c.font = font(25); c.fillText(k.label, sx + 22, statY + 47);
    c.fillStyle = INK; c.font = font(38, 700); c.textAlign = "right"; c.fillText(k.value, sx + sw - 22, statY + 48); c.textAlign = "left";
  });
  // 距离：整行橙底，地名和数字都放大
  if (m.distance) {
    roundRect(c, x, distY, inner, 84, 18); c.fillStyle = "#ffe3bf"; c.fill();
    c.strokeStyle = "#f0bd80"; c.lineWidth = 1.5; c.stroke();
    c.fillStyle = BRAND; c.font = font(38, 700); c.textAlign = "right"; c.fillText(m.distance.value, x + inner - 22, distY + 43);
    const left = inner - 44 - c.measureText(m.distance.value).width - 20;
    c.textAlign = "left"; c.font = font(26); c.fillText("距", x + 22, distY + 43);
    c.font = font(30, 700); c.fillText(wrapLines(m.distance.from, left - 34, measureWith(font(30, 700)), 1)[0] ?? "", x + 56, distY + 43);
  }
  c.textBaseline = "top";

  c.fillStyle = INK; c.font = font(namePx, 700);
  nameLines.forEach((l, i) => c.fillText(l, x, nameY + i * nameLH));
  if (branchLine) { c.fillStyle = "#6b5f52"; c.font = font(28); c.fillText(branchLine, x, branchY + 4); }
  if (addrLines.length) {
    // 定位针
    c.fillStyle = "#ef6c00"; c.beginPath(); c.arc(x + 11, addrY + 12, 10, Math.PI, 0);
    c.quadraticCurveTo(x + 20, addrY + 20, x + 11, addrY + 30); c.quadraticCurveTo(x + 2, addrY + 20, x + 1, addrY + 12); c.fill();
    c.fillStyle = "#fff"; c.beginPath(); c.arc(x + 11, addrY + 12, 4, 0, Math.PI * 2); c.fill();
    c.fillStyle = "#5f5f59"; c.font = font(26);
    addrLines.forEach((l, i) => c.fillText(l, x + 34, addrY + i * 38));
  }
  // 底部左右分开：谁 roll 的、哪一天
  c.fillStyle = "#6e553d"; c.font = font(25);
  const dayW = c.measureText(m.day).width;
  c.fillText(wrapLines(m.footer, inner - dayW - 20, measureWith(font(25)), 1)[0] ?? "", x, footY);
  c.textAlign = "right"; c.fillText(m.day, x + inner, footY);
  c.textAlign = "center"; c.font = font(23);
  c.fillText("今天吃什么？大家一起 roll", W / 2, CARD_Y + cardH + 30); c.textAlign = "left";

  return new Promise((ok, fail) => cv.toBlob((b) => (b ? ok(b) : fail(new Error("图片生成失败"))), "image/jpeg", 0.9));
}
