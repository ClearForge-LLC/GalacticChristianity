#!/usr/bin/env python3
"""Zero-dependency, deterministic PNG asset generator for ClearView & Words of Jesus PWA.

Uses only Python 3 standard library (`struct`, `zlib`, `math`) so builds stay
fast, self-contained, and byte-identical across platforms without Pillow/Cairo.
"""

from __future__ import annotations

import math
import struct
import zlib
from typing import Dict, Tuple

Color = Tuple[int, int, int]

# Dark Slate editorial palette (matches site/src/styles.css [data-theme="slate"])
BG: Color = (20, 19, 17)         # #141311
BG_ELEV: Color = (29, 27, 24)    # #1d1b18
BORDER: Color = (51, 47, 41)     # #332f29
INK: Color = (238, 234, 225)     # #eeeae1
INK_MUTED: Color = (181, 174, 161)  # #b5aea1
ACCENT: Color = (217, 140, 95)   # #d98c5f
E_BG: Color = (28, 44, 32)
E_INK: Color = (155, 209, 164)
I_BG: Color = (46, 38, 21)
I_INK: Color = (229, 195, 119)
S_BG: Color = (34, 32, 54)
S_INK: Color = (188, 182, 237)
STEEL_BG: Color = (46, 29, 25)
STEEL_INK: Color = (235, 160, 140)


def _png_chunk(tag: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(tag + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)


def encode_rgb_png(width: int, height: int, rgb: bytearray) -> bytes:
    """Encode an RGB bytearray (len == width * height * 3) into a deterministic PNG."""
    stride = width * 3
    raw = bytearray((stride + 1) * height)
    for y in range(height):
        dst = y * (stride + 1)
        raw[dst] = 0  # Filter type 0 (None)
        src = y * stride
        raw[dst + 1 : dst + 1 + stride] = rgb[src : src + stride]
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(raw), level=6)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _png_chunk(b"IHDR", ihdr)
        + _png_chunk(b"IDAT", idat)
        + _png_chunk(b"IEND", b"")
    )


