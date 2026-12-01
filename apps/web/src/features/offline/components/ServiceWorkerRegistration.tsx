"use client";

import { useEffect } from "react";

import { syncServiceWorker } from "../model/service-worker";

// Registers the service worker once the page has loaded, in production
// builds only (syncServiceWorker()). Renders nothing.
export function ServiceWorkerRegistration() {
  useEffect(() => {
    void syncServiceWorker({
      isProduction: process.env.NODE_ENV === "production",
      version: process.env.NEXT_PUBLIC_DEPLOY_VERSION ?? "",
      container:
        "serviceWorker" in navigator ? navigator.serviceWorker : undefined,
    });
  }, []);

  return null;
}
