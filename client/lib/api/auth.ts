import { googleLogout } from "@react-oauth/google";
import { apiFetch, ApiError } from "./client";
import { invalidateCommandCenterCache } from "./command-center-cache";

export interface AuthUser {
  id: string;
  fullName: string;
  email: string;
  profileImageUrl: string | null;
  emailVerified: boolean;
}

export async function loginWithGoogle(idToken: string) {
  invalidateCommandCenterCache();
  return apiFetch<{ user: AuthUser }>(
    "/auth/google",
    {
      method: "POST",
      body: JSON.stringify({ idToken }),
    }
  );
}

export async function loginWithEmailPassword(credentials: {
  email: string;
  password: string;
}) {
  invalidateCommandCenterCache();
  return apiFetch<{ user: AuthUser }>(
    "/auth/login",
    {
      method: "POST",
      body: JSON.stringify(credentials),
    }
  );
}

export async function registerWithEmailPassword(data: {
  fullName: string;
  email: string;
  password: string;
}) {
  invalidateCommandCenterCache();
  return apiFetch<{ user: AuthUser }>(
    "/auth/register",
    {
      method: "POST",
      body: JSON.stringify(data),
    }
  );
}

export async function forgotPassword(email: string) {
  return apiFetch<{ success: boolean; message?: string }>(
    "/auth/forgot-password",
    {
      method: "POST",
      body: JSON.stringify({ email }),
    }
  );
}

export async function resetPassword(data: {
  token: string;
  newPassword: string;
}) {
  return apiFetch<{ success: boolean; message?: string }>(
    "/auth/reset-password",
    {
      method: "POST",
      body: JSON.stringify(data),
      skipAuthRedirect: true,
    }
  );
}

export async function verifyEmail(token: string) {
  return apiFetch<{ message: string }>(
    `/auth/verify-email?token=${encodeURIComponent(token)}`,
    {
      method: "GET",
      skipAuthRedirect: true,
    }
  );
}

export async function getCurrentUser() {
  return apiFetch<{
    user: {
      id: string;
      full_name: string;
      email: string;
      created_at: string;
    };
  }>("/auth/me");
}

export async function logout() {
  invalidateCommandCenterCache();
  if (typeof window !== "undefined") {
    try {
      googleLogout();
    } catch {
      // Ignore if Google Identity Services script is not loaded
    }
  }
  return apiFetch<{ message: string }>("/auth/logout", {
    method: "POST",
  });
}

export { ApiError };
