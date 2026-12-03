// The offline feature's public API (epic #213, ADR 0010): the service
// worker's registration, the screen it shows without a network, the queue of
// results made offline and when it is sent, the places kept for playing
// offline, and this device's account data at sign-in, sign-out, player switch
// and account deletion.
export { KeepPlaceOffline } from "./components/KeepPlaceOffline";
export { OfflineScreen } from "./components/OfflineScreen";
export { OfflineSync } from "./components/OfflineSync";
export { ServiceWorkerRegistration } from "./components/ServiceWorkerRegistration";
export {
  claimDevice,
  clearDeviceData,
  countQueued,
  queueResult,
  sendQueueNow,
  sendQueueThenClear,
} from "./model/device-data";
export { unsentResultsMessage } from "./model/unsent-message";
export type { FinishedOffline } from "./model/queued-result";
