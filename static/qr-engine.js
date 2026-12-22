"use strict";

/**
 * qr-engine.js - 100% browser-side HTML5 Canvas port of photo_qr.py.
 * Generates scannable tiny-dot photo QR codes for GitHub Pages without a Python server.
 */
(function (global) {
  const LIGHT_RGB = [248, 248, 248];
  const LIGHT_HEX = "#f8f8f8";

  function isFinderModule(r, c, n) {
    return (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  }

  function isAlignmentModule(r, c, n) {
    if (n < 25) return false;
    const center = n - 7;
    return Math.abs(r - center) <= 2 && Math.abs(c - center) <= 2;
  }

  function roundRectPath(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, rad);
    } else {
      ctx.moveTo(x + rad, y);
      ctx.lineTo(x + w - rad, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
      ctx.lineTo(x + w, y + h - rad);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
      ctx.lineTo(x + rad, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
      ctx.lineTo(x, y + rad);
      ctx.quadraticCurveTo(x, y, x + rad, y);
      ctx.closePath();
    }
  }

  function drawRoundedFinder(ctx, ox, oy, cell, dark, light) {
    const outer = 7 * cell;
    ctx.fillStyle = light;
    roundRectPath(ctx, ox - cell * 0.5, oy - cell * 0.5, outer + cell, outer + cell, cell * 1.05);
    ctx.fill();

    ctx.fillStyle = dark;
    roundRectPath(ctx, ox, oy, outer, outer, cell * 0.75);
    ctx.fill();

    ctx.fillStyle = light;
    roundRectPath(ctx, ox + cell, oy + cell, outer - 2 * cell, outer - 2 * cell, cell * 0.5);
    ctx.fill();

    ctx.fillStyle = dark;
    roundRectPath(ctx, ox + 2 * cell, oy + 2 * cell, outer - 4 * cell, outer - 4 * cell, cell * 0.35);
    ctx.fill();
  }

  function drawRoundedAlignment(ctx, cx, cy, cell, dark, light) {
    const x0 = cx - 2 * cell;
    const y0 = cy - 2 * cell;
    const outer = 5 * cell;

    ctx.fillStyle = dark;
    roundRectPath(ctx, x0, y0, outer, outer, cell * 0.45);
    ctx.fill();

    ctx.fillStyle = light;
    roundRectPath(ctx, x0 + cell, y0 + cell, outer - 2 * cell, outer - 2 * cell, cell * 0.25);
    ctx.fill();

    ctx.fillStyle = dark;
    roundRectPath(ctx, x0 + 2 * cell, y0 + 2 * cell, cell, cell, cell * 0.2);
    ctx.fill();
  }

  function buildQrMatrix(url) {
    if (typeof global.qrcode !== "function") {
      throw new Error("No se cargó la librería QR. Recarga la página.");
    }
    if (global.qrcode.stringToBytesFuncs && global.qrcode.stringToBytesFuncs["UTF-8"]) {
      global.qrcode.stringToBytes = global.qrcode.stringToBytesFuncs["UTF-8"];
    }
    const qr = global.qrcode(0, "H");
    qr.addData(url);
    qr.make();
    const n = qr.getModuleCount();
    const matrix = Array.from({ length: n }, (_, r) =>
      Array.from({ length: n }, (_, c) => (qr.isDark(r, c) ? 1 : 0))
    );
    return { matrix, n };
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${src}"]`);
      if (existing) {
        if (existing.dataset.loaded === "1") return resolve();
        existing.addEventListener("load", resolve, { once: true });
        existing.addEventListener("error", reject, { once: true });
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.addEventListener("load", () => {
        s.dataset.loaded = "1";
        resolve();
      }, { once: true });
      s.addEventListener("error", () => reject(new Error("No se pudo cargar soporte HEIC.")), { once: true });
      document.head.appendChild(s);
    });
  }

  function decodeBlobToImage(blob) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        URL.revokeObjectURL(url);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("decode_failed"));
      };
      img.src = url;
    });
  }

  async function loadPhotoImage(file) {
    try {
      if (typeof createImageBitmap === "function") {
        return await createImageBitmap(file, { imageOrientation: "from-image" });
      }
      return await decodeBlobToImage(file);
    } catch {
      const isHeic = /\.(heic|heif)$/i.test(file.name) || /heic|heif/i.test(file.type);
      if (!isHeic) {
        throw new Error("No pude leer esa foto. Prueba con JPG, PNG, WebP o HEIC.");
      }
      await loadScript("https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js");
      const converted = await global.heic2any({ blob: file, toType: "image/jpeg", quality: 0.94 });
      const jpegBlob = Array.isArray(converted) ? converted[0] : converted;
      if (typeof createImageBitmap === "function") {
        return await createImageBitmap(jpegBlob, { imageOrientation: "from-image" });
      }
      return await decodeBlobToImage(jpegBlob);
    }
  }

  function applyCellShading(ctx, ox, oy, qrSpan, matrix, n, cell, shade, soft) {
    if (!shade) return;
    const raw = document.createElement("canvas");
    raw.width = n;
    raw.height = n;
    const rctx = raw.getContext("2d");
    const rdata = rctx.createImageData(n, n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const idx = (r * n + c) * 4;
        const v = matrix[r][c] ? 255 : 0;
        rdata.data[idx] = v;
        rdata.data[idx + 1] = v;
        rdata.data[idx + 2] = v;
        rdata.data[idx + 3] = 255;
      }
    }
    rctx.putImageData(rdata, 0, 0);

    const maskCanvas = document.createElement("canvas");
    maskCanvas.width = qrSpan;
    maskCanvas.height = qrSpan;
    const mctx = maskCanvas.getContext("2d");
    mctx.imageSmoothingEnabled = false;
    if (soft > 0) {
      mctx.filter = `blur(${(cell * soft).toFixed(2)}px)`;
    }
    mctx.drawImage(raw, 0, 0, qrSpan, qrSpan);
    mctx.filter = "none";

    const maskPixels = mctx.getImageData(0, 0, qrSpan, qrSpan).data;
    const imgData = ctx.getImageData(ox, oy, qrSpan, qrSpan);
    const px = imgData.data;

    for (let i = 0; i < px.length; i += 4) {
      const mod = maskPixels[i] / 255.0;
      const delta = (0.5 - mod) * 2 * shade;
      px[i] = Math.min(255, Math.max(0, Math.round(px[i] + delta)));
      px[i + 1] = Math.min(255, Math.max(0, Math.round(px[i + 1] + delta)));
      px[i + 2] = Math.min(255, Math.max(0, Math.round(px[i + 2] + delta)));
    }
    ctx.putImageData(imgData, ox, oy);
  }

  async function generatePhotoQr({
    url,
    sourceImage,
    size = 2400,
    ratio = 0.12,
    shade = 4,
    soft = 0.35,
    quiet = 3,
    color = "#14141c",
    focusX = 0.5,
    focusY = 0.5,
    layout = "square",
    finderOpacity = 1.0,
    qrScale = 1.0,
    nightMode = false,
    backdropOpacity = 0.0,
  }) {
    const { matrix, n } = buildQrMatrix(url);
    const scaleClamped = layout === "original" ? Math.min(1.0, Math.max(0.15, qrScale)) : 1.0;
    const qrTarget = Math.round(size * scaleClamped);
    const cell = Math.max(6, Math.ceil(qrTarget / (n + 2 * quiet)));
    const b = quiet * cell;
    const qrSpan = n * cell;
    const totalQr = qrSpan + 2 * b;

    const srcW = sourceImage.width;
    const srcH = sourceImage.height;
    let outW, outH, ox, oy;

    const veilOpacity = Math.min(0.85, Math.max(0, nightMode ? Math.max(0.35, backdropOpacity) : backdropOpacity));
    const effectiveShade = veilOpacity > 0 ? Math.max(shade, 10) : shade;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: effectiveShade > 0 });

    if (layout === "original") {
      const photoShorter = Math.round(totalQr / scaleClamped);
      const scale = photoShorter / Math.min(srcW, srcH);
      outW = Math.max(1, Math.round(srcW * scale));
      outH = Math.max(1, Math.round(srcH * scale));
      canvas.width = outW;
      canvas.height = outH;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(sourceImage, 0, 0, outW, outH);

      const qrBoxX = Math.floor((outW - totalQr) * Math.min(1, Math.max(0, focusX)));
      const qrBoxY = Math.floor((outH - totalQr) * Math.min(1, Math.max(0, focusY)));
      ox = qrBoxX + b;
      oy = qrBoxY + b;
    } else {
      outW = totalQr;
      outH = totalQr;
      ox = b;
      oy = b;
      canvas.width = outW;
      canvas.height = outH;
      ctx.fillStyle = LIGHT_HEX;
      ctx.fillRect(0, 0, outW, outH);

      const trimX = Math.floor(srcW * 0.03);
      const trimY = Math.floor(srcH * 0.03);
      const tw = srcW - 2 * trimX;
      const th = srcH - 2 * trimY;
      const side = Math.min(tw, th);
      const sx = trimX + Math.floor((tw - side) * Math.min(1, Math.max(0, focusX)));
      const sy = trimY + Math.floor((th - side) * Math.min(1, Math.max(0, focusY)));

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(sourceImage, sx, sy, side, side, ox, oy, qrSpan, qrSpan);
    }

    if (veilOpacity > 0) {
      ctx.save();
      const pad = cell * 1.1;
      ctx.filter = `blur(${(cell * 0.9).toFixed(1)}px)`;
      ctx.fillStyle = `rgba(255, 255, 255, ${veilOpacity.toFixed(2)})`;
      roundRectPath(ctx, ox - pad, oy - pad, qrSpan + pad * 2, qrSpan + pad * 2, cell * 1.4);
      ctx.fill();
      ctx.restore();
    }

    applyCellShading(ctx, ox, oy, qrSpan, matrix, n, cell, effectiveShade, soft);

    const dotDiameter = Math.max(2, Math.floor(cell * ratio));
    const dotRadius = dotDiameter / 2;
    const centerOffset = cell / 2;

    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (isFinderModule(r, c, n) || isAlignmentModule(r, c, n)) continue;
        const cx = ox + c * cell + centerOffset;
        const cy = oy + r * cell + centerOffset;
        ctx.fillStyle = matrix[r][c] ? color : LIGHT_HEX;
        ctx.beginPath();
        ctx.arc(cx, cy, dotRadius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const finderCanvas = document.createElement("canvas");
    finderCanvas.width = outW;
    finderCanvas.height = outH;
    const fctx = finderCanvas.getContext("2d");

    for (const [fx, fy] of [[0, 0], [n - 7, 0], [0, n - 7]]) {
      drawRoundedFinder(fctx, ox + fx * cell, oy + fy * cell, cell, color, LIGHT_HEX);
    }
    if (n >= 25) {
      drawRoundedAlignment(fctx, ox + (n - 7) * cell, oy + (n - 7) * cell, cell, color, LIGHT_HEX);
    }

    const alphaScale = Math.min(1.0, Math.max(0.15, finderOpacity));
    ctx.save();
    ctx.globalAlpha = alphaScale;
    ctx.drawImage(finderCanvas, 0, 0);
    ctx.restore();

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((bOut) => (bOut ? resolve(bOut) : reject(new Error("No se pudo exportar el PNG."))), "image/png");
    });

    return { blob, width: outW, height: outH, modules: n };
  }

  global.QrPhotoEngine = {
    loadPhotoImage,
    generatePhotoQr,
  };
})(window);
