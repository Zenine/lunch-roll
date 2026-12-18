import qrcode from "qrcode-generator";

// 二维码矩阵（qrcode-generator，MIT）。用最高容错 H，中间放得下 Logo
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, "H");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}
