"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { PasswordPrompt } from "@/components/auth/password-prompt";
import { ApiError, apiFetch, ensureCsrf } from "@/lib/client/api";
import { faMessage } from "@/lib/client/messages";

type Mode = "password" | "otp";
type OtpState = "phone" | "sending" | "code" | "verifying" | "expired" | "verified";

const fieldClass = "w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2 outline-none";

// why: password and OTP login are two ways into the same account, shown in one place.
export function LoginScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("password");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [otpState, setOtpState] = useState<OtpState>("phone");
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    void ensureCsrf().catch(() => setError(faMessage("SERVICE_UNAVAILABLE")));
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) return;
    const timer = window.setTimeout(() => setSecondsLeft((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft]);

  async function submitPassword(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      await apiFetch("/api/auth/login/password", { method: "POST", body: { phone, password } });
      router.push("/dashboard");
    } catch (caught) {
      setError(faMessage(caught instanceof ApiError ? caught.code : "INTERNAL"));
    } finally {
      setPending(false);
    }
  }

  async function sendCode() {
    setPending(true);
    setError(null);
    setOtpState("sending");
    try {
      await apiFetch("/api/auth/login/otp/send", { method: "POST", body: { phone } });
      setOtpState("code");
      setSecondsLeft(60);
    } catch (caught) {
      const codeName = caught instanceof ApiError ? caught.code : "INTERNAL";
      setError(faMessage(codeName));
      setOtpState(codeName === "OTP_EXPIRED" ? "expired" : "phone");
    } finally {
      setPending(false);
    }
  }

  async function verifyCode(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    setOtpState("verifying");
    try {
      const result = await apiFetch<{ passwordPrompt: { shouldShow: boolean } }>("/api/auth/login/otp/verify", {
        method: "POST",
        body: { phone, code },
      });
      setOtpState("verified");
      if (result.passwordPrompt.shouldShow) setShowPrompt(true);
      else router.push("/dashboard");
    } catch (caught) {
      const codeName = caught instanceof ApiError ? caught.code : "INTERNAL";
      setError(faMessage(codeName));
      setOtpState(codeName === "OTP_EXPIRED" ? "expired" : "code");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md items-center px-4 py-8">
      <section className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 text-start">
        <h1 className="text-2xl font-semibold">ورود</h1>
        <p className="mt-2 text-[var(--muted)]">با رمز عبور یا کد یکبارمصرف، با همان شماره موبایل.</p>
        <div className="mt-4 flex gap-2">
          <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-2" onClick={() => setMode("password")}>رمز عبور</button>
          <button type="button" className="rounded-lg border border-[var(--line)] px-3 py-2" onClick={() => setMode("otp")}>کد یکبارمصرف</button>
        </div>
        {mode === "password" ? (
          <form className="mt-5 grid gap-3" onSubmit={submitPassword}>
            <label className="grid gap-1" htmlFor="password-phone">شماره موبایل
              <input id="password-phone" dir="ltr" inputMode="tel" autoComplete="tel" className={fieldClass} value={phone} onChange={(event) => setPhone(event.target.value)} />
            </label>
            <label className="grid gap-1" htmlFor="password">رمز عبور
              <input id="password" type="password" autoComplete="current-password" className={fieldClass} value={password} onChange={(event) => setPassword(event.target.value)} />
            </label>
            <button type="submit" className="rounded-lg bg-[var(--accent)] px-4 py-2 text-[var(--accent-ink)]" disabled={pending}>ورود</button>
          </form>
        ) : (
          <form className="mt-5 grid gap-3" onSubmit={verifyCode}>
            <label className="grid gap-1" htmlFor="otp-phone">شماره موبایل
              <input id="otp-phone" dir="ltr" inputMode="tel" autoComplete="tel" className={fieldClass} value={phone} onChange={(event) => setPhone(event.target.value)} />
            </label>
            <button type="button" className="justify-self-start rounded-lg border border-[var(--line)] px-3 py-2" onClick={sendCode} disabled={pending || secondsLeft > 0}>
              {otpState === "sending" ? "در حال ارسال" : secondsLeft > 0 ? `ارسال دوباره تا ${secondsLeft}` : "دریافت کد"}
            </button>
            {otpState === "code" || otpState === "verifying" || otpState === "expired" || otpState === "verified" ? (
              <label className="grid gap-1" htmlFor="otp-code">کد تأیید
                <input id="otp-code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" className={fieldClass} value={code} onChange={(event) => setCode(event.target.value)} />
              </label>
            ) : null}
            {otpState === "expired" ? <p>کد منقضی شده است.</p> : null}
            {otpState === "verifying" ? <p>در حال بررسی</p> : null}
            {otpState === "verified" ? <p>تأیید شد.</p> : null}
            <button type="submit" className="rounded-lg bg-[var(--accent)] px-4 py-2 text-[var(--accent-ink)]" disabled={pending || otpState === "phone" || otpState === "sending"}>تأیید و ورود</button>
          </form>
        )}
        {error ? <p role="alert" className="mt-4 text-[var(--danger)]">{error}</p> : null}
        <a className="mt-4 inline-block" href="/reset-password">رمز را فراموش کرده‌ام</a>
      </section>
      {showPrompt ? <PasswordPrompt onClose={() => router.push("/dashboard")} /> : null}
    </main>
  );
}
