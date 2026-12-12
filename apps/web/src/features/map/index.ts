// The map feature's public API: the only place that knows the content and
// progress API. Screens get domain objects with a state already attached. The
// adapters (listRegions, getRegion, getLocation, getProgress), the screen
// loaders and the location gate, and the error mapping, which need the API
// client, are server-only and exported from ./server. Saving a finished
// lesson or game runs in the browser: useSaveResult, with SaveNotice for its
// retry and HeartNotice for the heart a replay earned.
export { ChapterScreen } from "./components/ChapterScreen";
export { LocationScreen } from "./components/LocationScreen";
export { GrownUpsArea } from "./components/GrownUpsArea";
export { GrownUpsAreaSkeleton } from "./components/GrownUpsAreaSkeleton";
export { MapArt } from "./components/MapArt";
export { LocationScreenSkeleton } from "./components/LocationScreenSkeleton";
export { MapHome } from "./components/MapHome";
export { MapHomeSkeleton } from "./components/MapHomeSkeleton";
export { MeScreen } from "./components/MeScreen";
export { MeScreenSkeleton } from "./components/MeScreenSkeleton";
export { PrizesScreen } from "./components/PrizesScreen";
export { PrizesScreenSkeleton } from "./components/PrizesScreenSkeleton";
export { RegionScreen } from "./components/RegionScreen";
export { RegionScreenSkeleton } from "./components/RegionScreenSkeleton";
export { HeartNotice } from "./components/HeartNotice";
export { hasResultNotice, ResultNotice } from "./components/ResultNotice";
export { SaveNotice, type SaveNoticeProps } from "./components/SaveNotice";
export { SoundToggle } from "./components/SoundToggle";
export { TabBar } from "./components/TabBar";
export { WordsScreen } from "./components/WordsScreen";
export { WordsScreenSkeleton } from "./components/WordsScreenSkeleton";
export {
  type SavedResult,
  type SaveResult,
  type SaveStatus,
  useSaveResult,
} from "./hooks/use-save-result";
export type {
  Chapter,
  Location,
  LocationDetail,
  Region,
  RegionDetail,
  Word,
} from "./model/content";
export {
  MAP_ELEMENT_STATES,
  type MapLocationLink,
  type MapElementState,
  type MapLocationState,
  type MapRegionState,
  type ServerMapState,
  type MapRegionLink,
} from "./model/map-state";
export { parseMapNotice } from "./model/notices";
export {
  chapterPath,
  gamePath,
  GROWN_UPS_PATH,
  lessonPath,
  locationPath,
  ME_PATH,
  practicePath,
  regionPath,
  WORDS_PATH,
} from "./model/paths";
export {
  joinProgress,
  pickNextPlace,
  STARS_PER_PLACE,
  type ChapterState,
  type Progress,
  type GameId,
  type GameState,
  type PracticeGameId,
  type ProgressResult,
  type WithState,
} from "./model/progress";
export type {
  ChapterScreenData,
  GameScreenData,
  LocationScreenData,
  RegionScreenData,
} from "./model/screens";
export { gameStateOf } from "./model/screens";
