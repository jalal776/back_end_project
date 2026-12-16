"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ApiError, apiFetch } from "@/lib/client/api";
import { faMessage } from "@/lib/client/messages";

type PasswordPromptProps = {
  onClose: () => void;
};

// why: the prompt is optional and every choice still leaves a path to the dashboard.
export function PasswordPrompt({ onClose }: PasswordPromptProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function maybeLater() {
    setPending(true);
    setError(null);
    try {
      await apiFetch("/api/auth/password/prompt-dismiss", { method: "POST", body: {} });
      router.push("/dashboard");
    } catch (caught) {
      setError(faMessage(caught instanceof ApiError ? caught.code : "INTERNAL"));
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-black/30 p-4 sm:items-center" role="presentation">
      <section role="dialog" aria-modal="true" aria-labelledby="password-prompt-title" className="w-full max-w-md rounded-2xl bg-[var(--card)] p-6 text-start">
        <h2 id="password-prompt-title" className="text-lg font-semibold">تعیین رمز عبور</h2>
        <p className="mt-2 text-[var(--muted)]">می‌توانید برای ورود بعدی یک رمز بگذارید. این کار اختیاری است و مانع ورود به داشبورد نمی‌شود.</p>
        {error ? <p role="alert" className="mt-3 text-[var(--danger)]">{error}</p> : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <button type="button" className="rounded-lg bg-[var(--accent)] px-4 py-2 text-[var(--accent-ink)]" onClick={() => router.push("/account#password")}>
            تعیین رمز
          </button>
          <button type="button" className="rounded-lg border border-[var(--line)] px-4 py-2" onClick={maybeLater} disabled={pending}>
            بعداً
          </button>
          <button type="button" className="rounded-lg px-4 py-2 text-[var(--muted)]" onClick={onClose}>
            بستن
          </button>
        </div>
        <a className="mt-4 inline-block" href="/dashboard">ادامه به داشبورد</a>
      </section>
    </div>
  );
}