class Canvas:
    __slots__ = ("w", "h", "buf")

    def __init__(self, width: int, height: int, fill: Color = BG) -> None:
        self.w = width
        self.h = height
        row = bytes(fill) * width
        self.buf = bytearray(row * height)

    def fill_rect(self, x0: int, y0: int, x1: int, y1: int, color: Color) -> None:
        x0 = max(0, x0)
        y0 = max(0, y0)
        x1 = min(self.w, x1)
        y1 = min(self.h, y1)
        if x0 >= x1 or y0 >= y1:
            return
        span = bytes(color) * (x1 - x0)
        stride = self.w * 3
        b = self.buf
        for y in range(y0, y1):
            off = y * stride + x0 * 3
            b[off : off + len(span)] = span

    def fill_rounded_rect(self, x0: int, y0: int, x1: int, y1: int, radius: int, color: Color) -> None:
        if radius <= 0:
            self.fill_rect(x0, y0, x1, y1, color)
            return
        r = min(radius, (x1 - x0) // 2, (y1 - y0) // 2)
        self.fill_rect(x0, y0 + r, x1, y1 - r, color)
        self.fill_rect(x0 + r, y0, x1 - r, y0 + r, color)
        self.fill_rect(x0 + r, y1 - r, x1 - r, y1, color)
        r2 = r * r
        for dy in range(r):
            dx = int(math.floor(math.sqrt(max(0, r2 - (r - dy - 0.5) ** 2))))
            self.fill_rect(x0 + r - dx, y0 + dy, x1 - r + dx, y0 + dy + 1, color)
            self.fill_rect(x0 + r - dx, y1 - 1 - dy, x1 - r + dx, y1 - dy, color)

    def stroke_rounded_rect(
        self, x0: int, y0: int, x1: int, y1: int, radius: int, thickness: int, color: Color, inner_fill: Color
    ) -> None:
        self.fill_rounded_rect(x0, y0, x1, y1, radius, color)
        self.fill_rounded_rect(
            x0 + thickness,
            y0 + thickness,
            x1 - thickness,
            y1 - thickness,
            max(0, radius - thickness),
            inner_fill,
        )

    def fill_circle(self, cx: float, cy: float, r: float, color: Color) -> None:
        x0 = max(0, int(math.floor(cx - r)))
        x1 = min(self.w, int(math.ceil(cx + r)) + 1)
        y0 = max(0, int(math.floor(cy - r)))
        y1 = min(self.h, int(math.ceil(cy + r)) + 1)
        r2 = r * r
        stride = self.w * 3
        cr, cg, cb = color
        b = self.buf
        for y in range(y0, y1):
            dy2 = (y + 0.5 - cy) ** 2
            rem = r2 - dy2
            if rem <= 0:
                continue
            dx = math.sqrt(rem)
            sx = max(x0, int(math.ceil(cx - dx - 0.5)))
            ex = min(x1, int(math.floor(cx + dx + 0.5)) + 1)
            if sx < ex:
                span = bytes((cr, cg, cb)) * (ex - sx)
                off = y * stride + sx * 3
                b[off : off + len(span)] = span

    def draw_thick_segment(self, x0: float, y0: float, x1: float, y1: float, radius: float, color: Color) -> None:
        dist = math.hypot(x1 - x0, y1 - y0)
        steps = max(1, int(math.ceil(dist / max(1.0, radius * 0.45))))
        for i in range(steps + 1):
            t = i / steps
            self.fill_circle(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, radius, color)

    def to_png(self) -> bytes:
        return encode_rgb_png(self.w, self.h, self.buf)


def render_icon_png(size: int, maskable: bool = False) -> bytes:
    """Render the ClearView open-book emblem at `size`x`size` PNG."""
    c = Canvas(size, size, BG)
    s = size / 512.0

    if not maskable:
        # Subtle inner frame matching icon.svg
        pad = int(round(36 * s))
        rad = int(round(84 * s))
        thick = max(2, int(round(10 * s)))
        c.stroke_rounded_rect(pad, pad, size - pad, size - pad, rad, thick, BORDER, BG)
        scale = s
        ox = 0.0
        oy = 0.0
    else:
        # Safe-zone centered emblem (74% scale inside full-bleed BG for Android maskable icons)
        scale = s * 0.74
        ox = size * 0.13
        oy = size * 0.13

    def pt(x: float, y: float) -> Tuple[float, float]:
        return (ox + x * scale, oy + y * scale)

    stroke_r = max(2.2, 10.0 * scale)
    spine_r = max(2.0, 9.0 * scale)

    # Open book silhouette: left & right curved pages approximated cleanly with 3-segment arcs
    left_top = [pt(128, 156), pt(176, 158), pt(220, 171), pt(256, 192)]
    right_top = [pt(256, 192), pt(292, 171), pt(336, 158), pt(384, 156)]
    left_bot = [pt(128, 352), pt(176, 354), pt(220, 367), pt(256, 388)]
    right_bot = [pt(256, 388), pt(292, 367), pt(336, 354), pt(384, 352)]

    for poly in (left_top, right_top, left_bot, right_bot):
        for a, b in zip(poly, poly[1:]):
            c.draw_thick_segment(a[0], a[1], b[0], b[1], stroke_r, INK)

    # Outer vertical page edges
    c.draw_thick_segment(*pt(128, 156), *pt(128, 352), stroke_r, INK)
    c.draw_thick_segment(*pt(384, 156), *pt(384, 352), stroke_r, INK)

    # Warm accent spine & crown dot
    c.draw_thick_segment(*pt(256, 192), *pt(256, 388), spine_r, ACCENT)
    cx, cy = pt(256, 126)
    c.fill_circle(cx, cy, max(3.0, 19.0 * scale), ACCENT)

    return c.to_png()


# Compact 5x7 uppercase/symbol bitmap font for deterministic og-card.png text
FONT_5X7: Dict[str, Tuple[str, ...]] = {
    "A": ("01110", "10001", "10001", "11111", "10001", "10001", "10001"),
    "B": ("11110", "10001", "10001", "11110", "10001", "10001", "11110"),
    "C": ("01110", "10001", "10000", "10000", "10000", "10001", "01110"),
    "D": ("11100", "10010", "10001", "10001", "10001", "10010", "11100"),
    "E": ("11111", "10000", "10000", "11110", "10000", "10000", "11111"),
    "F": ("11111", "10000", "10000", "11110", "10000", "10000", "10000"),
    "G": ("01110", "10001", "10000", "10111", "10001", "10001", "01110"),
    "H": ("10001", "10001", "10001", "11111", "10001", "10001", "10001"),
    "I": ("01110", "00100", "00100", "00100", "00100", "00100", "01110"),
    "J": ("00111", "00010", "00010", "00010", "10010", "10010", "01100"),
    "K": ("10001", "10010", "10100", "11000", "10100", "10010", "10001"),
    "L": ("10000", "10000", "10000", "10000", "10000", "10000", "11111"),
    "M": ("10001", "11011", "10101", "10101", "10001", "10001", "10001"),
    "N": ("10001", "11001", "10101", "10011", "10001", "10001", "10001"),
    "O": ("01110", "10001", "10001", "10001", "10001", "10001", "01110"),
    "P": ("11110", "10001", "10001", "11110", "10000", "10000", "10000"),
    "Q": ("01110", "10001", "10001", "10001", "10101", "10010", "01101"),
    "R": ("11110", "10001", "10001", "11110", "10100", "10010", "10001"),
    "S": ("01111", "10000", "10000", "01110", "00001", "00001", "11110"),
    "T": ("11111", "00100", "00100", "00100", "00100", "00100", "00100"),
    "U": ("10001", "10001", "10001", "10001", "10001", "10001", "01110"),
    "V": ("10001", "10001", "10001", "10001", "10001", "01010", "00100"),
    "W": ("10001", "10001", "10001", "10101", "10101", "11011", "10001"),
    "X": ("10001", "10001", "01010", "00100", "01010", "10001", "10001"),
    "Y": ("10001", "10001", "01010", "00100", "00100", "00100", "00100"),
    "Z": ("11111", "00001", "00010", "00100", "01000", "10000", "11111"),
    "0": ("01110", "10011", "10101", "10101", "11001", "10001", "01110"),
    "1": ("00100", "01100", "00100", "00100", "00100", "00100", "01110"),
    "2": ("01110", "10001", "00001", "00110", "01000", "10000", "11111"),
    "3": ("11110", "00001", "00001", "01110", "00001", "00001", "11110"),
    "4": ("00010", "00110", "01010", "10010", "11111", "00010", "00010"),
    "5": ("11111", "10000", "11110", "00001", "00001", "10001", "01110"),
    "6": ("01110", "10000", "11110", "10001", "10001", "10001", "01110"),
    "7": ("11111", "00001", "00010", "00100", "01000", "01000", "01000"),
    "8": ("01110", "10001", "10001", "01110", "10001", "10001", "01110"),
    "9": ("01110", "10001", "10001", "01111", "00001", "00010", "01100"),
    "&": ("01100", "10010", "10100", "01000", "10101", "10010", "01101"),
    "[": ("01110", "01000", "01000", "01000", "01000", "01000", "01110"),
    "]": ("01110", "00010", "00010", "00010", "00010", "00010", "01110"),
    ".": ("00000", "00000", "00000", "00000", "00000", "01100", "01100"),
    "-": ("00000", "00000", "00000", "11111", "00000", "00000", "00000"),
    "/": ("00001", "00010", "00010", "00100", "01000", "01000", "10000"),
    ":": ("00000", "00100", "00100", "00000", "00100", "00100", "00000"),
    "·": ("00000", "00000", "00000", "00100", "00000", "00000", "00000"),
    " ": ("00000", "00000", "00000", "00000", "00000", "00000", "00000"),
}


def draw_text(c: Canvas, x: int, y: int, text: str, scale: int, color: Color, tracking: int = 1) -> None:
    cx = x
    step = (5 + tracking) * scale
    for ch in text.upper():
        glyph = FONT_5X7.get(ch, FONT_5X7[" "])
        for ry, row in enumerate(glyph):
            for rx, bit in enumerate(row):
                if bit == "1":
                    c.fill_rect(cx + rx * scale, y + ry * scale, cx + (rx + 1) * scale, y + (ry + 1) * scale, color)
        cx += step


def render_og_card_png() -> bytes:
    """Render a crisp 1200x630 Dark Slate Open Graph PNG card for link previews."""
    c = Canvas(1200, 630, BG)
    c.stroke_rounded_rect(44, 44, 1156, 586, 24, 2, BORDER, BG_ELEV)

    # Top accent bar & kicker
    c.fill_rect(96, 98, 168, 104, ACCENT)
    draw_text(c, 96, 124, "PRIMARY-SOURCE READING EXPERIENCE", 3, ACCENT, tracking=2)

    # Title
    draw_text(c, 96, 186, "CLEARVIEW &", 9, INK, tracking=1)
    draw_text(c, 96, 266, "WORDS OF JESUS", 9, INK, tracking=1)

    # Subtitle
    draw_text(c, 96, 358, "CHECK WHAT IS ACTUALLY ON THE PAGE.", 4, INK_MUTED, tracking=1)
    draw_text(c, 96, 404, "329 AUDITED PASSAGES · GREEK · KJV 1769 · CLEARVIEW V4.0", 3, INK_MUTED, tracking=1)

    # Epistemic pill strip
    pills = [
        (96, 462, 276, "[E] TEXT", E_BG, E_INK),
        (294, 462, 514, "[I] INFERENCE", I_BG, I_INK),
        (532, 462, 782, "[S] SPECULATION", S_BG, S_INK),
        (800, 462, 1004, "STEELMAN", STEEL_BG, STEEL_INK),
    ]
    for x0, y0, x1, label, bg_c, ink_c in pills:
        c.fill_rounded_rect(x0, y0, x1, y0 + 46, 23, bg_c)
        text_w = len(label) * 6 * 2 - 2
        tx = x0 + max(12, (x1 - x0 - text_w) // 2)
        draw_text(c, tx, y0 + 16, label, 2, ink_c, tracking=1)

    # Footer line
    draw_text(c, 96, 536, "NO PRESSURE · NO TRACKING · NO HIDDEN EDITS · OFFLINE PWA", 2, INK_MUTED, tracking=2)
    return c.to_png()


def generate_pwa_pngs() -> Dict[str, bytes]:
    """Generate all deterministic PNG assets required for Android, iOS, and OG link previews."""
    return {
        "icon-192.png": render_icon_png(192, maskable=False),
        "icon-512.png": render_icon_png(512, maskable=False),
        "icon-maskable-512.png": render_icon_png(512, maskable=True),
        "apple-touch-icon.png": render_icon_png(180, maskable=False),
        "og-card.png": render_og_card_png(),
    }
