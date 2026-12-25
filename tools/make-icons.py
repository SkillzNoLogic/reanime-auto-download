#!/usr/bin/env python3
"""Generate the extension icons: lime rounded square, black download arrow into a tray.

Context: build tool, pure Python 3, writes icons/icon{16,48,128}.png.
Usage: python3 tools/make-icons.py
"""

from __future__ import annotations

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "icons"
SIZES = (16, 48, 128)
SAMPLES = 4

LIME = (140, 214, 0)
INK = (9, 9, 11)


def in_rounded_square(x: float, y: float, radius: float) -> bool:
    if x < radius and y < radius:
        return (x - radius) ** 2 + (y - radius) ** 2 <= radius**2
    if x > 1 - radius and y < radius:
        return (x - (1 - radius)) ** 2 + (y - radius) ** 2 <= radius**2
    if x < radius and y > 1 - radius:
        return (x - radius) ** 2 + (y - (1 - radius)) ** 2 <= radius**2
    if x > 1 - radius and y > 1 - radius:
        return (x - (1 - radius)) ** 2 + (y - (1 - radius)) ** 2 <= radius**2
    return True


def in_triangle(x: float, y: float, ax: float, ay: float, bx: float, by: float, cx: float, cy: float) -> bool:
    def sign(px: float, py: float, qx: float, qy: float, rx: float, ry: float) -> float:
        return (px - rx) * (qy - ry) - (qx - rx) * (py - ry)

    d1 = sign(x, y, ax, ay, bx, by)
    d2 = sign(x, y, bx, by, cx, cy)
    d3 = sign(x, y, cx, cy, ax, ay)
    has_neg = d1 < 0 or d2 < 0 or d3 < 0
    has_pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (has_neg and has_pos)


def in_arrow(x: float, y: float) -> bool:
    # shaft
    if 0.42 <= x <= 0.58 and 0.17 <= y <= 0.57:
        return True
    # downward head
    if in_triangle(x, y, 0.27, 0.47, 0.73, 0.47, 0.5, 0.76):
        return True
    # tray: bottom bar + two stubs
    if 0.18 <= x <= 0.82 and 0.81 <= y <= 0.89:
        return True
    if 0.18 <= x <= 0.26 and 0.67 <= y <= 0.89:
        return True
    if 0.74 <= x <= 0.82 and 0.67 <= y <= 0.89:
        return True
    return False


def sample_rgba(x: float, y: float) -> tuple[int, int, int, int]:
    if not in_rounded_square(x, y, 0.24):
        return (0, 0, 0, 0)
    if in_arrow(x, y):
        return (*INK, 255)
    return (*LIME, 255)


def render(size: int) -> list[list[tuple[int, int, int, int]]]:
    rows: list[list[tuple[int, int, int, int]]] = []
    for py in range(size):
        row: list[tuple[int, int, int, int]] = []
        for px in range(size):
            r = g = b = a = 0
            for sy in range(SAMPLES):
                for sx in range(SAMPLES):
                    x = (px + (sx + 0.5) / SAMPLES) / size
                    y = (py + (sy + 0.5) / SAMPLES) / size
                    sr, sg, sb, sa = sample_rgba(x, y)
                    r += sr * sa
                    g += sg * sa
                    b += sb * sa
                    a += sa
            total = SAMPLES * SAMPLES
            if a == 0:
                row.append((0, 0, 0, 0))
            else:
                row.append((round(r / a), round(g / a), round(b / a), round(a / total)))
        rows.append(row)
    return rows


def chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xFFFFFFFF)


def write_png(path: Path, rows: list[list[tuple[int, int, int, int]]]) -> None:
    height = len(rows)
    width = len(rows[0])
    raw = bytearray()
    for row in rows:
        raw.append(0)
        for r, g, b, a in row:
            raw.extend((r, g, b, a))
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    for size in SIZES:
        rows = render(size)
        out = OUT_DIR / f"icon{size}.png"
        write_png(out, rows)
        print(f"wrote {out.relative_to(ROOT)} ({size}x{size})")


if __name__ == "__main__":
    main()
