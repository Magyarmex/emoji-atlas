"""Generate the bundled demo image and small browser-test fixtures."""

from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter


ROOT = Path(__file__).resolve().parent.parent
SAMPLES = ROOT / "public" / "samples"
FIXTURES = ROOT / "tests" / "fixtures"


def vertical_gradient(size, top, bottom):
    width, height = size
    rows = np.linspace(0.0, 1.0, height)[:, None, None]
    top_rgb = np.array(top, dtype=np.float32)[None, None, :]
    bottom_rgb = np.array(bottom, dtype=np.float32)[None, None, :]
    data = top_rgb * (1.0 - rows) + bottom_rgb * rows
    data = np.repeat(data, width, axis=1)
    return Image.fromarray(np.clip(data, 0, 255).astype(np.uint8), "RGB")


def make_sample():
    width = height = 512
    image = vertical_gradient((width, height), (67, 154, 229), (199, 234, 249))
    draw = ImageDraw.Draw(image, "RGBA")

    # A bright sun with a soft halo.
    glow = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse((326, 30, 502, 206), fill=(255, 226, 120, 120))
    glow = glow.filter(ImageFilter.GaussianBlur(16))
    image = Image.alpha_composite(image.convert("RGBA"), glow)
    draw = ImageDraw.Draw(image, "RGBA")
    draw.ellipse((374, 78, 462, 166), fill=(255, 214, 64, 255))

    # Clean daytime clouds.
    for x0, y0, x1, y1 in [
        (38, 90, 196, 114),
        (228, 55, 392, 77),
        (300, 162, 474, 182),
        (48, 178, 166, 196),
    ]:
        draw.rounded_rectangle((x0, y0, x1, y1), radius=12, fill=(255, 255, 255, 235))

    # Two green hills on the horizon.
    draw.polygon([(0, 320), (135, 235), (300, 320)], fill=(120, 190, 120, 255))
    draw.polygon([(235, 320), (390, 245), (512, 320)], fill=(86, 166, 104, 255))

    # Meadow.
    meadow = vertical_gradient((width, 192), (127, 198, 104), (55, 133, 70))
    image.paste(meadow, (0, 320))
    draw = ImageDraw.Draw(image, "RGBA")

    # A river running from the horizon toward the viewer.
    draw.polygon([(245, 320), (292, 320), (368, 512), (158, 512)], fill=(64, 155, 220, 255))
    draw.polygon([(258, 320), (284, 320), (332, 512), (198, 512)], fill=(112, 195, 236, 255))
    for y in range(350, 512, 30):
        draw.rectangle((235, y, 300, y + 4), fill=(210, 239, 251, 180))

    # Tree on the left.
    draw.rectangle((78, 330, 106, 448), fill=(110, 72, 47, 255))
    draw.ellipse((30, 245, 155, 365), fill=(43, 122, 68, 255))
    draw.ellipse((48, 222, 138, 312), fill=(66, 154, 84, 255))
    draw.ellipse((18, 298, 108, 385), fill=(52, 136, 76, 255))

    # Red barn on the right.
    draw.rectangle((330, 330, 430, 410), fill=(200, 58, 58, 255))
    draw.polygon([(318, 332), (380, 282), (442, 332)], fill=(130, 42, 42, 255))
    draw.rectangle((365, 360, 395, 410), fill=(255, 245, 226, 255))
    draw.line((380, 360, 380, 410), fill=(130, 42, 42, 255), width=3)

    # Wildflowers and a pair of birds.
    for x, y in [(150, 450), (180, 470), (205, 430), (300, 460), (420, 450), (450, 470), (130, 410), (470, 420)]:
        draw.ellipse((x - 7, y - 7, x + 7, y + 7), fill=(226, 58, 64, 255))
        draw.ellipse((x - 3, y - 3, x + 3, y + 3), fill=(255, 214, 64, 255))
    draw.arc((185, 140, 215, 156), 205, 335, fill=(45, 70, 90, 230), width=3)
    draw.arc((210, 130, 240, 146), 205, 335, fill=(45, 70, 90, 230), width=3)

    image.convert("RGB").save(SAMPLES / "sample.png", optimize=True)


def make_fixtures():
    FIXTURES.mkdir(parents=True, exist_ok=True)

    red = Image.new("RGB", (64, 64), (255, 0, 0))
    red.save(FIXTURES / "red.png", optimize=True)

    wide = Image.new("RGB", (256, 128), (0, 0, 0))
    wide_draw = ImageDraw.Draw(wide)
    wide_draw.rectangle((0, 0, 127, 63), fill=(255, 0, 0))
    wide_draw.rectangle((128, 0, 255, 63), fill=(0, 0, 255))
    wide_draw.rectangle((0, 64, 127, 127), fill=(0, 255, 0))
    wide_draw.rectangle((128, 64, 255, 127), fill=(255, 255, 0))
    wide.save(FIXTURES / "wide.png", optimize=True)

    transparent = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    transparent_draw = ImageDraw.Draw(transparent)
    transparent_draw.ellipse((20, 20, 108, 108), fill=(0, 0, 255, 255))
    transparent.save(FIXTURES / "transparent.png", optimize=True)


if __name__ == "__main__":
    SAMPLES.mkdir(parents=True, exist_ok=True)
    make_sample()
    make_fixtures()
    print(f"wrote {SAMPLES / 'sample.png'} and fixtures in {FIXTURES}")
