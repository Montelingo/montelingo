import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { MapHome, parseMapNotice } from "@/features/map";
import { DropRemovedPlaces } from "@/features/offline";
import { loadMap } from "@/features/map/server";
import { needsSetup, PROFILE_SETUP_PATH } from "@/features/profile/edge";
import { getProfileResult } from "@/features/profile/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("map");
  return { title: t("pageTitle") };
}

type PlayPageProps = {
  searchParams: Promise<{ notice?: string | string[] }>;
};

export default async function PlayPage({ searchParams }: PlayPageProps) {
  const { notice } = await searchParams;
  // A child whose profile is not set up sets it up first (#118): after sign-up,
  // and once for accounts made before it. Checked before the map loads, so the
  // redirect does not wait for every region. Any other result lets the map
  // load: loadMap() reads the same cached call and sends a signed-out learner
  // to sign in.
  const profile = await getProfileResult();
  if (profile.status === "ready" && needsSetup(profile.profile)) {
    redirect(PROFILE_SETUP_PATH);
  }
  const map = await loadMap();

  // The map has every place there is (loadMap() fails rather than miss a
  // region), so a place kept offline that is not on it was removed.
  return (
    <>
      <MapHome {...map} notice={parseMapNotice(notice)} />
      <DropRemovedPlaces placeIds={map.places.map(({ id }) => id)} />
    </>
  );
}
