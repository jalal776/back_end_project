"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { PublicUser } from "@/application/auth/public-user";
import { ApiError, apiFetch } from "@/lib/client/api";
import { faMessage } from "@/lib/client/messages";

// why: navigation stays available even when the optional password prompt was dismissed.
export function Shell({ user, children }: { user: PublicUser; children: React.ReactNode }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  async function logout() {
    try {
      await apiFetch("/api/auth/logout", { method: "POST", body: {} });
      router.push("/login");
      router.refresh();
    } catch (caught) {
      setError(faMessage(caught instanceof ApiError ? caught.code : "INTERNAL"));
    }
  }

  return (
    <div className="mx-auto min-h-screen max-w-3xl px-4 py-6">
      <header className="mb-6 flex flex-wrap items-center gap-3 text-start">
        <strong className="me-auto">{user.fullName || user.phone}</strong>
        <a href="/dashboard">داشبورد</a>
        <a href="/account">حساب</a>
        <a href="/account/sessions">نشست‌ها</a>
        <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-2" onClick={logout}>خروج</button>
      </header>
      {error ? <p role="alert" className="mb-4 text-[var(--danger)]">{error}</p> : null}
      {children}
    </div>
  );
}
