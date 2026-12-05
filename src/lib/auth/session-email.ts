"use client";

import { useSyncExternalStore } from "react";

const storageKey = "takshasila-auth-email";
const updateEvent = "takshasila-auth-email-updated";

function getSnapshot(): string {
  return window.sessionStorage.getItem(storageKey) ?? "";
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(updateEvent, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(updateEvent, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function useStoredAuthEmail(): string {
  return useSyncExternalStore(subscribe, getSnapshot, () => "");
}

export function setStoredAuthEmail(email: string): void {
  window.sessionStorage.setItem(storageKey, email);
  window.dispatchEvent(new Event(updateEvent));
}

export function clearStoredAuthEmail(): void {
  window.sessionStorage.removeItem(storageKey);
  window.dispatchEvent(new Event(updateEvent));
}
