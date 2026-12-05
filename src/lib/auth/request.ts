"use client";

import type { AuthRequest } from "@/lib/schemas/auth";

export type AuthApiResponse = {
  code?: string;
  error?: string;
  message?: string;
  redirectTo?: string;
  status?: string;
};

export class AuthRequestError extends Error {
  code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "AuthRequestError";
    this.code = code;
  }
}

export async function postAuthRequest(input: AuthRequest): Promise<AuthApiResponse> {
  const response = await fetch("/api/auth", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  const result: AuthApiResponse | null = await response.json().catch(() => null);
  if (!result) {
    throw new AuthRequestError("The authentication service returned an unreadable response.");
  }
  if (!response.ok) {
    throw new AuthRequestError(result.error ?? "The authentication request was rejected.", result.code);
  }
  return result;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    if (error instanceof TypeError) {
      return "Could not reach the authentication service. Check your connection and try again.";
    }
    return error.message;
  }
  return "The authentication request failed. Please try again.";
}
