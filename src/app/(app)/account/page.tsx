import { redirect } from "next/navigation";
import { getDeps } from "@/application/auth/deps";
import { toPublicUser, type PublicUser } from "@/application/auth/public-user";
import { getCurrentSession } from "@/application/auth/sessions";
import { AccountPanel } from "@/components/auth/account-panel";
import { UnavailableNotice } from "@/components/auth/unavailable-notice";
import { AuthError } from "@/domain/errors/auth-error";
import { readServerSessionToken } from "@/infrastructure/http/server-session";

type AccountGate = { status: "ready"; user: PublicUser } | { status: "unavailable" } | { status: "redirect" };

// why: the password form must stay reachable after the prompt is closed or dismissed.
async function loadAccount(): Promise<AccountGate> {
  const deps = getDeps();
  try {
    const session = await getCurrentSession(deps, await readServerSessionToken());
    if (!session) return { status: "redirect" };
    return { status: "ready", user: toPublicUser(session.user) };
  } catch (error) {
    if (error instanceof AuthError && error.code === "SERVICE_UNAVAILABLE") return { status: "unavailable" };
    throw error;
  }
}

// why: account settings always offer a password form, including after the prompt was closed.
export default async function AccountPage() {
  const gate = await loadAccount();
  if (gate.status === "unavailable") return <UnavailableNotice />;
  if (gate.status === "redirect") redirect("/login");
  return <AccountPanel user={gate.user} />;
}
