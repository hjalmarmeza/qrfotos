#!/usr/bin/env python3
"""qr_foto.py - CLI to generate a photo QR code with tiny dots.

Examples:
  python qr_foto.py --url https://example.com --photo input/foto.jpg --out output/qr.png
  python qr_foto.py --url https://example.com --photo input/foto.jpg --out output/qr.png --color "#3b2418"
"""

from __future__ import annotations

import argparse
from pathlib import Path

from photo_qr import LEVELS, MODES, generate


def main() -> None:
    p = argparse.ArgumentParser(description="Generate a tiny-dot photo QR code.")
    p.add_argument("--url", required=True, help="URL or text to encode")
    p.add_argument("--photo", required=True, type=Path, help="Input photo (JPG/PNG)")
    p.add_argument("--out", required=True, type=Path, help="Output PNG path")
    p.add_argument("--size", type=int, default=3000, help="Approx. output size in px (default 3000)")
    p.add_argument("--modo", choices=sorted(MODES), default="fino",
                   help="fino: dots 12%%, shade 4 (cleanest photo). seguro: dots 16%%, shade 8 (more robust)")
    p.add_argument("--nivel", type=int, choices=range(1, len(LEVELS) + 1), default=None,
                   help="Gradual level 1 (fino, 12%%) to 5 (seguro, 16%%). Overrides --modo")
    p.add_argument("--ratio", type=float, default=None, help="Override dot size as fraction of a module (below 0.11 stops scanning)")
    p.add_argument("--shade", type=int, default=None, help="Override cell shading 0-12")
    p.add_argument("--soft", type=float, default=0.35, help="Shading edge softness (default 0.35)")
    p.add_argument("--color", default="#14141c", help="Hex color for dark dots and corner markers; keep it very dark (default #14141c)")
    p.add_argument("--quiet", type=int, default=3, help="Quiet-zone modules (default 3)")
    p.add_argument("--layout", choices=["square", "original"], default="square",
                   help="square: crop to 1:1. original: preserve horizontal/vertical aspect ratio")
    p.add_argument("--qr-scale", type=float, default=1.0,
                   help="QR size as fraction of shorter side in original layout (0.25-1.0, default 1.0)")
    p.add_argument("--finder-opacity", type=float, default=1.0,
                   help="Corner finder opacity (0.25-1.0, default 1.0)")
    p.add_argument("--focus-x", type=float, default=0.5, help="Horizontal placement/crop focus (0-1, default 0.5)")
    p.add_argument("--focus-y", type=float, default=0.5, help="Vertical placement/crop focus (0-1, default 0.5)")
    a = p.parse_args()

    ratio, shade = LEVELS[a.nivel - 1] if a.nivel else MODES[a.modo]
    ratio = a.ratio if a.ratio is not None else ratio
    shade = a.shade if a.shade is not None else shade
    img = generate(
        a.url,
        a.photo,
        a.out,
        a.size,
        ratio,
        shade,
        a.soft,
        a.quiet,
        a.color,
        focus_x=a.focus_x,
        focus_y=a.focus_y,
        layout=a.layout,
        finder_opacity=a.finder_opacity,
        qr_scale=a.qr_scale,
    )
    print(f"{a.out} ({img.width}x{img.height}px)")


if __name__ == "__main__":
    main()
