#!/usr/bin/env python3
"""生成 public/og.png（1200x630）。中文字体不进仓库：用环境变量 OG_FONT 指定
Noto Sans CJK SC Bold（SIL OFL 可商用）路径；未设置时用 fc-match 查找本机字体。
用法：python3 scripts/build_og.py"""
import base64, os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
def _find_font() -> str:
    import subprocess
    try:
        return subprocess.run(["fc-match", "-f", "%{file}", "Noto Sans CJK SC:bold"], capture_output=True, text=True).stdout.strip()
    except FileNotFoundError:
        return ""
font = Path(os.environ.get("OG_FONT") or _find_font())
if not font.is_file():
    raise SystemExit("缺少中文字体：请用 OG_FONT 指定 Noto Sans CJK SC Bold 路径")
b64 = base64.b64encode(font.read_bytes()).decode()
logo = (ROOT / "public/logo.svg").read_text().replace("<svg ", '<svg width="440" height="440" ', 1)
html = f"""<html><head><style>
@font-face {{ font-family: OG; src: url(data:font/otf;base64,{b64}); font-weight: 700; }}
body {{ margin:0; width:1200px; height:630px; background:#fff3e0; font-family: OG, sans-serif; display:flex; align-items:center; }}
.l {{ width:470px; display:flex; justify-content:center; padding-left:60px; }}
.r {{ flex:1; padding-left:50px; padding-right:60px; }}
h1 {{ margin:0; font-size:150px; line-height:1.1; color:#ef6c00; font-weight:700; }}
p {{ margin:28px 0 0; font-size:46px; line-height:1.4; color:#5d4037; font-weight:700; }}
</style></head><body><div class="l">{logo}</div><div class="r"><h1>饭骰</h1><p>今天吃什么？<br>大家一起 roll 一下</p></div></body></html>"""
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1200, "height": 630})
    pg.set_content(html)
    pg.evaluate("document.fonts.load('700 40px OG', '饭骰今天吃什么')")
    pg.wait_for_timeout(300)
    ok = pg.evaluate("document.fonts.check('700 40px OG', '饭骰今天吃什么')")
    pg.screenshot(path=str(ROOT / "public/og.png"))
    b.close()
print("font loaded:", ok)
