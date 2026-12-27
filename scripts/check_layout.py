#!/usr/bin/env python3
"""布局检查：首页、饭局页、加店抽屉、roll 动画遮罩四种状态 × 多宽度，断言无横向滚动、可点击元素两两不重叠。
用法：PLAYWRIGHT_BROWSERS_PATH=~/.cache/ms-playwright python3 scripts/check_layout.py [BASE_URL] [OUT_DIR]
不给 BASE_URL 时自己起一个临时服务，数据只在内存里，跑完就没有了；需要环境变量 AMAP_KEY（真实搜索“面”）和已构建的 public/app.js。
给了 BASE_URL 就连那个服务，会在它的数据库里留下 6 个“布局测试”饭局，别指向线上。"""
import atexit, json, os, socket, subprocess, sys, time, urllib.request
from playwright.sync_api import sync_playwright

OUT = os.path.expanduser(sys.argv[2] if len(sys.argv) > 2 else os.path.join(__import__("tempfile").gettempdir(), "lunch-roll-layout"))
WIDTHS = [320, 375, 414, 768, 1024, 1280]  # 768 覆盖 ≥720 居中弹窗，1024/1280 覆盖 ≥900 双栏
LONG = {"amapId": None, "name": "这是一家名字特别特别长的老字号手工拉面馆分店（西湖文化广场旗舰店二号楼）", "address": "浙江省杭州市上城区一个非常非常长的地址字符串用来测试自动换行不撑破宽度1234567890abcdefghijklmnopqrstuvwxyz",
        "lat": None, "lng": None, "photoUrl": None, "rating": None, "cost": None}

def start_server():
    if not os.environ.get("AMAP_KEY"): sys.exit("缺少环境变量 AMAP_KEY")
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]
    env = {**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "DB_PATH": ":memory:"}
    root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    proc = subprocess.Popen(["bun", "run", "src/server/main.ts"], cwd=root, env=env, stdout=subprocess.DEVNULL)
    atexit.register(lambda: (proc.terminate(), proc.wait()))
    base = f"http://127.0.0.1:{port}"
    for _ in range(100):
        if proc.poll() is not None: sys.exit(f"临时服务没起来，退出码 {proc.returncode}")
        try: urllib.request.urlopen(base).close(); return base
        except OSError: time.sleep(0.1)
    sys.exit("临时服务 10 秒内没有响应")

BASE = sys.argv[1] if len(sys.argv) > 1 else start_server()
os.makedirs(OUT, exist_ok=True)
def post(path, data, mid=None):
    h = {"content-type": "application/json"}
    if mid: h["X-Member-Id"] = mid
    return json.load(urllib.request.urlopen(urllib.request.Request(BASE + path, json.dumps(data).encode(), h)))
def mkroom():
    room = post("/api/rooms", {"name": "布局测试", "gcjLat": 30.2741, "gcjLng": 120.1551})["roomId"]
    mid = post(f"/api/rooms/{room}/join", {"nickname": "测试员"})["memberId"]
    for n in ["店一", "店二", "店三"]:
        post(f"/api/rooms/{room}/shops", {"name": n, "address": "某路1号"}, mid)
    return room, mid
fails = []

def inter(a, b):
    return min(a["right"], b["right"]) - max(a["left"], b["left"]) > 0.5 and min(a["bottom"], b["bottom"]) - max(a["top"], b["top"]) > 0.5

JS = """() => {
  const sel = 'button, a[href], select, input, textarea, [role=button]';
  const out = [];
  for (const e of document.querySelectorAll(sel)) {
    const b = e.getBoundingClientRect(), cs = getComputedStyle(e);
    const r = { left: b.left, right: b.right, top: b.top, bottom: b.bottom, width: b.width, height: b.height };
    const list = e.closest('.add-body');  // 滚动区内只算露出来的部分
    if (list) { const c = list.getBoundingClientRect(); r.top = Math.max(r.top, c.top); r.bottom = Math.min(r.bottom, c.bottom); r.height = r.bottom - r.top; }
    if (r.width < 1 || r.height < 1 || cs.display === 'none' || cs.visibility === 'hidden') continue;
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) continue;
    const top = document.elementFromPoint(Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1), Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1));
    if (!top || !(top === e || e.contains(top) || top.contains(e))) continue;  // 被抽屉/遮罩盖住的不可点
    out.push({ t: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 10), left: r.left, right: r.right, top: r.top, bottom: r.bottom });
  }
  return { els: out, sw: document.documentElement.scrollWidth, iw: innerWidth };
}"""

# 对齐：同一行的控件等高且中线一致；同组店铺卡片一样大；顶部两行最右按钮左右都对齐
ALIGN = """() => {
  const out = [], box = e => e.getBoundingClientRect(), name = e => (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 8);
  const vis = e => { const b = box(e); return b.width > 1 && b.height > 1; }, spread = a => Math.max(...a) - Math.min(...a);
  const root = document.querySelector('.slot-overlay, .drawer .inner') || document.querySelector('#app');
  for (const p of root.querySelectorAll('*')) {
    const cs = getComputedStyle(p); if (cs.display !== 'flex' || cs.flexDirection === 'column') continue;
    const lines = {};
    for (const e of p.children) if (vis(e) && e.matches('button:not(.clear-btn):not(.icon-btn):not(.link-btn), a.btn-link, select, input, .search-box')) (lines[Math.round((box(e).top + box(e).bottom) / 24)] ??= []).push(e);
    for (const l of Object.values(lines)) if (l.length > 1 && (spread(l.map(e => box(e).height)) > 1 || spread(l.map(e => box(e).top)) > 1)) out.push('同行不齐：' + l.map(e => name(e) + ' ' + Math.round(box(e).height)).join('、'));
  }
  for (const g of root.querySelectorAll('.shop-grid')) {
    const c = [...g.children].filter(vis);
    if (c.length > 1 && (spread(c.map(e => box(e).width)) > 1 || spread(c.map(e => box(e).height)) > 1)) out.push('店铺卡片大小不一：' + c.map(e => Math.round(box(e).width) + '×' + Math.round(box(e).height)).join('、'));
  }
  for (const b of root.querySelectorAll('.dist-tag b')) if (b.scrollWidth > b.clientWidth + 1 || box(b).right > box(b.closest('.dist')).right + 1) out.push('距离数字被截断：' + b.textContent);
  if (innerWidth >= 375) for (const i of root.querySelectorAll('.dist-tag i')) if (i.scrollWidth > i.clientWidth + 1 && i.textContent.length <= 7) out.push('距离地名被截断：' + i.textContent);
  const nav = root.querySelector('.top-nav button:last-child'), share = root.querySelector('.share-room');
  if (nav && share && (Math.abs(box(nav).left - box(share).left) > 1 || Math.abs(box(nav).right - box(share).right) > 1)) out.push('顶部按钮与分享饭局不对齐');
  return out;
}"""

