"""Turn the Blender renders in art/out/ into what the site serves, in public/art/.

    python art/build.py

- stadium-{day,night}.webp at 1920 and 960 wide (the backdrop; CSS picks one)
- ball.webp: the 36 turn frames as a 6x6 sprite sheet
- games/{xi,auction,season,daily}.webp at 480 and 160
- share.jpg: the link-preview picture with the wordmark set in Big Shoulders
"""

import os

from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "out")
PUB = os.path.join(HERE, "..", "public", "art")
FONTS = os.path.join(HERE, "..", "node_modules", "@fontsource-variable")
os.makedirs(os.path.join(PUB, "games"), exist_ok=True)

PAPER = (241, 237, 228)
SIGNAL = (232, 82, 64)


def webp(im, path, q=76):
    im.save(path, "WEBP", quality=q, method=6)
    print(f"{os.path.relpath(path, PUB):28} {os.path.getsize(path) // 1024:5} KB")


def stadium():
    for v in ("day", "night"):
        im = Image.open(os.path.join(OUT, f"stadium-{v}.png")).convert("RGB")
        webp(im, os.path.join(PUB, f"stadium-{v}.webp"), 70)
        small = im.resize((960, round(960 * im.height / im.width)), Image.LANCZOS)
        webp(small, os.path.join(PUB, f"stadium-{v}-960.webp"), 70)


def ball():
    frames = sorted(f for f in os.listdir(os.path.join(OUT, "ball")) if f.endswith(".png"))
    first = Image.open(os.path.join(OUT, "ball", frames[0]))
    w, h = first.size
    cols = 6
    rows = -(-len(frames) // cols)
    sheet = Image.new("RGBA", (w * cols, h * rows), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        sheet.paste(Image.open(os.path.join(OUT, "ball", f)).convert("RGBA"), ((i % cols) * w, (i // cols) * h))
    webp(sheet, os.path.join(PUB, "ball.webp"), 62)


def games():
    for key in ("xi", "auction", "season", "daily"):
        im = Image.open(os.path.join(OUT, "games", f"{key}.png")).convert("RGBA")
        webp(im, os.path.join(PUB, "games", f"{key}.webp"), 82)
        webp(im.resize((160, 160), Image.LANCZOS), os.path.join(PUB, "games", f"{key}-160.webp"), 85)


def font(name, size, weight):
    f = ImageFont.truetype(os.path.join(FONTS, name, "files", f"{name}-latin-wght-normal.woff2"), size)
    f.set_variation_by_axes([weight])
    return f


def share():
    im = Image.open(os.path.join(OUT, "share.png")).convert("RGB")
    W, H = im.size
    # darken the left for the type
    shade = Image.new("L", (W, H))
    px = shade.load()
    for x in range(W):
        a = int(max(0.0, 1 - x / (W * 0.62)) ** 1.4 * 215)
        for y in range(H):
            px[x, y] = a
    im = Image.composite(Image.new("RGB", (W, H), (8, 11, 9)), im, shade)
    d = ImageDraw.Draw(im)
    big = font("big-shoulders", 132, 900)
    x, y = 64, 150
    d.text((x, y), "SELECTOR", font=big, fill=PAPER)
    d.text((x, y + 118), "XI", font=big, fill=SIGNAL)
    mono = font("jetbrains-mono", 20, 500)
    d.text((x + 3, y - 40), "STATS AND GAMES · EVERY BALL SINCE 2001", font=mono, fill=(200, 196, 186))
    small = font("instrument-sans", 26, 500)
    for i, line in enumerate(("Draft an XI. Run an IPL auction.", "Play the season, ball by ball.")):
        d.text((x + 3, y + 270 + i * 36), line, font=small, fill=(220, 216, 206))
    path = os.path.join(PUB, "share.jpg")
    im.save(path, "JPEG", quality=86, optimize=True, progressive=True)
    print(f"share.jpg {os.path.getsize(path) // 1024} KB")


if __name__ == "__main__":
    import sys
    for step in (sys.argv[1:] or ["stadium", "ball", "games", "share"]):
        globals()[step]()
