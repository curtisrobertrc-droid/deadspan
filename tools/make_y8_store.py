#!/usr/bin/env python3
"""Cover-crop existing Deadspan art to the Y8 image sizes.

Reads assets/og-cover.png and assets/cover.png (original art in this repo).
Does not stretch. Does not download or generate new pictures.
The two screenshot files are gameplay frames; this script only fills them
when they are missing, using the same key art, so a later capture can replace them.
"""
import sys
from pathlib import Path

try:
    from PIL import Image
except ImportError:
    sys.exit('Pillow is required: pip install pillow')

ROOT = Path(__file__).resolve().parents[1]
STORE = ROOT / 'assets' / 'store'
OG = ROOT / 'assets' / 'og-cover.png'   # 1200x630 landscape key art
COVER = ROOT / 'assets' / 'cover.png'   # 390x844 portrait key art


def cover_crop(im: Image.Image, w: int, h: int) -> Image.Image:
    src_w, src_h = im.size
    target = w / h
    src = src_w / src_h
    if src > target:
        crop_w = int(round(src_h * target))
        left = (src_w - crop_w) // 2
        box = (left, 0, left + crop_w, src_h)
    else:
        crop_h = int(round(src_w / target))
        top = (src_h - crop_h) // 2
        box = (0, top, src_w, top + crop_h)
    cropped = im.crop(box)
    if cropped.size != (w, h):
        cropped = cropped.resize((w, h), Image.Resampling.LANCZOS)
    return cropped


def write(im: Image.Image, name: str, w: int, h: int) -> None:
    path = STORE / name
    out = cover_crop(im, w, h)
    if out.size != (w, h):
        raise SystemExit(f'{name} came out {out.size}')
    out.save(path, 'PNG', optimize=True)
    print(f'wrote {path} ({out.size[0]}x{out.size[1]}, {path.stat().st_size} bytes)')


def main() -> None:
    STORE.mkdir(parents=True, exist_ok=True)
    og = Image.open(OG).convert('RGB')
    cover = Image.open(COVER).convert('RGB')
    write(og, 'promo-1920x1080.png', 1920, 1080)
    write(og, 'card-760x570.png', 760, 570)
    write(cover, 'promo-1080x1920.png', 1080, 1920)
    # Gameplay captures replace these. A missing file still has to be the right size.
    if not (STORE / 'screenshot-760x570.png').exists():
        write(og, 'screenshot-760x570.png', 760, 570)
    if not (STORE / 'screenshot-1280x720.png').exists():
        write(og, 'screenshot-1280x720.png', 1280, 720)
    for name, w, h in (
        ('screenshot-760x570.png', 760, 570),
        ('screenshot-1280x720.png', 1280, 720),
        ('card-760x570.png', 760, 570),
        ('promo-1920x1080.png', 1920, 1080),
        ('promo-1080x1920.png', 1080, 1920),
    ):
        with Image.open(STORE / name) as im:
            if im.size != (w, h):
                raise SystemExit(f'{name} is {im.size}, Y8 wants {w}x{h}')


if __name__ == '__main__':
    main()
