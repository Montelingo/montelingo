"use client";

import { LockClosedIcon, TrashIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useId, useRef, useState } from "react";

import { FormAlert } from "@/components/ui/FormAlert";
import { BIG_BUTTON, FOCUS_RING } from "@/components/ui/kid-styles";
import { PasswordField } from "@/components/ui/PasswordField";
import { cn } from "@/lib/cn";
import { fredoka } from "@/lib/fonts";
import { replaceDocument } from "@/lib/navigation";

import { useDeleteAccount } from "../hooks/use-delete-account";
import { PASSWORD_MAX_LENGTH } from "../model/messages";
import { homeNoticeHref, SIGN_IN_PATH } from "../model/routes";
import { PendingLabel } from "./PendingLabel";

// The grown-ups area's red "Obriši nalog" row (#257), under "Odjavi se": a
// modal that asks for the password again, then deletes the account and every
// player's progress for good (ADR 0008). Focus starts in the password field;
// Escape, a tap on the backdrop or "Otkaži" closes it and puts the focus back
// on the row, except while the request runs. Once deleted, the welcome screen
// loads afresh and says so.
export function DeleteAccountConfirm() {
  const t = useTranslations("auth.deleteAccount");
  const [isOpen, setIsOpen] = useState(false);
  const rowRef = useRef<HTMLButtonElement>(null);

  return (
    <>
      <button
        ref={rowRef}
        type="button"
        aria-haspopup="dialog"
        onClick={() => setIsOpen(true)}
        className={`inline-flex min-h-touch items-center gap-2.5 self-start rounded-kid text-2xl font-semibold leading-tight text-kid-red ${FOCUS_RING}`}
      >
        <TrashIcon aria-hidden="true" className="size-[22px] shrink-0" />
        {t("label")}
      </button>
      {isOpen ? (
        <DeleteAccountDialog
          onClose={() => {
            setIsOpen(false);
            rowRef.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}

type DeleteAccountDialogProps = {
  /** Called once the dialog has closed without deleting the account. */
  onClose: () => void;
};

function DeleteAccountDialog({ onClose }: DeleteAccountDialogProps) {
  const t = useTranslations("auth");
  const dialogRef = useRef<HTMLDialogElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const textId = useId();
  const [password, setPassword] = useState("");
  const { isPending, formError, passwordError, attempt, submit, clearError } =
    useDeleteAccount({
      // Full loads, not router navigations: no signed-in client state survives
      // (see SignOutButton). The session is gone either way.
      onDeleted: () => replaceDocument(homeNoticeHref("account-deleted")),
      onSignedOut: () => replaceDocument(SIGN_IN_PATH),
    });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog !== null && !dialog.open) {
      dialog.showModal();
    }
    passwordRef.current?.focus();
  }, []);

  // A wrong password puts the focus back on the field, to type it again.
  useEffect(() => {
    if (passwordError !== null) {
      passwordRef.current?.focus();
    }
  }, [passwordError, attempt]);

  function handleClose() {
    if (!isPending) {
      dialogRef.current?.close();
    }
  }

  // As in SignOutConfirm: Chrome closes a modal on a second Escape whatever
  // `cancel` does, so a close while pending opens it again.
  function handleClosed() {
    const dialog = dialogRef.current;
    if (isPending && dialog !== null) {
      dialog.showModal();
      return;
    }
    onClose();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit(password);
  }

  return (
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- the backdrop tap is a pointer-only extra; the keyboard closes the dialog with Escape (native to a modal <dialog>) or "Otkaži"
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={textId}
      onClose={handleClosed}
      onCancel={(event) => {
        if (isPending) {
          event.preventDefault();
        }
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
      className={cn(
        fredoka.className,
        "m-auto w-full max-w-md bg-transparent p-4 backdrop:bg-kid-ink/40",
      )}
    >
      <form
        method="post"
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-col items-center gap-4 rounded-kid-xl border-3 border-kid-ink bg-kid-cream px-6 pb-6 pt-6 text-center shadow-raised-6"
      >
        <span className="flex size-16 items-center justify-center rounded-full border-3 border-kid-ink bg-kid-pink-soft text-kid-red">
          <TrashIcon aria-hidden="true" className="size-8" />
        </span>
        <h2
          id={titleId}
          className="text-3xl font-semibold leading-tight text-kid-ink"
        >
          {t("deleteAccount.confirmTitle")}
        </h2>
        <p id={textId} className="text-lg font-medium text-kid-muted">
          {t("deleteAccount.confirmBody")}
        </p>
        <FormAlert
          key={attempt}
          message={formError}
          className="w-full text-left"
        />
        <PasswordField
          ref={passwordRef}
          appearance="kid"
          icon={LockClosedIcon}
          label={t("deleteAccount.password")}
          toggleLabel={t("form.showPassword")}
          autoComplete="current-password"
          maxLength={PASSWORD_MAX_LENGTH}
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            clearError();
          }}
          readOnly={isPending}
          error={passwordError ?? undefined}
          className="w-full text-left"
        />
        <div className="flex w-full flex-col gap-3 pt-1">
          {/* Disabled until there is a password. While pending, aria-disabled
              keeps the buttons focusable, so focus is not lost; the hook
              ignores submits until it is done. */}
          <button
            type="submit"
            disabled={password === ""}
            aria-disabled={isPending || undefined}
            className={cn(
              BIG_BUTTON,
              "bg-kid-red disabled:cursor-not-allowed disabled:opacity-60",
              isPending ? "cursor-wait" : undefined,
            )}
          >
            <PendingLabel
              label={t("deleteAccount.confirm")}
              pendingLabel={t("deleteAccount.pending")}
              isPending={isPending}
            />
          </button>
          <button
            type="button"
            aria-disabled={isPending || undefined}
            onClick={handleClose}
            className={cn(
              BIG_BUTTON,
              "bg-white",
              isPending ? "cursor-wait opacity-60" : undefined,
            )}
          >
            {t("deleteAccount.cancel")}
          </button>
        </div>
      </form>
    </dialog>
  );
}
