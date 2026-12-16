import { redirect } from "next/navigation";
import { getDeps } from "@/application/auth/deps";
import { getCurrentSession, listSessions } from "@/application/auth/sessions";
import { SessionPanel, type SessionRow } from "@/components/auth/session-panel";
import { UnavailableNotice } from "@/components/auth/unavailable-notice";
import { AuthError } from "@/domain/errors/auth-error";
import { readServerSessionToken } from "@/infrastructure/http/server-session";

type SessionsGate =
  | { status: "ready"; sessions: SessionRow[]; hasPassword: boolean }
  | { status: "unavailable" }
  | { status: "redirect" };

// why: the device list is read on the server so the client does not guess session state.
async function loadSessions(): Promise<SessionsGate> {
  const deps = getDeps();
  try {
    const session = await getCurrentSession(deps, await readServerSessionToken());
    if (!session) return { status: "redirect" };
    const sessions = await listSessions(deps, session);
    return { status: "ready", sessions, hasPassword: session.user.passwordHash !== null };
  } catch (error) {
    if (error instanceof AuthError && error.code === "SERVICE_UNAVAILABLE") return { status: "unavailable" };
    throw error;
  }
}

// why: the session list needs to know whether password step-up is even possible.
export default async function SessionsPage() {
  const gate = await loadSessions();
  if (gate.status === "unavailable") return <UnavailableNotice />;
  if (gate.status === "redirect") redirect("/login");
  return <SessionPanel sessions={gate.sessions} hasPassword={gate.hasPassword} />;
}
