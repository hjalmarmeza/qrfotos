"""photo_qr - core library for photo QR codes with tiny dots.

The photo stays sharp. Each QR module is marked by a tiny dot (dark for dark modules,
white for light modules) plus an optional, very subtle cell shading. Finder and
alignment patterns are drawn as solid rounded markers.

Validated on iPhone with dot ratio 0.12 and shade 4 (three different photos).
Below ~0.11 dots stop scanning. Do not trust software decoders (jsQR) at this size:
they give false negatives. Always test with a real phone.
"""

from __future__ import annotations

import math
from pathlib import Path

import numpy as np
import segno
from PIL import Image, ImageDraw, ImageFilter, ImageOps

try:  # optional: iPhone HEIC support
    import pillow_heif

    pillow_heif.register_heif_opener()
except ImportError:  # pragma: no cover
    pass

# (dot ratio, shade). "fino" validated on iPhone with 3 photos. "seguro" validated on iPhone
# with 1 photo (16%/+-10) and 12%/+-8..24 on 2 photos; still needs a phone check per order.
MODES = {"fino": (0.12, 4), "seguro": (0.16, 8)}

# Gradual levels from "fino" (1) to "máximo contraste" (12): (dot ratio, shade).
# Levels 1-5 are screen/clean; 6-12 add stronger dot size and shading for physical print.
LEVELS = [
    (0.12, 4),
    (0.13, 5),
    (0.14, 6),
    (0.15, 7),
    (0.16, 8),
    (0.19, 10),
    (0.22, 12),
    (0.26, 14),
    (0.30, 16),
    (0.35, 18),
    (0.42, 22),
    (0.52, 26),
]

DARK = (20, 20, 28, 255)
LIGHT = (255, 255, 255, 255)


def parse_color(hex_color: str) -> tuple[int, int, int, int]:
    """Convert '#rrggbb' into an RGBA tuple."""
    hx = hex_color.lstrip("#")
    if len(hx) != 6:
        raise ValueError(f"Color must be '#rrggbb', got {hex_color!r}")
    return (int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16), 255)


def is_finder_module(row: int, col: int, size: int) -> bool:
    """True if (row, col) belongs to a 7x7 finder pattern (plus 1px separator)."""
    return (
        (row < 8 and col < 8)
        or (row < 8 and col >= size - 8)
        or (row >= size - 8 and col < 8)
    )


def is_alignment_module(row: int, col: int, size: int) -> bool:
    """True if (row, col) is inside the bottom-right alignment pattern (QR version >= 2)."""
    if size < 25:
        return False
    center = size - 7
    return abs(row - center) <= 2 and abs(col - center) <= 2


def load_square_photo(
    photo_path,
    target_size: int,
    trim_ratio: float = 0.03,
    focus_x: float = 0.5,
    focus_y: float = 0.5,
) -> Image.Image:
    """Load a photo (path or file-like), fix EXIF rotation, crop to square and resize.

    focus_x / focus_y (0..1) choose where the square crop sits when the photo is not square.
    """
    img = ImageOps.exif_transpose(Image.open(photo_path)).convert("RGBA")
    w, h = img.size
    tx, ty = int(w * trim_ratio), int(h * trim_ratio)
    img = img.crop((tx, ty, w - tx, h - ty))
    w, h = img.size
    side = min(w, h)
    left = int((w - side) * min(1.0, max(0.0, focus_x)))
    top = int((h - side) * min(1.0, max(0.0, focus_y)))
    img = img.crop((left, top, left + side, top + side))
    return img.resize((target_size, target_size), Image.Resampling.LANCZOS)


