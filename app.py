#!/usr/bin/env python3
"""QR Fotos - local web app (localhost only).

Run:  .venv/bin/python app.py      then open http://127.0.0.1:8765
"""

from __future__ import annotations

import io
import re

from flask import Flask, jsonify, render_template, request, send_file
from PIL import Image, ImageOps

from photo_qr import LEVELS, generate, module_count

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 30 * 1024 * 1024  # 30 MB upload cap

PREVIEW_SIZE = 2400
EXPORT_SIZE = 3600
COLOR_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_URL_LEN = 500


def _float(name: str, default: float) -> float:
    try:
        return min(1.0, max(0.0, float(request.form.get(name, default))))
    except ValueError:
        return default


@app.get("/")
def index():
    return render_template("index.html", levels=LEVELS)


@app.post("/preview-source")
def preview_source():
    """Convert any supported upload (including iPhone HEIC) to a browser-safe JPEG for the crop reticle."""
    photo = request.files.get("photo")
    if photo is None or not photo.filename:
        return jsonify(error="Sube una foto."), 400
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(photo.read()))).convert("RGB")
        img.thumbnail((720, 720), Image.Resampling.LANCZOS)
    except (OSError, ValueError, Image.DecompressionBombError):
        return jsonify(error="No pude leer esa foto. Prueba con JPG, PNG, WebP o HEIC."), 400

    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=88)
    buf.seek(0)
    resp = send_file(buf, mimetype="image/jpeg")
    resp.headers["X-Src-Width"] = str(img.width)
    resp.headers["X-Src-Height"] = str(img.height)
    resp.headers["Cache-Control"] = "no-store"
    return resp


@app.post("/generate")
def generate_route():
    url = (request.form.get("url") or "").strip()
    photo = request.files.get("photo")
    color = request.form.get("color", "#14141c")
    layout = request.form.get("layout", "square")
    try:
        level = int(request.form.get("level", "1"))
    except ValueError:
        level = 0

    if not url or len(url) > MAX_URL_LEN:
        return jsonify(error=f"Escribe una URL (máx. {MAX_URL_LEN} caracteres)."), 400
    if photo is None or not photo.filename:
        return jsonify(error="Sube una foto."), 400
    if not 1 <= level <= len(LEVELS):
        return jsonify(error="Nivel inválido."), 400
    if not COLOR_RE.match(color):
        return jsonify(error="Color inválido."), 400
    if layout not in ("square", "original"):
        return jsonify(error="Formato inválido."), 400

    ratio, shade = LEVELS[level - 1]
    finder_opacity = min(1.0, max(0.25, _float("finder_opacity", 1.0)))
    qr_scale = min(1.0, max(0.15, _float("qr_scale", 1.0)))
    target_size = EXPORT_SIZE if request.form.get("export") == "1" else PREVIEW_SIZE
    try:
        img = generate(
            url,
            io.BytesIO(photo.read()),
            size=target_size,
            ratio=ratio,
            shade=shade,
            color=color,
            focus_x=_float("focus_x", 0.5),
            focus_y=_float("focus_y", 0.5),
            layout=layout,
            finder_opacity=finder_opacity,
            qr_scale=qr_scale,
        )
    except (OSError, ValueError, Image.DecompressionBombError):
        return jsonify(error="No pude leer esa foto. Prueba con JPG, PNG, WebP o HEIC."), 400

    buf = io.BytesIO()
    img.save(buf, format="PNG", dpi=(300, 300))
    buf.seek(0)
    resp = send_file(buf, mimetype="image/png")
    resp.headers["X-Modules"] = str(module_count(url))
    resp.headers["X-Level"] = str(level)
    resp.headers["X-Out-Size"] = f"{img.width}x{img.height}"
    resp.headers["Cache-Control"] = "no-store"
    return resp


if __name__ == "__main__":
    # Bind to loopback only: the app is for local use and must not be exposed on the network.
    app.run(host="127.0.0.1", port=8765, debug=False)
