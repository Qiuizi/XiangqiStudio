#!/usr/bin/env python3
"""Generate the CEL SVG and desktop icon variants. Requires Pillow."""

from io import BytesIO
from pathlib import Path
import struct

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
ICONS = ROOT / "src-tauri/icons"
INK = "#202722"
PAPER = "#faf6e9"
SVG = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <title>CEL · Chess Engine Lab</title>
  <rect x="1" y="1" width="62" height="62" rx="14" fill="{INK}"/>
  <path d="M17 35V19Q17 17 19 17H35M47 29V45Q47 47 45 47H29"
        fill="none" stroke="{PAPER}" stroke-width="6.5" stroke-linecap="round"/>
  <circle cx="32" cy="32" r="6.5" fill="{PAPER}"/>
</svg>
'''


def render(size: int) -> Image.Image:
    # Supersample with area averaging, not a sharpening filter. Hint the tiny
    # glyph to the physical pixel grid instead of shrinking the master PNG.
    scale = 12 if size <= 48 else 4
    canvas = Image.new("RGBA", (size * scale,) * 2)
    d = ImageDraw.Draw(canvas)

    def pt(n: float) -> int:
        return round(n * scale)

    def ellipse(x: float, y: float, radius: float) -> None:
        d.ellipse(tuple(map(pt, (x - radius, y - radius, x + radius, y + radius))), fill=PAPER)

    margin = size / 64
    d.rounded_rectangle(
        (pt(margin), pt(margin), pt(size - margin) - 1, pt(size - margin) - 1),
        radius=pt(size * 14 / 64), fill=INK,
    )
    if size <= 24:
        edge = round(size * .265625)
        end = round(size * .546875)
        weight = 2
        bend = .5
    else:
        edge = size * 17 / 64
        end = size * 35 / 64
        weight = size * 6.5 / 64
        bend = size * 2 / 64

    # Quadratic corner sampled from the SVG path. Opposite corners are a
    # 180° rotation, keeping their visual weight equivalent.
    points = [(edge, end), (edge, edge + bend)]
    for i in range(1, 9):
        t = i / 8
        points.append((edge + bend*t*t, edge + bend*(1-t)*(1-t)))
    points.append((end, edge))
    for leg in (points, [(size - x, size - y) for x, y in points]):
        d.line([(pt(x), pt(y)) for x, y in leg], fill=PAPER, width=pt(weight), joint="curve")
        for x, y in (leg[0], leg[-1]):
            ellipse(x, y, weight / 2)
    ellipse(size / 2, size / 2, size * 6.5 / 64)
    return canvas.resize((size, size), Image.Resampling.BOX)


def png(im: Image.Image) -> bytes:
    buf = BytesIO()
    im.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def main() -> None:
    (ROOT / "public/xiangqi.svg").write_text(SVG, encoding="utf-8")
    sizes = {
        "32x32.png": 32, "64x64.png": 64, "128x128.png": 128,
        "128x128@2x.png": 256, "256x256.png": 256, "512x512.png": 512,
        "icon.png": 512, "icon-master.png": 1024, "StoreLogo.png": 50,
    }
    sizes.update({f"Square{n}x{n}Logo.png": n for n in (30, 44, 71, 89, 107, 142, 150, 284, 310)})
    frames = {n: render(n) for n in set(sizes.values()) | {16, 20, 24, 48}}
    for name, size in sizes.items():
        (ICONS / name).write_bytes(png(frames[size]))

    ico_sizes = (16, 20, 24, 32, 48, 64, 128, 256)
    entries = bytearray()
    data = bytearray()
    for size in ico_sizes:
        frame = png(frames[size])
        dimension = size % 256
        entries += struct.pack("<BBBBHHII", dimension, dimension, 0, 0, 1, 32, len(frame),
                               6 + 16 * len(ico_sizes) + len(data))
        data += frame
    (ICONS / "icon.ico").write_bytes(struct.pack("<HHH", 0, 1, len(ico_sizes)) + entries + data)

    mac_sizes = {b"icp4": 16, b"ic11": 32, b"ic12": 64, b"ic07": 128, b"ic08": 256,
                 b"ic09": 512, b"ic10": 1024, b"ic13": 256, b"ic14": 512}
    chunks = []
    for tag, dims in mac_sizes.items():
        frame = png(frames[dims])
        chunks.append(struct.pack(">4sI", tag, len(frame) + 8) + frame)
    (ICONS / "icon.icns").write_bytes(struct.pack(">4sI", b"icns", sum(map(len, chunks)) + 8)
                                      + b"".join(chunks))


if __name__ == "__main__":
    main()
