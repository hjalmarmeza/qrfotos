"use strict";

const LEVELS = [
  { ratio: 12, shade: 4, label: "fino" },
  { ratio: 13, shade: 5, label: "suave" },
  { ratio: 14, shade: 6, label: "equilibrado" },
  { ratio: 15, shade: 7, label: "intermedio" },
  { ratio: 16, shade: 8, label: "seguro" },
  { ratio: 19, shade: 10, label: "impresión suave" },
  { ratio: 22, shade: 12, label: "impresión" },
  { ratio: 26, shade: 14, label: "impresión fuerte" },
  { ratio: 30, shade: 16, label: "alto contraste" },
  { ratio: 35, shade: 18, label: "máxima visibilidad" },
  { ratio: 42, shade: 22, label: "impresión intensa" },
  { ratio: 52, shade: 26, label: "máximo contraste" },
];

const INKS = [
  { hex: "#14141c", name: "Carbón" },
  { hex: "#1e3a8a", name: "Cobalto" },
  { hex: "#3b2418", name: "Café oscuro" },
  { hex: "#0b3d20", name: "Bosque" },
  { hex: "#4a1d33", name: "Burdeos" },
  { hex: "#312e81", name: "Índigo" },
];

const state = {
  file: null,
  sourceImage: null,
  level: 1,
  color: INKS[0].hex,
  layout: "square",
  finderOpacity: 0.65,
  qrScale: 0.35,
  nightMode: false,
  backdropOpacity: 0,
  focusX: 0.5,
  focusY: 0.5,
  hasOutput: false,
  outputUrl: null,
  previewUrl: null,
  busy: false,
};

const $ = (id) => document.getElementById(id);

function showError(msg) {
  const box = $("errorBox");
  box.textContent = msg || "";
  box.classList.toggle("hide", !msg);
}

function updateUrlMeta() {
  const len = $("urlInput").value.trim().length;
  $("urlLen").textContent = `${len} ${len === 1 ? "carácter" : "caracteres"}`;
  const badge = $("densityBadge");
  if (len > 70) {
    badge.textContent = "URL larga · puntos más pequeños";
    badge.classList.add("is-dense");
  } else {
    badge.textContent = "Densidad óptima";
    badge.classList.remove("is-dense");
  }
}

function renderSwatches() {
  const host = $("swatches");
  host.innerHTML = "";
  INKS.forEach((ink) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "swatch";
    btn.style.background = ink.hex;
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(ink.hex === state.color));
    btn.setAttribute("aria-label", `${ink.name} (${ink.hex})`);
    btn.title = `${ink.name} (${ink.hex})`;
    btn.addEventListener("click", () => {
      state.color = ink.hex;
      renderSwatches();
      scheduleAutoRegenerate();
    });
    host.appendChild(btn);
  });
}

function renderCalibration() {
  const cfg = LEVELS[state.level - 1];
  $("btnLevelNum").textContent = state.level;
  $("levelBadge").textContent = `Nivel ${state.level} / ${LEVELS.length} · ${cfg.ratio}% · ±${cfg.shade} (${cfg.label})`;
  const stepsHost = $("levelSteps");
  stepsHost.innerHTML = "";
  LEVELS.forEach((lvl, i) => {
    const num = i + 1;
    const pip = document.createElement("button");
    pip.type = "button";
    pip.className = `level-pip ${i < state.level ? "is-on" : ""}`;
    pip.title = `Nivel ${num} · ${lvl.ratio}% · ±${lvl.shade} (${lvl.label})`;
    pip.setAttribute("aria-label", pip.title);
    pip.disabled = state.busy;
    pip.addEventListener("click", () => {
      state.level = num;
      renderCalibration();
      if (state.hasOutput && state.sourceImage) generateQR();
    });
    stepsHost.appendChild(pip);
  });
  $("levelDownBtn").disabled = state.busy || !state.hasOutput || state.level <= 1;
  $("levelUpBtn").disabled = state.busy || !state.hasOutput || state.level >= LEVELS.length;
  $("downloadBtn").disabled = state.busy || !state.hasOutput;
}

function updateCropBox() {
  const img = $("cropImg");
  const box = $("cropBox");
  if (!img.clientWidth || !img.clientHeight) return;
  const w = img.clientWidth;
  const h = img.clientHeight;
  const scale = state.layout === "original" ? state.qrScale : 1;
  const side = Math.round(Math.min(w, h) * scale);
  const left = Math.round((w - side) * state.focusX);
  const top = Math.round((h - side) * state.focusY);
  box.style.width = `${side}px`;
  box.style.height = `${side}px`;
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;
}

