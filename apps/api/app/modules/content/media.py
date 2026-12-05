"""Where a word's media is served from.

Word recordings sit beside the images, `NNNN.mp3`. A word has one when its
number is in `audio_hashes.json`, which `scripts/word-audio.sh` writes from
the files; its URL carries the file's hash the same way (#397).

Word images are static files in the web app, `apps/web/public/media/words/`,
named by the word's recording number (word 1 is `0001.webp`), so the URL is
same-origin and stable across environments. Only the words listed here have
an image; every other word keeps `image_url: null` (and `image_url_512: null`)
and the web's placeholder.
Add a word's number here when its image file is added.

The URL carries a version, `?v=<hash>`: the first 8 hex characters of the
file's SHA-256, from `media_hashes.json`, which `scripts/word-images.sh`
writes. The web app caches the files for a year, so a redrawn image must get
a new URL (docs/architecture/word-images.md, section 3).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Literal

WORD_IMAGES: frozenset[int] = frozenset(
    [
        *range(1, 11),  # Na plaži (Budva), #127
        *range(11, 21),  # U luci (Kotor), #188
        *range(21, 31),  # Morske životinje (Ulcinj), #189
        *range(31, 41),  # Šetnja uz more (Herceg Novi), #190
        *range(41, 51),  # Putujemo (Tivat), #191
        *range(51, 61),  # Voće na pijaci (Bar), #192
        *range(61, 71),  # Ljeto i odjeća (Budva)
        *range(71, 81),  # Boje oko nas (Kotor), #188
        *range(81, 91),  # Igramo se (Ulcinj), #189
        *range(91, 101),  # Šta radimo na obali (Herceg Novi), #190
        *range(101, 111),  # Kod kuće (Podgorica), #193
        *range(111, 121),  # Porodica (Cetinje), #194
        *range(121, 131),  # Za stolom (Nikšić), #195
        *range(131, 141),  # Povrće i ručak (Podgorica), #193
        *range(141, 151),  # U kuhinji (Podgorica), #193
        *range(151, 161),  # Moje tijelo (Cetinje), #194
        *range(161, 171),  # Oblačimo se (Danilovgrad), #196
        *range(171, 181),  # U vrtiću (Podgorica), #193
        *range(181, 191),  # Muzika i slavlje (Cetinje), #194
        *range(191, 201),  # Pored jezera (Skadarsko jezero), #197
        *range(201, 211),  # Na planini (Durmitor / Žabljak), #198
        *range(211, 221),  # U šumi (Kolašin), #199
        *range(221, 231),  # Šumske životinje (Berane), #200
        *range(231, 241),  # Na selu (Bijelo Polje), #201
        *range(241, 251),  # Seosko dvorište (Pljevlja), #202
        *range(251, 261),  # Livada i mali stanovnici (Kolašin), #199
        *range(261, 271),  # Vrijeme i priroda (Durmitor / Žabljak), #198
        *range(271, 281),  # Zima i topla odjeća (Rožaje), #203
        *range(281, 291),  # Brojimo (Berane), #200
        *range(291, 301),  # Svakodnevne radnje (Bijelo Polje), #201
    ]
)
"""Recording numbers of the words that have an image."""

MEDIA_HASHES_PATH = Path(__file__).parent / "media_hashes.json"

ImageHashes = dict[str, dict[str, str]]
"""Four-digit word number -> {"1024": hash of NNNN.webp, "512": hash of NNNN-512.webp}."""

MEDIA_HASHES: ImageHashes = json.loads(MEDIA_HASHES_PATH.read_text(encoding="utf-8"))

AUDIO_HASHES_PATH = Path(__file__).parent / "audio_hashes.json"

AUDIO_HASHES: dict[str, str] = json.loads(AUDIO_HASHES_PATH.read_text(encoding="utf-8"))
"""Four-digit word number -> hash of NNNN.mp3, for every word with a recording."""


def word_image_url(number: int) -> str | None:
    """The 1024 px image URL for a word's recording number, or None if it has none."""

    return _image_url(number, "1024")


def word_image_url_512(number: int) -> str | None:
    """The 512 px image URL for a word's recording number, or None if it has none.

    For the boards and word cards, where a picture is about 250 CSS px wide
    (docs/architecture/word-images.md, section 4).
    """

    return _image_url(number, "512")


def _image_url(number: int, variant: Literal["1024", "512"]) -> str | None:
    if number not in WORD_IMAGES:
        return None
    name = f"{number:04}"
    suffix = "" if variant == "1024" else "-512"
    return f"/media/words/{name}{suffix}.webp?v={MEDIA_HASHES[name][variant]}"


def word_audio_url(number: int) -> str | None:
    """The recording's URL for a word's recording number, or None if it has none."""

    name = f"{number:04}"
    audio_hash = AUDIO_HASHES.get(name)
    if audio_hash is None:
        return None
    return f"/media/words/{name}.mp3?v={audio_hash}"
