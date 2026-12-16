"use client";

import { useState } from "react";
import { ApiError, apiFetch } from "@/lib/client/api";
import { faMessage } from "@/lib/client/messages";

type StepUpDialogProps = {
  hasPassword: boolean;
  onClose: () => void;
  onSuccess: () => void;
};

// why: accounts without a password can refresh verification only with OTP.
export function StepUpDialog({ hasPassword, onClose, onSuccess }: StepUpDialogProps) {
  const [method, setMethod] = useState<"otp" | "password">(hasPassword ? "password" : "otp");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function sendCode() {
    setPending(true);
    setError(null);
    try {
      await apiFetch("/api/auth/step-up/otp/send", { method: "POST", body: {} });
      setInfo("اگر ارسال ممکن باشد، کد به شماره شما می‌رود.");
    } catch (caught) {
      setError(faMessage(caught instanceof ApiError ? caught.code : "INTERNAL"));
    } finally {
      setPending(false);
    }
  }

  async function verify() {
    setPending(true);
    setError(null);
    try {
      const body = method === "otp" ? { method: "otp", code } : { method: "password", password };
      await apiFetch("/api/auth/step-up/verify", { method: "POST", body });
      onSuccess();
    } catch (caught) {
      setError(faMessage(caught instanceof ApiError ? caught.code : "INTERNAL"));
      setPending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/30 p-4 sm:items-center">
      <section role="dialog" aria-modal="true" aria-labelledby="step-up-title" className="w-full max-w-md rounded-2xl bg-[var(--card)] p-6 text-start">
        <h2 id="step-up-title" className="text-lg font-semibold">تأیید دوباره</h2>
        <p className="mt-2 text-[var(--muted)]">برای این کار باید هویت شما تازه تأیید شده باشد.</p>
        {hasPassword ? (
          <div className="mt-4 flex gap-2">
            <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-2" onClick={() => setMethod("password")}>رمز عبور</button>
            <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-2" onClick={() => setMethod("otp")}>کد یکبارمصرف</button>
          </div>
        ) : null}
        {method === "otp" ? (
          <div className="mt-4 grid gap-3">
            <button type="button" className="justify-self-start rounded-lg border border-[var(--line)] px-3 py-2" onClick={sendCode} disabled={pending}>دریافت کد</button>
            <label className="grid gap-1" htmlFor="step-up-code">
              کد
              <input id="step-up-code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" className="rounded-lg border border-[var(--line)] px-3 py-2" value={code} onChange={(event) => setCode(event.target.value)} />
            </label>
          </div>
        ) : (
          <label className="mt-4 grid gap-1" htmlFor="step-up-password">
            رمز عبور
            <input id="step-up-password" type="password" autoComplete="current-password" className="rounded-lg border border-[var(--line)] px-3 py-2" value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
        )}
        {info ? <p className="mt-3 text-[var(--muted)]">{info}</p> : null}
        {error ? <p role="alert" className="mt-3 text-[var(--danger)]">{error}</p> : null}
        <div className="mt-5 flex gap-2">
          <button type="button" className="rounded-lg bg-[var(--accent)] px-4 py-2 text-[var(--accent-ink)]" onClick={verify} disabled={pending}>تأیید</button>
          <button type="button" className="rounded-lg px-4 py-2" onClick={onClose}>انصراف</button>
        </div>
      </section>
    </div>
  );
}
