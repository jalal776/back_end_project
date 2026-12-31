# Frontend guide: login

Use this document to implement sign-in against this API. Live OpenAPI is at `/docs` (JSON at `/api/v1/openapi`) while the backend runs in development.

Official routes are under `/api/v1`. Unversioned `/api/...` URLs still rewrite to the same handlers so the current SPA keeps working.

There is no separate signup endpoint. OTP verify creates an `ACTIVE` account when the phone is new. Password login never creates an account.

## Same origin (required)

This API does not send CORS headers. Session cookies are `HttpOnly`, `SameSite=Lax`, `Path=/`, and host-only. Mutations also require `Origin` or `Referer` to match `APP_URL`.

Serve the SPA and the API on **one public origin**. Typical Nginx: `/api` to Next.js, everything else to the frontend build. Set backend `APP_URL` to that origin (local default `http://localhost:3000`).

A Vite/React app on another port (for example `5173`) talking to `localhost:3000` will fail: the browser blocks the response, and CSRF rejects a mismatched `Origin`.

## Shared HTTP rules

| Rule | Detail |
| --- | --- |
| Credentials | Every request: `credentials: "include"` (or `withCredentials: true`). |
| JSON | `Content-Type: application/json`. Body max 16 KB. |
| Success | `{ "success": true, "data": ... }` |
| Error | `{ "success": false, "code": "STABLE_CODE" }`. No server sentence. Map `code` in the UI. |
| Session cookie | Dev: `session`. Production: `__Host-session`. Never readable from JS. |
| CSRF cookie | Dev: `csrf`. Production: `__Host-csrf`. Readable. TTL 12 hours. |
| CSRF header | On **POST / PATCH / DELETE**, send `x-csrf-token` equal to the CSRF cookie. |
| Origin | Browser must send `Origin` (or `Referer`) equal to `APP_URL`. |
| Retry-After | Present on some `429` / `503` responses. Honor it for resend timers. |

GET `/api/v1/auth/csrf` and GET `/api/v1/auth/me` do not send CSRF. All login POSTs do.

### Client helper

Call `ensureCsrf()` once on app boot and again after `CSRF_REJECTED`.

```ts
const API = ""; // same origin; or the public origin if you reverse-proxy

async function ensureCsrf(): Promise<string> {
  const res = await fetch(`${API}/api/v1/auth/csrf`, { credentials: "include" });
  const json = await res.json();
  if (!json.success) throw json;
  return json.data.token as string;
}

function csrfFromCookie(): string | null {
  const match = document.cookie.match(/(?:^|; )(?:csrf|__Host-csrf)=([^;]*)/);
  return match ? decodeURIComponent(match[1]) : null;
}

async function api(path: string, init: RequestInit = {}) {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  if (method !== "GET" && method !== "HEAD") {
    const token = csrfFromCookie() ?? (await ensureCsrf());
    headers.set("x-csrf-token", token);
    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
  }
  const res = await fetch(`${API}${path}`, { ...init, method, headers, credentials: "include" });
  const json = await res.json().catch(() => null);
  if (!res.ok || json?.success === false) {
    const err = { status: res.status, code: json?.code ?? "INTERNAL", retryAfter: res.headers.get("Retry-After") };
    throw err;
  }
  return json.data;
}
```

On boot: `GET /api/v1/auth/me`. `200` → signed in. `401 UNAUTHENTICATED` → show login. `403 ACCOUNT_SUSPENDED` / `ACCOUNT_DISABLED` → blocked account screen. `503 SERVICE_UNAVAILABLE` → keep the user on the current screen; do **not** treat it as logout.

## Input rules

### Phone

Send the number as the user typed it. The server normalizes Persian/Arabic digits, spaces, `+98`, `0098`, `98`, and a leading `9…` into `09XXXXXXXXX`. Invalid operator prefixes return `INVALID_PHONE`.

Suggested client check before submit: 11 digits after converting Persian digits, starting with `09`. Display the masked form from the API (`0912***6789`), never store the raw number from `/me`.

### Password

Length 8–128. Common passwords are rejected as `PASSWORD_REJECTED`. No composition rules (no required symbol/digit).

### OTP

