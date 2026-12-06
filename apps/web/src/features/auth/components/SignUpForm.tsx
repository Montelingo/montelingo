"use client";

import { EnvelopeIcon, LockClosedIcon } from "@heroicons/react/24/outline";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useId } from "react";

import { CheckboxField } from "@/components/ui/CheckboxField";
import { PasswordField } from "@/components/ui/PasswordField";
import { TextField } from "@/components/ui/TextField";
import { PRIVACY_PATH } from "@/features/privacy/edge";
import { localeOfTag } from "@/lib/locale";
import { useNavigate } from "@/lib/use-navigate";
import { claimDevice } from "@/features/offline";

import { signUpAndSignIn } from "../api/auth-api";
import { signUpFields } from "../errors";
import { useAuthForm } from "../hooks/use-auth-form";
import { PASSWORD_MIN_LENGTH } from "../model/messages";
import {
  authPageHref,
  postAuthRedirectPath,
  SIGN_IN_PATH,
} from "../model/routes";
import { validateSignUp } from "../model/validation";
import { AuthSubmitButton } from "./AuthSubmitButton";
import { ErrorSummary } from "./ErrorSummary";
import { kidLinkClassName } from "./link-class-name";
import { WelcomeFormHeader } from "./WelcomeFormHeader";

type SignUpFormProps = {
  /** Where to go after signing up, from the page's `?next=`. */
  redirectTo: string;
  /**
   * The privacy policy version in force when the page rendered, sent with the
   * consent so the API can refuse a stale page (ADR 0008).
   */
  privacyPolicyVersion: string;
};

// The "Create your family account" panel (#153, Figma "1 · Welcome & Auth"),
// inside the welcome frame of the (welcome) layout.
export function SignUpForm({
  redirectTo,
  privacyPolicyVersion,
}: SignUpFormProps) {
  const t = useTranslations("auth");
  // The account keeps the language the grown-up signs up in (ADR 0011).
  const locale = localeOfTag(useLocale());
  const router = useNavigate();
  const titleId = useId();
  // The value comes from the URL, so it is checked here too; a safe path is unchanged.
  const destination = postAuthRedirectPath(redirectTo);
  const signInHref = authPageHref(SIGN_IN_PATH, destination);
  const {
    fieldProps,
    checkboxProps,
    serverFieldErrors,
    failure,
    rejectedFieldCount,
    attempt,
    isPending,
    handleSubmit,
    formRef,
    summaryRef,
    retryAfterSeconds,
  } = useAuthForm({
    initialValues: {
      email: "",
      password: "",
      confirmPassword: "",
      parentalConsent: false,
    },
    validate: validateSignUp,
    apiFields: signUpFields,
    focusOnError: "summary",
    // Validation lets this run only once the consent box is ticked.
    submit: async ({ email, password }) => {
      const user = await signUpAndSignIn({
        email,
        password,
        privacyPolicyVersion,
        locale,
      });
      // Another account's offline data goes before anything is shown.
      await claimDevice(user.id);
    },
    onSuccess: () => {
      router.replace(destination);
      // Re-renders Server Components for the signed-in user.
      router.refresh();
    },
  });

  const emailField = fieldProps("email");
  // Until the email changes, the API's email_taken message is the one shown.
  const isEmailTaken =
    failure?.code === "email_taken" && serverFieldErrors.email !== undefined;
  // The account exists now, so signing up again would fail with email_taken.
  const isSignInAfterSignUpFailure =
    failure?.code === "sign_in_after_sign_up_failed";

  return (
    <div className="flex flex-1 flex-col gap-4">
      <WelcomeFormHeader
        titleId={titleId}
        title={t("signUp.title")}
        lead={t("signUp.lead")}
        forGrownUps
      />
      {/* The submit button stays disabled until hydration. method="post" only
          guarantees the credentials never land in a URL. */}
      <form
        ref={formRef}
        method="post"
        aria-labelledby={titleId}
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-1 flex-col gap-3"
      >
        <ErrorSummary
          key={attempt}
          ref={summaryRef}
          rejectedFieldCount={rejectedFieldCount}
          formError={
            isSignInAfterSignUpFailure ? (
              <>
                {failure.formError}{" "}
                <Link href={signInHref} className={kidLinkClassName}>
                  {t("signUp.goToSignIn")}
                </Link>
              </>
            ) : (
              failure?.formError
            )
          }
        />
        <TextField
          {...emailField}
          error={
            isEmailTaken ? (
              <>
                {emailField.error}{" "}
                <Link href={signInHref} className={kidLinkClassName}>
                  {t("signUp.signInWithThisAccount")}
                </Link>
              </>
            ) : (
              emailField.error
            )
          }
          appearance="kid"
          icon={EnvelopeIcon}
          label={t("signUp.email")}
          description={t("signUp.emailHint")}
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
        />
        <PasswordField
          {...fieldProps("password")}
          appearance="kid"
          icon={LockClosedIcon}
          label={t("form.password")}
          toggleLabel={t("form.showPassword")}
          description={t("form.passwordHint", { min: PASSWORD_MIN_LENGTH })}
          autoComplete="new-password"
          required
        />
        <PasswordField
          {...fieldProps("confirmPassword")}
          appearance="kid"
          icon={LockClosedIcon}
          label={t("signUp.confirmPassword")}
          toggleLabel={t("signUp.showConfirmPassword")}
          autoComplete="new-password"
          required
        />
        <CheckboxField
          {...checkboxProps("parentalConsent")}
          label={t.rich("signUp.consent", {
            // A new tab, so nothing typed here is lost.
            link: (text) => (
              <a
                href={PRIVACY_PATH}
                target="_blank"
                rel="noopener"
                className={kidLinkClassName}
              >
                {text}
              </a>
            ),
          })}
          required
        />
        <div className="mt-auto flex flex-col gap-3 pt-1">
          <AuthSubmitButton
            appearance="kid"
            isPending={isPending}
            pendingLabel={t("signUp.pending")}
            retryAfterSeconds={retryAfterSeconds}
          >
            {t("signUp.submit")}
          </AuthSubmitButton>
          <p className="text-center text-lg font-medium text-kid-muted">
            {t("signUp.haveAccount")}{" "}
            <Link href={signInHref} className={kidLinkClassName}>
              {t("signUp.signIn")}
            </Link>
          </p>
        </div>
      </form>
    </div>
  );
}
