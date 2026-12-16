import { AuthError } from "@/domain/errors/auth-error";

// why: only the header Nginx sets is a client address; other forwarding headers are ignored.
export function requestIp(request: Request, headerName: string): string {
  const raw = request.headers.get(headerName);
  const first = raw?.split(",")[0]?.trim() ?? "";
  if (!first) return "unknown";
  return first.slice(0, 45);
}

// why: device labels are stored, and a huge user agent must not blow the column.
export function requestUserAgent(request: Request): string | null {
  const value = request.headers.get("user-agent");
  if (!value) return null;
  return value.slice(0, 255);
}

// why: route handlers and tests both need the cookie without Next's request subclass.
export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [rawName, ...rest] = part.trim().split("=");
    if (rawName === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

// why: invalid JSON is a client error, not an unhandled exception.
export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new AuthError("INVALID_INPUT");
  }
}
