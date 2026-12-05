#!/usr/bin/env bash
# Rewrites apps/api/app/modules/content/audio_hashes.json from the word
# recordings in apps/web/public/media/words/ (NNNN.mp3): the first 8 hex
# characters of each file's SHA-256. The API puts the hash in the audio URL
# (?v=<hash>), so the browser can keep the file for a year and a new
# recording still gets a new URL. A word has audio when its number is in
# that file.
#
#   scripts/word-audio.sh
#
# Run it after adding, replacing or removing a recording, and commit the
# JSON with the files. test_media.py checks one against the other.
#
# WORD_AUDIO_DIR overrides the recordings folder, WORD_AUDIO_HASHES the
# hashes file.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
dir="${WORD_AUDIO_DIR:-$root/apps/web/public/media/words}"
hashes="${WORD_AUDIO_HASHES:-$root/apps/api/app/modules/content/audio_hashes.json}"

[[ $# -eq 0 ]] || { echo "usage: scripts/word-audio.sh" >&2; exit 1; }
[[ -d "$dir" ]] || { echo "word-audio.sh: $dir is missing" >&2; exit 1; }

tmp="$hashes.tmp"
first=1
shopt -s nullglob
{
  echo "{"
  for path in "$dir"/[0-9][0-9][0-9][0-9].mp3; do
    ((first)) || echo ","
    first=0
    printf '  "%s": "%s"' "$(basename "$path" .mp3)" "$(sha256sum "$path" | cut -c1-8)"
  done
  ((first)) || echo
  echo "}"
} > "$tmp"
mv "$tmp" "$hashes"
echo "word-audio.sh: wrote the hashes to $hashes"
