import { z } from "zod";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
const otpSchema = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code.");
const passwordSchema = z.string().min(12, "Use at least 12 characters.").max(128);
const fullNameSchema = z.string().trim().min(2).max(120);
const phoneSchema = z
  .string()
  .trim()
  .max(32)
  .regex(/^[+0-9().\-\s]*$/, "Enter a valid phone number.")
  .optional();

export const signupSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  fullName: fullNameSchema,
  phone: phoneSchema,
});

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
});

export const emailActionSchema = z.object({
  email: emailSchema,
});

export const otpActionSchema = z.object({
  email: emailSchema,
  token: otpSchema,
});

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((value) => value.password === value.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  });

export const authRequestSchema = z.discriminatedUnion("action", [
  signupSchema.extend({ action: z.literal("signup") }),
  loginSchema.extend({ action: z.literal("login") }),
  emailActionSchema.extend({ action: z.literal("resend-verification") }),
  emailActionSchema.extend({ action: z.literal("forgot-password") }),
  emailActionSchema.extend({ action: z.literal("login-otp") }),
  otpActionSchema.extend({ action: z.literal("verify-signup") }),
  otpActionSchema.extend({ action: z.literal("verify-login-otp") }),
  otpActionSchema.extend({ action: z.literal("verify-recovery-otp") }),
  resetPasswordSchema.extend({ action: z.literal("reset-password") }),
]);

export type AuthRequest = z.infer<typeof authRequestSchema>;
