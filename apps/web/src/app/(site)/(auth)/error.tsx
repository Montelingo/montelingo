"use client";

import { useTranslations } from "next-intl";

import { ErrorFallback } from "@/components/ui/ErrorFallback";

type AuthErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function AuthError({ reset }: AuthErrorProps) {
  const t = useTranslations("pageError");
  return <ErrorFallback title={t("title")} reset={reset} />;
}
