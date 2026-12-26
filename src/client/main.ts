import { distanceTag, isFarShop } from "./distance";
import { RADII, radiusKm, nextRadius, noResultHint } from "../shared/radius";
import { createMemory } from "./memory";
import { avatarFor } from "./avatar";
import { parseApiResponse } from "./api";
import { inviteTarget, tryShare } from "./share-room";
import { renderInvite } from "./invite";
import { playSlot, setMuteToggleHandler } from "./slot";
import { initMuted, installUnlock } from "./sound";
import { seenKey, shouldPlayResult } from "./reel";
import { inviteShareData, resultShareText, shareTitle, roomUrl, inviteHint, inviteText } from "../shared/share";
import { shopMapUrl, spreadMap } from "./amap-link";
import { mapRings, mapSpec, project, separate } from "../shared/map-view";
import { formatDistance, haversineMeters } from "../shared/geo";
import { addState, addSummary, reusableShops, shopKey, type AddSession } from "./add-state";
import { posterModel, posterFileName, splitBranch } from "./poster-model";
import { renderPoster } from "./poster";
import { loadImage } from "./canvas";
import type { ShopInput, Shop } from "../server/db";
import type { AmapPoi } from "../server/amap";

const memory = createMemory(localStorage);
const app = document.getElementById("app")!;
initMuted(memory.isMuted());
installUnlock();
setMuteToggleHandler((m) => memory.setMuted(m));

type RoomState = {
  room: { id: string; name: string; center: { lat: number; lng: number; name: string | null }; rerollsPerDay: null; radiusM: number };
  today: string; shops: Shop[]; excluded: number[]; excludedBy: Record<number, string[]>; myExcluded: number[];
  result: { shopId: number; rolledBy: string; rerollCount: number } | null; members: string[]; me: number;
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

// 当前饭局定位点（GCJ-02），无本机定位时用来显示“距定位点”
let currentCenter: { lat: number; lng: number; name?: string | null } | null = null;
let currentRadius = 2000;

function logo(s: { name: string; photoUrl: string | null }): HTMLElement {
  const a = avatarFor(s.name);
  const fallback = () => h("div", { class: "logo", style: `background:${a.color}` }, a.text);
  if (!s.photoUrl) return fallback();
  const img = h("img", { class: "logo", src: s.photoUrl.replace(/^http:\/\//i, "https://"), alt: "", loading: "lazy" }) as HTMLImageElement;
  img.addEventListener("error", () => img.replaceWith(fallback()));
  return img;
}

// 店名一行（过长省略，悬停可看全名），分店并到地址行，让每张卡片行数一致
function shopName(name: string): HTMLElement {
  return h("div", { class: "name one-line", title: name }, splitBranch(name).main);
}
function shopMeta(s: { name: string; address: string; rating: number | null; cost: number | null; lat: number | null; lng: number | null }, radiusM = currentRadius, last?: HTMLElement | null, linkMap = false): HTMLElement[] {
  const bits: HTMLElement[] = [];
  if (s.rating !== null) bits.push(h("span", { class: "rate", "aria-label": `评分 ${s.rating}` }, svgSpan("ic", SVG_STAR), String(s.rating)));
  if (s.cost !== null) bits.push(h("span", {}, "人均 ", h("b", {}, `¥${s.cost}`)));
  if (s.lat === null || s.lng === null) bits.push(h("span", { class: "manual" }, svgSpan("ic", SVG_EDIT), "手动添加"));
  const out: HTMLElement[] = [];
  if (bits.length) out.push(h("div", { class: "line meta" }, ...bits));
  // 距离单独一行高亮，写明从哪里算
  const d = distanceTag(s, memory.getLocation(), currentCenter);
  if (d) out.push(h("div", { class: "dist" }, h("span", { class: "dist-tag", title: d }, h("i", {}, d.slice(0, d.lastIndexOf(" "))), h("b", {}, d.slice(d.lastIndexOf(" ") + 1))), isFarShop(s, currentCenter, radiusM) ? h("span", { class: "far" }, "较远") : null));
  const place = [splitBranch(s.name).branch, s.address].filter(Boolean).join(" · ");
  if (last) out.push(last); // 被排除时，最后一行换成谁不想吃
  else {
    // 地址点开高德地图；加店列表里不做链接，免得误点离开、丢了正在加的进度
    const url = linkMap ? shopMapUrl(s, OPEN_APP) : null;
    const text = place || (url ? "在地图上看" : "");
    if (url) out.push(h("a", { class: "line addr-line", href: url, target: "_blank", rel: "noopener noreferrer", title: `${text}（在高德地图打开）` }, svgSpan("ic", SVG_MAP), h("span", {}, text), svgSpan("ic go", SVG_GO)));
    else if (text) out.push(h("div", { class: "line addr-line", title: text }, svgSpan("ic", SVG_MAP), h("span", {}, text)));
  }
  return out;
}

// 地址或地标输入框：调用服务端高德输入提示，选中候选即得 GCJ-02 坐标
type Tip = { name: string; address: string; gcjLat: number; gcjLng: number };
function addressPicker(onPick: (t: Tip) => void): HTMLElement {
  const box = h("div", { class: "addr" });
  const input = h("input", { type: "text", "aria-label": "地址或地标", placeholder: "如：西湖文化广场", maxlength: 50 }) as HTMLInputElement;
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
        h("div", { class: "actions" }, h("button", { class: "second", onclick: () => onPick(t) }, "选这里")))))
        : [h("div", { class: "muted" }, "没找到，换个关键词试试")]));
    } catch (e) { fill(list, h("div", { class: "err" }, (e as Error).message)); }
  };
  input.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") search(); });
  fill(box, h("div", { class: "row" }, input, h("button", { class: "second", onclick: search }, "查找")), list);
  return box;
}

