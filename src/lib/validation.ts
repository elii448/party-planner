import { z } from "zod";

const username = z
  .string()
  .trim()
  .min(3, "Use at least 3 characters.")
  .max(30, "Use at most 30 characters.")
  .regex(/^[A-Za-z0-9_]+$/, "Use letters, numbers, and underscores only.")
  .transform((value) => value.toLowerCase());

/** The single place an address is normalised; the schema and the service share it. */
export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

/** Hoisted so sign-up and account settings accept exactly the same addresses. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Control, zero-width, bidi-override, and BOM code points. A display name made
 * only of these looks blank, and an embedded RTL override reorders the name
 * wherever it is rendered, so both are refused rather than stored.
 */
const INVISIBLE_CHARACTERS =
  /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/;

const email = z
  .string()
  .trim()
  .min(1, "Enter your email address.")
  .max(160, "Use at most 160 characters.")
  .refine((value) => EMAIL_PATTERN.test(value), {
    message: "Enter a valid email address.",
  })
  .transform(normalizeEmail);

// bcrypt only reads the first 72 bytes of a password.
const password = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(72, "Use at most 72 characters.");

const fullName = z
  .string()
  .trim()
  .min(1, "Tell us your name.")
  .max(80, "Use at most 80 characters.")
  .refine((value) => !INVISIBLE_CHARACTERS.test(value), {
    message: "Use plain text only.",
  });

export const signUpSchema = z
  .object({
    fullName,
    username,
    email,
    password,
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const signInSchema = z.object({
  username,
  password: z.string().min(1, "Enter your password."),
  next: z.string().optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password."),
    newPassword: password,
    confirmNewPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ["confirmNewPassword"],
    message: "Passwords do not match.",
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ["newPassword"],
    message: "Choose a different password.",
  });

/** Account settings: the display name on its own, no password needed. */
export const changeNameSchema = z.object({ fullName });

/**
 * Account settings: the sign-in identifier and the recovery address. A blank
 * address is allowed and means `null` — the column is nullable for accounts
 * that predate the email field.
 */
export const changeIdentitySchema = z.object({
  username,
  email: z
    .string()
    .trim()
    .max(160, "Use at most 160 characters.")
    .refine((value) => value === "" || EMAIL_PATTERN.test(value), {
      message: "Enter a valid email address.",
    })
    .transform((value) => (value === "" ? null : normalizeEmail(value))),
});

export const forgotPasswordSchema = z.object({ email });

export const resetPasswordSchema = z
  .object({
    token: z.string().trim().min(1, "Open the link from your email.").max(128),
    newPassword: password,
    confirmNewPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmNewPassword, {
    path: ["confirmNewPassword"],
    message: "Passwords do not match.",
  });

export type SignUpInput = z.infer<typeof signUpSchema>;
export type SignInInput = z.infer<typeof signInSchema>;
export type ChangeNameInput = z.infer<typeof changeNameSchema>;
export type ChangeIdentityInput = z.infer<typeof changeIdentitySchema>;
