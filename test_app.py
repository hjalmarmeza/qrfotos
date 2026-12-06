"""Automated smoke tests for QR Fotos web app."""

import io
import unittest
from pathlib import Path

from PIL import Image

import app

ROOT = Path(__file__).parent
URL = "https://hjalmarmeza.github.io/cardvirtual/"


def _make_photo(width: int, height: int) -> io.BytesIO:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), (120, 160, 200)).save(buf, format="PNG")
    buf.seek(0)
    return buf


class TestQrFotosApp(unittest.TestCase):
    def setUp(self) -> None:
        self.client = app.app.test_client()

    def test_index(self) -> None:
        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)

    def test_preview_source_vertical(self) -> None:
        resp = self.client.post(
            "/preview-source",
            data={"photo": (_make_photo(600, 900), "vertical.png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(resp.status_code, 200)
        im = Image.open(io.BytesIO(resp.data))
        self.assertGreater(im.height, im.width)

    def test_generate_square(self) -> None:
        resp = self.client.post(
            "/generate",
            data={"url": URL, "level": "1", "layout": "square", "photo": (_make_photo(900, 600), "h.png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(resp.status_code, 200)
        im = Image.open(io.BytesIO(resp.data))
        self.assertEqual(im.width, im.height)

    def test_generate_original_horizontal_and_vertical(self) -> None:
        for w, h, name in [(900, 600, "h.png"), (600, 900, "v.png")]:
            resp = self.client.post(
                "/generate",
                data={
                    "url": URL,
                    "level": "1",
                    "layout": "original",
                    "qr_scale": "0.35",
                    "finder_opacity": "0.50",
                    "focus_x": "0.1",
                    "focus_y": "0.1",
                    "photo": (_make_photo(w, h), name),
                },
                content_type="multipart/form-data",
            )
            self.assertEqual(resp.status_code, 200)
            im = Image.open(io.BytesIO(resp.data))
            if w > h:
                self.assertGreater(im.width, im.height)
            else:
                self.assertGreater(im.height, im.width)

    def test_generate_export_high_res(self) -> None:
        resp = self.client.post(
            "/generate",
            data={
                "url": URL,
                "level": "1",
                "layout": "original",
                "qr_scale": "0.35",
                "finder_opacity": "0.50",
                "export": "1",
                "photo": (_make_photo(600, 900), "v.png"),
            },
            content_type="multipart/form-data",
        )
        self.assertEqual(resp.status_code, 200)
        im = Image.open(io.BytesIO(resp.data))
        self.assertGreaterEqual(min(im.width, im.height), 3500)

    def test_generate_validation(self) -> None:
        resp = self.client.post(
            "/generate",
            data={"url": "", "level": "1", "photo": (_make_photo(400, 400), "a.png")},
            content_type="multipart/form-data",
        )
        self.assertEqual(resp.status_code, 400)


if __name__ == "__main__":
    unittest.main()
