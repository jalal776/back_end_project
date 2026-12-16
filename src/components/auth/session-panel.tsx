"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { StepUpDialog } from "@/components/auth/step-up-dialog";
import { ApiError, apiFetch } from "@/lib/client/api";
import { faMessage } from "@/lib/client/messages";

export type SessionRow = {
  id: string;
  deviceInfo: string | null;
  ipAddress: string | null;
  createdAt: string;
  lastActivityAt: string;
  current: boolean;
};

type SessionPanelProps = {
  sessions: SessionRow[];
  hasPassword: boolean;
};

// why: the current browser is marked, and closing it uses logout rather than revoke.
export function SessionPanel({ sessions, hasPassword }: SessionPanelProps) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [needsStepUp, setNeedsStepUp] = useState(false);
  const [pendingId, setPendingId] = useState<string | null>(null);

  async function revoke(id: string) {
    setError(null);
    try {
      await apiFetch(`/api/auth/sessions/${id}`, { method: "DELETE" });
      router.refresh();
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : "INTERNAL";
      if (code === "STEP_UP_REQUIRED") {
        setPendingId(id);
        setNeedsStepUp(true);
        return;
      }
      setError(faMessage(code));
    }
  }

  async function logoutAll() {
    try {
      await apiFetch("/api/auth/logout-all", { method: "POST", body: {} });
      router.push("/login");
    } catch (caught) {
      const code = caught instanceof ApiError ? caught.code : "INTERNAL";
      if (code === "STEP_UP_REQUIRED") {
        setPendingId("all");
        setNeedsStepUp(true);
        return;
      }
      setError(faMessage(code));
    }
  }

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 text-start">
      <h1 className="text-xl font-semibold">نشست‌ها</h1>
      {error ? <p role="alert" className="mt-3 text-[var(--danger)]">{error}</p> : null}
      <ul className="mt-4 grid gap-3">
        {sessions.map((session) => (
          <li key={session.id} className="rounded-xl border border-[var(--line)] p-3">
            <p>{session.current ? "همین دستگاه" : "دستگاه دیگر"}</p>
            <p className="text-[var(--muted)]" dir="ltr">{session.deviceInfo ?? "نامشخص"}</p>
            <p className="text-[var(--muted)]" dir="ltr">{session.ipAddress ?? ""}</p>
            {session.current ? null : (
              <button type="button" className="mt-2 rounded-lg border border-[var(--line)] px-3 py-2" onClick={() => revoke(session.id)}>
                بستن این نشست
              </button>
            )}
          </li>
        ))}
      </ul>
      <button type="button" className="mt-4 rounded-lg bg-[var(--accent)] px-4 py-2 text-[var(--accent-ink)]" onClick={logoutAll}>
        خروج از همه نشست‌ها
      </button>
      {needsStepUp ? (
        <StepUpDialog
          hasPassword={hasPassword}
          onClose={() => setNeedsStepUp(false)}
          onSuccess={() => {
            setNeedsStepUp(false);
            if (pendingId === "all") void logoutAll();
            else if (pendingId) void revoke(pendingId);
          }}
        />
      ) : null}
    </section>
  );
}
