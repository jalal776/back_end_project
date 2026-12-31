import type { AuthDeps } from "@/application/auth/deps";
import { toPublicUser, type PublicUser } from "@/application/auth/public-user";
import type { CurrentSession } from "@/application/auth/sessions";
import { ensureReferralCode } from "@/application/referral/codes";

// why: the display name is optional profile data and must not be required to reach the dashboard.
export async function updateFullName(
  deps: AuthDeps,
  input: { current: CurrentSession; fullName: string },
): Promise<PublicUser> {
  const trimmed = input.fullName.trim();
  const user = await deps.prisma.user.update({
    where: { id: input.current.user.id },
    data: { fullName: trimmed.length === 0 ? null : trimmed },
  });
  const ready = await ensureReferralCode(deps, user);
  return toPublicUser(ready);
}
