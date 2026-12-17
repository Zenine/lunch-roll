import { distanceTag, isFarShop } from "./distance";
import { RADII, radiusKm, nextRadius, noResultHint } from "../shared/radius";
import { createMemory } from "./memory";
import { avatarFor } from "./avatar";
import { parseApiResponse } from "./api";
import { qrSvg } from "./qr";
import { playSlot, setMuteToggleHandler } from "./slot";
import { muteButton, initMuted, installUnlock } from "./sound";
import { seenKey, shouldPlayResult } from "./reel";
import { inviteShareData, resultShareText, shareTitle } from "../shared/share";
import { posterModel, posterFileName } from "./poster-model";
import { renderPoster } from "./poster";
import type { ShopInput, Shop } from "../server/db";
import type { AmapPoi } from "../server/amap";

const memory = createMemory(localStorage);
const app = document.getElementById("app")!;
initMuted(memory.isMuted());
installUnlock();
setMuteToggleHandler((m) => memory.setMuted(m));

type RoomState = {
  room: { id: string; name: string; center: { lat: number; lng: number }; rerollsPerDay: null; radiusM: number };
  today: string; shops: Shop[]; excluded: number[]; excludedBy: Record<number, string[]>; myExcluded: number[];
  result: { shopId: number; rolledBy: string; rerollCount: number } | null; members: string[];
};

function h(tag: string, props: Record<string, any> = {}, ...kids: (Node | string | null | undefined)[]): HTMLElement {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids) if (kid !== null && kid !== undefined) el.append(kid);
  return el;
}

function fill(el: Element, ...kids: (Node | string | null | undefined)[]) {
  el.replaceChildren(...(kids.filter((k) => k !== null && k !== undefined) as (Node | string)[]));
}

async function api(method: string, path: string, body?: unknown, memberId?: string | null): Promise<any> {
  let res: Response, text: string;
  try {
    res = await fetch(path, {
      method,
      headers: { "content-type": "application/json", ...(memberId ? { "X-Member-Id": memberId } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    text = await res.text();
  } catch { throw new Error("服务暂不可用"); }
  return parseApiResponse(res.status, text);
}

// 定位：成功则更新本机记录；失败时沿用记录
function refreshLocation(): Promise<void> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve();
    navigator.geolocation.getCurrentPosition(
      (p) => { memory.setLocation({ lat: p.coords.latitude, lng: p.coords.longitude, at: Date.now() }); resolve(); },
      () => resolve(),
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 },
    );
  });
}

// 当前饭局中心点（GCJ-02），无本机定位时用来显示“距中心”
let currentCenter: { lat: number; lng: number } | null = null;
let currentRadius = 2000;

