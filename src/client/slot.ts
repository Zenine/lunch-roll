import { buildReel, reelProgress, soloOffset, SOLO_DELAY_MS, stopOffset, tickTimes } from "./reel";
import { makeParticles, type Box } from "./confetti";
import { splitBranch } from "./poster-model";
import { muteButton, playTick, playDing, playPuff } from "./sound";

let onMuteToggle: (m: boolean) => void = () => {};
export const setMuteToggleHandler = (f: (m: boolean) => void) => { onMuteToggle = f; };

export const SPIN_MS = 3000;
const ITEM_H = 88;

export type SlotShop = { id: number; name: string; photoUrl: string | null };
type Opts = { candidates: SlotShop[]; winner: SlotShop; logo: (s: SlotShop) => HTMLElement };

const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function el(tag: string, cls: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function row(shop: SlotShop | null, logo: Opts["logo"]): HTMLElement {
  const r = el("div", "slot-item");
  if (shop) {
    const { main, branch } = splitBranch(shop.name);
    const text = el("div", "slot-text");
    text.append(el("div", "slot-name", main));
    if (branch) text.append(el("div", "slot-branch", branch));
    r.append(logo(shop), text);
  }
  return r;
}

// 彩纸：单个 canvas，从转盘窗口左右两侧斜向上喷出，约 2.4 秒后自行移除并停止 rAF
function confetti(host: HTMLElement, box: Box): () => void {
  const canvas = document.createElement("canvas");
  canvas.className = "slot-confetti";
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = host.clientWidth, hgt = host.clientHeight;
  canvas.width = w * dpr; canvas.height = hgt * dpr;
  host.append(canvas);
  const ctx = canvas.getContext("2d")!;
  ctx.scale(dpr, dpr);
  const parts = makeParticles(box, 90);
  const start = performance.now();
  let raf = 0, dead = false;
  const stop = () => { dead = true; cancelAnimationFrame(raf); canvas.remove(); };
  const tick = (now: number) => {
    if (dead) return;
    const t = now - start;
    if (t > 2400) return stop();
    ctx.clearRect(0, 0, w, hgt);
    ctx.globalAlpha = Math.min(1, (2400 - t) / 700);
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy; p.vy += 0.34; p.vx *= 0.985; p.r += p.vr; p.tilt += p.vt;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.scale(1, Math.cos(p.tilt)); // 模拟纸片 3D 翻滚
      ctx.fillStyle = p.c;
      if (p.shape === "dot") { ctx.beginPath(); ctx.arc(0, 0, p.s / 3, 0, Math.PI * 2); ctx.fill(); }
      else if (p.shape === "ribbon") ctx.fillRect(-p.s * 1.1, -1.2, p.s * 2.2, 2.4);
      else ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      ctx.restore();
    }
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  return stop;
}

// 播放转盘动画，点击（停稳后）关闭时 resolve
export function playSlot(o: Opts): Promise<void> {
  return new Promise((resolve) => {
    const overlay = el("div", "slot-overlay");
    const title = el("div", "slot-title", "");
    const win = el("div", "slot-window");
    const finalText = "今天吃这家"; // 店名已在卡片里完整显示，不再重复
    let raf = 0, tickTimer = 0, stopConfetti: (() => void) | null = null, closable = false;
    const close = () => {
      cancelAnimationFrame(raf);
      clearTimeout(tickTimer);
      stopConfetti?.();
      overlay.remove();
      resolve();
    };
    overlay.addEventListener("click", () => { if (closable) close(); });
    const skip = el("button", "slot-skip", "跳过");
    skip.addEventListener("click", (e) => { e.stopPropagation(); close(); });
    const mute = muteButton("slot-mute", (m) => onMuteToggle(m));
    const corner = el("div", "slot-corner");
    corner.append(mute, skip);

    if (reduced()) {
      overlay.classList.add("slot-reduced");
      win.append(row(o.winner, o.logo));
      title.textContent = finalText;
      overlay.append(win, title, el("div", "slot-hint", "点击任意处关闭"), corner);
      document.body.append(overlay);
      closable = true;
      playDing();
      return;
    }

    const { items, stopIndex } = buildReel(o.candidates.map((s) => s.id), o.winner.id, { minLength: 40 });
    const byId = new Map(o.candidates.map((s) => [s.id, s]));
    byId.set(o.winner.id, o.winner);
    const reel = el("div", "slot-reel");
    reel.append(row(null, o.logo), ...items.map((id) => row(byId.get(id) ?? o.winner, o.logo)));
    win.append(reel, el("div", "slot-shade"));
    title.textContent = "roll 中…";
    overlay.append(win, title, el("div", "slot-hint", ""), corner);
    document.body.append(overlay);

    const total = stopOffset(stopIndex, ITEM_H);
    const start = performance.now();
    const ticks = tickTimes(stopIndex, SPIN_MS);
    let ti = 0;
    const tickLoop = () => {
      const el = performance.now() - start;
      while (ti < ticks.length && ticks[ti]! <= el) { if (ticks[ti]! > el - 80) playTick(); ti++; }
      if (ti < ticks.length) tickTimer = window.setTimeout(tickLoop, Math.max(4, ticks[ti]! - el));
    };
    tickLoop();
    const frame = (now: number) => {
      const t = (now - start) / SPIN_MS;
      reel.style.transform = `translate3d(0,${-total * reelProgress(t)}px,0)`;
      if (t < 1) { raf = requestAnimationFrame(frame); return; }
      win.classList.add("landed");
      reel.children[stopIndex + 1]?.classList.add("slot-win");
      setTimeout(() => {
        reel.style.transform = `translate3d(0,${soloOffset(stopIndex, ITEM_H)}px,0)`;
        win.classList.add("solo");
      }, SOLO_DELAY_MS);
      title.textContent = finalText;
      title.classList.add("show");
      if (typeof navigator.vibrate === "function") navigator.vibrate(60);
      playDing();
      setTimeout(playPuff, 120);
      const wr = win.getBoundingClientRect();
      stopConfetti = confetti(overlay, { left: wr.left, right: wr.right, top: wr.top, bottom: wr.bottom });
      setTimeout(() => { closable = true; (overlay.querySelector(".slot-hint") as HTMLElement).textContent = "点击任意处关闭"; }, 600);
    };
    raf = requestAnimationFrame(frame);
  });
}
