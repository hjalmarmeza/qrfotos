#!/bin/bash
# Doble clic para abrir QR Fotos en http://127.0.0.1:8765
cd "$(dirname "$0")"
(sleep 2 && open "http://127.0.0.1:8765") &
exec .venv/bin/python app.py
