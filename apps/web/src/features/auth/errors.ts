import { ApiClientError, ApiNetworkError } from "@app/api-client";

import { MONTENEGRIN } from "@/lib/locale";
import { parseRetryAfter } from "@/lib/retry-after";

import { retryIn, validationMessages } from "./model/messages";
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
 * A form's fields, keyed by the API's request field names, with the copy shown
 * when the API rejects that field. The copy is the form's own, never the API's
 * `message`, which comes from the validation library and is not written for users.
 */
export type ApiFieldMap<Field extends string> = Readonly<
  Partial<Record<string, { field: Field; message: string }>>
>;

const emailField = {
  field: "email",
  message: validationMessages.emailInvalid,
} as const;

export const signInFields = {
  email: emailField,
  // Sign-in accepts any length up to the maximum (ADR 0004).
  password: { field: "password", message: validationMessages.signInPassword },
} as const satisfies ApiFieldMap<SignInField>;

export const signUpFields = {
  email: emailField,
  password: { field: "password", message: validationMessages.passwordLength },
  parental_consent: {
    field: "parentalConsent",
    message: validationMessages.parentalConsentRequired,
  },
} as const satisfies ApiFieldMap<SignUpField>;

// Deleting the account asks for the password again; the API checks it.
export const deleteAccountFields = {
  password: { field: "password", message: validationMessages.signInPassword },
} as const satisfies ApiFieldMap<"password">;

export const passwordResetRequestFields = {
  email: emailField,
} as const satisfies ApiFieldMap<PasswordResetRequestField>;

export const passwordResetConfirmFields = {
  new_password: {
    field: "newPassword",
    message: validationMessages.passwordLength,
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

export const authErrorMessages = {
  invalidCredentials: "Pogrešna e-pošta ili lozinka.",
  /** A signed-in grown-up's password, typed again to delete the account. */
  invalidPassword: "Lozinka nije tačna.",
  emailTaken: "Nalog s ovom e-poštom već postoji.",
  invalidResetToken:
    "Ovaj link za novu lozinku nije ispravan ili je istekao. Zatraži novi.",
  privacyPolicyOutdated:
    "Politika privatnosti je promijenjena. Osvježi stranicu i pokušaj ponovo.",
  rateLimited: "Previše pokušaja. Sačekaj malo pa pokušaj ponovo.",
  invalidInput: "Provjeri unesene podatke i pokušaj ponovo.",
  unreachable:
    "Montelingo trenutno nije dostupan. Provjeri internet vezu i pokušaj ponovo.",
  signInAfterSignUp:
    "Nalog je napravljen, ali prijava nije uspjela. Prijavi se da nastaviš.",
  generic: "Nešto nije u redu. Pokušaj ponovo.",
  signOutFailed: "Odjava nije potvrđena. Pokušaj ponovo.",
  /** The site header's, which is still in English (#153 leaves it). */
  signOutFailedEnglish: "We couldn’t confirm you were signed out. Try again.",
};

type ToAuthFormErrorOptions<Field extends string> = {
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
  { fields = {}, now = new Date() }: ToAuthFormErrorOptions<Field> = {},
): AuthFormError<Field> {
  if (error instanceof SignInAfterSignUpError) {
    const cause = toAuthFormError(error.cause, { now });
    return {
      ...cause,
      code: "sign_in_after_sign_up_failed",
      formError: authErrorMessages.signInAfterSignUp,
      fieldErrors: {},
    };
  }
  if (error instanceof ApiNetworkError) {
    return formLevel("network_error", authErrorMessages.unreachable, null);
  }
  if (!(error instanceof ApiClientError)) {
    return formLevel("unexpected_error", authErrorMessages.generic, null);
  }

  const { code, request_id: requestId, details } = error.error.error;
  switch (code) {
    case "invalid_credentials":
      return formLevel(code, authErrorMessages.invalidCredentials, requestId);
    case "invalid_password":
      return onField(
        code,
        fields.password?.field,
        authErrorMessages.invalidPassword,
        requestId,
      );
    case "email_taken":
      return onField(
        code,
        fields.email?.field,
        authErrorMessages.emailTaken,
        requestId,
      );
    case "invalid_reset_token":
      return formLevel(code, authErrorMessages.invalidResetToken, requestId);
    // The page showed an older policy than the one in force (ADR 0008).
    case "privacy_policy_outdated":
      return formLevel(
        code,
        authErrorMessages.privacyPolicyOutdated,
        requestId,
      );
    case "rate_limited": {
      const retryAfterSeconds = parseRetryAfter(
        error.headers.get("retry-after"),
        now,
      );
      return {
        ...formLevel(code, rateLimitedMessage(retryAfterSeconds), requestId),
        retryAfterSeconds,
      };
    }
    case "validation_error":
      return fromValidationDetails(details ?? [], fields, requestId);
    case "service_unavailable":
      return formLevel(code, authErrorMessages.unreachable, requestId);
    default:
      return formLevel(code, authErrorMessages.generic, requestId);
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
): AuthFormError<Field> {
  const fieldErrors: FieldErrors<Field> = {};
  let hasFormLevelDetail = false;

  for (const { field: apiField } of details) {
    // A reset token arrives in the link, not in a field the user can fix.
    if (apiField === "token") {
      return formLevel(
        "invalid_reset_token",
        authErrorMessages.invalidResetToken,
        requestId,
      );
    }
    const mapped = apiField === null ? undefined : fields[apiField];
    if (mapped === undefined) {
      hasFormLevelDetail = true;
    } else {
      fieldErrors[mapped.field] ??= mapped.message;
    }
  }

  const hasFieldErrors = Object.keys(fieldErrors).length > 0;
  return formLevel(
    "validation_error",
    hasFormLevelDetail || !hasFieldErrors
      ? authErrorMessages.invalidInput
      : null,
    requestId,
    fieldErrors,
  );
}

function rateLimitedMessage(retryAfterSeconds: number | null): string {
  if (retryAfterSeconds === null || retryAfterSeconds === 0) {
    return authErrorMessages.rateLimited;
  }
  return `Previše pokušaja. ${retryIn(formatWait(retryAfterSeconds))}.`;
}

// "45 sekundi", "2 minuta", "1 sat": rounded up to the largest whole unit.
function formatWait(seconds: number): string {
  if (seconds < 60) {
    return formatUnit(seconds, "second");
  }
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) {
    return formatUnit(minutes, "minute");
  }
  return formatUnit(Math.ceil(minutes / 60), "hour");
}

// The wait follows "za", which takes the accusative ("za 1 sekundu", "za 21
// sekundu"), a form Intl's unit names do not have, so the words are ours and
// only the plural category comes from Intl.
const UNIT_WORDS: Record<
  "second" | "minute" | "hour",
  Record<"one" | "few" | "other", string>
> = {
  second: { one: "sekundu", few: "sekunde", other: "sekundi" },
  minute: { one: "minut", few: "minuta", other: "minuta" },
  hour: { one: "sat", few: "sata", other: "sati" },
};

const pluralRules = new Intl.PluralRules(MONTENEGRIN);

function formatUnit(value: number, unit: "second" | "minute" | "hour") {
  const category = pluralRules.select(value);
  const words = UNIT_WORDS[unit];
  const word =
    category === "one" || category === "few" ? words[category] : words.other;
  return `${value} ${word}`;
}