def check(pg, state, w, need=()):
    r = pg.evaluate(JS)
    pg.screenshot(path=f"{OUT}/layout-{state}-{w}.png")
    if r["sw"] > r["iw"]: fails.append(f"{state}-{w}: scrollWidth {r['sw']} > {r['iw']}")
    els = r["els"]
    names = [e["t"] for e in els]
    for n in need:
        if not any(n in t for t in names): fails.append(f"{state}-{w}: 缺少可点击元素“{n}”（实有 {names}）")
    for i in range(len(els)):
        for j in range(i + 1, len(els)):
            if {els[i]["t"], els[j]["t"]} == {"店名", "清空"}: continue  # 清空按钮就在输入框内
            if inter(els[i], els[j]): fails.append(f"{state}-{w}: “{els[i]['t']}” 与 “{els[j]['t']}” 重叠")
        if els[i]["right"] > r["iw"] + 0.5: fails.append(f"{state}-{w}: “{els[i]['t']}” 超出右侧")
    for x in pg.evaluate(ALIGN): fails.append(f"{state}-{w}: {x}")
    print(f"{state}-{w}: scrollWidth={r['sw']}/{r['iw']} 元素 {len(els)} 个：{names}")
    return r

with sync_playwright() as p:
    br = p.chromium.launch()
    for w in WIDTHS:
        mobile = w < 900
        room, mid = mkroom()
        def new(): 
            c = br.new_context(viewport={"width": w, "height": 800}, is_mobile=mobile, has_touch=mobile)
            c.add_init_script("localStorage.setItem('lr:shops', %s); localStorage.setItem('lr:member:%s', %s); localStorage.setItem('lr:nickname','\"测试员\"'); localStorage.setItem('lr:rooms', %s)"
                % (json.dumps(json.dumps([LONG])), room, json.dumps(json.dumps(mid)), json.dumps(json.dumps([{"id": room, "name": "布局测试"}]))))
            return c
        ctx = new(); pg = ctx.new_page()
        pg.goto(BASE + "/"); pg.wait_for_selector(".hero")
        check(pg, "home", w, ["用我的位置建饭局", "查找"])
        pg.goto(f"{BASE}/r/{room}"); pg.wait_for_selector(".bar button")
        pg.wait_for_selector(".card")
        check(pg, "room", w, ["新开饭局", "我的饭局", "分享饭局", "改名", "加店", "roll"])
        # roll 动画遮罩
        pg.click(".bar button.primary")
        pg.wait_for_selector(".slot-overlay")
        check(pg, "overlay", w, ["静音", "跳过"])
        mu = pg.evaluate("() => { const r = e => document.querySelector(e).getBoundingClientRect(); const m = r('.slot-mute'), k = r('.slot-skip'); return { gap: k.left - m.right, top: m.top, pos: getComputedStyle(document.querySelector('.slot-mute')).position }; }")
        if mu["gap"] < 8: fails.append(f"overlay-{w}: 静音与跳过间距 {mu['gap']:.1f} < 8")
        pg.click(".slot-skip"); pg.wait_for_selector(".slot-overlay", state="detached")
        # 加店抽屉
        if w >= 900: assert pg.evaluate("() => getComputedStyle(document.querySelector('.room-main .shop-grid')).gridTemplateColumns.split(' ').length") == 2, "双栏未生效"
        pg.click(".bar >> text=加店")
        pg.wait_for_selector(".drawer")
        if w >= 720:
            ib = pg.evaluate("() => { const r = document.querySelector('.drawer .inner').getBoundingClientRect(); return [r.width, r.height / innerHeight]; }")
            if ib[0] > 681 or ib[1] > 0.83: fails.append(f"drawer-{w}: 弹窗尺寸 {ib}")
        pg.fill(".drawer .search-row input", "面")
        pg.click(".drawer .search-row .search-btn")
        try:
            pg.wait_for_selector(".drawer .results .card", timeout=15000)
        except Exception:
            fails.append(f"drawer-{w}: 无搜索结果（Key 是否可用？）")
        pg.wait_for_timeout(500)
        r = check(pg, "drawer", w, ["关闭"])
        fonts = pg.evaluate("() => Math.min(...[...document.querySelectorAll('.drawer input,.drawer select')].map(e => parseFloat(getComputedStyle(e).fontSize)))")
        if fonts < 16: fails.append(f"drawer-{w}: 表单字号 {fonts} < 16")
        ctx.close()
    br.close()
if fails:
    print("FAIL"); [print(" -", f) for f in fails]; sys.exit(1)
print("OK 全部断言通过")
