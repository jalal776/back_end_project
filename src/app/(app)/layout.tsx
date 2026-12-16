import { redirect } from "next/navigation";
import { getDeps } from "@/application/auth/deps";
import { toPublicUser, type PublicUser } from "@/application/auth/public-user";
import { getCurrentSession } from "@/application/auth/sessions";
import { UnavailableNotice } from "@/components/auth/unavailable-notice";
import { Shell } from "@/components/shell";
import { AuthError } from "@/domain/errors/auth-error";
import { readServerSessionToken } from "@/infrastructure/http/server-session";

type Gate = { status: "ready"; user: PublicUser } | { status: "unavailable" } | { status: "redirect" };

// why: a Redis outage is decided before render so the cookie is not cleared.
async function loadGate(): Promise<Gate> {
  const deps = getDeps();
  try {
    const session = await getCurrentSession(deps, await readServerSessionToken());
    if (!session) return { status: "redirect" };
    return { status: "ready", user: toPublicUser(session.user) };
  } catch (error) {
    if (error instanceof AuthError && error.code === "SERVICE_UNAVAILABLE") return { status: "unavailable" };
    if (error instanceof AuthError && (error.code === "ACCOUNT_SUSPENDED" || error.code === "ACCOUNT_DISABLED")) {
      return { status: "redirect" };
    }
    throw error;
  }
}

// why: signed-in pages share one shell, and an outage stays on this screen.
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const gate = await loadGate();
  if (gate.status === "unavailable") return <UnavailableNotice />;
  if (gate.status === "redirect") redirect("/login");
  return <Shell user={gate.user}>{children}</Shell>;
}
