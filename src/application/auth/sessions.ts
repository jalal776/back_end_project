import type { User, UserSession } from "@/generated/prisma/client";
import { AuthError } from "@/domain/errors/auth-error";
import { isVerificationFresh } from "@/domain/session/freshness";
import { writeAudit } from "@/infrastructure/audit/audit-logger";
import { hmacSha256Hex } from "@/infrastructure/crypto/hmac";
import { randomToken } from "@/infrastructure/crypto/random";
import {
  deleteAllUserSessions,
  deleteRedisSession,
  readRedisSession,
  redisSessionExists,
  refreshRedisSession,
  saveRedisSession,
  type RedisSession,
} from "@/infrastructure/redis/session-store";
import type { AuthDeps } from "@/application/auth/deps";
import { assertAccountActive } from "@/application/auth/accounts";

export type CurrentSession = {
  tokenHash: string;
  state: RedisSession;
  user: User;
  session: UserSession;
};

export type OpenSessionInput = {
  userId: string;
  ipAddress: string | null;
  userAgent: string | null;
  passwordPromptShown: boolean;
};

// why: a cookie is meaningless until both Redis and the user row agree the session is live.
export async function getCurrentSession(deps: AuthDeps, token: string | null): Promise<CurrentSession | null> {
  if (!token) return null;
  const tokenHash = hmacSha256Hex(deps.env.SESSION_HMAC_SECRET, token);
  const state = await readRedisSession(deps.redis, tokenHash);
  if (!state) return null;
  const nowMs = deps.now().getTime();
  if (nowMs >= state.absoluteExp) {
    await deleteRedisSession(deps.redis, tokenHash, state.userId);
    return null;
  }
  const row = await deps.prisma.userSession.findUnique({
    where: { id: state.sessionId },
    include: { user: true },
  });
  if (!row || row.revokedAt || row.expiresAt.getTime() <= nowMs) {
    await deleteRedisSession(deps.redis, tokenHash, state.userId);
    return null;
  }
  if (row.user.status !== "ACTIVE") {
    await revokeStoredSession(deps, {
      sessionId: row.id,
      tokenHash,
      userId: row.userId,
      reason: "ADMIN",
    });
    assertAccountActive(row.user.status);
  }
  const activityDue = nowMs - state.activityTouch > 60_000;
  const nextState = activityDue ? { ...state, activityTouch: nowMs } : state;
  const alive = await refreshRedisSession(deps.redis, {
    tokenHash,
    session: nextState,
    idleMs: deps.env.SESSION_IDLE_SECONDS * 1000,
    nowMs,
  });
  if (!alive) return null;
  if (activityDue) {
    await deps.prisma.userSession.update({
      where: { id: row.id },
      data: { lastActivityAt: new Date(nowMs) },
    });
  }
  return { tokenHash, state: nextState, user: row.user, session: row };
}

// why: the ten-session cap and the Redis write stay together so a failed cache cannot leave a usable row.
export async function openSession(deps: AuthDeps, input: OpenSessionInput): Promise<{ token: string; sessionId: string }> {
  const now = deps.now();
  const token = randomToken();
  const tokenHash = hmacSha256Hex(deps.env.SESSION_HMAC_SECRET, token);
  const absoluteExp = new Date(now.getTime() + deps.env.SESSION_ABSOLUTE_SECONDS * 1000);
  const created = await deps.prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: input.userId }, data: { updatedAt: now } });
    const active = await tx.userSession.findMany({
      where: { userId: input.userId, revokedAt: null, expiresAt: { gt: now } },
      orderBy: { createdAt: "asc" },
    });
    const room = deps.env.SESSION_MAX_CONCURRENT - 1;
    const evict = active.length > room ? active.slice(0, active.length - room) : [];
    for (const session of evict) {
      await tx.userSession.update({
        where: { id: session.id },
        data: { revokedAt: now, revokedReason: "EVICTED" },
      });
    }
    const session = await tx.userSession.create({
      data: {
        userId: input.userId,
        sessionTokenHash: tokenHash,
        deviceInfo: input.userAgent,
        ipAddress: input.ipAddress,
        expiresAt: absoluteExp,
        lastActivityAt: now,
      },
    });
    return { session, evict };
  });

  try {
    for (const session of created.evict) {
      await deleteRedisSession(deps.redis, session.sessionTokenHash, input.userId);
    }
    await saveRedisSession(deps.redis, {
      tokenHash,
      idleMs: deps.env.SESSION_IDLE_SECONDS * 1000,
      session: {
        userId: input.userId,
        sessionId: created.session.id,
        lastVerifiedAt: now.getTime(),
        createdAt: now.getTime(),
        absoluteExp: absoluteExp.getTime(),
        passwordPromptShown: input.passwordPromptShown,
        activityTouch: now.getTime(),
      },
    });
  } catch (error) {
    await deps.prisma.userSession.update({
      where: { id: created.session.id },
      data: { revokedAt: deps.now() },
    });
    throw error;
  }

  await writeAudit(deps.prisma, {
    userId: input.userId,
    eventType: "SESSION_CREATED",
    ipAddress: input.ipAddress,
    userAgent: input.userAgent,
    metadata: { sessionId: created.session.id },
  });
  return { token, sessionId: created.session.id };
}

