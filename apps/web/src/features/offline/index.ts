// The offline feature's public API (epic #213, ADR 0010): the service
// worker's registration, the page it shows without a network, which plays
// the places kept on this device, the queue of results made offline and when
// it is sent, the places kept for playing offline, and this device's account
// data at sign-in, sign-out, player switch and account deletion.
export { DropRemovedPlaces } from "./components/DropRemovedPlaces";
export { KeepPlaceOffline } from "./components/KeepPlaceOffline";
export { OfflinePlay } from "./components/OfflinePlay";
export { OfflineScreen } from "./components/OfflineScreen";
export { OfflineSync } from "./components/OfflineSync";
export { ServiceWorkerRegistration } from "./components/ServiceWorkerRegistration";
export {
  claimDevice,
  clearDeviceData,
  countQueued,
  queueResult,
  rememberActivePlayer,
  sendQueueNow,
  sendQueueThenClear,
} from "./model/device-data";
export type { FinishedOffline } from "./model/queued-result";
