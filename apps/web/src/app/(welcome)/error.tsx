"use client";

import { useTranslations } from "next-intl";

import { ErrorFallback } from "@/components/ui/ErrorFallback";

type WelcomeErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

// Inside the welcome frame, so a failed page keeps the art and the panel.
export default function WelcomeError({ reset }: WelcomeErrorProps) {
  const t = useTranslations("welcome.error");
  return (
    <ErrorFallback
      title={t("title")}
      description={t("description")}
      retryLabel={t("retry")}
      size="large"
      reset={reset}
    />
  );
}