function logo(s: { name: string; photoUrl: string | null }): HTMLElement {
  const a = avatarFor(s.name);
  const fallback = () => h("div", { class: "logo", style: `background:${a.color}` }, a.text);
  if (!s.photoUrl) return fallback();
  const img = h("img", { class: "logo", src: s.photoUrl.replace(/^http:\/\//i, "https://"), alt: "", loading: "lazy" }) as HTMLImageElement;
  img.addEventListener("error", () => img.replaceWith(fallback()));
  return img;
}

function shopMeta(s: { address: string; rating: number | null; cost: number | null; lat: number | null; lng: number | null }, radiusM = currentRadius): HTMLElement[] {
  const bits: string[] = [];
  if (s.rating !== null) bits.push(`评分 ${s.rating}`);
  if (s.cost !== null) bits.push(`人均 ${s.cost} 元`);
  if (s.lat === null || s.lng === null) bits.push("手动添加·无位置");
  else {
    const d = distanceTag(s, memory.getLocation(), currentCenter);
    if (d) bits.push(d);
    if (isFarShop(s, currentCenter, radiusM)) bits.push("较远");
  }
  const out: HTMLElement[] = [];
  if (bits.length) out.push(h("div", { class: "line meta" }, bits.join(" · ")));
  if (s.address) out.push(h("div", { class: "line" }, s.address));
  return out;
}

// 地址或地标输入框：调用服务端高德输入提示，选中候选即得 GCJ-02 中心点
type Tip = { name: string; address: string; gcjLat: number; gcjLng: number };
function addressPicker(onPick: (t: Tip) => void): HTMLElement {
  const box = h("div", { class: "panel" });
  const input = h("input", { type: "text", placeholder: "输入地址或地标，如：西湖文化广场", maxlength: 50 }) as HTMLInputElement;
  const list = h("div");
  const search = async () => {
    const kw = input.value.trim();
    if (!kw) return;
    fill(list, loadingLine("搜索中…"));
    try {
      const r = await api("GET", `/api/geo/tips?q=${encodeURIComponent(kw)}`);
      const tips = r.tips as Tip[];
      fill(list, ...(tips.length ? tips.map((t) => h("div", { class: "sub-row" }, h("div", { class: "info" },
        h("div", { class: "name" }, t.name), t.address ? h("div", { class: "line" }, t.address) : null,
        h("div", { class: "actions" }, h("button", { class: "small primary", onclick: () => onPick(t) }, "选这里")))))
        : [h("div", { class: "muted" }, "没找到，换个关键词试试")]));
    } catch (e) { fill(list, h("div", { class: "err" }, (e as Error).message)); }
  };
  input.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") search(); });
  fill(box, h("div", { class: "row" }, input, h("button", { onclick: search }, "查找")), list);
  return box;
}

// 复制文本：优先 clipboard，失败时选中 input 并提示长按复制
async function copyText(text: string, input: HTMLInputElement | null): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* 回落 */ }
  if (input) { input.focus(); input.select(); input.setSelectionRange(0, text.length); }
  return false;
}
const canShare = (data: ShareData) => typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare(data));
async function nativeShare(data: ShareData) {
  try { await navigator.share(data); } catch { /* 用户取消 */ }
}

function drawerHead(title: string, close: () => void): HTMLElement {
  return h("div", { class: "row drawer-head" }, h("h1", { style: "flex:1" }, title), h("button", { onclick: close }, "关闭"));
}
const SVG_EMPTY = '<svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="#ef6c00" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 22h34c0 9-7 16-17 16S7 31 7 22Z"/><path d="M15 42h18"/><path d="M17 14c0-3 3-3 3-6M25 14c0-3 3-3 3-6M33 14c0-3 3-3 3-6"/></svg>';
const SVG_CHEVRON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';
function svgSpan(cls: string, svg: string): HTMLElement { const w = h("span", { class: cls }); w.innerHTML = svg; return w; }
const loadingLine = (text: string) => h("div", { class: "muted loading-line" }, h("span", { class: "spinner", "aria-hidden": "true" }), text);
function emptyShops(): HTMLElement {
  return h("div", { class: "empty" }, svgSpan("empty-icon", SVG_EMPTY), h("div", { class: "empty-title" }, "还没有店"), h("div", { class: "muted" }, "点下面“加店”，搜一家或手动添加。"));
}
// 首次加载骨架屏：标题条 + 3 个卡片占位
function skeleton(): HTMLElement {
  const card = () => h("div", { class: "card sk-card" }, h("div", { class: "logo sk" }), h("div", { class: "info" }, h("div", { class: "sk sk-line w60" }), h("div", { class: "sk sk-line w90" }), h("div", { class: "sk sk-line w40" })));
  return h("div", { class: "skeleton", "aria-busy": "true" }, h("div", { class: "sk sk-title" }), h("div", { class: "sk sk-line w60" }), card(), card(), card());
}