Exactly 6 ASCII digits. Default TTL **120s**. Resend cooldown **60s** (`RESEND_COOLDOWN` plus `Retry-After`). Max **5** attempts per code, then `OTP_LOCKED`. Max **3** sends per 10-minute window, then `RATE_LIMITED`.

### Captcha

When `CAPTCHA_ENABLED` is true (default in production), Cloudflare Turnstile is required after `CAPTCHA_AFTER_SENDS` (default 2) OTP sends for that phone. Send `captchaToken` on `/login/otp/send` and `/password/forgot`. Local development in this repo has captcha off.

## Screens and flows

```mermaid
flowchart TD
  boot[App boot: GET /api/v1/auth/csrf then GET /api/v1/auth/me]
  boot -->|200| app[Authenticated app]
  boot -->|401| login[Login: phone]
  login --> choice{Password or OTP?}
  choice -->|password| pw[POST /api/v1/auth/login/password]
  choice -->|OTP| send[POST /api/v1/auth/login/otp/send]
  send --> code[Enter 6-digit code]
  code --> verify[POST /api/v1/auth/login/otp/verify]
  pw -->|200| app
  verify -->|200| prompt{passwordPrompt.shouldShow?}
  prompt -->|yes| setPw[Optional set password]
  prompt -->|no| app
  setPw -->|set / skip / later| app
```

### 1. Password login

Does **not** create an account. Unknown phone, wrong password, and “no password set” all return the same `INVALID_CREDENTIALS`.

`POST /api/v1/auth/login/password`

```json
{ "phone": "09123456789", "password": "user-password" }
```

`200`:

```json
{
  "success": true,
  "data": {
    "user": { "id": 1, "phone": "0912***6789", "hasPassword": true, "fullName": null, "referralCode": "A1B2C" },
    "passwordPrompt": { "shouldShow": false }
  }
}
```

The session cookie is set on this response. `passwordPrompt.shouldShow` is always `false`.

Then route to the app. Call `GET /api/v1/auth/me` when you need a fresh user object.

### 2. OTP login (also registration)

1. `POST /api/v1/auth/login/otp/send` with `{ "phone": "09123456789" }` (optional `captchaToken`).
2. `200 { "accepted": true }` means “request accepted”, not “account exists”. Always show the code field.
3. Start a 60s resend timer. On `RESEND_COOLDOWN` use `Retry-After`.
4. `POST /api/v1/auth/login/otp/verify` with `{ "phone": "09123456789", "code": "123456" }`. Optional `referralCode` is applied only when this verify creates the account.
5. If no account existed, verify creates one. Session cookie is set.

In development the SMS driver is `mock`; the code is printed in the **backend** log, not in the JSON.

`200` body matches password login, except `passwordPrompt.shouldShow` may be `true`.

### 3. Optional password after first OTP

Show the prompt only when `data.passwordPrompt.shouldShow === true` (OTP login, no password yet, not snoozed). Closing the tab does not snooze; only “later” does.

| User action | Request |
| --- | --- |
| Set password | `POST /api/v1/auth/password/set` `{ "newPassword": "..." }` → `{ "passwordSet": true }` |
| Later | `POST /api/v1/auth/password/prompt-dismiss` → `{ "dismissed": true }` (server snoozes **30 days**) |
| Skip / close | No request. Prompt can appear again on the next OTP login. |

Set-password requires a **fresh** session (login or step-up within 15 minutes). Right after OTP login that is already true. If you get `STEP_UP_REQUIRED`, run the step-up flow in the appendix.

`409 PASSWORD_ALREADY_SET` → hide the prompt.

### 4. Forgot password (from the login screen)

Always shows success copy. The API never reveals whether the phone exists.

1. `POST /api/v1/auth/password/forgot` `{ "phone": "09123456789" }` → `{ "accepted": true }` even when there is no account.
2. `POST /api/v1/auth/password/reset` `{ "step": "verify", "phone": "09123456789", "code": "123456" }` → `{ "resetToken": "..." }`. Keep `resetToken` in memory only.
3. `POST /api/v1/auth/password/reset` `{ "step": "confirm", "resetToken": "...", "newPassword": "..." }` → `{ "reset": true }`.

Confirm **does not** sign the user in and revokes every session. Send them to password login. Reset token TTL is 10 minutes.

### 5. Logout

