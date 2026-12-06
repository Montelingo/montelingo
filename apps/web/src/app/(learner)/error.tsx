"use client";

import { useTranslations } from "next-intl";

import { ErrorFallback } from "@/components/ui/ErrorFallback";

type LearnerErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

// Calm, and clear that nothing the learner did caused it: no "check your
// connection", which would put the problem on them or their device.
export default function LearnerError({ reset }: LearnerErrorProps) {
  const t = useTranslations("pageError");
  return (
    <ErrorFallback
      title={t("title")}
      description={t("ourSide")}
      size="large"
      reset={reset}
    />
  );
}