// ---------- 首页：建饭局 ----------
function renderHome() {
  const err = h("div", { class: "err" });
  const name = h("input", { type: "text", placeholder: "饭局名称，如：研发部午饭", maxlength: 30 }) as HTMLInputElement;
  const create = h("button", { class: "primary block" }, "用我的位置建饭局") as HTMLButtonElement;
  const addrHost = h("div");
  const make = async (pos: Record<string, number>) => {
    try {
      const r = await api("POST", "/api/rooms", { name: name.value.trim(), ...pos });
      memory.rememberRoom({ id: r.roomId, name: name.value.trim() });
      location.href = `/r/${r.roomId}`;
    } catch (e) { err.textContent = (e as Error).message; create.disabled = false; }
  };
  const showAddress = () => fill(addrHost, h("div", { class: "muted" }, "或输入地址或地标作为中心点"),
    addressPicker((t) => { err.textContent = ""; if (!name.value.trim()) { err.textContent = "请先填饭局名称"; return; } void make({ gcjLat: t.gcjLat, gcjLng: t.gcjLng }); }));
  create.addEventListener("click", async () => {
    err.textContent = "";
    if (!name.value.trim()) { err.textContent = "请先填饭局名称"; return; }
    create.disabled = true;
    await refreshLocation();
    const loc = memory.getLocation();
    if (!loc) { err.textContent = "没有拿到定位（非 HTTPS 页面浏览器不提供定位），请输入地址或地标"; create.disabled = false; showAddress(); return; }
    await make({ lat: loc.lat, lng: loc.lng });
  });
  showAddress();
  const rooms = memory.rooms();
  fill(app, 
    brand(),
    h("div", { class: "muted" }, "建一个饭局，把链接发给同事，一起选店、排除、roll。"),
    name, create, err, addrHost,
    rooms.length ? h("h2", {}, "我加入过的饭局") : null,
    ...rooms.map((r) => h("a", { class: "card link-card", href: `/r/${r.id}` }, h("span", { class: "link-name" }, r.name), svgSpan("chev", SVG_CHEVRON))),
  );
}

function brand(): HTMLElement {
  const img = h("img", { src: "/logo.svg", alt: "", width: "28", height: "28" });
  return h("div", { class: "top-head" },
    h("a", { class: "brand", href: "/" }, img, h("span", {}, "饭骰")),
    muteButton("top-mute", (m) => memory.setMuted(m)));
}
function pencilIcon(): HTMLElement {
  const w = document.createElement("span");
  w.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
  return w;
}