// 复制文本并在按钮上提示“已复制”；浏览器不让复制时弹框供长按复制
async function copyText(text: string, label: Element) {
  try { await navigator.clipboard.writeText(text); } catch { prompt("长按复制：", text); return; }
  const idle = label.textContent;
  if (idle === "已复制") return;
  label.textContent = "已复制"; setTimeout(() => { label.textContent = idle; }, 2000);
}
const canShare = (data: ShareData) => typeof navigator.share === "function" && (!navigator.canShare || navigator.canShare(data));
const nativeShare = (data: ShareData) => tryShare((d) => navigator.share(d), data);

function drawerHead(title: string, close: () => void): HTMLElement {
  return h("div", { class: "row drawer-head" }, h("h1", { style: "flex:1" }, title), h("button", { class: "close", onclick: close }, svgSpan("ic", SVG_X), "关闭"));
}
const SVG_EMPTY = '<svg viewBox="0 0 48 48" width="44" height="44" fill="none" stroke="#ef6c00" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 22h34c0 9-7 16-17 16S7 31 7 22Z"/><path d="M15 42h18"/><path d="M17 14c0-3 3-3 3-6M25 14c0-3 3-3 3-6M33 14c0-3 3-3 3-6"/></svg>';
// 店铺卡片图标：线条统一 2px，颜色跟随文字
const icon = (body: string, fill = "none") => `<svg viewBox="0 0 24 24" width="14" height="14" fill="${fill}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
const SVG_STAR = icon('<path d="m12 3 2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 16.9l-5.4 2.9 1.1-6.1L3.2 9.4l6.1-.8Z"/>', "currentColor");
const SVG_MAP = icon('<path d="M12 21s7-6.200 7-11a7 7 0 1 0-14 0c0 4.800 7 11 7 11Z"/><circle cx="12" cy="10" r="2.500"/>');
const SVG_GO = icon('<path d="m9 6 6 6-6 6"/>');
const SVG_MAPS = icon('<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3Z"/><path d="M9 3v15M15 6v15"/>');
// 微信里唤不起高德 App，直接看网页版；其它手机浏览器尝试唤起
const OPEN_APP = !/MicroMessenger/i.test(navigator.userAgent);
const SVG_PLUS = icon('<path d="M12 5v14M5 12h14"/>');
const SVG_X = icon('<path d="M6 6l12 12M18 6 6 18"/>');
const SVG_DOWN = icon('<path d="m6 9 6 6 6-6"/>');
const SVG_CHECK = icon('<path d="m5 12.500 4.500 4.500L19 7.500"/>');
const SVG_PIC = icon('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.500" cy="9.500" r="1.500"/><path d="m4 18 5.500-5.500 3.500 3.500 2.500-2.500L20 18"/>');
const SVG_SAVE = icon('<path d="M12 4v11M7 11l5 5 5-5M5 20h14"/>');
const SVG_COPY = icon('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V5a1 1 0 0 1 1-1h10v1"/>');
const SVG_BAN = icon('<circle cx="12" cy="12" r="9"/><path d="m5.700 5.700 12.600 12.600"/>');
const SVG_UNDO = icon('<path d="M4 9h10a6 6 0 0 1 0 12H9"/><path d="M8 5 4 9l4 4"/>');
const SVG_TRASH = icon('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>');
const SVG_EDIT = icon('<path d="M16.500 3.500a2.100 2.100 0 0 1 3 3L7 19l-4 1 1-4Z"/>');
const SVG_PIN = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#ef6c00" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/></svg>';
const SVG_SHARE = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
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
  const name = h("input", { type: "text", placeholder: "饭局名称，如：周五聚餐", maxlength: 30 }) as HTMLInputElement;
  const create = h("button", { class: "primary block" }, "用我的位置建饭局") as HTMLButtonElement;
  const addrHost = h("div");
  let making = false; // 正在建饭局，连点不重复建
  const make = async (pos: Record<string, number | string>) => {
    if (making) return;
    making = create.disabled = true;
    try {
      const r = await api("POST", "/api/rooms", { name: name.value.trim(), ...pos });
      memory.rememberRoom({ id: r.roomId, name: name.value.trim() });
      memory.markJustCreated(r.roomId);
      location.href = `/r/${r.roomId}`;
    } catch (e) { err.textContent = (e as Error).message; making = create.disabled = false; }
  };
  // 建好后按返回键回到首页，恢复可点
  addEventListener("pageshow", (e) => { if ((e as PageTransitionEvent).persisted) making = create.disabled = false; });
  fill(addrHost, h("div", { class: "or" }, "或输入地址，在那附近找店"),
    addressPicker((t) => { err.textContent = ""; if (!name.value.trim()) { err.textContent = "请先填饭局名称"; return; } void make({ gcjLat: t.gcjLat, gcjLng: t.gcjLng, placeName: t.name }); }));
  create.addEventListener("click", async () => {
    err.textContent = "";
    if (!name.value.trim()) { err.textContent = "请先填饭局名称"; return; }
    create.disabled = true;
    await refreshLocation();
    if (making) return; // 等定位时已选了地址
    const loc = memory.getLocation();
    if (!loc) { err.textContent = "没有拿到定位（非 HTTPS 页面浏览器不提供定位），请输入地址或地标"; create.disabled = false; return; }
    await make({ lat: loc.lat, lng: loc.lng });
  });
  const rooms = memory.rooms();
  fill(app, h("div", { class: "narrow" },
    h("div", { class: "hero" },
      h("img", { src: "/logo.svg", alt: "", width: "64", height: "64" }),
      h("h1", {}, "饭骰"),
      h("p", {}, h("span", {}, "建一个饭局，把链接发给大家，"), h("span", {}, "一起选店、排除、roll。"))),
    h("div", { class: "form-card" }, name, create, err, addrHost),
    rooms.length ? h("h2", {}, "我加入过的饭局") : null,
    ...rooms.map((r) => h("a", { class: "card link-card", href: `/r/${r.id}` }, h("span", { class: "link-name" }, r.name), svgSpan("chev", SVG_CHEVRON)))));
}

function brand(): HTMLElement {
  const img = h("img", { src: "/logo.svg", alt: "", width: "28", height: "28" });
  return h("div", { class: "top-head" },
    h("a", { class: "brand", href: "/" }, img, h("span", {}, "饭骰")));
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
  const topBar = h("div", { class: "top-nav" });
  const head = brand();
  head.append(topBar); // 导航和品牌同一行
  fill(app, head, main, bar, drawerHost);
  let state: RoomState | null = null;
  let busy = false;
  let rolling = false; // 等待 roll 接口返回
  let onState: (() => void) | null = null; // 加店抽屉打开时：轮询后同步按钮状态，并推迟转盘动画
  let pollFails = 0;
  let lastSearch: { kw: string; radius: number; pois: AmapPoi[]; center: string } | null = null; // 重开加店时还原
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
        h("button", { class: "icon-btn", "aria-label": "改名", title: "改名", onclick: () => openRenameDrawer() }, pencilIcon()),
        h("button", { class: "second share-room", onclick: () => openShareDrawer() }, svgSpan("share-icon", SVG_SHARE), "分享饭局")),
      h("div", { class: "muted members" }, `${s.today} · ${s.members.length} 人：`,
        // 自己排最前，名字本身可点，点了就改
        h("button", { class: "link-btn me-btn", "aria-label": `${s.members[s.me]}（我），点击改名`, onclick: () => openNicknameDrawer() }, h("span", {}, `${s.members[s.me]}（我）`), pencilIcon()),
        s.members.filter((_, i) => i !== s.me).map((n) => `、${n}`).join("")),
      age ? h("div", { class: "muted" }, age) : null,
      h("div", { class: "place" }, svgSpan("pin", SVG_PIN), h("span", { class: "place-name" }, "定位 ", h("b", {}, s.room.center.name ?? "建局时的位置")),
        h("button", { class: "link-btn", onclick: () => openCenterDrawer() }, "更改"),
        h("button", { class: "radius-btn", onclick: () => openRadiusDrawer() }, `周边 ${radiusKm(s.room.radiusM)} 公里`, svgSpan("ic", SVG_DOWN))),
      resShop && s.result ? h("div", { class: "result" },
        h("div", { class: "result-top" }, h("span", { class: "label" }, "今天吃这家"), h("span", {}, `${s.result.rolledBy} roll 的，今天已 roll ${s.result.rerollCount + 1} 次`)),
        h("div", { class: "card", style: "margin:0" }, logo(resShop), h("div", { class: "info" },
          h("div", { class: "name" }, splitBranch(resShop.name).main), ...shopMeta(resShop, currentRadius, null, true))),
        h("div", { class: "result-share" }, posterButton(resShop, s), shareResultButton(resShop, s.room.name))) : null,
      h("h2", { class: "list-head" }, "候选店铺",
        s.shops.length ? h("span", { class: "count" }, cands.length === s.shops.length ? `${cands.length} 家` : `${cands.length} 家可选，${s.shops.length - cands.length} 家被排除`) : null,
        cands.some((x) => x.lat !== null && x.lng !== null) ? h("button", { class: "second map-link", onclick: () => openMapDrawer() }, svgSpan("ic", SVG_MAPS), "地图看分布") : null),
      s.shops.length === 0 ? emptyShops() : null,
      s.shops.length ? h("div", { class: "shop-grid" }, ...s.shops.map((shop) => {
        const out = s.excluded.includes(shop.id);
        const mine = s.myExcluded.includes(shop.id);
        const who = s.excludedBy[shop.id] ?? [];
        const today = s.result?.shopId === shop.id;
        return h("div", { class: "card" + (out ? " excluded" : "") + (today ? " today" : "") },
          h("div", { class: "pic" }, logo(shop), today ? h("span", { class: "ribbon" }, "今天吃") : null), h("div", { class: "info" },
          shopName(shop.name),
          ...shopMeta(shop, currentRadius, who.length ? h("div", { class: "tags" }, h("span", { class: "tag", title: who.join("、") }, svgSpan("ic", SVG_BAN), h("span", {}, `${who.join("、")} 不想吃`))) : null, true)),
          h("div", { class: "actions side" },
            h("button", { class: mine ? "on" : "", onclick: () => act(() => mine
              ? api("DELETE", `/api/rooms/${roomId}/exclude/${shop.id}`, undefined, mid)
              : api("POST", `/api/rooms/${roomId}/exclude`, { shopId: shop.id }, mid)) }, svgSpan("ic", mine ? SVG_UNDO : SVG_BAN), mine ? "恢复" : "排除"),
            h("button", { class: "remove", onclick: () => { if (confirm(`从饭局移除“${shop.name}”？`)) act(() => api("DELETE", `/api/rooms/${roomId}/shops/${shop.id}`, undefined, mid)); } }, svgSpan("ic", SVG_TRASH), "移除")));
      })) : null,
    );

    const rollBtn = h("button", { class: "primary" + (rolling ? " loading" : ""), disabled: cands.length === 0 || animating, onclick: () => void doRoll() },
      cands.length === 0 ? "没有可 roll 的店" : s.result ? "重 roll" : "roll 一下");
    fill(bar, h("button", { class: "second", onclick: () => openDrawer() }, svgSpan("ic", SVG_PLUS), "加店"), rollBtn);
    fill(topBar,
      h("button", { onclick: () => { location.href = "/"; } }, "新开饭局"),
      h("button", { onclick: () => openRoomsDrawer() }, "我的饭局"));
  }

  async function poll() {
    if (busy) return;
    busy = true;
    try {
      const next: RoomState = await api("GET", `/api/rooms/${roomId}`, undefined, mid);
      if (next.me === -1) { // 这个身份已不在饭局里（如重复身份被清理）：换用最新身份，没有就重新加入
        if (memory.getMemberId(roomId) === mid) memory.clearMemberId(roomId);
        location.reload();
        return;
      }
      state = next; pollFails = 0;
      const play = shouldPlayResult({ result: next.result, seen: memory.hasSeen(keyOf(next)), hidden: document.hidden });
      render();
      onState?.();
      if (play && next.result && !animating && !onState) void animate(next, next.result.shopId);
    } catch (e) {
      if (state && ++pollFails < 3) return; // 偶发断网保留当前页面，连续失败才提示
      fill(main, h("h1", {}, "出错了"), h("div", { class: "err" }, (e as Error).message), h("a", { href: "/" }, "回首页"));
    } finally { busy = false; }
  }

  function shareResultButton(shop: Shop, roomName: string): HTMLElement {
    const url = `${location.origin}/r/${roomId}`;
    const text = resultShareText(shop, roomName, url);
    const btn = h("button", { class: "second" }, svgSpan("ic", SVG_SHARE), h("span", {}, "分享结果"));
    const label = btn.lastElementChild!;
    btn.addEventListener("click", async () => {
      const data = { text };
      if (canShare(data) && await nativeShare(data)) return;
      await copyText(text, label);
    });
    return btn;
  }

  // 照片经本站中转才能画进结果图；取不到就用没有照片的版式
  async function loadShopPhoto(shopId: number): Promise<HTMLImageElement | null> {
    try {
      const res = await fetch(`/api/rooms/${roomId}/shops/${shopId}/photo`, { headers: { "X-Member-Id": mid } });
      if (!res.ok) return null;
      const url = URL.createObjectURL(await res.blob());
      try { return await loadImage(url); } finally { URL.revokeObjectURL(url); }
    } catch { return null; }
  }

  function posterButton(shop: Shop, s: RoomState): HTMLElement {
    const btn = h("button", { class: "second" }, svgSpan("ic", SVG_PIC), "生成图片");
    btn.addEventListener("click", async () => {
      if (!s.result) return;
      btn.classList.add("loading"); (btn as HTMLButtonElement).disabled = true;
      try {
        const blob = await renderPoster(posterModel({ shop, roomName: s.room.name, today: s.today,
          rolledBy: s.result.rolledBy, rerollCount: s.result.rerollCount, center: s.room.center }), shop.photoUrl ? await loadShopPhoto(shop.id) : null);
        openPosterDrawer(blob, posterFileName(s.today), resultShareText(shop, s.room.name, roomUrl(location.origin, roomId)));
      } catch (e) { alert((e as Error).message); }
      finally { btn.classList.remove("loading"); (btn as HTMLButtonElement).disabled = false; }
    });
    return btn;
  }

  // 图片转发/保存：微信不许网页直接做，能调系统分享面板就调，否则高亮图片教长按
  function imageShare(blob: Blob, fileName: string, alt: string) {
    const url = URL.createObjectURL(blob);
    const data: ShareData = { files: [new File([blob], fileName, { type: blob.type })] };
    const inWeChat = /MicroMessenger/i.test(navigator.userAgent);
    const sharable = canShare(data);
    const img = h("img", { class: "poster-img", alt, src: url }) as HTMLImageElement;
    // 部分微信版本长按不识别 blob 图片，微信内改用 data URL
    if (inWeChat) { const r = new FileReader(); r.onload = () => { img.src = String(r.result); }; r.readAsDataURL(blob); }
    const tip = h("strong", {}, inWeChat ? "长按图片，发给朋友或保存" : sharable ? "点下面的按钮转发给大家" : "下载图片，或右键复制后发给大家");
    const guide = () => {
      tip.textContent = "按住上面的图片 1 秒，选转发或保存";
      img.classList.remove("pulse"); void img.offsetWidth; img.classList.add("pulse");
      img.scrollIntoView({ block: "center" });
    };
    const send = async () => {
      if (!sharable) { guide(); return; }
      if (!(await nativeShare(data))) guide();
    };
    const buttons = [
      sharable || inWeChat ? h("button", { class: "primary", onclick: () => void send() }, svgSpan("ic", SVG_SHARE), "转发或保存图片") : null,
      inWeChat ? null : h("a", { class: "btn-link " + (sharable ? "second" : "main"), href: url, download: fileName }, svgSpan("ic", SVG_SAVE), "下载图片"),
    ];
    return { img, tip, buttons, dispose: () => URL.revokeObjectURL(url) };
  }
  function copyButton(label: string, text: string): HTMLElement {
    const name = h("span", {}, label), b = h("button", { class: "second" }, svgSpan("ic", SVG_COPY), name);
    b.addEventListener("click", () => void copyText(text, name));
    return b;
  }

  function openPosterDrawer(blob: Blob, fileName: string, text: string) {
    const pic = imageShare(blob, fileName, "饭局结果图片");
    const close = () => { pic.dispose(); fill(drawerHost, ); };
    fill(drawerHost, h("div", { class: "drawer poster-drawer" }, h("div", { class: "inner" },
      drawerHead("结果图片", close),
      h("div", { class: "poster-cols" }, pic.img, h("div", {},
        h("div", { class: "poster-tip" }, pic.tip, h("span", {}, "图片不带饭局链接，想让人进来一起选，点“分享饭局”。")),
        h("div", { class: "poster-actions" }, ...pic.buttons, copyButton("复制文字版", text),
          h("button", { class: "second", onclick: () => { pic.dispose(); openShareDrawer(); } }, svgSpan("ic", SVG_SHARE), "分享饭局")))))));
  }

  // 默认分享当前饭局；从“我的饭局”打开时传入所选饭局，关闭后回到列表
  function openShareDrawer(target?: { id: string; name: string }, back?: () => void, justCreated = false) {
    const id = target?.id ?? roomId;
    const url = roomUrl(location.origin, id);
    let name = target?.name ?? state?.room.name ?? "";
    let dispose = () => {};
    let open = true;
    const close = () => { open = false; dispose(); if (back) back(); else fill(drawerHost, ); };
    const inWeChat = /MicroMessenger/i.test(navigator.userAgent);
    const body = h("div", {}, loadingLine("正在生成邀请卡…"));
    const head = drawerHead(justCreated ? "饭局建好了，发给大家" : target ? `分享“${name}”` : "分享饭局", close);
    fill(drawerHost, h("div", { class: "drawer poster-drawer" }, h("div", { class: "inner" }, head, body)));
    void (async () => {
      const room = id === roomId ? state?.room : undefined;
      const info = room && (room.center.name || !justCreated) ? { name: room.name, place: room.center.name }
        : await inviteTarget({ get: async () => (await api("GET", `/api/rooms/${id}`)).room, name, waitPlace: justCreated });
      if (!open) return;
      if (!info) {
        fill(body, h("p", {}, "这个饭局已失效，发出去的链接打不开。"),
          h("button", { class: "danger", onclick: () => { memory.removeRoom(id); close(); } }, "移除记录"));
        return;
      }
      const place = info.place;
      if (target && info.name !== name) { name = info.name; head.querySelector("h1")!.textContent = `分享“${name}”`; memory.rememberRoom({ id, name }); }
      const text = inviteText(name, url, place);
      const link: ShareData = { ...inviteShareData(name, url, place) };
      const textButtons = () => [copyButton("复制邀请链接", text), !inWeChat && canShare(link) ? sendLink() : null];
      const sendLink = () => {
        const label = h("span", {}, "发送链接");
        return h("button", { class: "second", onclick: async () => { if (!(await nativeShare(link))) await copyText(text, label); } }, svgSpan("ic", SVG_SHARE), label);
      };
      const preview = h("div", { class: "invite-text" }, text);
      const hint = h("div", { class: "muted invite-hint" }, inviteHint({ inWeChat, isCurrent: id === roomId }));
      try {
        const blob = await renderInvite({ roomName: name, nickname: memory.getNickname(), url, place });
        if (!open) return;
        const pic = imageShare(blob, "fantou-invite.png", `${name} 的邀请卡，含二维码`);
        dispose = pic.dispose;
        fill(body, h("div", { class: "poster-cols" }, pic.img, h("div", {}, h("div", { class: "poster-tip" }, pic.tip),
          h("div", { class: "poster-actions" }, ...pic.buttons, ...textButtons()), preview, hint)));
      } catch { if (open) fill(body, h("div", { class: "poster-actions" }, ...textButtons()), preview, hint); } // 画不出图也能发链接
    })();
  }

  // 店铺分布：高德底图 + 三个距离圈 + 按远近编号的店；点编号或列表互相对应
  function openMapDrawer() {
    if (!state) return;
    const { center } = state.room, s = state;
    const cands = s.shops.filter((x) => !s.excluded.includes(x.id));
    const all = cands.filter((x): x is Shop & { lat: number; lng: number } => x.lat !== null && x.lng !== null)
      .map((shop) => ({ shop, m: haversineMeters(center, shop) })).sort((a, b) => a.m - b.m);
    const rings = mapRings(all.map((x) => x.m)), outer = rings.at(-1)!;
    const spec = mapSpec(center.lat, outer);
    const inside = all.filter((x) => x.m <= outer); // 圈外的只列在下面
    const real = inside.map((x) => project(center, x.shop, spec));
    const shown = separate(real, 0.088, { x: 0.5, y: 0.5 });
    const label = (m: number) => (m < 1000 ? `${m}米` : `${m / 1000}公里`);
    const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
    let url = "", open = true;
    const close = () => { open = false; if (url) URL.revokeObjectURL(url); fill(drawerHost, ); };

    const pins: HTMLElement[] = [], rows: HTMLElement[] = [];
    const select = (i: number, from: "pin" | "row") => {
      [pins, rows].forEach((list) => list.forEach((el, k) => el.classList.toggle("on", k === i)));
      (from === "pin" ? rows[i] : map)?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    };
    const svg = [...rings].reverse().map((m, k) => `<circle cx="500" cy="500" r="${(spec.ring(m) * 1000).toFixed(1)}" class="r${k}"/>`).join("")
      + shown.map((p, i) => `<line x1="${real[i]!.x * 1000}" y1="${real[i]!.y * 1000}" x2="${p.x * 1000}" y2="${p.y * 1000}"/><circle class="at" cx="${real[i]!.x * 1000}" cy="${real[i]!.y * 1000}" r="6"/>`).join("");
    const overlay = h("div", { class: "map-rings" });
    overlay.innerHTML = `<svg viewBox="0 0 1000 1000" aria-hidden="true">${svg}</svg>`;
    const map = h("div", { class: "map-box" }, overlay,
      ...rings.map((m) => h("span", { class: "ring-label", style: `left:50%;top:${pct(0.5 - spec.ring(m))}` }, label(m))),
      h("span", { class: "map-me", role: "img", "aria-label": "定位" }));
    inside.forEach((x, i) => {
      const today = s.result?.shopId === x.shop.id;
      const pin = h("button", { class: "map-pin" + (today ? " today" : ""), style: `left:${pct(shown[i]!.x)};top:${pct(shown[i]!.y)}`, "aria-label": `${i + 1}，${x.shop.name}`, onclick: () => select(i, "pin") }, String(i + 1));
      pins.push(pin); map.append(pin);
    });
    all.forEach((x, i) => {
      const link = shopMapUrl(x.shop, OPEN_APP);
      rows.push(h("div", { class: "map-row" + (s.result?.shopId === x.shop.id ? " today" : "") },
        h("button", { class: "map-pick", disabled: i >= inside.length, onclick: () => select(i, "row") },
          h("span", { class: "num" }, i < inside.length ? String(i + 1) : "–"), h("span", { class: "nm" }, splitBranch(x.shop.name).main),
          h("b", {}, formatDistance(x.m))),
        link ? h("a", { href: link, target: "_blank", rel: "noopener noreferrer", "aria-label": `在高德地图打开 ${x.shop.name}` }, "高德", svgSpan("ic", SVG_GO)) : null));
    });
    const counts = rings.map((m) => ({ m, n: all.filter((x) => x.m <= m).length })).filter((x, i, a) => x.n > 0 && x.n !== a[i - 1]?.n);
    const notes = [all.length > inside.length ? `${all.length - inside.length} 家超出 ${label(outer)}，图上没标` : "", cands.length > all.length ? `${cands.length - all.length} 家手动添加的店没有位置` : ""].filter(Boolean);
    const spread = spreadMap(cands, center, OPEN_APP);
    fill(drawerHost, h("div", { class: "drawer map-drawer" }, h("div", { class: "inner" }, drawerHead("店铺分布", close),
      h("div", { class: "map-sum" }, `以${center.name ? `“${center.name}”` : "定位点"}为中心：`, h("b", {}, counts.map((x) => `${label(x.m)}内 ${x.n} 家`).join("，") || `${label(outer)}内没有店`)),
      map, h("div", { class: "map-list" }, ...rows),
      h("div", { class: "muted" }, ["圈是直线距离，实际走路会更远。", ...notes.map((n) => `${n}。`)].join("")),
      spread ? h("a", { class: "btn-link second", href: spread.url, target: "_blank", rel: "noopener noreferrer" }, svgSpan("ic", SVG_MAPS), spread.shown < spread.total ? `在高德地图看最近 ${spread.shown} 家` : "在高德地图看全部") : null)));
    fetch(`/api/rooms/${roomId}/map?outer=${outer}`, { headers: { "X-Member-Id": mid } }).then(async (res) => {
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      if (!open) return;
      url = URL.createObjectURL(blob);
      map.prepend(h("img", { class: "map-base", src: url, alt: "" }));
    }).catch(() => { if (open) map.append(h("span", { class: "map-fail" }, "底图没加载出来，圈和编号仍然准确")); });
  }

  function openRoomsDrawer() {
    const close = () => fill(drawerHost, );
    const draw = () => {
      const list = memory.rooms();
      fill(drawerHost, h("div", { class: "drawer" }, h("div", { class: "inner" },
        drawerHead("我的饭局", close),
        ...(list.length ? list.map((r) => h("div", { class: "card room-row" }, h("div", { class: "info" },
          h("div", { class: "name" }, r.name, r.id === roomId ? h("span", { class: "tag current" }, "当前") : null),
          h("div", { class: "actions" },
            r.id === roomId ? null : h("button", { class: "second", onclick: () => { location.href = `/r/${r.id}`; } }, "切换"),
            h("button", { onclick: () => openShareDrawer(r, draw) }, svgSpan("ic", SVG_SHARE), "分享"),
            h("button", { class: "danger", onclick: () => {
              if (!confirm(`从本机记录移除“${r.name}”？不会删除饭局本身。`)) return;
              memory.removeRoom(r.id); draw();
            } }, "移除记录")))))
          : [h("div", { class: "muted" }, "本机还没有饭局记录")]),
        h("div", { class: "muted" }, "只清除本机记录，服务器上的饭局和店铺不受影响。"))));
    };
    draw();
  }

  function openNicknameDrawer() {
    const err = h("div", { class: "err" });
    const close = () => fill(drawerHost, );
    const input = h("input", { type: "text", maxlength: "20", value: state?.members[state.me] ?? "", "aria-label": "我的名字" }) as HTMLInputElement;
    const save = async () => {
      err.textContent = "";
      const nickname = input.value.trim();
      if (!nickname) { err.textContent = "名字不能为空"; return; }
      try { await api("PATCH", `/api/rooms/${roomId}/me`, { nickname }, mid); memory.setNickname(nickname); await poll(); close(); }
      catch (e) { err.textContent = (e as Error).message; }
    };
    input.addEventListener("keydown", (e) => { const k = e as KeyboardEvent; if (k.key === "Enter" && !k.isComposing) void save(); });
    fill(drawerHost, h("div", { class: "drawer" }, h("div", { class: "inner" },
      drawerHead("改我的名字", close), input,
      h("div", { class: "muted" }, "只改这个饭局里的名字，之前 roll 和排除的记录会一起更新。"),
      h("div", { class: "row" }, h("button", { class: "primary", onclick: () => void save() }, "保存")), err)));
    input.focus();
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
      h("div", { class: "radius-grid" }, ...RADII.map((m) => h("button", { class: m === cur ? "on" : "", "aria-pressed": String(m === cur), onclick: () => pick(m) }, m === cur ? svgSpan("ic", SVG_CHECK) : null, `${radiusKm(m)} 公里`))),
      err)));
  }

  function openCenterDrawer() {
    const err = h("div", { class: "err" });
    const close = () => fill(drawerHost, );
    const apply = async (pos: Record<string, number | string>) => {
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
      drawerHead("更改定位", close),
      h("div", { class: "muted" }, "饭局从这个位置找附近的店，没开手机定位的人看到的距离也从这里算。"),
      h("button", { class: "primary", onclick: useMine }, "用我的位置"),
      h("div", { class: "muted" }, "或输入地址或地标"),
      addressPicker((t) => void apply({ gcjLat: t.gcjLat, gcjLng: t.gcjLng, placeName: t.name })), err)));
  }

  function openDrawer() {
    const session: AddSession & { synced: Set<number> } = { pending: new Set(), added: new Map(), synced: new Set() };
    const rows: (() => void)[] = []; // 每张卡片的按钮刷新函数：只改按钮，不重建列表，保住滚动位置
    const note = h("div", { class: "err", role: "status" });
    const summary = h("div", { class: "muted" });
    const results = h("div", { class: "results" });
    const mineBox = h("div");
    const archivedBox = h("div");
    const quick = h("div", {}, mineBox, archivedBox); // 没有搜索时才显示
    const body = h("div", { class: "add-body" }, results, quick);
    const centerKey = () => JSON.stringify(state?.room.center);
    const cached = lastSearch?.center === centerKey() ? lastSearch : null;
    const q = h("input", { type: "text", placeholder: "搜店名，如：面", enterkeyhint: "search", "aria-label": "店名" }) as HTMLInputElement;
    const clear = h("button", { class: "clear-btn", "aria-label": "清空", hidden: true }, svgSpan("ic", SVG_X)) as HTMLButtonElement;
    const defaultRadius = cached?.radius ?? state?.room.radiusM ?? 2000;
    const sel = h("select", { "aria-label": "搜索半径" }, ...RADII.map((m) =>
      h("option", { value: String(m), ...(m === defaultRadius ? { selected: true } : {}) }, `${radiusKm(m)} 公里`))) as HTMLSelectElement;
    const scopeHint = h("div", { class: "muted" });
    const showScope = () => { scopeHint.textContent = `只搜索${state?.room.center.name ? `“${state.room.center.name}”` : "饭局定位点"}周边 ${radiusKm(Number(sel.value))} 公里的店`; };
    showScope();

    const sync = () => {
      rows.forEach((f) => f());
      summary.textContent = addSummary(state?.shops.length ?? 0, session.added.size);
    };
    const close = () => { onState = null; fill(drawerHost, ); void poll(); };

    const submit = async (s: ShopInput) => {
      const key = shopKey(s);
      if (session.pending.has(key)) return;
      session.pending.add(key); note.textContent = ""; sync();
      try {
        const r = await api("POST", `/api/rooms/${roomId}/shops`, s, mid);
        memory.rememberShop(s);
        if (state && !state.shops.some((x) => x.id === r.shop.id)) state.shops.push(r.shop);
        if (!r.existed || r.restored) session.added.set(key, r.shop.id);
      } catch (e) { note.textContent = `“${s.name}”没加上：${(e as Error).message}`; }
      session.pending.delete(key); sync(); void poll();
    };
    const undo = async (s: ShopInput) => {
      const key = shopKey(s);
      const id = session.added.get(key);
      if (id === undefined || session.pending.has(key)) return;
      session.pending.add(key); note.textContent = ""; sync();
      try {
        await api("DELETE", `/api/rooms/${roomId}/shops/${id}`, undefined, mid);
        session.added.delete(key);
        if (state) state.shops = state.shops.filter((x) => x.id !== id);
      } catch (e) { note.textContent = `“${s.name}”没撤销成：${(e as Error).message}`; }
      session.pending.delete(key); sync(); void poll();
    };
    // “撤销”放在“已加入”下方，不占用“加入”原来的位置，连点不会误撤
    const addAction = (s: ShopInput, label = "加入") => {
      const host = h("div", { class: "add-act" });
      let shown = "";
      const draw = () => {
        const st = addState(s, state?.shops ?? [], session);
        if (st === shown) return;
        shown = st;
        if (st === "add") fill(host, h("button", { class: "second", onclick: () => submit(s) }, label));
        else if (st === "pending") fill(host, h("button", { class: "second loading", disabled: true }, label));
        else fill(host, h("span", { class: "added-tag" }, st === "added" ? "已加入" : "已在列表"),
          st === "added" ? h("button", { class: "undo", "aria-label": `撤销加入${s.name}`, onclick: () => undo(s) }, "撤销") : null);
      };
      rows.push(draw); draw();
      return host;
    };
    const shopRow = (s: ShopInput, radiusM = currentRadius) => h("div", { class: "card add-card" }, logo(s),
      h("div", { class: "info" }, shopName(s.name), ...shopMeta(s, radiusM)), addAction(s));
    const inRoom = (s: ShopInput) => !!state?.shops.some((x) => shopKey(x) === shopKey(s));

    // 旧店来自本机所有饭局或改定位之前，离当前定位超过 5 公里的折叠起来，只能看不能加
    const pickNear = <T extends ShopInput>(list: T[]) => (currentCenter ? reusableShops(list, currentCenter) : { shops: list, tooFar: [] as T[] });
    const oldShops = (title: string, r: { shops: ShopInput[]; tooFar: ShopInput[] }) => (r.shops.length || r.tooFar.length ? [h("h2", {}, title),
      r.shops.length ? h("div", { class: "shop-grid" }, ...r.shops.map((s) => shopRow(s))) : null,
      r.tooFar.length ? h("details", { class: "far-fold" }, h("summary", {}, `另有 ${r.tooFar.length} 家离这里超过 5 公里，已折叠`, svgSpan("ic", SVG_DOWN)),
        h("div", { class: "shop-grid" }, ...r.tooFar.map((s) => h("div", { class: "card add-card too-far" }, logo(s),
          h("div", { class: "info" }, shopName(s.name), ...shopMeta(s)), h("div", { class: "add-act" }, h("span", { class: "added-tag" }, "太远")))))) : null] : []);
    const own = memory.myShops().filter((s) => !inRoom(s)), mineAll = pickNear(own);
    const mine = { ...mineAll, shops: mineAll.shops.slice(0, 20) };
    fill(mineBox, ...oldShops("我加过的店", mine));
    api("GET", `/api/rooms/${roomId}/archived`, undefined, mid).then((r) => {
      const rest = mineAll.shops.slice(20), mineKeys = new Set(own.filter((s) => !rest.includes(s)).map(shopKey)); // 上面已列出或已计入过远的不重复
      fill(archivedBox, ...oldShops("本饭局归档过的店", pickNear((r.shops as Shop[]).filter((s) => !inRoom(s) && !mineKeys.has(shopKey(s))))));
    }).catch(() => {});

    const showResults = (kw: string, used: number, pois: AmapPoi[]) => {
      const next = nextRadius(used);
      quick.hidden = true;
      fill(results,
        h("div", { class: "result-head" },
          h("span", { class: "muted" }, pois.length ? `找到 ${pois.length} 家` : noResultHint(used, kw)),
          addAction({ amapId: null, name: kw, address: "", lat: null, lng: null, photoUrl: null, rating: null, cost: null }, `手动添加“${kw}”`)),
        pois.length ? h("div", { class: "shop-grid" }, ...pois.map((p) => shopRow({ ...p, amapId: p.amapId }, used))) : null,
        !pois.length && next ? h("button", { class: "second", onclick: () => { sel.value = String(next); showScope(); void doSearch(); } }, `扩大到 ${radiusKm(next)} 公里`) : null);
    };
    let seq = 0; // 只认最后一次搜索，慢响应不覆盖新结果
    const doSearch = async () => {
      const kw = q.value.trim();
      if (!kw) return;
      const my = ++seq;
      note.textContent = ""; q.blur(); quick.hidden = true; body.scrollTop = 0;
      fill(results, loadingLine("搜索中…"));
      const used = Number(sel.value);
      try {
        const r = await api("GET", `/api/rooms/${roomId}/search?q=${encodeURIComponent(kw)}&radius=${used}`, undefined, mid);
        if (my !== seq) return;
        lastSearch = { kw, radius: used, pois: r.pois, center: centerKey() };
        showResults(kw, used, r.pois);
      } catch (e) {
        if (my !== seq) return;
        fill(results, h("div", { class: "err" }, (e as Error).message), h("button", { class: "second", onclick: () => void doSearch() }, "重试"));
      }
    };
    const syncClear = () => { clear.hidden = !q.value; };
    q.addEventListener("input", syncClear);
    q.addEventListener("keydown", (e) => { const k = e as KeyboardEvent; if (k.key === "Enter" && !k.isComposing) void doSearch(); });
    clear.addEventListener("click", () => {
      seq++; q.value = ""; lastSearch = null; note.textContent = ""; fill(results, ); quick.hidden = false; body.scrollTop = 0; syncClear(); q.focus();
    });
    sel.addEventListener("change", () => { showScope(); if (q.value.trim()) void doSearch(); });

    fill(drawerHost, h("div", { class: "drawer add-drawer" }, h("div", { class: "inner" },
      h("div", { class: "add-top" }, drawerHead("加店", close),
        h("div", { class: "search-row" }, h("div", { class: "search-box" }, q, clear), sel, h("button", { class: "second search-btn", onclick: () => void doSearch() }, "搜索")),
        scopeHint),
      body,
      h("div", { class: "add-done" }, h("div", { class: "add-status" }, summary, note), h("button", { class: "primary", onclick: close }, "完成")))));
    if (cached) { q.value = cached.kw; syncClear(); showResults(cached.kw, cached.radius, cached.pois); }
    onState = () => {
      for (const id of session.added.values()) if (state?.shops.some((x) => x.id === id)) session.synced.add(id);
      for (const [key, id] of session.added) if (session.synced.has(id) && !state?.shops.some((x) => x.id === id)) session.added.delete(key); // 被同事移除
      sync();
    };
    sync();
  }

  await poll();
  void refreshLocation().then(render);
  if (state && memory.takeJustCreated(roomId)) openShareDrawer(undefined, undefined, true);
  setInterval(poll, 3000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void poll(); });
}

function renderJoin(roomId: string): Promise<void> {
  return new Promise((resolve) => {
    const err = h("div", { class: "err" });
    const nick = h("input", { type: "text", placeholder: "你的昵称", maxlength: 20, value: memory.getNickname() ?? "" }) as HTMLInputElement;
    const btn = h("button", { class: "primary block" }, "加入") as HTMLButtonElement;
    let done = false;
    const go = async () => {
      if (btn.disabled || done) return; // 连点只提交一次
      btn.disabled = true; btn.classList.add("loading"); err.textContent = "";
      try {
        const r = await api("POST", `/api/rooms/${roomId}/join`, { nickname: nick.value.trim(), deviceId: memory.deviceId() });
        done = true;
        memory.setNickname(nick.value.trim());
        memory.setMemberId(roomId, r.memberId);
        resolve();
      } catch (e) { err.textContent = (e as Error).message; }
      finally { btn.disabled = false; btn.classList.remove("loading"); }
    };
    btn.addEventListener("click", () => void go());
    nick.addEventListener("keydown", (e) => { const k = e as KeyboardEvent; if (k.key === "Enter" && !k.isComposing) void go(); });
    const info = h("div");
    const title = h("h1", {}, "…");
    fill(app, h("div", { class: "narrow join" }, brand(), h("div", { class: "join-panel" },
      h("div", { class: "join-head" }, h("div", { class: "eyebrow" }, "加入饭局"), title),
      h("div", { class: "join-body" }, info, nick, btn, err))));
    api("GET", `/api/rooms/${roomId}`).then((r: RoomState) => {
      const rolled = r.result ? r.shops.find((x) => x.id === r.result!.shopId) : undefined;
      title.textContent = r.room.name;
      info.className = "join-info";
      fill(info,
        r.room.center.name ? h("div", {}, `定位：${r.room.center.name}附近`) : null,
        h("div", {}, r.members.length ? `已有 ${r.members.length} 人：${r.members.join("、")}` : "还没有人加入"),
        h("div", {}, rolled ? `今天已 roll 出：${rolled.name}` : "今天还没 roll"));
    }).catch((e) => { err.textContent = (e as Error).message; });
  });
}

const m = location.pathname.match(/^\/r\/([a-z0-9]{8})\/?$/);
if (m) void renderRoom(m[1]!);
else renderHome();
