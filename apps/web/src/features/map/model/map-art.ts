import { MAP_GEOMETRY } from "./map-geometry";

/** The map's art files' folder (public/maps), as the browser asks for it. */
const MAP_ART_PATH = "/maps";

const HASHES: Readonly<Record<string, string>> = MAP_GEOMETRY.files;

/**
 * A map art file's URL, such as `base.svg` or `places/kotor.svg`, with its
 * content's hash (`?v=<hash>`, which build_map.py writes into the geometry):
 * a redrawn file gets a new URL, so the browser never shows an old one and
 * may keep each for a year (next.config.ts). A file the geometry does not
 * list keeps a bare URL, which the browser checks again after an hour.
 */
export function mapArtUrl(file: string): string {
  const hash = HASHES[file];
  const url = `${MAP_ART_PATH}/${file}`;
  return hash === undefined ? url : `${url}?v=${hash}`;
}