// ---------- 饭局页 ----------
async function renderRoom(roomId: string) {
  let memberId = memory.getMemberId(roomId);
  if (!memberId) { await renderJoin(roomId); memberId = memory.getMemberId(roomId); }
  if (!memberId) return;
  const mid: string = memberId;

  const main = h("div", { class: "room-main" }, skeleton());
  const bar = h("div", { class: "bar" });
  const drawerHost = h("div");
  const topBar = h("div", { class: "row toolbar" });
  fill(app, brand(), topBar, main, bar, drawerHost);
  let state: RoomState | null = null;
  let busy = false;
  let rolling = false; // 等待 roll 接口返回
  let animating = false; // roll 请求或动画进行中：按钮禁用、不为他人结果重复播放
  const keyOf = (s: RoomState) => (s.result ? seenKey(roomId, s.today, s.result.rerollCount) : "");

  async function animate(s: RoomState, shopId: number) {
    const winner = s.shops.find((x) => x.id === shopId);
    if (!winner) return;
    const cands = s.shops.filter((x) => !s.excluded.includes(x.id));
    animating = true; render();
    memory.markSeen(keyOf(s)); // 开播即记为已看，避免重复
    try { await playSlot({ candidates: cands.length ? cands : [winner], winner, logo }); }
    finally { animating = false; render(); }
  }

  async function doRoll() {
    if (animating || !state) return;
    const s0 = state;
    animating = true; rolling = true; render();
    let res: { shopId: number; rerollCount: number };
    try {
      res = (await api("POST", `/api/rooms/${roomId}/roll`, { expectedRerollCount: s0.result ? s0.result.rerollCount : -1 }, mid)).result;
    } catch (e) {
      animating = false; rolling = false; alert((e as Error).message); await poll(); return;
    }
    try {
      await poll(); // 取最新状态（含新结果），再播放
      rolling = false;
      if (state) await animate(state, res.shopId);
    } finally { animating = false; rolling = false; render(); }
  }

  const act = async (fn: () => Promise<any>) => {
    try { await fn(); } catch (e) { alert((e as Error).message); }
    await poll();
  };

  function render() {
    if (!state) return;
    const s = state;
    memory.rememberRoom({ id: s.room.id, name: s.room.name });
    currentCenter = s.room.center;
    currentRadius = s.room.radiusM;
    const age = memory.locationAgeLabel(Date.now());
    const resShop = s.result ? s.shops.find((x) => x.id === s.result!.shopId) : undefined;
    const cands = s.shops.filter((x) => !s.excluded.includes(x.id));

    fill(main, 
      h("div", { class: "title-row" }, h("h1", {}, s.room.name),
        h("button", { class: "icon-btn", "aria-label": "改名", title: "改名", onclick: () => openRenameDrawer() }, pencilIcon())),
      h("div", { class: "muted" }, `${s.today} · ${s.members.length} 人：${s.members.join("、")}`),
      age ? h("div", { class: "muted" }, age) : null,
      h("div", { class: "row toolbar" },
        h("button", { class: "small tint", onclick: () => openShareDrawer() }, "邀请同事"),
        h("button", { class: "small", onclick: () => openCenterDrawer() }, "重设中心点"),
        h("button", { class: "small", onclick: () => openRadiusDrawer() }, `默认半径 ${radiusKm(s.room.radiusM)} 公里`)),
      resShop && s.result ? h("div", { class: "result" },
        h("div", { class: "label" }, `今天吃这家（${s.result.rolledBy} roll 的，今天已 roll ${s.result.rerollCount + 1} 次）`),
        h("div", { class: "card", style: "margin:0" }, logo(resShop), h("div", { class: "info" },
          h("div", { class: "name" }, resShop.name), ...shopMeta(resShop))),
        h("div", { class: "result-share" }, posterButton(resShop, s), shareResultButton(resShop, s.room.name))) : null,
      h("h2", {}, `候选店铺（${cands.length}/${s.shops.length}）`),
      s.shops.length === 0 ? emptyShops() : null,
      ...s.shops.map((shop) => {
        const out = s.excluded.includes(shop.id);
        const mine = s.myExcluded.includes(shop.id);
        const who = s.excludedBy[shop.id] ?? [];
        return h("div", { class: "card" + (out ? " excluded" : "") }, logo(shop), h("div", { class: "info" },
          h("div", { class: "name" }, shop.name),
          ...shopMeta(shop),
          who.length ? h("div", { class: "tags" }, ...who.map((n) => h("span", { class: "tag" }, `${n} 不想吃`))) : null,
          h("div", { class: "actions" },
            h("button", { class: "small", onclick: () => act(() => mine
              ? api("DELETE", `/api/rooms/${roomId}/exclude/${shop.id}`, undefined, mid)
              : api("POST", `/api/rooms/${roomId}/exclude`, { shopId: shop.id }, mid)) }, mine ? "取消排除" : "排除"),
            h("button", { class: "small ghost-danger", onclick: () => { if (confirm(`从饭局移除“${shop.name}”？`)) act(() => api("DELETE", `/api/rooms/${roomId}/shops/${shop.id}`, undefined, mid)); } }, "移除"))));
      }),
    );

    const rollBtn = h("button", { class: "primary" + (rolling ? " loading" : ""), disabled: cands.length === 0 || animating, onclick: () => void doRoll() },
      cands.length === 0 ? "没有可 roll 的店" : s.result ? "重 roll" : "roll 一下");
    fill(bar, h("button", { onclick: () => openDrawer() }, "加店"), rollBtn);
    fill(topBar,
      h("button", { class: "small outline", onclick: () => { location.href = "/"; } }, "新开饭局"),
      h("button", { class: "small outline", onclick: () => openRoomsDrawer() }, "我的饭局"));
  }

  async function poll() {
    if (busy) return;
    busy = true;
    try {
      const next: RoomState = await api("GET", `/api/rooms/${roomId}`, undefined, mid);
      state = next;
      const play = shouldPlayResult({ result: next.result, seen: memory.hasSeen(keyOf(next)), hidden: document.hidden });
      render();
      if (play && next.result && !animating) void animate(next, next.result.shopId);
    } catch (e) {
      fill(main, h("h1", {}, "出错了"), h("div", { class: "err" }, (e as Error).message), h("a", { href: "/" }, "回首页"));
    } finally { busy = false; }
  }

  function shareResultButton(shop: Shop, roomName: string): HTMLElement {
    const url = `${location.origin}/r/${roomId}`;
    const text = resultShareText(shop, roomName, url);
    const btn = h("button", { class: "small share" }, "分享结果");
    btn.addEventListener("click", async () => {
      const data = { text };
      if (canShare(data)) { await nativeShare(data); return; }
      btn.textContent = (await copyText(text, null)) ? "已复制" : "复制失败，请手动复制";
      if (btn.textContent === "复制失败，请手动复制") prompt("长按复制：", text);
      setTimeout(() => { btn.textContent = "分享结果"; }, 2000);
    });
    return btn;
  }

  function posterButton(shop: Shop, s: RoomState): HTMLElement {
    const btn = h("button", { class: "small share" }, "生成图片");
    btn.addEventListener("click", async () => {
      if (!s.result) return;
      btn.classList.add("loading"); (btn as HTMLButtonElement).disabled = true;
      try {
        const blob = await renderPoster(posterModel({ shop, roomName: s.room.name, today: s.today,
          rolledBy: s.result.rolledBy, rerollCount: s.result.rerollCount, center: s.room.center }));
        openPosterDrawer(blob, posterFileName(s.today));
      } catch (e) { alert((e as Error).message); }
      finally { btn.classList.remove("loading"); (btn as HTMLButtonElement).disabled = false; }
    });
    return btn;
  }

  // 结果图片：微信内长按图片转发；系统浏览器可调分享面板；电脑可下载
  function openPosterDrawer(blob: Blob, fileName: string) {
    const url = URL.createObjectURL(blob);
    const close = () => { URL.revokeObjectURL(url); fill(drawerHost, ); };
    const file = new File([blob], fileName, { type: "image/png" });
    const data: ShareData = { files: [file] };
    const inWeChat = /MicroMessenger/i.test(navigator.userAgent);
    // 部分微信版本长按不识别 blob 图片，微信内改用 data URL
    const img = h("img", { class: "poster-img", alt: "饭局结果图片", src: url }) as HTMLImageElement;
    if (inWeChat) { const r = new FileReader(); r.onload = () => { img.src = String(r.result); }; r.readAsDataURL(blob); }
    fill(drawerHost, h("div", { class: "drawer" }, h("div", { class: "inner" },
      drawerHead("结果图片", close),
      h("div", { class: "muted" }, inWeChat ? "长按图片，发送给朋友或保存到相册" : "长按或右键图片可保存；图片里不含饭局链接"),
      img,
      inWeChat ? null : h("div", { class: "row" },
        canShare(data) ? h("button", { class: "primary", onclick: () => nativeShare(data) }, "发送给…") : null,
        h("a", { class: "btn-link", href: url, download: fileName }, "下载图片")))));
  }

  function openShareDrawer() {
    const url = `${location.origin}/r/${roomId}`;
    const name = state?.room.name ?? "";
    const close = () => fill(drawerHost, );
    const input = h("input", { type: "text", readonly: true, value: url }) as HTMLInputElement;
    const tip = h("div", { class: "muted" });
    const copy = h("button", { class: "primary" }, "复制链接");
    copy.addEventListener("click", async () => {
      tip.textContent = (await copyText(url, input)) ? "已复制链接" : "已选中链接，长按复制";
    });
    input.addEventListener("focus", () => input.select());
    const data = inviteShareData(name, url);
    const qr = h("div", { class: "qr" });
    qr.innerHTML = qrSvg(url); // 仅含本地生成的 SVG
    fill(drawerHost, h("div", { class: "drawer" }, h("div", { class: "inner" },
      drawerHead("邀请同事", close),
      input,
      h("div", { class: "row" }, copy, canShare(data) ? h("button", { onclick: () => nativeShare(data) }, "发送给…") : null),
      tip, qr,
      h("div", { class: "muted" }, "链接即入口，拿到的人都能加入。"))));
  }

  function openRoomsDrawer() {
    const close = () => fill(drawerHost, );
    const draw = () => {
      const list = memory.rooms();
      fill(drawerHost, h("div", { class: "drawer" }, h("div", { class: "inner" },
        drawerHead("我的饭局", close),
        ...(list.length ? list.map((r) => h("div", { class: "card" }, h("div", { class: "info" },
          h("div", { class: "name" }, r.name, r.id === roomId ? h("span", { class: "tag", style: "margin-left:6px" }, "当前") : null),
          h("div", { class: "actions" },
            r.id === roomId ? null : h("button", { class: "small primary", onclick: () => { location.href = `/r/${r.id}`; } }, "切换"),
            h("button", { class: "small", onclick: () => {
              if (!confirm(`从本机记录移除“${r.name}”？不会删除饭局本身。`)) return;
              memory.removeRoom(r.id); draw();
            } }, "移除记录")))))
          : [h("div", { class: "muted" }, "本机还没有饭局记录")]),
        h("div", { class: "muted" }, "只清除本机记录，服务器上的饭局和店铺不受影响。"))));
    };
    draw();
  }

  function openRenameDrawer() {
    const err = h("div", { class: "err" });
    const close = () => fill(drawerHost, );
    const input = h("input", { type: "text", maxlength: "30", value: state?.room.name ?? "" }) as HTMLInputElement;
    const save = async () => {
      err.textContent = "";
      const name = input.value.trim();
      if (!name || name.length > 30) { err.textContent = "饭局名需 1–30 字"; return; }
      try { await api("PATCH", `/api/rooms/${roomId}/name`, { name }, mid); await poll(); document.title = shareTitle(name); close(); }
      catch (e) { err.textContent = (e as Error).message; }
    };
    input.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") void save(); });
    fill(drawerHost, h("div", { class: "drawer" }, h("div", { class: "inner" },
      drawerHead("饭局改名", close),
      input,
      h("div", { class: "row" }, h("button", { class: "primary", onclick: () => void save() }, "保存")),
      err)));
    input.focus();
  }

  function openRadiusDrawer() {
    const err = h("div", { class: "err" });
    const close = () => fill(drawerHost, );
    const cur = state?.room.radiusM ?? 2000;
    const pick = async (m: number) => {
      err.textContent = "";
      try { await api("PATCH", `/api/rooms/${roomId}/radius`, { radiusM: m }, mid); await poll(); close(); }
      catch (e) { err.textContent = (e as Error).message; }
    };
    fill(drawerHost, h("div", { class: "drawer" }, h("div", { class: "inner" },
      drawerHead("饭局设置", close),
      h("div", { class: "muted" }, "默认搜索半径（加店时可临时改）"),
      h("div", { class: "row" }, ...RADII.map((m) => h("button", { class: "small" + (m === cur ? " primary" : ""), onclick: () => pick(m) }, `${radiusKm(m)} 公里`))),
      err)));
  }

  function openCenterDrawer() {
    const err = h("div", { class: "err" });
    const close = () => fill(drawerHost, );
    const apply = async (pos: Record<string, number>) => {
      err.textContent = "";
      try { await api("PATCH", `/api/rooms/${roomId}/center`, pos, mid); await poll(); close(); }
      catch (e) { err.textContent = (e as Error).message; }
    };
    const useMine = async () => {
      err.textContent = "";
      await refreshLocation();
      const loc = memory.getLocation();
      if (!loc) { err.textContent = "没有拿到定位，请输入地址或地标"; return; }
      await apply({ lat: loc.lat, lng: loc.lng });
    };
    fill(drawerHost, h("div", { class: "drawer" }, h("div", { class: "inner" },
      drawerHead("重设中心点", close),
      h("button", { class: "primary", onclick: useMine }, "用我的位置"),
      h("div", { class: "muted" }, "或输入地址或地标"),
      addressPicker((t) => void apply({ gcjLat: t.gcjLat, gcjLng: t.gcjLng })), err)));
  }

  function openDrawer() {
    const err = h("div", { class: "err" });
    const results = h("div", { class: "results" });
    const archivedBox = h("div");
    const q = h("input", { type: "text", placeholder: "输入店名搜索，如：面" }) as HTMLInputElement;
    const defaultRadius = state?.room.radiusM ?? 2000;
    const sel = h("select", { "aria-label": "搜索半径" }, ...RADII.map((m) =>
      h("option", { value: String(m), ...(m === defaultRadius ? { selected: true } : {}) }, `${radiusKm(m)} 公里`))) as HTMLSelectElement;
    const scopeHint = h("div", { class: "muted" });
    const showScope = () => { scopeHint.textContent = `只搜索饭局中心 ${radiusKm(Number(sel.value))} 公里内的店`; };
    sel.addEventListener("change", showScope);
    showScope();
    const close = () => fill(drawerHost, );

    const submit = async (s: ShopInput) => {
      err.textContent = "";
      try {
        const r = await api("POST", `/api/rooms/${roomId}/shops`, s, mid);
        memory.rememberShop(s);
        await poll();
        if (r.existed) alert(r.restored ? "这家店已恢复" : "这家店已在列表中");
        close();
      } catch (e) { err.textContent = (e as Error).message; }
    };
    const shopRow = (s: ShopInput, radiusM = currentRadius) => h("div", { class: "card" }, logo(s), h("div", { class: "info" },
      h("div", { class: "name" }, s.name), ...shopMeta(s, radiusM),
      h("div", { class: "actions" }, h("button", { class: "small primary", onclick: () => submit(s) }, "加入"))));
    const inRoom = (s: ShopInput) => !!state?.shops.some((x) => (s.amapId ? x.amapId === s.amapId : x.name === s.name));

    const mine = memory.myShops().filter((s) => !inRoom(s));
    const mineBox = mine.length ? h("div", {}, h("h2", {}, "我加过的店"), ...mine.slice(0, 20).map(shopRow)) : null;
    api("GET", `/api/rooms/${roomId}/archived`, undefined, mid).then((r) => {
      const list = (r.shops as Shop[]).filter((s) => !inRoom(s));
      if (list.length) fill(archivedBox, h("h2", {}, "本饭局归档过的店"), ...list.map(shopRow));
    }).catch(() => {});

    const doSearch = async () => {
      err.textContent = "";
      const kw = q.value.trim();
      if (!kw) return;
      fill(results, loadingLine("搜索中…"));
      try {
        const used = Number(sel.value);
        const r = await api("GET", `/api/rooms/${roomId}/search?q=${encodeURIComponent(kw)}&radius=${used}`, undefined, mid);
        const pois = r.pois as AmapPoi[];
        const next = nextRadius(used);
        fill(results, 
          ...(pois.length ? pois.map((p) => shopRow({ ...p, amapId: p.amapId }, used)) : [
            h("div", { class: "muted" }, noResultHint(used, kw)),
            next ? h("button", { class: "small", onclick: () => { sel.value = String(next); showScope(); void doSearch(); } }, `扩大到 ${radiusKm(next)} 公里`) : null]),
          h("button", { class: "small", onclick: () => {
            submit({ amapId: null, name: kw, address: "", lat: null, lng: null, photoUrl: null, rating: null, cost: null });
          } }, `手动添加“${kw}”`));
      } catch (e) { fill(results, ); err.textContent = (e as Error).message; }
    };

    fill(drawerHost, h("div", { class: "drawer" }, h("div", { class: "inner" },
      drawerHead("加店", close),
      h("div", { class: "search-row" }, q, sel, h("button", { class: "primary", onclick: doSearch }, "搜索")),
      scopeHint, err, results, mineBox, archivedBox)));
    q.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") doSearch(); });
  }

  await poll();
  void refreshLocation().then(render);
  setInterval(poll, 3000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void poll(); });
}

