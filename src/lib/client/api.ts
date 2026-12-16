"use client";

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  // why: callers distinguish an outage from an expired session by code, not by clearing cookies.
  constructor(code: string, status: number) {
    super(code);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
  }
}

let csrfToken: string | null = null;

// why: the CSRF cookie is readable, and the header must echo that exact value.
function cookieValue(name: string): string | null {
  if (typeof document === "undefined") return null;
  const row = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return row ? decodeURIComponent(row.slice(name.length + 1)) : null;
}

// why: the first mutation needs a signed token before it can be accepted.
export async function ensureCsrf(): Promise<void> {
  csrfToken = cookieValue("__Host-csrf") ?? cookieValue("csrf") ?? csrfToken;
  if (csrfToken) return;
  const data = await apiFetch<{ token: string }>("/api/auth/csrf");
  csrfToken = data.token;
}

// why: auth responses stay in one envelope and a 503 never deletes the session cookie.
export async function apiFetch<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = init.method ?? "GET";
  const headers = new Headers();
  if (init.body !== undefined) headers.set("content-type", "application/json");
  if (method !== "GET" && method !== "HEAD") {
    if (!csrfToken) await ensureCsrf();
    headers.set("x-csrf-token", csrfToken ?? "");
  }
  const response = await fetch(path, {
    method,
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    credentials: "same-origin",
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => null)) as { success?: boolean; code?: string; data?: T } | null;
  if (!response.ok || !payload?.success) {
    throw new ApiError(payload?.code ?? "INTERNAL", response.status);
  }
  return payload.data as T;
}
