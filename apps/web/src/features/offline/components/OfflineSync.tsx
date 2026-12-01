"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

import { claimDevice, requestQueueSend } from "../model/device-data";

type OfflineSyncProps = {
  /** The signed-in account, which the device's offline data must belong to. */
  userId: string;
};

// Sends the results queued offline (ADR 0010): when the learner area loads,
// when the network comes back, and when the app comes back to the front.
// Background Sync would be simpler, but Safari, on most of these tablets,
// has none. Once the server has taken any, the screen is rendered again, so
// stars and newly opened places show. Renders nothing.
export function OfflineSync({ userId }: OfflineSyncProps) {
  const router = useRouter();

  useEffect(() => {
    let isMounted = true;
    const send = () =>
      requestQueueSend(() => {
        if (isMounted) {
          router.refresh();
        }
      });
    const sendIfShown = () => {
      if (document.visibilityState === "visible") {
        send();
      }
    };

    // Another account's data goes before anything of this one is sent.
    void claimDevice(userId).then(() => {
      if (isMounted) {
        send();
      }
    });
    window.addEventListener("online", send);
    document.addEventListener("visibilitychange", sendIfShown);
    return () => {
      isMounted = false;
      window.removeEventListener("online", send);
      document.removeEventListener("visibilitychange", sendIfShown);
    };
  }, [router, userId]);

  return null;
}
