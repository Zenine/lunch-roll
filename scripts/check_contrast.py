#!/usr/bin/env python3
"""关键前景/背景对比度核对：正常字 >= 4.5，大字(>=18px 或 >=14px 粗体) >= 3。
颜色与 public/style.css 保持一致；半透明色按底色混合后计算。用法：python3 scripts/check_contrast.py"""
import sys

def rgb(h):
    h = h.lstrip("#"); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
def mix(fg, a, bg):
    return tuple(round(f * a + b * (1 - a)) for f, b in zip(rgb(fg), rgb(bg)))
def lum(c):
    def ch(v):
        v /= 255; return v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = c; return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b)
def ratio(a, b):
    la, lb = sorted((lum(a), lum(b)), reverse=True); return (la + 0.05) / (lb + 0.05)

BG, WHITE, TINT = "#faf7f2", "#ffffff", "#fff0db"
RESULT_BG = "#ffe8c9"  # .result 渐变较深一端
OVERLAY = "#34220f"    # .slot-overlay 径向渐变中心最亮处近似（取更亮的上界）
PAIRS = [  # (名称, 前景, 背景, 最低比值)
    ("主按钮 白字/#c84a00", rgb("#ffffff"), rgb("#c84a00"), 4.5),
    ("结果徽章 白字/#c84a00", rgb("#ffffff"), rgb("#c84a00"), 4.5),
    ("品牌名 #a83c00/页面底", rgb("#a83c00"), rgb(BG), 4.5),
    ("弱按钮 #4d453d/#e7ded1", rgb("#4d453d"), rgb("#e7ded1"), 4.5),
    ("次按钮按下 #a83c00/#ffe9cf", rgb("#a83c00"), rgb("#ffe9cf"), 4.5),
    ("危险按钮按下 #b71c1c/#fdecec", rgb("#b71c1c"), rgb("#fdecec"), 4.5),
    ("主按钮悬停 白/#b34200", rgb("#ffffff"), rgb("#b34200"), 4.5),
    ("tint 按钮 #a83c00/#fff0db", rgb("#a83c00"), rgb(TINT), 4.5),
    ("分享按钮 #a83c00/白", rgb("#a83c00"), rgb(WHITE), 4.5),
    ("次要文字 #665d55/页面底", rgb("#665d55"), rgb(BG), 4.5),
    ("次要文字 #665d55/白卡片", rgb("#665d55"), rgb(WHITE), 4.5),
    ("次要文字 #665d55/已排除卡 #f3efe9", rgb("#665d55"), rgb("#f3efe9"), 4.5),
    ("店铺次级信息 #574f47/白", rgb("#574f47"), rgb(WHITE), 4.5),
    ("核心指标 #3d352d/白", rgb("#3d352d"), rgb(WHITE), 4.5),
    ("否决标签 #b71c1c/#fdecec", rgb("#b71c1c"), rgb("#fdecec"), 4.5),
    ("移除按钮 #6e655c/白卡片", rgb("#6e655c"), rgb(WHITE), 4.5),
    ("错误提示 #c62828/页面底", rgb("#c62828"), rgb(BG), 4.5),
    ("正文 #241d17/页面底", rgb("#241d17"), rgb(BG), 4.5),
    ("转盘提示 rgba(255,255,255,.78)/暗遮罩", mix("#ffffff", .78, OVERLAY), rgb(OVERLAY), 4.5),
    ("转盘标题 白/暗遮罩（大字）", rgb("#ffffff"), rgb(OVERLAY), 3),
    ("转盘按钮 白/半透明白叠暗遮罩", rgb("#ffffff"), mix("#ffffff", .15, OVERLAY), 4.5),
    ("转盘店名 #241d17/白", rgb("#241d17"), rgb(WHITE), 4.5),
    ("距离标签 #a83c00/浅橙", rgb("#a83c00"), rgb(TINT), 4.5),
    ("定位地名 #a83c00/#ffe3bf", rgb("#a83c00"), rgb("#ffe3bf"), 4.5),
    ("定位条“更改” #574f47/#ffe3bf", rgb("#574f47"), rgb("#ffe3bf"), 4.5),
    ("已排除店名 #5c534a/灰卡", rgb("#5c534a"), rgb("#f3efe9"), 4.5),
    ("已排除副信息 #6a625a/灰卡", rgb("#6a625a"), rgb("#f3efe9"), 4.5),
    ("移除按钮 #6e655c/灰卡", rgb("#6e655c"), rgb("#f3efe9"), 4.5),
    ("结果卡说明 #574f47/结果卡底", rgb("#574f47"), rgb(RESULT_BG), 4.5),
    ("已加入标签 #665d55/#f2ece4", rgb("#665d55"), rgb("#f2ece4"), 4.5),
    ("邀请卡小字 白/#cf4600", rgb("#ffffff"), rgb("#cf4600"), 4.5),
    ("首页说明 #574f47/#ffe9cc", rgb("#574f47"), rgb("#ffe9cc"), 4.5),
    ("首页标题 #a83c00/#ffe9cc", rgb("#a83c00"), rgb("#ffe9cc"), 4.5),
]
bad = 0
for name, fg, bg, need in PAIRS:
    r = ratio(fg, bg); ok = r >= need; bad += not ok
    print(f"{'OK  ' if ok else 'FAIL'} {r:5.2f} (>= {need}) {name}")
print("OK 全部通过" if not bad else f"FAIL {bad} 项不达标")
sys.exit(1 if bad else 0)