`POST /api/v1/auth/logout` → `{ "loggedOut": true }`. Session cookie is cleared. Then `ensureCsrf()` again and show login.

Do not clear cookies yourself. Do not treat `503` as logout.

### 6. Session restore

On every full page load:

1. `GET /api/v1/auth/csrf`
2. `GET /api/v1/auth/me` → `{ "user": { "id", "phone", "hasPassword", "fullName", "referralCode" } }`

Idle timeout default 30 minutes of no authenticated traffic. Absolute session max default 30 days. Concurrent sessions cap default 10 (oldest dropped).

## Error codes for login UI

Map `code`, not HTTP status alone. Several statuses share a screen.

| `code` | Typical HTTP | UI |
| --- | --- | --- |
| `INVALID_PHONE` | 400 | Invalid Iranian mobile number. |
| `INVALID_INPUT` | 400 | Check the form (OTP must be 6 digits; password 8–128). |
| `INVALID_CREDENTIALS` | 401 | Phone or password is incorrect. Same text in every case. |
| `OTP_INVALID` | 400 | Wrong code. |
| `OTP_EXPIRED` | 400 | Code expired. Send a new one. |
| `OTP_LOCKED` | 429 | Too many wrong codes. Wait (`Retry-After` if present). |
| `RESEND_COOLDOWN` | 429 | Wait `Retry-After` seconds before resend. |
| `RATE_LIMITED` | 429 | Too many attempts. Wait and retry. |
| `SMS_CAP_EXCEEDED` | 429 | Daily SMS limit. Try later. |
| `SMS_SEND_FAILED` | 500 | Could not send SMS. Retry. |
| `CAPTCHA_REQUIRED` | 400 | Show Turnstile and resubmit with `captchaToken`. |
| `CAPTCHA_FAILED` | 400 | Captcha failed. Retry the widget. |
| `PASSWORD_REJECTED` | 400 | Password too short, too long, or too common. |
| `PASSWORD_ALREADY_SET` | 409 | Account already has a password. |
| `RESET_TOKEN_INVALID` | 400 | Reset code or token is invalid or expired. |
| `CSRF_REJECTED` | 403 | Refresh CSRF (`GET /api/v1/auth/csrf`) and retry once. |
| `UNAUTHENTICATED` | 401 | Show login. |
| `ACCOUNT_SUSPENDED` | 403 | Account suspended. Do not offer retry as a fix. |
| `ACCOUNT_DISABLED` | 403 | Account disabled. |
| `STEP_UP_REQUIRED` | 403 | Re-verify (appendix). |
| `SERVICE_UNAVAILABLE` | 503 | “Service temporarily unavailable. Please try again in a few minutes.” Keep the session. |
| `INTERNAL` | 500 | Generic failure. |

## Screen checklist

- [ ] App and API share one origin; all fetches use credentials.
- [ ] CSRF token loaded before the first login POST.
- [ ] Phone field accepts Persian digits; client does not invent a second account key.
- [ ] Password login and OTP login are two explicit actions.
- [ ] OTP send always proceeds to the code screen on `accepted`.
- [ ] Resend button disabled until cooldown / `Retry-After`.
- [ ] After OTP, honor `passwordPrompt.shouldShow` only.
- [ ] “Later” calls prompt-dismiss; closing the dialog does not.
- [ ] Forgot-password verify/confirm never auto-login.
- [ ] `/me` 401 → login; 503 → retry banner, still considered maybe signed in.
- [ ] Logout uses `POST /api/v1/auth/logout`, then login screen.

## Appendix: step-up (needed after 15 minutes)

Sensitive actions (`password/set`, `logout-all`, revoke another session) need a verification younger than `STEP_UP_FRESHNESS_SECONDS` (default 900).

1. Optional OTP: `POST /api/v1/auth/step-up/otp/send` `{}` (phone comes from the session).
2. `POST /api/v1/auth/step-up/verify` either `{ "method": "otp", "code": "123456" }` or `{ "method": "password", "password": "..." }`.
3. `200 { "verified": true }` rotates the session cookie. Retry the original action.

Wrong current password → `CURRENT_PASSWORD_INVALID`. No password on the account → `PASSWORD_LOGIN_UNAVAILABLE` for the password method.
