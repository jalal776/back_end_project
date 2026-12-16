"use client";

import { useState } from "react";
import type { PublicUser } from "@/application/auth/public-user";
import { StepUpDialog } from "@/components/auth/step-up-dialog";
import { ApiError, apiFetch } from "@/lib/client/api";
import { faMessage } from "@/lib/client/messages";

const fieldClass = "w-full rounded-lg border border-[var(--line)] bg-white px-3 py-2";

// why: password setup stays available in account settings for users who skipped the prompt.
export function AccountPanel({ user }: { user: PublicUser }) {
  const [fullName, setFullName] = useState(user.fullName ?? "");
  const [password, setPassword] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [hasPassword, setHasPassword] = useState(user.hasPassword);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);

  async function saveName(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const result = await apiFetch<{ user: PublicUser }>("/api/auth/profile", { method: "PATCH", body: { fullName } });
      setMessage(`نام ذخیره شد: ${result.user.fullName ?? "بدون نام"}`);
    } catch (caught) {
      setError(faMessage(caught instanceof ApiError ? caught.code : "INTERNAL"));
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      if (hasPassword) {
        await apiFetch("/api/auth/password/change", {
          method: "POST",
          body: { currentPassword, newPassword: password },
        });
        setMessage("رمز عوض شد و نشست‌های دیگر بسته شدند.");
      } else {
        await apiFetch("/api/auth/password/set", { method: "POST", body: { newPassword: password } });
        setHasPassword(true);
        setMessage("رمز ذخیره شد.");
      }
      setPassword("");
      setCurrentPassword("");
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : "INTERNAL";
      if (code === "STEP_UP_REQUIRED") {
        setNeedsStepUp(true);
        return;
      }
      setError(faMessage(code));
    }
  }

  return (
    <div className="grid gap-6 text-start">
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
        <h1 className="text-xl font-semibold">حساب</h1>
        <p className="mt-2" dir="ltr">{user.phone}</p>
        <form className="mt-4 grid gap-3" onSubmit={saveName}>
          <label className="grid gap-1" htmlFor="full-name">نام
            <input id="full-name" className={fieldClass} value={fullName} onChange={(event) => setFullName(event.target.value)} />
          </label>
          <button type="submit" className="justify-self-start rounded-lg border border-[var(--line)] px-4 py-2">ذخیره نام</button>
        </form>
      </section>
      <section id="password" className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6">
        <h2 className="text-lg font-semibold">{hasPassword ? "تغییر رمز" : "تعیین رمز"}</h2>
        <form className="mt-4 grid gap-3" onSubmit={savePassword}>
          {hasPassword ? (
            <label className="grid gap-1" htmlFor="current-password">رمز فعلی
              <input id="current-password" type="password" autoComplete="current-password" className={fieldClass} value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} />
            </label>
          ) : null}
          <label className="grid gap-1" htmlFor="new-password">رمز جدید
            <input id="new-password" type="password" autoComplete="new-password" className={fieldClass} value={password} onChange={(event) => setPassword(event.target.value)} />
          </label>
          <button type="submit" className="justify-self-start rounded-lg bg-[var(--accent)] px-4 py-2 text-[var(--accent-ink)]">ذخیره رمز</button>
        </form>
      </section>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p role="alert" className="text-[var(--danger)]">{error}</p> : null}
      {needsStepUp ? (
        <StepUpDialog
          hasPassword={hasPassword}
          onClose={() => setNeedsStepUp(false)}
          onSuccess={() => {
            setNeedsStepUp(false);
            setMessage("هویت تأیید شد. ذخیره رمز را دوباره بزنید.");
          }}
        />
      ) : null}
    </div>
  );
}
