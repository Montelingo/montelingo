// The map feature's side-effect-free API: what other features need without
// pulling in the map's screens (see the auth feature's edge.ts). The sticker
// art needs only the map's geometry, so it is light enough to live here.
export { hasPlaceSticker, PlaceStickerArt } from "./components/PlaceSticker";
// Earl, the guide eagle, still: the offline screen shows him (#218).
export { EarlPicture } from "./components/Earl";
export { CONTENT_LANG, wordNumeral } from "./model/content";
export { ME_PATH } from "./model/paths";
