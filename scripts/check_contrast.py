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

BG, WHITE, TINT = "#f6f6f4", "#ffffff", "#fff3e0"
RESULT_BG = "#ffe6c2"  # .result 渐变较深一端
OVERLAY = "#34220f"    # .slot-overlay 径向渐变中心最亮处近似（取更亮的上界）
PAIRS = [  # (名称, 前景, 背景, 最低比值)
    ("主按钮 白字/#c84b00", rgb("#ffffff"), rgb("#c84b00"), 4.5),
    ("结果徽章 白字/#c84b00", rgb("#ffffff"), rgb("#c84b00"), 4.5),
    ("品牌名 #b54200/页面底", rgb("#b54200"), rgb(BG), 4.5),
    ("tint 按钮 #b54200/#fff3e0", rgb("#b54200"), rgb(TINT), 4.5),
    ("分享按钮 #b54200/白", rgb("#b54200"), rgb(WHITE), 4.5),
    ("次要文字 #5f5f59/页面底", rgb("#5f5f59"), rgb(BG), 4.5),
    ("次要文字 #5f5f59/白卡片", rgb("#5f5f59"), rgb(WHITE), 4.5),
    ("次要文字 #5f5f59/已排除卡 #efeeea", rgb("#5f5f59"), rgb("#efeeea"), 4.5),
    ("店铺次级信息 #52524c/白", rgb("#52524c"), rgb(WHITE), 4.5),
    ("核心指标 #3a3a35/白", rgb("#3a3a35"), rgb(WHITE), 4.5),
    ("否决标签 #b71c1c/#fdecec", rgb("#b71c1c"), rgb("#fdecec"), 4.5),
    ("移除按钮 #b71c1c/白卡片", rgb("#b71c1c"), rgb(WHITE), 4.5),
    ("错误提示 #c62828/页面底", rgb("#c62828"), rgb(BG), 4.5),
    ("正文 #222/页面底", rgb("#222222"), rgb(BG), 4.5),
    ("转盘提示 rgba(255,255,255,.78)/暗遮罩", mix("#ffffff", .78, OVERLAY), rgb(OVERLAY), 4.5),
    ("转盘标题 白/暗遮罩（大字）", rgb("#ffffff"), rgb(OVERLAY), 3),
    ("转盘按钮 白/半透明白叠暗遮罩", rgb("#ffffff"), mix("#ffffff", .15, OVERLAY), 4.5),
    ("转盘店名 #222/白", rgb("#222222"), rgb(WHITE), 4.5),
]
bad = 0
for name, fg, bg, need in PAIRS:
    r = ratio(fg, bg); ok = r >= need; bad += not ok
    print(f"{'OK  ' if ok else 'FAIL'} {r:5.2f} (>= {need}) {name}")
print("OK 全部通过" if not bad else f"FAIL {bad} 项不达标")
sys.exit(1 if bad else 0)
