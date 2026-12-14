#!/usr/bin/env python3
"""Build the sample 64x32 "apps" shown by the pixel-display widget demo.

These stand in for real renders (for example from Tidbyt's `pixlet render`):
any 64x32 PNG, GIF or animated WebP works the same way. Output goes to
demo/pixel-apps/. Needs Pillow with WebP support.
"""
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw

W, H = 64, 32
OUT = Path(__file__).resolve().parent.parent / "demo" / "pixel-apps"

# A 3x5 pixel font: each glyph is five rows of three bits.
FONT = {
    "A": "010101111101101", "B": "110101110101110", "C": "011100100100011",
    "D": "110101101101110", "E": "111100110100111", "F": "111100110100100",
    "G": "011100101101011", "H": "101101111101101", "I": "111010010010111",
    "J": "001001001101010", "K": "101101110101101", "L": "100100100100111",
    "M": "101111111101101", "N": "110101101101101", "O": "010101101101010",
    "P": "110101110100100", "Q": "010101101110011", "R": "110101110101101",
    "S": "011100010001110", "T": "111010010010010", "U": "101101101101111",
    "V": "101101101101010", "W": "101101111111101", "X": "101101010101101",
    "Y": "101101010010010", "Z": "111001010100111",
    "0": "111101101101111", "1": "010110010010111", "2": "110001010100111",
    "3": "110001010001110", "4": "101101111001001", "5": "111100110001110",
    "6": "011100111101111", "7": "111001010010010", "8": "111101111101111",
    "9": "111101111001110", ":": "000010000010000", "°": "010101010000000",
    "!": "010010010000010", "-": "000000111000000", ".": "000000000000010",
    " ": "000000000000000",
}


def text(draw, x, y, s, color, scale=1):
    """Draw s with the 3x5 font; returns the x after the last glyph."""
    for ch in s.upper():
        bits = FONT.get(ch, FONT[" "])
        for i, b in enumerate(bits):
            if b == "1":
                px, py = x + (i % 3) * scale, y + (i // 3) * scale
                draw.rectangle([px, py, px + scale - 1, py + scale - 1], fill=color)
        x += 4 * scale
    return x


def width(s, scale=1):
    return len(s) * 4 * scale - scale


def save(name, frames, ms):
    OUT.mkdir(parents=True, exist_ok=True)
    frames[0].save(OUT / f"{name}.webp", save_all=True, append_images=frames[1:],
                   duration=ms, loop=0, lossless=True)
    print("wrote", name)


def weather():
    frames = []
    for f in range(12):
        im = Image.new("RGB", (W, H), "black")
        d = ImageDraw.Draw(im)
        cx, cy = 14, 15
        for k in range(8):  # turning rays
            a = (k / 8 + f / 96) * 2 * math.pi
            for r in (9, 10, 11):
                d.point((round(cx + r * math.cos(a)), round(cy + r * math.sin(a))), fill=(255, 170, 0))
        d.ellipse([cx - 6, cy - 6, cx + 6, cy + 6], fill=(255, 205, 40))
        d.ellipse([cx - 4, cy - 5, cx, cy - 2], fill=(255, 240, 150))
        text(d, 32, 6, "72°", (255, 255, 255), scale=2)
        text(d, 32, 22, "SUNNY", (120, 190, 255))
        frames.append(im)
    save("weather", frames, 120)


def marquee():
    msg = "HELLO FROM GLACIER UI!   "
    span = width(msg, 2) + 8
    frames = []
    for f in range(0, span, 2):
        im = Image.new("RGB", (W, H), "black")
        d = ImageDraw.Draw(im)
        for i, x0 in enumerate((W - f, W - f + span)):
            x = x0
            for j, ch in enumerate(msg):
                hue = (j * 25 + f * 3) % 360
                c = tuple(round(255 * v) for v in hsv(hue / 360, 0.75, 1))
                x = text(d, x, 11, ch, c, scale=2)
        d.line([(0, 0), (W, 0)], fill=(40, 80, 160))
        d.line([(0, H - 1), (W, H - 1)], fill=(40, 80, 160))
        frames.append(im)
    save("marquee", frames, 50)


def hsv(h, s, v):
    i = int(h * 6)
    f = h * 6 - i
    p, q, t = v * (1 - s), v * (1 - f * s), v * (1 - (1 - f) * s)
    return [(v, t, p), (q, v, p), (p, v, t), (p, q, v), (t, p, v), (v, p, q)][i % 6]


def snowfall():
    random.seed(7)
    flakes = [[random.randrange(W), random.randrange(H), random.choice((1, 1, 2))] for _ in range(26)]
    frames = []
    for f in range(32):
        im = Image.new("RGB", (W, H), (4, 10, 30))
        d = ImageDraw.Draw(im)
        # mountains
        d.polygon([(0, 31), (14, 14), (22, 22), (34, 8), (50, 26), (58, 18), (64, 24), (64, 31)], fill=(40, 70, 120))
        d.polygon([(30, 12), (34, 8), (38, 12), (36, 13), (34, 11), (32, 13)], fill=(230, 240, 255))
        d.polygon([(11, 17), (14, 14), (17, 17), (14, 16)], fill=(230, 240, 255))
        for fl in flakes:
            x, y, sp = fl
            d.point((x % W, round(y) % H), fill=(255, 255, 255) if sp == 2 else (150, 170, 210))
            fl[1] = y + sp * 0.5
            fl[0] = x + (1 if (f + x) % 7 == 0 else 0)
        text(d, 2, 2, "SNOW", (255, 255, 255))
        frames.append(im)
    save("snowfall", frames, 90)


if __name__ == "__main__":
    weather()
    marquee()
    snowfall()
