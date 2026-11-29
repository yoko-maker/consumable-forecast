# アイコン生成: python tools/make_icons.py web
# マイログのアイコン（緑の地に線で描いたノートとチェックリスト）を SVG で組み立て、全サイズの PNG を書き出す。
# 色は画面と同じ系統（緑 #365545 付近・生成り #fbfcfa）。
# PNG への変換には rsvg-convert（librsvg）を使う:
#   macOS: brew install librsvg / Ubuntu: sudo apt install librsvg2-bin
import shutil
import subprocess
import sys
from pathlib import Path

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else "web")

# 1024×1024 のキャンバスに描く絵（背景なし）
ART = """
  <!-- ノート（線で描く）。マイログの画面と同じ、落ち着いた緑と生成り色 -->
  <g fill="none" stroke="#fbfcfa" stroke-width="34" stroke-linecap="round" stroke-linejoin="round">
    <rect x="300" y="236" width="424" height="560" rx="72"/>
    <path d="M400 236 v560"/>
  </g>
  <!-- チェックリスト -->
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
    <path d="M468 418 l28 28 l52 -58" stroke="#c9dcb4" stroke-width="30"/>
    <path d="M596 418 h60" stroke="#fbfcfa" stroke-width="30" opacity=".75"/>
    <path d="M468 556 l28 28 l52 -58" stroke="#c9dcb4" stroke-width="30"/>
    <path d="M596 556 h60" stroke="#fbfcfa" stroke-width="30" opacity=".75"/>
    <path d="M476 680 h180" stroke="#fbfcfa" stroke-width="30" opacity=".45"/>
  </g>
  <!-- しおり -->
  <path d="M640 220 v120 l-34 -24 l-34 24 v-120 Z" fill="#e2b866"/>
"""

BG = """<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#4a7060"/><stop offset="1" stop-color="#2f4a3c"/></linearGradient></defs>"""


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
