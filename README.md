# QR Fotos

Genera un código QR a partir de una foto: la foto se ve nítida y el QR va marcado con puntos diminutos
(más sombreado muy leve) y tres esquinas redondeadas.

## App web local (recomendado)

Doble clic en `iniciar.command`, o:

```bash
cd "/Users/hjalmarmeza/Antigravity/QR Fotos"
.venv/bin/python app.py     # abre http://127.0.0.1:8765
```

Sube la foto, escribe la URL, genera y **escanea desde la pantalla con tu móvil**. Si no lee, botón
"No escaneó → subir nivel": 5 niveles graduales, puntos del 12 % al 16 % y sombreado ±4 a ±8.
Solo escucha en `127.0.0.1` (no se expone a la red). Acepta JPG, PNG, WebP y HEIC (corrige la
rotación del iPhone) y permite ajustar el encuadre del recorte a cuadrado.

## Uso rápido (terminal)

```bash
cd "/Users/hjalmarmeza/Antigravity/QR Fotos"
.venv/bin/python qr_foto.py --url "https://tu-url" --photo input/foto.jpg --out output/qr.png
```

Opciones:

| Opción | Por defecto | Qué hace |
|---|---|---|
| `--size` | 3000 | Tamaño aproximado de salida en px |
| `--nivel` | - | Nivel gradual 1 (12 %) a 5 (16 %). Sobrescribe `--modo` |
| `--modo` | `fino` | `fino` = puntos 12 %, sombreado ±4 (foto más limpia). `seguro` = puntos 16 %, sombreado ±8 (más robusto) |
| `--ratio` | según modo | Sobrescribe el tamaño del punto. **Por debajo de 0.11 deja de escanear** |
| `--shade` | según modo | Sobrescribe el sombreado sutil por celda |
| `--soft` | 0.35 | Suavidad de los bordes del sombreado |
| `--color` | `#14141c` | Color de puntos oscuros y esquinas. Debe ser muy oscuro (ej. `#3b2418`, `#0b3d20`, `#1e3a8a`) |
| `--quiet` | 3 | Margen blanco alrededor, en módulos |

## Instalación (si hay que recrear el entorno)

```bash
/opt/homebrew/bin/python3.11 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

## Estructura

```
QR Fotos/
├── qr_foto.py         # CLI
├── photo_qr.py        # librería (generate / build)
├── requirements.txt
├── input/             # fotos de entrada
├── output/            # resultados finales
└── archivo_pruebas/   # experimentos y scripts descartados (IA, capas, halftone grande)
```

## Notas importantes

- **Probar siempre con un móvil real.** Con puntos tan pequeños, los decodificadores por software
  (jsQR) dan falsos negativos: hubo imágenes que jsQR no leía y el iPhone sí.
- Los valores por defecto (puntos 12 %, sombreado ±4) se validaron con **3 fotos y un iPhone**.
  Con fotos muy distintas o en otros dispositivos, volver a probar. Si no escanea, subir `--shade`
  (6-8) o `--ratio` (0.14-0.16), aunque la foto se verá menos limpia.
- La foto se recorta a **cuadrado por el centro**. Una foto horizontal o vertical pierde los bordes.
- Fotos HEIC: convertir antes con `sips -s format jpeg foto.HEIC --out input/foto.jpg`.
- Pruebas descartadas (halftone grande, capas) en `archivo_pruebas/`. La IA (Stable Diffusion +
  ControlNet) se probó y se descartó: deformaba el rostro y no escaneaba. Modelos borrados.
- Para añadir más cobertura de colores/fotos: mantener contraste alto, los puntos son muy pequeños.
