import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { SMALL_LINK } from "@/components/ui/kid-styles";
import {
  DeleteAccountConfirm,
  DownloadAccountData,
  signInHref,
  SignOutConfirm,
} from "@/features/auth";
import { getCurrentUser } from "@/features/auth/server";
import { GrownUpsGate } from "@/features/grown-ups";
import { GROWN_UPS_PATH, GrownUpsArea, MapArt, ME_PATH } from "@/features/map";
import { loadGrownUps } from "@/features/map/server";
import { PRIVACY_PATH } from "@/features/privacy/edge";
import { PlayersCard } from "@/features/profile";
import { MontenegrinOnly } from "@/i18n/MontenegrinOnly";
import { cn } from "@/lib/cn";

export const metadata: Metadata = {
  title: "Za roditelje",
};

// The grown-ups area: the gate first on every load (#177), then the child's
// progress and the account (#178), and the players, with Add player (#183).
// "Odjavi se" asks first, then signs out to the welcome screen (#179). It
// links to the privacy policy (#255). "Obriši nalog" asks for the password,
// then deletes the account (#257); "Preuzmi podatke" downloads its data (#258).
export default async function GrownUpsPage() {
  // The same call as play/layout.tsx's on a full load. The layout does not
  // run again on a client-side visit, when the session may have ended.
  const user = await getCurrentUser();
  if (user === null) {
    redirect(signInHref(GROWN_UPS_PATH));
  }
  const { players, ...data } = await loadGrownUps();

  return (
    <GrownUpsGate closeHref={ME_PATH}>
      <GrownUpsArea
        {...data}
        email={user.email}
        // Montenegrin with the rest of the area until #322 translates it.
        playersCard={
          players === null ? null : (
            <MontenegrinOnly>
              <PlayersCard players={players} art={<MapArt />} />
            </MontenegrinOnly>
          )
        }
        downloadData={<DownloadAccountData />}
        // The area is Montenegrin until #322, so its account controls stay
        // Montenegrin with it.
        signOut={
          <MontenegrinOnly>
            <SignOutConfirm email={user.email} />
          </MontenegrinOnly>
        }
        // Montenegrin until #322 translates it; its errors are shared auth ones.
        deleteAccount={
          <MontenegrinOnly>
            <DeleteAccountConfirm />
          </MontenegrinOnly>
        }
      >
        <Link href={PRIVACY_PATH} className={cn(SMALL_LINK, "self-start")}>
          Politika privatnosti
        </Link>
      </GrownUpsArea>
    </GrownUpsGate>
  );
}