def draw_rounded_finder(draw, ox, oy, cell, dark, light) -> None:
    """Draw a rounded 7x7 finder pattern preserving the 1:1:3:1:1 scan ratio."""
    outer = 7 * cell
    draw.rounded_rectangle(
        [ox - cell // 2, oy - cell // 2, ox + outer + cell // 2, oy + outer + cell // 2],
        radius=int(cell * 1.05),
        fill=light,
    )
    draw.rounded_rectangle([ox, oy, ox + outer - 1, oy + outer - 1], radius=int(cell * 0.75), fill=dark)
    draw.rounded_rectangle(
        [ox + cell, oy + cell, ox + outer - cell - 1, oy + outer - cell - 1],
        radius=int(cell * 0.50),
        fill=light,
    )
    draw.rounded_rectangle(
        [ox + 2 * cell, oy + 2 * cell, ox + outer - 2 * cell - 1, oy + outer - 2 * cell - 1],
        radius=int(cell * 0.35),
        fill=dark,
    )


def draw_rounded_alignment(draw, cx, cy, cell, dark, light) -> None:
    """Draw the 5x5 alignment pattern centered at (cx, cy)."""
    x0, y0, outer = cx - 2 * cell, cy - 2 * cell, 5 * cell
    draw.rounded_rectangle([x0, y0, x0 + outer - 1, y0 + outer - 1], radius=int(cell * 0.45), fill=dark)
    draw.rounded_rectangle(
        [x0 + cell, y0 + cell, x0 + outer - cell - 1, y0 + outer - cell - 1],
        radius=int(cell * 0.25),
        fill=light,
    )
    draw.rounded_rectangle(
        [x0 + 2 * cell, y0 + 2 * cell, x0 + 3 * cell - 1, y0 + 3 * cell - 1],
        radius=int(cell * 0.20),
        fill=dark,
    )


def load_photo_original(
    photo_path,
    shorter_target: int,
) -> Image.Image:
    """Load a photo (path or file-like), fix EXIF rotation, keep aspect ratio with shorter side = shorter_target."""
    img = ImageOps.exif_transpose(Image.open(photo_path)).convert("RGBA")
    w, h = img.size
    scale = shorter_target / min(w, h)
    new_w = max(1, round(w * scale))
    new_h = max(1, round(h * scale))
    return img.resize((new_w, new_h), Image.Resampling.LANCZOS)


def build(
    url: str,
    photo,
    cell: int,
    ratio: float = 0.12,
    quiet: int = 3,
    ss: int = 4,
    shade: int = 4,
    soft: float = 0.35,
    ink: tuple = DARK,
    focus_x: float = 0.5,
    focus_y: float = 0.5,
    layout: str = "square",
    finder_opacity: float = 1.0,
    qr_scale: float = 1.0,
) -> Image.Image:
    """Render the photo QR.

    layout='square': crops photo to 1:1 around (focus_x, focus_y).
    layout='original': preserves horizontal/vertical aspect ratio and places the square QR
    at (focus_x, focus_y) with a clean quiet-zone frame.
    """
    qr = segno.make(url, error="h")
    m = list(qr.matrix)
    n = len(m)
    c = cell * ss  # supersampled cell for smooth dots
    b = quiet * c
    qr_span = n * c
    total_qr = qr_span + 2 * b

    if layout == "original":
        scale_clamped = min(1.0, max(0.15, qr_scale))
        bg = load_photo_original(photo, round(total_qr / scale_clamped))
        out_w, out_h = bg.size
        qr_box_x = int((out_w - total_qr) * min(1.0, max(0.0, focus_x)))
        qr_box_y = int((out_h - total_qr) * min(1.0, max(0.0, focus_y)))
        ox, oy = qr_box_x + b, qr_box_y + b

        canvas = bg.copy()
        ph = bg.crop((ox, oy, ox + qr_span, oy + qr_span))
    else:
        out_w = out_h = total_qr
        qr_box_x = qr_box_y = 0
        ox = oy = b
        canvas = Image.new("RGBA", (out_w, out_h), LIGHT)
        ph = load_square_photo(photo, qr_span, focus_x=focus_x, focus_y=focus_y)

    if shade:
        mod = np.kron(np.array(m, dtype=np.float32), np.ones((c, c), dtype=np.float32))
        if soft:
            mimg = Image.fromarray((mod * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(c * soft))
            mod = np.asarray(mimg, dtype=np.float32) / 255.0
        arr = np.asarray(ph.convert("RGB"), dtype=np.float32)
        arr = np.clip(arr + (0.5 - mod)[..., None] * 2 * shade, 0, 255)
        ph = Image.fromarray(arr.astype("uint8")).convert("RGBA")

    canvas.paste(ph, (ox, oy))

    overlay = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    dot = max(2, int(c * ratio))
    pad = (c - dot) // 2
    for r in range(n):
        for col in range(n):
            if is_finder_module(r, col, n) or is_alignment_module(r, col, n):
                continue
            x, y = ox + col * c + pad, oy + r * c + pad
            d.ellipse([x, y, x + dot, y + dot], fill=ink if m[r][col] else LIGHT)

    finder_layer = Image.new("RGBA", (out_w, out_h), (0, 0, 0, 0))
    fd = ImageDraw.Draw(finder_layer)
    for fx, fy in [(0, 0), (n - 7, 0), (0, n - 7)]:
        draw_rounded_finder(fd, ox + fx * c, oy + fy * c, c, ink, LIGHT)
    if n >= 25:
        draw_rounded_alignment(fd, ox + (n - 7) * c, oy + (n - 7) * c, c, ink, LIGHT)

    alpha_scale = min(1.0, max(0.15, finder_opacity))
    if alpha_scale < 1.0:
        finder_layer.putalpha(finder_layer.getchannel("A").point(lambda a: int(a * alpha_scale)))

    out = Image.alpha_composite(canvas, overlay)
    out = Image.alpha_composite(out, finder_layer).convert("RGB")
    return out.resize((out_w // ss, out_h // ss), Image.Resampling.LANCZOS)


def module_count(url: str) -> int:
    """Number of modules per side of the QR for this URL (more modules = smaller dots)."""
    return len(list(segno.make(url, error="h").matrix))


def generate(
    url: str,
    photo,
    out: Path | None = None,
    size: int = 3000,
    ratio: float = 0.12,
    shade: int = 4,
    soft: float = 0.35,
    quiet: int = 3,
    color: str = "#14141c",
    focus_x: float = 0.5,
    focus_y: float = 0.5,
    layout: str = "square",
    finder_opacity: float = 1.0,
    qr_scale: float = 1.0,
) -> Image.Image:
    """High-level helper: compute the cell size for `size` px; save the PNG if `out` is given."""
    n = module_count(url)
    scale_clamped = min(1.0, max(0.15, qr_scale)) if layout == "original" else 1.0
    qr_target = round(size * scale_clamped)
    cell = max(6, math.ceil(qr_target / (n + 2 * quiet)))
    ss = 4 if (cell <= 30 and scale_clamped >= 0.65) else 2  # lower supersampling for big sizes to save memory
    img = build(
        url, photo, cell, ratio, quiet=quiet, ss=ss, shade=shade, soft=soft,
        ink=parse_color(color), focus_x=focus_x, focus_y=focus_y, layout=layout,
        finder_opacity=finder_opacity, qr_scale=scale_clamped,
    )
    if out is not None:
        out.parent.mkdir(parents=True, exist_ok=True)
        img.save(out, dpi=(300, 300))
    return img
