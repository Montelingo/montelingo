import { ApiClientError, ApiNetworkError } from "@app/api-client";

import { parseRetryAfter } from "@/lib/retry-after";

import type { AuthMessageKey, AuthTranslate } from "./model/messages";
import type {
  FieldErrors,
  PasswordResetConfirmField,
  PasswordResetRequestField,
  SignInField,
  SignUpField,
} from "./model/validation";

/**
 * What a form shows after a failed auth call: a message for the whole form,
 * messages for individual fields, or both. A plain serializable object, so it
 * can be returned from `useActionState` or passed to a Client Component.
 */
export type AuthFormError<Field extends string> = {
  /** The API error code, or `network_error` / `sign_in_after_sign_up_failed` / `unexpected_error`. */
  code: string;
  formError: string | null;
  fieldErrors: FieldErrors<Field>;
  /** From `Retry-After` on `rate_limited`, so a form can count down or hold the submit button. */
  retryAfterSeconds: number | null;
  /** The API's request ID, for support. */
  requestId: string | null;
};

/**
 * A form's fields, keyed by the API's request field names, with the message
 * (a catalog key) shown when the API rejects that field. The copy is the
 * form's own, never the API's `message`, which comes from the validation
 * library and is not written for users.
 */
export type ApiFieldMap<Field extends string> = Readonly<
  Partial<Record<string, { field: Field; message: AuthMessageKey }>>
>;

const emailField = { field: "email", message: "emailInvalid" } as const;

export const signInFields = {
  email: emailField,
  // Sign-in accepts any length up to the maximum (ADR 0004).
  password: { field: "password", message: "signInPassword" },
} as const satisfies ApiFieldMap<SignInField>;

export const signUpFields = {
  email: emailField,
  password: { field: "password", message: "passwordLength" },
  parental_consent: {
    field: "parentalConsent",
    message: "parentalConsentRequired",
  },
} as const satisfies ApiFieldMap<SignUpField>;

// Deleting the account asks for the password again; the API checks it.
export const deleteAccountFields = {
  password: { field: "password", message: "signInPassword" },
} as const satisfies ApiFieldMap<"password">;

export const passwordResetRequestFields = {
  email: emailField,
} as const satisfies ApiFieldMap<PasswordResetRequestField>;

export const passwordResetConfirmFields = {
  new_password: {
    field: "newPassword",
    message: "passwordLength",
  },
} as const satisfies ApiFieldMap<PasswordResetConfirmField>;

/**
 * Thrown by `signUpAndSignIn()` when the account was created but signing in
 * failed, so the form can send the user to sign in rather than retry sign-up
 * (which would now fail with `email_taken`).
 */
export class SignInAfterSignUpError extends Error {
  constructor(options: { cause: unknown }) {
    super("The account was created, but signing in failed.", options);
    this.name = "SignInAfterSignUpError";
  }
}

// Sign-out's messages, until its screens move to the catalogs (#318's
// follow-up). Every other message is in the catalogs' `auth.messages`.
export const signOutMessages = {
  signOutFailed: "Odjava nije potvrđena. Pokušaj ponovo.",
  /** The site header's, which is still in English (#153 leaves it). */
  signOutFailedEnglish: "We couldn’t confirm you were signed out. Try again.",
};

type ToAuthFormErrorOptions<Field extends string> = {
  /** Turns a message key into text in the interface language. */
  t: AuthTranslate;
  /** The form's fields, such as `signInFields`. Errors for other fields go to `formError`. */
  fields?: ApiFieldMap<Field>;
  /** The current time, for an HTTP-date `Retry-After`. */
  now?: Date;
};

/**
 * Turns an error thrown by an auth call into what the form shows. Components
 * switch on `code`, never on the API's `message`.
 */
