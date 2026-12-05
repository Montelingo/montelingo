import { useSyncExternalStore } from "react";

// Whether the app plays sound (#397): one switch for the whole device, kept
// in localStorage so it holds across visits and players. On by default. Not
// personal data: a grown-up's choice about this tablet, like its volume.

const SOUND_KEY = "montelingo-sound";
const OFF = "off";

const listeners = new Set<() => void>();

// Where localStorage is refused (a private window on some browsers), the
// switch still works until the page is closed.
let fallback = true;

function read(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== OFF;
  } catch {
    return fallback;
  }
}

/** Turns the app's sound on or off, on every screen that shows it. */
export function setSoundOn(on: boolean) {
  fallback = on;
  try {
    if (on) {
      localStorage.removeItem(SOUND_KEY);
    } else {
      localStorage.setItem(SOUND_KEY, OFF);
    }
  } catch {
    // The fallback holds it.
  }
  for (const listener of listeners) {
    listener();
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab turned it on or off.
  const onStorage = (event: StorageEvent) => {
    if (event.key === SOUND_KEY || event.key === null) {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

/** Whether sound is on. On the server and before hydration: on. */
export function useSoundOn(): boolean {
  return useSyncExternalStore(subscribe, read, () => true);
}