// why: step-up and password change replace the cookie without creating a second device row.
export async function rotateSessionToken(deps: AuthDeps, current: CurrentSession): Promise<string> {
  const now = deps.now();
  const token = randomToken();
  const nextHash = hmacSha256Hex(deps.env.SESSION_HMAC_SECRET, token);
  await deps.prisma.userSession.update({
    where: { id: current.session.id },
    data: { sessionTokenHash: nextHash },
  });
  const nextState: RedisSession = {
    ...current.state,
    lastVerifiedAt: now.getTime(),
    activityTouch: now.getTime(),
  };
  try {
    await deleteRedisSession(deps.redis, current.tokenHash, current.user.id);
    await saveRedisSession(deps.redis, {
      tokenHash: nextHash,
      session: nextState,
      idleMs: deps.env.SESSION_IDLE_SECONDS * 1000,
    });
  } catch (error) {
    await deps.prisma.userSession.update({
      where: { id: current.session.id },
      data: { sessionTokenHash: current.tokenHash },
    });
    throw error;
  }
  return token;
}

// why: sensitive session actions expire when the last proof of identity is older than the freshness window.
export function assertFresh(deps: AuthDeps, current: CurrentSession): void {
  if (!isVerificationFresh(current.state.lastVerifiedAt, deps.now().getTime(), deps.env.STEP_UP_FRESHNESS_SECONDS)) {
    throw new AuthError("STEP_UP_REQUIRED");
  }
}

// why: the current browser must use logout, not the revoke-other-device endpoint.
export async function revokeSessionById(
  deps: AuthDeps,
  input: { current: CurrentSession; sessionId: string },
): Promise<void> {
  assertFresh(deps, input.current);
  if (input.sessionId === input.current.session.id) {
    throw new AuthError("CANNOT_REVOKE_CURRENT_SESSION");
  }
  const row = await deps.prisma.userSession.findFirst({
    where: { id: input.sessionId, userId: input.current.user.id, revokedAt: null },
  });
  if (!row) throw new AuthError("SESSION_NOT_FOUND");
  await revokeStoredSession(deps, {
    sessionId: row.id,
    tokenHash: row.sessionTokenHash,
    userId: row.userId,
    reason: "REVOKED_BY_USER",
  });
}

// why: password change keeps the browser that proved the current password and drops the rest.
export async function revokeOtherSessions(
  deps: AuthDeps,
  input: { userId: string; keepSessionId: string; reason: "PASSWORD_CHANGED" },
): Promise<void> {
  const rows = await deps.prisma.userSession.findMany({
    where: { userId: input.userId, revokedAt: null, id: { not: input.keepSessionId } },
  });
  if (rows.length === 0) return;
  await deps.prisma.userSession.updateMany({
    where: { id: { in: rows.map((row) => row.id) } },
    data: { revokedAt: deps.now(), revokedReason: input.reason },
  });
  for (const row of rows) {
    await deleteRedisSession(deps.redis, row.sessionTokenHash, input.userId);
  }
  await writeAudit(deps.prisma, {
    userId: input.userId,
    eventType: "SESSION_REVOKED",
    metadata: { reason: input.reason, count: rows.length },
  });
}

// why: reset and logout-all must not leave any Redis key that could become valid again.
export async function revokeEverySession(
  deps: AuthDeps,
  input: { userId: string; reason: "LOGOUT_ALL" | "PASSWORD_RESET" },
): Promise<void> {
  await deps.prisma.userSession.updateMany({
    where: { userId: input.userId, revokedAt: null },
    data: { revokedAt: deps.now(), revokedReason: input.reason },
  });
  await deleteAllUserSessions(deps.redis, input.userId);
  await writeAudit(deps.prisma, {
    userId: input.userId,
    eventType: input.reason === "LOGOUT_ALL" ? "LOGOUT_ALL" : "SESSION_REVOKED",
    metadata: { reason: input.reason },
  });
}

// why: logout is the only way to end the session that is calling it.
export async function logoutCurrent(deps: AuthDeps, current: CurrentSession): Promise<void> {
  await revokeStoredSession(deps, {
    sessionId: current.session.id,
    tokenHash: current.tokenHash,
    userId: current.user.id,
    reason: "LOGOUT",
  });
  await writeAudit(deps.prisma, { userId: current.user.id, eventType: "LOGOUT" });
}

// why: the device screen only lists sessions Redis still considers active, and marks this browser.
export async function listSessions(deps: AuthDeps, current: CurrentSession) {
  const rows = await deps.prisma.userSession.findMany({
    where: { userId: current.user.id, revokedAt: null, expiresAt: { gt: deps.now() } },
    orderBy: { createdAt: "desc" },
  });
  const visible = [];
  for (const row of rows) {
    if (!(await redisSessionExists(deps.redis, row.sessionTokenHash))) continue;
    visible.push({
      id: row.id,
      deviceInfo: row.deviceInfo,
      ipAddress: row.ipAddress,
      createdAt: row.createdAt.toISOString(),
      lastActivityAt: row.lastActivityAt.toISOString(),
      current: row.id === current.session.id,
    });
  }
  return visible;
}

// why: postgres and Redis revocation stay paired so a revoked row cannot keep a live key.
async function revokeStoredSession(
  deps: AuthDeps,
  input: { sessionId: string; tokenHash: string; userId: string; reason: "LOGOUT" | "REVOKED_BY_USER" | "ADMIN" },
): Promise<void> {
  await deps.prisma.userSession.update({
    where: { id: input.sessionId },
    data: { revokedAt: deps.now(), revokedReason: input.reason },
  });
  await deleteRedisSession(deps.redis, input.tokenHash, input.userId);
  if (input.reason !== "LOGOUT") {
    await writeAudit(deps.prisma, {
      userId: input.userId,
      eventType: "SESSION_REVOKED",
      metadata: { reason: input.reason, sessionId: input.sessionId },
    });
  }
}