export function toAuthFormError<Field extends string = never>(
  error: unknown,
  { t, fields = {}, now = new Date() }: ToAuthFormErrorOptions<Field>,
): AuthFormError<Field> {
  if (error instanceof SignInAfterSignUpError) {
    const cause = toAuthFormError(error.cause, { t, now });
    return {
      ...cause,
      code: "sign_in_after_sign_up_failed",
      formError: t("signInAfterSignUp"),
      fieldErrors: {},
    };
  }
  if (error instanceof ApiNetworkError) {
    return formLevel("network_error", t("unreachable"), null);
  }
  if (!(error instanceof ApiClientError)) {
    return formLevel("unexpected_error", t("generic"), null);
  }

  const { code, request_id: requestId, details } = error.error.error;
  switch (code) {
    case "invalid_credentials":
      return formLevel(code, t("invalidCredentials"), requestId);
    case "invalid_password":
      return onField(
        code,
        fields.password?.field,
        t("invalidPassword"),
        requestId,
      );
    case "email_taken":
      return onField(code, fields.email?.field, t("emailTaken"), requestId);
    case "invalid_reset_token":
      return formLevel(code, t("invalidResetToken"), requestId);
    // The page showed an older policy than the one in force (ADR 0008).
    case "privacy_policy_outdated":
      return formLevel(code, t("privacyPolicyOutdated"), requestId);
    case "rate_limited": {
      const retryAfterSeconds = parseRetryAfter(
        error.headers.get("retry-after"),
        now,
      );
      return {
        ...formLevel(code, rateLimitedMessage(retryAfterSeconds, t), requestId),
        retryAfterSeconds,
      };
    }
    case "validation_error":
      return fromValidationDetails(details ?? [], fields, requestId, t);
    case "service_unavailable":
      return formLevel(code, t("unreachable"), requestId);
    default:
      return formLevel(code, t("generic"), requestId);
  }
}

function formLevel<Field extends string>(
  code: string,
  formError: string | null,
  requestId: string | null,
  fieldErrors: FieldErrors<Field> = {},
): AuthFormError<Field> {
  return {
    code,
    formError,
    fieldErrors,
    retryAfterSeconds: null,
    requestId: requestId || null,
  };
}

// Shows the message on the field when the form has one, otherwise on the form.
function onField<Field extends string>(
  code: string,
  field: Field | undefined,
  message: string,
  requestId: string | null,
): AuthFormError<Field> {
  if (field === undefined) {
    return formLevel(code, message, requestId);
  }
  const fieldErrors: FieldErrors<Field> = {};
  fieldErrors[field] = message;
  return formLevel(code, null, requestId, fieldErrors);
}

function fromValidationDetails<Field extends string>(
  details: readonly { field: string | null }[],
  fields: ApiFieldMap<Field>,
  requestId: string | null,
  t: AuthTranslate,
): AuthFormError<Field> {
  const fieldErrors: FieldErrors<Field> = {};
  let hasFormLevelDetail = false;

  for (const { field: apiField } of details) {
    // A reset token arrives in the link, not in a field the user can fix.
    if (apiField === "token") {
      return formLevel(
        "invalid_reset_token",
        t("invalidResetToken"),
        requestId,
      );
    }
    const mapped = apiField === null ? undefined : fields[apiField];
    if (mapped === undefined) {
      hasFormLevelDetail = true;
    } else {
      fieldErrors[mapped.field] ??= t(mapped.message);
    }
  }

  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  return formLevel(
    "validation_error",
    hasFormLevelDetail || !hasFieldErrors ? t("invalidInput") : null,
    requestId,
    fieldErrors,
  );
}

// "45 sekundi", "2 minuta", "1 sat": rounded up to the largest whole unit.
// The plural forms are the catalog's (ICU), after Montenegrin "za", which
// takes the accusative ("za 1 sekundu", "za 21 sekundu").
function rateLimitedMessage(
  retryAfterSeconds: number | null,
  t: AuthTranslate,
): string {
  if (retryAfterSeconds === null || retryAfterSeconds === 0) {
    return t("rateLimited");
  }
  if (retryAfterSeconds < 60) {
    return t("rateLimitedSeconds", { count: retryAfterSeconds });
  }
  const minutes = Math.ceil(retryAfterSeconds / 60);
  if (minutes < 60) {
    return t("rateLimitedMinutes", { count: minutes });
  }
  return t("rateLimitedHours", { count: Math.ceil(minutes / 60) });
}
