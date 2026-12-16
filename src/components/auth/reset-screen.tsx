"use client";

import { useState } from "react";
import { ApiError, apiFetch, ensureCsrf } from "@/lib/client/api";
import { faMessage } from "@/lib/client/messages";

const fieldClass = "w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2";

// why: reset ends every session and sends the person back to login instead of signing them in.
export function ResetScreen() {
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function requestCode(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    await ensureCsrf();
    try {
      await apiFetch("/api/auth/password/forgot", { method: "POST", body: { phone } });
      setMessage("اگر شماره معتبر باشد، کد ارسال می‌شود.");
    } catch (caught) {
      setError(faMessage(caught instanceof ApiError ? caught.code : "INTERNAL"));
    }
  }

  async function verify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const result = await apiFetch<{ resetToken: string }>("/api/auth/password/reset", {
        method: "POST",
        body: { step: "verify", phone, code },
      });
      setResetToken(result.resetToken);
    } catch (caught) {
      setError(faMessage(caught instanceof ApiError ? caught.code : "INTERNAL"));
    }
  }

  async function confirm(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await apiFetch("/api/auth/password/reset", {
        method: "POST",
        body: { step: "confirm", resetToken, newPassword: password },
      });
      setMessage("رمز عوض شد. دوباره وارد شوید.");
      setResetToken(null);
    } catch (caught) {
      setError(faMessage(caught instanceof ApiError ? caught.code : "INTERNAL"));
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-4">
      <section className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 text-start">
        <h1 className="text-2xl font-semibold">بازیابی رمز</h1>
        <form className="mt-4 grid gap-3" onSubmit={requestCode}>
          <label className="grid gap-1" htmlFor="reset-phone">شماره موبایل
            <input id="reset-phone" dir="ltr" inputMode="tel" autoComplete="tel" className={fieldClass} value={phone} onChange={(event) => setPhone(event.target.value)} />
          </label>
          <button type="submit" className="justify-self-start rounded-lg border border-[var(--line)] px-3 py-2">درخواست کد</button>
        </form>
        <form className="mt-4 grid gap-3" onSubmit={verify}>
          <label className="grid gap-1" htmlFor="reset-code">کد
            <input id="reset-code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" className={fieldClass} value={code} onChange={(event) => setCode(event.target.value)} />
          </label>
          <button type="submit" className="justify-self-start rounded-lg border border-[var(--line)] px-3 py-2">تأیید کد</button>
        </form>
        {resetToken ? (
          <form className="mt-4 grid gap-3" onSubmit={confirm}>
            <label className="grid gap-1" htmlFor="reset-password">رمز جدید
              <input id="reset-password" type="password" autoComplete="new-password" className={fieldClass} value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <button type="submit" className="justify-self-start rounded-lg bg-[var(--accent)] px-4 py-2 text-[var(--accent-ink)]">ذخیره رمز</button>
          </form>
        ) : null}
        {message ? <p role="status" className="mt-4">{message}</p> : null}
        {error ? <p role="alert" className="mt-4 text-[var(--danger)]">{error}</p> : null}
        <a className="mt-4 inline-block" href="/login">بازگشت به ورود</a>
      </section>
    </main>
  );
}
