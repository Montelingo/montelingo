"use client";

import { useEffect } from "react";

import { keepPlaceOffline } from "../model/device-data";
import { type PlaceScreen, toOpenedPlace } from "../model/offline-pack";

type KeepPlaceOfflineProps = {
  /** The place, as its screen opened online. */
  location: PlaceScreen;
  /** Its region's name, for the place's screen offline. */
  regionName: string;
};

// Mounted by a place's screen: keeps the place, its chapters' words and both
// files of every word image on this device, so a child can play it offline
// (ADR 0010). Renders nothing, and never holds the screen up.
export function KeepPlaceOffline({
  location,
  regionName,
}: KeepPlaceOfflineProps) {
  useEffect(() => {
    void keepPlaceOffline(toOpenedPlace(location, regionName));
  }, [location, regionName]);

  return null;
}
