#!/usr/bin/env python3
"""Generate clean Menova Local 256x256 PNG and ICO application icons."""
from pathlib import Path
import struct
import zlib


def make_png_rgba(width: int, height: int, pixels: bytes) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack(">I", len(data))
            + tag
            + data
            + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)  # filter type 0
        raw_rows.extend(pixels[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), 9)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def render_icon(size: int = 256) -> bytes:
    buf = bytearray(size * size * 4)
    radius = size * 0.22
    cx, cy = size / 2.0, size / 2.0

    for y in range(size):
        for x in range(size):
            # Rounded square mask
            dx = max(0.0, abs(x - cx + 0.5) - (size / 2.0 - radius))
            dy = max(0.0, abs(y - cy + 0.5) - (size / 2.0 - radius))
            dist = (dx * dx + dy * dy) ** 0.5

            idx = (y * size + x) * 4
            if dist > radius:
                buf[idx : idx + 4] = b"\x00\x00\x00\x00"
                continue

            # Dark slate background (#0F172A) with warm amber "M" monogram (#F59E0B)
            r, g, b, a = 15, 23, 42, 255
            nx = x / size
            ny = y / size

            # Draw bold geometric "M" inside [0.24..0.76] x [0.26..0.74]
            in_left_bar = 0.25 <= nx <= 0.34 and 0.27 <= ny <= 0.73
            in_right_bar = 0.66 <= nx <= 0.75 and 0.27 <= ny <= 0.73
            in_left_diag = (
                0.29 <= nx <= 0.50
                and 0.27 <= ny <= 0.60
                and abs((ny - 0.27) - (nx - 0.29) * 1.45) <= 0.065
            )
            in_right_diag = (
                0.50 <= nx <= 0.71
                and 0.27 <= ny <= 0.60
                and abs((ny - 0.27) - (0.71 - nx) * 1.45) <= 0.065
            )
            if in_left_bar or in_right_bar or in_left_diag or in_right_diag:
                r, g, b = 245, 158, 11

            buf[idx] = r
            buf[idx + 1] = g
            buf[idx + 2] = b
            buf[idx + 3] = a

    return make_png_rgba(size, size, bytes(buf))


def make_ico_from_png(png_bytes: bytes, size: int = 256) -> bytes:
    # ICO header (6 bytes) + 1 ICONDIRENTRY (16 bytes) + PNG payload
    header = struct.pack("<HHH", 0, 1, 1)
    dim = 0 if size >= 256 else size
    entry = struct.pack("<BBBBHHII", dim, dim, 0, 0, 1, 32, len(png_bytes), 22)
    return header + entry + png_bytes


if __name__ == "__main__":
    build_dir = Path(__file__).resolve().parent.parent / "build"
    build_dir.mkdir(parents=True, exist_ok=True)
    png_256 = render_icon(256)
    (build_dir / "icon.png").write_bytes(png_256)
    (build_dir / "icon.ico").write_bytes(make_ico_from_png(png_256, 256))
    print("Generated build/icon.png and build/icon.ico")