function renderJoin(roomId: string): Promise<void> {
  return new Promise((resolve) => {
    const err = h("div", { class: "err" });
    const nick = h("input", { type: "text", placeholder: "你的昵称", maxlength: 20, value: memory.getNickname() ?? "" }) as HTMLInputElement;
    const go = async () => {
      try {
        const r = await api("POST", `/api/rooms/${roomId}/join`, { nickname: nick.value.trim() });
        memory.setNickname(nick.value.trim());
        memory.setMemberId(roomId, r.memberId);
        resolve();
      } catch (e) { err.textContent = (e as Error).message; }
    };
    const info = h("div");
    fill(app, brand(), h("div", { class: "panel join-panel" }, h("h1", {}, "加入饭局"), info, nick, h("button", { class: "primary block", onclick: go }, "加入"), err));
    api("GET", `/api/rooms/${roomId}`).then((r: RoomState) => {
      const rolled = r.result ? r.shops.find((x) => x.id === r.result!.shopId) : undefined;
      fill(info,
        h("h2", {}, r.room.name),
        h("div", { class: "muted" }, r.members.length ? `已有 ${r.members.length} 人：${r.members.join("、")}` : "还没有人加入"),
        h("div", { class: "muted" }, rolled ? `今天已 roll 出：${rolled.name}` : "今天还没 roll"));
    }).catch((e) => { err.textContent = (e as Error).message; });
  });
}

const m = location.pathname.match(/^\/r\/([a-z0-9]{8})\/?$/);
if (m) void renderRoom(m[1]!);
else renderHome();
