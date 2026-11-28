"""Turns the Real-ESRGAN 4x output (assets-src/hd/...) into the app's final assets.

Run after the GPU upscale:  python scripts/finish_hd.py
- 3D icons:  assets-src/hd/icons/*.png (4096 px)  -> public/icons/*.webp (512 px, q92)
- Logo:      assets-src/hd/logo/flow-b.png (4096) -> public/brand/logo-glyph.webp + icon-{1024,512,192,180,64}.png
"""
import glob
import os

from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HD = os.path.join(ROOT, "assets-src", "hd")


def icons():
    files = sorted(glob.glob(os.path.join(HD, "icons", "*.png")))
    for f in files:
        name = os.path.splitext(os.path.basename(f))[0]
        im = Image.open(f).convert("RGB").resize((512, 512), Image.LANCZOS)
        out = os.path.join(ROOT, "public", "icons", name + ".webp")
        im.save(out, "WEBP", quality=92, method=6)
        print("icon", name, os.path.getsize(out) // 1024, "KB")
    return len(files)


def glyph_from(src_path):
    src = Image.open(src_path).convert("RGB")
    s = src.size[0] / 1024  # coordinates were measured on the 1024 px original
    crop = src.crop((int(322 * s), int(190 * s), int(758 * s), int(950 * s)))
    crop = crop.resize((int(crop.size[0] * 1100 / crop.size[1]), 1100), Image.LANCZOS)
    w, h = crop.size
    P = crop.load()
    bg = (19, 21, 61)
    out = Image.new("RGBA", (w, h))
    O = out.load()
    fx, fb = int(40 * h / 760), int(70 * h / 760)
    for y in range(h):
        for x in range(w):
            r, g, b = P[x, y]
            m = max(r - bg[0], g - bg[1], b - bg[2], 0)
            a = max(0.0, min(1.0, (m - 22) / 150.0))
            e = min(x, y, w - 1 - x)
            if e < fx:
                a *= (e / fx) ** 1.5
            if h - 1 - y < fb:
                a *= ((h - 1 - y) / fb) ** 1.2
            if a < 0.03:
                O[x, y] = (0, 0, 0, 0)
                continue
            c = [min(255, max(0, int((v - bv * (1 - a)) / a))) for v, bv in zip((r, g, b), bg)]
            O[x, y] = (c[0], c[1], c[2], int(a * 255))
    return out


def tile(glyph, size):
    S = size * 2 if size >= 512 else size * 4
    grad = Image.new("RGBA", (S, S))
    gd = ImageDraw.Draw(grad)
    for y in range(S):
        k = y / S
        gd.line([(0, y), (S, y)], fill=(int(34 + (10 - 34) * k), int(22 + (9 - 22) * k), int(88 + (26 - 88) * k), 255))
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(glow).ellipse((S * 0.18, S * 0.16, S * 0.82, S * 0.8), fill=(140, 90, 255, 110))
    grad = Image.alpha_composite(grad, glow.filter(ImageFilter.GaussianBlur(S * 0.12)))
    mask = Image.new("L", (S, S), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, S - 1, S - 1), radius=int(S * 0.225), fill=255)
    t = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    t.paste(grad, (0, 0), mask)
    rim = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(rim).rounded_rectangle((2, 2, S - 3, S - 3), radius=int(S * 0.225), outline=(255, 255, 255, 40), width=max(2, S // 200))
    t = Image.alpha_composite(t, rim)
    gw0, gh0 = glyph.size
    gh = int(S * 0.74)
    gw = int(gh * gw0 / gh0)
    t.alpha_composite(glyph.resize((gw, gh), Image.LANCZOS), ((S - gw) // 2 + int(S * 0.01), (S - gh) // 2))
    return t.resize((size, size), Image.LANCZOS)


def logo():
    src = os.path.join(HD, "logo", "flow-b.png")
    if not os.path.exists(src):
        print("no upscaled logo found; skipped")
        return
    g = glyph_from(src)
    gw, gh = g.size
    g.resize((int(gw * 880 / gh), 880), Image.LANCZOS).save(os.path.join(ROOT, "public", "brand", "logo-glyph.webp"), "WEBP", quality=92, method=6)
    for s in (1024, 512, 192, 180, 64):
        tile(g, s).save(os.path.join(ROOT, "public", "brand", f"icon-{s}.png"))
    print("logo glyph + icons rebuilt from the 4x upscale")


if __name__ == "__main__":
    n = icons()
    print(n, "icons")
    logo()