function syncSliders() {
  const px = Math.round(state.focusX * 100);
  const py = Math.round(state.focusY * 100);
  $("fx").value = px;
  $("fy").value = py;
  $("fxVal").textContent = px === 50 ? "centro" : `${px}%`;
  $("fyVal").textContent = py === 50 ? "centro" : `${py}%`;
  updateCropBox();
}

async function handleFile(file) {
  if (!file) return;
  showError("");
  state.file = file;
  state.focusX = 0.5;
  state.focusY = 0.5;
  $("fileName").textContent = file.name;
  $("fileBar").classList.remove("hide");

  try {
    const sourceImage = await window.QrPhotoEngine.loadPhotoImage(file);
    state.sourceImage = sourceImage;

    const previewCanvas = document.createElement("canvas");
    const maxSide = 720;
    const scale = Math.min(1, maxSide / Math.max(sourceImage.width, sourceImage.height));
    previewCanvas.width = Math.max(1, Math.round(sourceImage.width * scale));
    previewCanvas.height = Math.max(1, Math.round(sourceImage.height * scale));
    previewCanvas.getContext("2d").drawImage(sourceImage, 0, 0, previewCanvas.width, previewCanvas.height);

    const blob = await new Promise((resolve) => previewCanvas.toBlob(resolve, "image/jpeg", 0.88));
    if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
    state.previewUrl = URL.createObjectURL(blob);
    const img = $("cropImg");
    img.onload = () => {
      $("dropEmpty").classList.add("hide");
      $("cropStage").classList.remove("hide");
      syncSliders();
    };
    img.src = state.previewUrl;
  } catch (e) {
    showError(e.message || "No se pudo previsualizar la foto.");
  }
}

function bindCropDrag() {
  const box = $("cropBox");
  const img = $("cropImg");
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let initFx = 0.5;
  let initFy = 0.5;

  box.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    initFx = state.focusX;
    initFy = state.focusY;
    box.setPointerCapture(e.pointerId);
  });

  box.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const w = img.clientWidth;
    const h = img.clientHeight;
    const scale = state.layout === "original" ? state.qrScale : 1;
    const side = Math.round(Math.min(w, h) * scale);
    const slackX = w - side;
    const slackY = h - side;
    if (slackX > 1) {
      state.focusX = Math.min(1, Math.max(0, initFx + (e.clientX - startX) / slackX));
    }
    if (slackY > 1) {
      state.focusY = Math.min(1, Math.max(0, initFy + (e.clientY - startY) / slackY));
    }
    syncSliders();
  });

  const end = () => {
    if (dragging) {
      dragging = false;
      scheduleAutoRegenerate();
    }
  };
  box.addEventListener("pointerup", end);
  box.addEventListener("pointercancel", end);
}

let autoTimer = null;
function scheduleAutoRegenerate() {
  if (!state.hasOutput || !state.file || state.busy) return;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(() => {
    if (!state.busy && state.hasOutput && state.file) generateQR();
  }, 220);
}

function getRenderOptions(url, size = 2400) {
  const cfg = LEVELS[state.level - 1];
  return {
    url,
    sourceImage: state.sourceImage,
    size,
    ratio: cfg.ratio / 100,
    shade: cfg.shade,
    color: state.color,
    focusX: state.focusX,
    focusY: state.focusY,
    layout: state.layout,
    finderOpacity: state.layout === "original" ? state.finderOpacity : 1.0,
    qrScale: state.layout === "original" ? state.qrScale : 1.0,
    nightMode: state.nightMode,
    backdropOpacity: state.backdropOpacity,
  };
}

async function generateQR() {
  showError("");
  if (!state.sourceImage) {
    showError("Sube una fotografía primero.");
    return;
  }
  const url = $("urlInput").value.trim();
  if (!url) {
    showError("Escribe la URL de destino.");
    return;
  }

  state.busy = true;
  $("generateBtn").disabled = true;
  $("loadingMask").classList.remove("hide");
  renderCalibration();

  try {
    const { blob, width, height, modules } = await window.QrPhotoEngine.generatePhotoQr(
      getRenderOptions(url, 2400)
    );
    const outSize = `${width}x${height}`;
    if (state.outputUrl) URL.revokeObjectURL(state.outputUrl);
    state.outputUrl = URL.createObjectURL(blob);

    $("emptyState").classList.add("hide");
    $("qrFrame").classList.add("has-image");
    const outImg = $("qrOutput");
    outImg.src = state.outputUrl;
    outImg.classList.remove("hide");
    state.hasOutput = true;

    $("specReadout").textContent = `${outSize} px · ${modules}×${modules} módulos · Nivel ${state.level}`;

    const warn = $("densityWarn");
    if (modules > 41) {
      warn.textContent = `Esta URL genera un QR denso (${modules}×${modules} módulos): los puntos quedan más pequeños. Si cuesta escanear, usa una URL más corta o sube de nivel.`;
      warn.classList.remove("hide");
    } else if (state.layout === "original" && state.qrScale < 0.35 && modules > 33) {
      warn.textContent = `QR compacto (${Math.round(state.qrScale * 100)}%) con URL media (${modules}×${modules} módulos): verifica el escaneo con tu teléfono antes de imprimir.`;
      warn.classList.remove("hide");
    } else {
      warn.classList.add("hide");
    }
  } catch (e) {
    showError(e.message);
  } finally {
    state.busy = false;
    $("generateBtn").disabled = false;
    $("loadingMask").classList.add("hide");
    renderCalibration();
  }
}

