"use client";

import { ApiClientError } from "@app/api-client";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { clearDeviceData } from "@/features/offline";

import { deleteAccount } from "../api/auth-api";
import { authTranslate } from "../model/messages";
import {
  type AuthFormError,
  deleteAccountFields,
  toAuthFormError,
} from "../errors";

type DeleteAccountState =
  | { status: "idle" }
  | { status: "pending" }
  | { status: "error"; failure: AuthFormError<"password"> };

type UseDeleteAccountOptions = {
  /** Runs once the API has deleted the account (`204`). */
  onDeleted: () => void;
  /** Runs when the session had already ended (`401`): nothing was deleted. */
  onSignedOut: () => void;
};

/**
 * Deletes the account with the password typed again. A failure is reported
 * for the dialog to show (a wrong password on the field, the rest above it),
 * and the grown-up can try again.
 *
 * Stays pending after success: the caller loads another page, so the dialog
 * must not be usable again in the meantime.
 */
export function useDeleteAccount({
  onDeleted,
  onSignedOut,
}: UseDeleteAccountOptions) {
  const t = authTranslate(useTranslations("auth.messages"));
  const [state, setState] = useState<DeleteAccountState>({ status: "idle" });
  // State updates land on the next render, so a quick second submit could
  // still see "idle". The ref blocks it at once.
  const isInFlightRef = useRef(false);
  const [attempt, setAttempt] = useState(0);

  function submit(password: string) {
    if (isInFlightRef.current || password === "") {
      return;
    }
    isInFlightRef.current = true;
    setAttempt((count) => count + 1);
    setState({ status: "pending" });
    void run(password);
  }

  async function run(password: string) {
    try {
      await deleteAccount({ password });
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        onSignedOut();
        return;
      }
      isInFlightRef.current = false;
      setState({
        status: "error",
        failure: toAuthFormError(error, { t, fields: deleteAccountFields }),
      });
      return;
    }
    // Nothing of a deleted account stays on the device, and its queue is
    // not sent (ADR 0010).
    await clearDeviceData();
    onDeleted();
  }

  /** Drops the last failure, once the grown-up changes the password. */
  function clearError() {
    if (state.status === "error") {
      setState({ status: "idle" });
    }
  }

  const failure = state.status === "error" ? state.failure : null;
  return {
    /** True while the API call is in flight, and after it succeeds. */
    isPending: state.status === "pending",
    /** The message for the whole dialog, or `null`. */
    formError: failure?.formError ?? null,
    /** The message on the password field, such as a wrong password, or `null`. */
    passwordError: failure?.fieldErrors.password ?? null,
    /** Counts submits, so an alert keyed on it is announced again. */
    attempt,
    submit,
    clearError,
  };
}
