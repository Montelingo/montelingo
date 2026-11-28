"""Draws the app's icons (#186) from the guide eagle.

Usage (from apps/web, with Inkscape on the PATH):

    python3 scripts/build_icons.py

scripts/guide-eagle.svg is the designers' "Guide eagle" from Figma (the
Montelingo file, node 29:94), exported as SVG without the canvas behind it.
To change the icons, export it again over that file and rerun this script.
It writes:

- public/icons/icon-192.png and icon-512.png: the manifest's icons, the eagle
  on the kid screens' cream.
- public/icons/icon-maskable-512.png: the eagle smaller, inside the middle 80%
  that a launcher keeps when it crops the icon to its own shape.
- src/app/icon.png: the favicon, the eagle alone on a clear background, as
  large as it fits.
- src/app/apple-icon.png: the iPad home screen icon (180 px), on cream, since
  iPadOS fills a clear background with black.
"""

from __future__ import annotations

import re
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

WEB = Path(__file__).resolve().parent.parent
EAGLE = WEB / "scripts/guide-eagle.svg"
KID_COLORS = WEB / "src/lib/kid-colors.ts"

# The icon is drawn in a 100x100 box.
BOX = 100


@dataclass(frozen=True)
class Variant:
    """How one icon is drawn: the eagle's height in box units, on cream or not."""

    eagle_height: float
    on_cream: bool


@dataclass(frozen=True)
class Eagle:
    """The eagle's size in its own units, and its drawing without <svg>."""

    width: float
    height: float
    body: str


ICON = Variant(eagle_height=84, on_cream=True)
# A launcher keeps a circle of radius 40 around the centre; at this height the
# wing tips, the farthest points, stay inside it.
MASKABLE = Variant(eagle_height=64, on_cream=True)
# 16 to 64 px in a tab: as large as it fits, with no square behind it.
FAVICON = Variant(eagle_height=98, on_cream=False)

OUTPUTS = [
    (ICON, 192, WEB / "public/icons/icon-192.png"),
    (ICON, 512, WEB / "public/icons/icon-512.png"),
    (MASKABLE, 512, WEB / "public/icons/icon-maskable-512.png"),
    (FAVICON, 64, WEB / "src/app/icon.png"),
    (ICON, 180, WEB / "src/app/apple-icon.png"),
]


def read_cream() -> str:
    match = re.search(r'cream: "(#[0-9A-F]{6})"', KID_COLORS.read_text())
    if match is None:
        raise SystemExit(f"No cream in {KID_COLORS}")
    return match.group(1)


def read_eagle() -> Eagle:
    source = EAGLE.read_text()
    match = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', source)
    if match is None:
        raise SystemExit(f"No viewBox in {EAGLE}")
    body = re.sub(r"^<svg[^>]*>|</svg>\s*$", "", source.strip())
    return Eagle(float(match.group(1)), float(match.group(2)), body)


def icon_svg(variant: Variant, eagle: Eagle, cream: str) -> str:
    scale = variant.eagle_height / eagle.height
    left = (BOX - eagle.width * scale) / 2
    top = (BOX - variant.eagle_height) / 2
    background = f'<rect width="{BOX}" height="{BOX}" fill="{cream}"/>'
    return f"""<svg xmlns="http://www.w3.org/2000/svg" width="{BOX}" height="{BOX}"
  viewBox="0 0 {BOX} {BOX}">
{background if variant.on_cream else ""}
<g transform="translate({left:.3f} {top:.3f}) scale({scale:.5f})">
{eagle.body}
</g>
</svg>
"""


def main() -> None:
    eagle = read_eagle()
    cream = read_cream()
    with tempfile.TemporaryDirectory() as tmp:
        for variant, size, target in OUTPUTS:
            svg = Path(tmp) / f"{target.stem}.svg"
            svg.write_text(icon_svg(variant, eagle, cream))
            target.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(
                [
                    "inkscape",
                    str(svg),
                    "--export-type=png",
                    f"--export-width={size}",
                    f"--export-filename={target}",
                ],
                check=True,
                capture_output=True,
            )
            print(f"wrote {target.relative_to(WEB)}")


if __name__ == "__main__":
    main()
