// Web Audio 现场合成音效（无音频文件）。不做单元测试；触发时刻计算见 reel.ts 的 tickTimes
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
const listeners = new Set<(m: boolean) => void>();

export const isMuted = () => muted;
export function initMuted(m: boolean) { muted = m; }
export function setMutedState(m: boolean) { muted = m; listeners.forEach((f) => f(m)); }
export function onMuteChange(f: (m: boolean) => void) { listeners.add(f); }

// iPhone 锁屏、来电、切后台后状态是 interrupted，不是 suspended
export const needsResume = (state: string): boolean => state !== "running" && state !== "closed";

function unlock() {
  try {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return;
    if (!ctx) {
      ctx = new AC() as AudioContext;
      master = ctx.createGain();
      master.gain.value = 0.65; // 实测峰值 0.5–0.83；设为 1 时会超过满格破音
      // 压住叠加时的峰值，音量调大后不破音
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -6; limiter.ratio.value = 12; limiter.attack.value = 0.002; limiter.release.value = 0.1;
      master.connect(limiter).connect(ctx.destination);
    }
    if (needsResume(ctx.state)) void ctx.resume().catch(() => {});
  } catch { /* 静默 */ }
}

// 点击页面任意处时创建/恢复 AudioContext
export function installUnlock() {
  for (const ev of ["pointerdown", "touchend", "click"]) document.addEventListener(ev, unlock, { passive: true });
  document.addEventListener("keydown", unlock);
}

const ready = () => !muted && ctx !== null && master !== null && ctx.state === "running";

// 单个带包络的音：起音 5ms、指数衰减，避免爆音
function blip(freq: number, at: number, dur: number, vol: number, type: OscillatorType = "sine", freqEnd?: number) {
  const c = ctx!, t0 = c.currentTime + at;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(master!);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export function playTick() {
  try { if (ready()) blip(1400, 0, 0.06, 0.6, "triangle", 900); } catch { /* 静默 */ }
}
export function playDing() {
  try {
    if (!ready()) return;
    blip(1568, 0, 0.5, 0.7);
    blip(3136, 0, 0.3, 0.2);
    blip(1976, 0.12, 0.2, 0.35, "sine", 2400);
  } catch { /* 静默 */ }
}
export function playPuff() {
  try {
    if (!ready()) return;
    const c = ctx!, t0 = c.currentTime, len = Math.floor(c.sampleRate * 0.15);
    const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf; f.type = "lowpass"; f.frequency.value = 900;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(0.25, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.15);
    src.connect(f).connect(g).connect(master!);
    src.start(t0);
  } catch { /* 静默 */ }
}

const ICON_ON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>';
const ICON_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6"/></svg>';

// 喇叭按钮：点击切换静音；onToggle 负责持久化
export function muteButton(cls: string, onToggle: (m: boolean) => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  const sync = (m: boolean) => { b.innerHTML = m ? ICON_OFF : ICON_ON; b.setAttribute("aria-label", m ? "开启声音" : "静音"); b.setAttribute("aria-pressed", String(m)); };
  sync(muted);
  onMuteChange(sync);
  b.addEventListener("click", (e) => { e.stopPropagation(); setMutedState(!muted); onToggle(muted); unlock(); if (!muted) playDing(); }); // 开声音时响一下，当场确认能听到
  return b;
}
