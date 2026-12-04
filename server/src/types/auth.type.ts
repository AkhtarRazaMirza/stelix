import { z } from "zod";

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters long")
  .max(128, "Password must not exceed 128 characters")
  .regex(/[a-zA-Z]/, "Password must contain at least one letter")
  .regex(/[0-9]/, "Password must contain at least one number");

export const createUserWithEmailPasswordInput = z.object({
  fullName: z.string().trim().min(1, "Full name is required").max(80, "Full name cannot exceed 80 characters"),
  email: z.string().trim().email("Invalid email address").max(255),
  password: passwordSchema,
  profileImage: z.string().optional(),
});

export type CreateUserWithEmailPasswordInput = z.infer<typeof createUserWithEmailPasswordInput>;

export const loginUserWithEmailPasswordInput = z.object({
  email: z.string().trim().email("Invalid email address"),
  password: z.string().min(1, "Password is required"),
});

export type LoginUserWithEmailPasswordInput = z.infer<typeof loginUserWithEmailPasswordInput>;

export const resetPasswordInput = z.object({
  token: z.string().min(1, "Reset token is required"),
  newPassword: passwordSchema,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordInput>;

export const forgotPasswordInput = z.object({
  email: z.string().trim().email("Invalid email address"),
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordInput>;

export const loginUserWithGoogleInput = z.object({
  idToken: z.string().min(1, "Google ID token is required"),
});

export type LoginUserWithGoogleInput = z.infer<typeof loginUserWithGoogleInput>;

export const verifyEmailInput = z.object({
  token: z.string().min(1, "Verification token is required"),
});

export type VerifyEmailInput = z.infer<typeof verifyEmailInput>;

export const updateUserProfileInput = z.object({
  fullName: z.string().trim().min(1).max(80).optional(),
  profileImage: z.string().optional(),
});

export type UpdateUserProfileInput = z.infer<typeof updateUserProfileInput>;