function init() {
  renderSwatches();
  renderCalibration();
  updateUrlMeta();
  bindCropDrag();

  const dz = $("dropZone");
  const input = $("photoInput");

  dz.addEventListener("click", (e) => {
    if (e.target.closest("#cropBox")) return;
    if (!state.file) input.click();
  });
  dz.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      input.click();
    }
  });
  dz.addEventListener("dragover", (e) => {
    e.preventDefault();
    dz.classList.add("is-drag");
  });
  dz.addEventListener("dragleave", () => dz.classList.remove("is-drag"));
  dz.addEventListener("drop", (e) => {
    e.preventDefault();
    dz.classList.remove("is-drag");
    const f = e.dataTransfer?.files?.[0];
    if (f) handleFile(f);
  });

  input.addEventListener("change", () => {
    if (input.files?.[0]) handleFile(input.files[0]);
  });
  $("changePhotoBtn").addEventListener("click", () => input.click());

  $("fx").addEventListener("input", (e) => {
    state.focusX = Number(e.target.value) / 100;
    syncSliders();
  });
  $("fx").addEventListener("change", scheduleAutoRegenerate);
  $("fy").addEventListener("input", (e) => {
    state.focusY = Number(e.target.value) / 100;
    syncSliders();
  });
  $("fy").addEventListener("change", scheduleAutoRegenerate);

  $("urlInput").addEventListener("input", updateUrlMeta);
  $("generateBtn").addEventListener("click", generateQR);
  $("levelUpBtn").addEventListener("click", () => {
    if (state.level < LEVELS.length) {
      state.level += 1;
      generateQR();
    }
  });
  $("levelDownBtn").addEventListener("click", () => {
    if (state.level > 1) {
      state.level -= 1;
      generateQR();
    }
  });
  $("downloadBtn").addEventListener("click", async () => {
    if (!state.outputUrl || !state.file || !state.sourceImage) return;
    const base = state.file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9_-]+/g, "-") || "qr-foto";
    const filename = `${base}-qr-nivel-${state.level}.png`;
    const btn = $("downloadBtn");
    const prevText = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Exportando alta res...";
    try {
      const url = $("urlInput").value.trim();
      const { blob } = await window.QrPhotoEngine.generatePhotoQr(getRenderOptions(url, 3600));
      const dlUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = dlUrl;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(dlUrl), 1000);
    } catch {
      const a = document.createElement("a");
      a.href = state.outputUrl;
      a.download = filename;
      a.click();
    } finally {
      btn.textContent = prevText;
      renderCalibration();
    }
  });

  $("scanLightMode").addEventListener("change", (e) => {
    document.body.classList.toggle("is-scan-light", e.target.checked);
  });

  $("nightMode").addEventListener("change", (e) => {
    state.nightMode = e.target.checked;
    scheduleAutoRegenerate();
  });

  $("backdropOpacity").addEventListener("input", (e) => {
    const pct = Number(e.target.value);
    state.backdropOpacity = pct / 100;
    $("backdropOpacityVal").textContent = `${pct}%`;
  });
  $("backdropOpacity").addEventListener("change", scheduleAutoRegenerate);

  document.querySelectorAll(".tab-btn[data-scale]").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn[data-scale]").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      $("qrFrame").dataset.scale = btn.dataset.scale;
    });
  });

  document.querySelectorAll(".layout-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".layout-btn").forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.layout = btn.dataset.layout;
      $("finderOpacityRow").classList.toggle("hide", state.layout !== "original");
      updateCropBox();
      scheduleAutoRegenerate();
    });
  });

  $("qrScale").addEventListener("input", (e) => {
    const pct = Number(e.target.value);
    state.qrScale = pct / 100;
    $("qrScaleVal").textContent = `${pct}%`;
    updateCropBox();
  });
  $("qrScale").addEventListener("change", scheduleAutoRegenerate);

  $("finderOpacity").addEventListener("input", (e) => {
    const pct = Number(e.target.value);
    state.finderOpacity = pct / 100;
    $("finderOpacityVal").textContent = `${pct}%`;
  });
  $("finderOpacity").addEventListener("change", scheduleAutoRegenerate);

  window.addEventListener("resize", updateCropBox);
}

init();
