import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { ForgotPasswordForm } from "@/features/auth";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth.forgotPassword");
  return { title: t("pageTitle") };
}

// Signed-in users are not redirected: with no change-password page, someone
// who forgot their password while still signed in may need a link too. The
// page also renders without calling the API.
export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
