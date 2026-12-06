"use client";

import { useTranslations } from "next-intl";

import { ErrorFallback } from "@/components/ui/ErrorFallback";

type AccountErrorProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function AccountError({ reset }: AccountErrorProps) {
  const t = useTranslations("pageError");
  return <ErrorFallback title={t("account")} reset={reset} />;
}
