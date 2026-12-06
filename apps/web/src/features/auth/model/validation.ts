import type { z } from "zod";

import {
  passwordResetConfirmSchema,
  passwordResetRequestSchema,
  signInSchema,
  signUpSchema,
} from "../schemas";
import type { AuthMessageKey, AuthTranslate } from "./messages";

export type FieldErrors<Field extends string> = Partial<Record<Field, string>>;

export type ValidationResult<Data, Field extends string> =
  | { ok: true; data: Data }
  | { ok: false; fieldErrors: FieldErrors<Field> };

export type SignInValues = z.input<typeof signInSchema>;
export type SignUpValues = z.input<typeof signUpSchema>;
export type PasswordResetRequestValues = z.input<
  typeof passwordResetRequestSchema
>;
export type PasswordResetConfirmValues = z.input<
  typeof passwordResetConfirmSchema
>;

export type SignInField = keyof SignInValues;
export type SignUpField = keyof SignUpValues;
export type PasswordResetRequestField = keyof PasswordResetRequestValues;
export type PasswordResetConfirmField = keyof PasswordResetConfirmValues;

// Returns the parsed form, or the first message for each invalid field, in
// the interface language. Each rule's message is a catalog key (schemas.ts).
function validate<Form extends Record<string, string | boolean>>(
  schema: z.ZodType<Form, Form>,
  form: Form,
  t: AuthTranslate,
): ValidationResult<Form, Extract<keyof Form, string>> {
  const result = schema.safeParse(form);
  if (result.success) {
    return { ok: true, data: result.data };
  }
  const fieldErrors: FieldErrors<string> = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (typeof field === "string" && fieldErrors[field] === undefined) {
      fieldErrors[field] = t(issue.message as AuthMessageKey);
    }
  }
  return { ok: false, fieldErrors };
}

/** Validates the sign-in form. On success the email is trimmed. */
export function validateSignIn(
  form: SignInValues,
  t: AuthTranslate,
): ValidationResult<SignInValues, SignInField> {
  return validate(signInSchema, form, t);
}

/** Validates the sign-up form, consent included. On success the email is trimmed. */
export function validateSignUp(
  form: SignUpValues,
  t: AuthTranslate,
): ValidationResult<SignUpValues, SignUpField> {
  return validate(signUpSchema, form, t);
}

/** Validates the "forgot password" form. On success the email is trimmed. */
export function validatePasswordResetRequest(
  form: PasswordResetRequestValues,
  t: AuthTranslate,
): ValidationResult<PasswordResetRequestValues, PasswordResetRequestField> {
  return validate(passwordResetRequestSchema, form, t);
}

/** Validates the "choose a new password" form. */
export function validatePasswordResetConfirm(
  form: PasswordResetConfirmValues,
  t: AuthTranslate,
): ValidationResult<PasswordResetConfirmValues, PasswordResetConfirmField> {
  return validate(passwordResetConfirmSchema, form, t);
}
