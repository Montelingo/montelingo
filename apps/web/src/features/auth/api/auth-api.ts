import { ApiClientError, unwrap } from "@app/api-client";

import { getBrowserApiClient } from "@/lib/browser-api";

import { SignInAfterSignUpError } from "../errors";
import type { CurrentUser } from "../model/user";
import { toCurrentUser } from "./current-user";

// Every auth mutation runs in the browser, through the same-origin proxy, so the
// API sees the real Origin (CSRF check) and the session cookie reaches the browser.

export type Credentials = {
  email: string;
  password: string;
};

/**
 * What sign-up sends: the credentials, and the version of the privacy policy
 * the page showed. Only call `signUp()` once the grown-up has ticked the
 * consent checkbox: the request always says they did (ADR 0008).
 */
export type SignUpDetails = Credentials & {
  privacyPolicyVersion: string;
};

export type PasswordResetConfirmation = {
  token: string;
  newPassword: string;
};

/**
 * Creates an account with the grown-up's consent. It does not sign the user in
 * (ADR 0004); see signUpAndSignIn(). A version that is no longer current is a
 * `409 privacy_policy_outdated`.
 */
export async function signUp({
  email,
  password,
  privacyPolicyVersion,
}: SignUpDetails): Promise<CurrentUser> {
  const user = await unwrap(
    getBrowserApiClient().POST("/api/v1/auth/sign-up", {
      body: {
        email,
        password,
        parental_consent: true,
        privacy_policy_version: privacyPolicyVersion,
      },
    }),
  );
  return toCurrentUser(user);
}

/** Signs in. The API sets the session cookie on the response. */
export async function signIn({
  email,
  password,
}: Credentials): Promise<CurrentUser> {
  const user = await unwrap(
    getBrowserApiClient().POST("/api/v1/auth/sign-in", {
      body: { email, password },
    }),
  );
  return toCurrentUser(user);
}

/**
 * Creates an account, then signs in with the same credentials. A sign-up error
 * is thrown as is. If the account was created but sign-in fails, the error is a
 * `SignInAfterSignUpError` wrapping the sign-in error, because retrying the
 * whole flow would now fail with `email_taken`.
 */
export async function signUpAndSignIn(
  details: SignUpDetails,
): Promise<CurrentUser> {
  await signUp(details);
  const { email, password } = details;
  try {
    return await signIn({ email, password });
  } catch (error) {
    throw new SignInAfterSignUpError({ cause: error });
  }
}

/**
 * Signs out. The API revokes the session and clears its cookie. A session that
 * has already expired (`401`) counts as signed out.
 */
export async function signOut(): Promise<void> {
  try {
    await unwrap(getBrowserApiClient().POST("/api/v1/auth/sign-out"));
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) {
      return;
    }
    throw error;
  }
}

/**
 * Deletes the account and, by cascade, every player and all progress, at once
 * and for good (ADR 0008). The API clears the session cookie. A wrong password
 * is a `403 invalid_password`; a session that has ended, a `401`.
 */
export async function deleteAccount({
  password,
}: {
  password: string;
}): Promise<void> {
  await unwrap(
    getBrowserApiClient().POST("/api/v1/account/delete", {
      body: { password },
    }),
  );
}

/** Asks for a reset email. The API answers the same whether or not the account exists. */
export async function requestPasswordReset({
  email,
}: {
  email: string;
}): Promise<void> {
  await unwrap(
    getBrowserApiClient().POST("/api/v1/auth/password-reset", {
      body: { email },
    }),
  );
}

/** Sets a new password with a reset-link token. It revokes every session and does not sign in. */
export async function confirmPasswordReset({
  token,
  newPassword,
}: PasswordResetConfirmation): Promise<void> {
  await unwrap(
    getBrowserApiClient().POST("/api/v1/auth/password-reset/confirm", {
      body: { token, new_password: newPassword },
    }),
  );
}
