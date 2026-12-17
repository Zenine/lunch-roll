#!/usr/bin/env python3
"""由 public/logo.svg 生成 favicon 全套 PNG（Playwright 渲染，可重跑）。
用法：python3 scripts/build_icons.py"""
import re
from pathlib import Path
from playwright.sync_api import sync_playwright

PUB = Path(__file__).resolve().parent.parent / "public"
svg = (PUB / "logo.svg").read_text()
(PUB / "favicon.svg").write_text(svg)
inner = re.sub(r'^.*?<rect width="512" height="512"[^>]*/>', "", svg, flags=re.S).replace("</svg>", "")

def page_svg(size: int) -> str:
    return f'<body style="margin:0;background:transparent">{svg.replace("<svg ", f"<svg width=\"{size}\" height=\"{size}\" ", 1)}</body>'

def apple_svg(size: int) -> str:
    # 不透明满版橙底，图形缩到 72% 居中留安全边距
    return (f'<body style="margin:0"><svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" viewBox="0 0 512 512">'
            f'<rect width="512" height="512" fill="#ef6c00"/><g transform="translate(256 256) scale(.78) translate(-256 -256)">{inner}</g></svg></body>')

jobs = [("favicon-32.png", 32, False), ("favicon-16.png", 16, False), ("icon-192.png", 192, False),
        ("icon-512.png", 512, False), ("apple-touch-icon.png", 180, True)]
with sync_playwright() as p:
    b = p.chromium.launch()
    for name, size, apple in jobs:
        pg = b.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
        pg.set_content(apple_svg(size) if apple else page_svg(size))
        pg.screenshot(path=str(PUB / name), omit_background=not apple, clip={"x": 0, "y": 0, "width": size, "height": size})
        pg.close()
    b.close()
print("ok")
