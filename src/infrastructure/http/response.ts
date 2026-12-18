import { Prisma } from "@/generated/prisma/client";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AuthError } from "@/domain/errors/auth-error";
import { WalletError } from "@/domain/errors/wallet-error";
import { alert } from "@/infrastructure/alert";
import { writeAudit } from "@/infrastructure/audit/audit-logger";
import { getPrisma } from "@/infrastructure/db/prisma";

type CodedError = {
  code: string;
  status: number;
  retryAfterSeconds: number | null;
};

// why: clients branch on a stable code and never receive a server sentence or stack.
export function jsonOk(data: unknown, status: number = 200): NextResponse {
  return NextResponse.json({ success: true, data }, { status });
}

// why: 503 answers always carry Retry-After when we know the caller should wait.
export function jsonError(error: CodedError): NextResponse {
  const response = NextResponse.json({ success: false, code: error.code }, { status: error.status });
  if (error.retryAfterSeconds) {
    response.headers.set("Retry-After", String(error.retryAfterSeconds));
  }
  return response;
}

// why: database outages are a security dependency failure, not a generic crash page.
export function isDatabaseUnavailable(error: unknown): boolean {
  if (error instanceof Prisma.PrismaClientInitializationError) return true;
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    return ["P1001", "P1002", "P1017"].includes(error.code);
  }
  return false;
}

// why: unexpected failures stay in server logs and become a code-only 500.
export async function toErrorResponse(request: Request, error: unknown): Promise<NextResponse> {
  if (error instanceof ZodError) return jsonError(new AuthError("INVALID_INPUT"));
  if (error instanceof WalletError) return jsonError(error);
  if (error instanceof AuthError) {
    if (error.code === "CSRF_REJECTED" || error.code === "SERVICE_UNAVAILABLE") {
      alert(`auth.${error.code.toLowerCase()}`, { path: new URL(request.url).pathname });
      await writeAudit(getPrisma(), {
        eventType: error.code === "CSRF_REJECTED" ? "CSRF_REJECTED" : "SERVICE_UNAVAILABLE",
        ipAddress: request.headers.get("x-real-ip"),
        userAgent: request.headers.get("user-agent"),
      });
    }
    return jsonError(error);
  }
  if (isDatabaseUnavailable(error)) {
    alert("auth.service_unavailable", { dependency: "postgres" });
    return jsonError(new AuthError("SERVICE_UNAVAILABLE", 30));
  }
  const code = error instanceof Prisma.PrismaClientKnownRequestError ? error.code : "unknown";
  alert("auth.unhandled", { code });
  return jsonError(new AuthError("INTERNAL"));
}
