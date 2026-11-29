# アイコン生成: python tools/make_icons.py web
# マイログのアイコン（ノートのキャラクター）を SVG で組み立て、全サイズの PNG を書き出す。
# PNG への変換には rsvg-convert（librsvg）を使う:
#   macOS: brew install librsvg / Ubuntu: sudo apt install librsvg2-bin
import shutil
import subprocess
import sys
from pathlib import Path

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "web")

# 1024×1024 のキャンバスに描く絵（背景なし）
ART = """
  <!-- しおり -->
  <path d="M624 176 h84 v170 l-42 -34 l-42 34 Z" fill="#ffc94d"/>
  <!-- ノート本体 -->
  <rect x="292" y="212" width="440" height="604" rx="60" fill="#ffffff"/>
  <!-- 背（とじ側） -->
  <path d="M352 212 h56 v604 h-56 a60 60 0 0 1 -60 -60 v-484 a60 60 0 0 1 60 -60 Z" fill="#ff8a8a"/>
  <rect x="396" y="212" width="12" height="604" fill="#ff6f6f" opacity="0.35"/>
  <!-- 顔 -->
  <circle cx="512" cy="392" r="20" fill="#353a5a"/>
  <circle cx="628" cy="392" r="20" fill="#353a5a"/>
  <path d="M540 440 q30 30 60 0" fill="none" stroke="#353a5a" stroke-width="16" stroke-linecap="round"/>
  <ellipse cx="482" cy="446" rx="24" ry="14" fill="#ffb3c1"/>
  <ellipse cx="658" cy="446" rx="24" ry="14" fill="#ffb3c1"/>
  <!-- チェックリスト -->
  <path d="M452 562 l18 18 l32 -36" fill="none" stroke="#33c08a" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="530" y="550" width="150" height="22" rx="11" fill="#cfd8f7"/>
  <path d="M452 652 l18 18 l32 -36" fill="none" stroke="#33c08a" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="530" y="640" width="120" height="22" rx="11" fill="#cfd8f7"/>
  <rect x="456" y="716" width="40" height="40" rx="10" fill="none" stroke="#cfd8f7" stroke-width="12"/>
  <rect x="530" y="725" width="136" height="22" rx="11" fill="#cfd8f7"/>
  <!-- きらきら -->
  <path d="M812 236 q8 44 52 52 q-44 8 -52 52 q-8 -44 -52 -52 q44 -8 52 -52 Z" fill="#ffffff"/>
  <path d="M196 690 q6 30 36 36 q-30 6 -36 36 q-6 -30 -36 -36 q30 -6 36 -36 Z" fill="#ffffff" opacity="0.9"/>
"""

BG = """<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#7b9cf7"/><stop offset="1" stop-color="#6a63e6"/></linearGradient></defs>"""


def svg(rounded: bool, scale: float) -> str:
    """rounded: 角丸の背景（一般用）／ scale: 絵の大きさ（maskable は安全領域 80% に収める）"""
    r = 'rx="228"' if rounded else ""
    off = 512 * (1 - scale)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">{BG}'
            f'<rect width="1024" height="1024" {r} fill="url(#g)"/>'
            f'<g transform="translate({off} {off}) scale({scale})">{ART}</g></svg>')


def render(src: str, size: int, name: str):
    tmp = OUT / f".{name}.svg"
    tmp.write_text(src, encoding="utf-8")
    try:
        subprocess.run(["rsvg-convert", "-w", str(size), "-h", str(size), str(tmp), "-o", str(OUT / name)], check=True)
    finally:
        tmp.unlink()


def main():
    if not shutil.which("rsvg-convert"):
        sys.exit("rsvg-convert が見つかりません（librsvg をインストールしてください）")
    general = svg(True, 1.0)
    (OUT / "icon.svg").write_text(general, encoding="utf-8")
    render(general, 192, "icon-192.png")
    render(general, 512, "icon-512.png")
    render(general, 32, "favicon-32.png")
    render(svg(False, 0.96), 180, "apple-touch-icon.png")   # iOS が角を丸める
    render(svg(False, 0.80), 512, "icon-maskable-512.png")  # Android の maskable
    print("アイコンを書き出しました:", OUT)


if __name__ == "__main__":
    main()
