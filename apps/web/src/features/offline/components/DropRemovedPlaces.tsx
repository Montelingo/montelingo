"use client";

import { useEffect } from "react";

import { dropRemovedPlaces } from "../model/device-data";

type DropRemovedPlacesProps = {
  /** Every place in the content, as the map read it online. */
  placeIds: readonly string[];
};

// Mounted by the map: drops the offline pack of every place no longer in
// the content, and the pictures only it needed (ADR 0010). Renders nothing,
// and never holds the map up.
export function DropRemovedPlaces({ placeIds }: DropRemovedPlacesProps) {
  const key = placeIds.join(" ");
  useEffect(() => {
    void dropRemovedPlaces(key.split(" "));
  }, [key]);

  return null;
}
