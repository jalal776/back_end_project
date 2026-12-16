import { writeAudit } from "@/infrastructure/audit/audit-logger";
import type { AuthDeps } from "@/application/auth/deps";
import type { CurrentSession } from "@/application/auth/sessions";

// why: snooze length is fixed on the server so the client cannot shorten or extend it.
export async function dismissPasswordPrompt(deps: AuthDeps, current: CurrentSession): Promise<{ dismissed: true }> {
  const now = deps.now();
  const snoozeUntil = new Date(now.getTime() + deps.env.PASSWORD_PROMPT_SNOOZE_DAYS * 24 * 60 * 60 * 1000);
  await deps.prisma.userAuthPreference.upsert({
    where: { userId: current.user.id },
    create: {
      userId: current.user.id,
      passwordPromptDismissedAt: now,
      passwordPromptSnoozeUntil: snoozeUntil,
    },
    update: {
      passwordPromptDismissedAt: now,
      passwordPromptSnoozeUntil: snoozeUntil,
    },
  });
  await writeAudit(deps.prisma, { userId: current.user.id, eventType: "PASSWORD_PROMPT_DISMISSED" });
  return { dismissed: true };
}
