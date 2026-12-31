# Frontend guide: wallets and top-up

Use this after the user is signed in ([frontend-login.md](./frontend-login.md)). Wallet routes use the same session cookie, CSRF header, JSON envelope, and **same-origin** rule. There is no wallet-specific token.

Live OpenAPI: `/docs`. Money is **Iranian rials (`IRR`)** stored and returned as **decimal strings** so JSON never rounds amounts.

## Prerequisites

- Session from password or OTP login (`GET /api/v1/auth/me` returns 200).
- Mutations: `credentials: "include"` + `x-csrf-token` + `Origin` matching `APP_URL` (see the login guide helper).
- `401 UNAUTHENTICATED` → send the user to login.
- `403 CSRF_REJECTED` → refresh CSRF and retry once.
- Owner-only actions (charge, reverse, refund) return `403 TEAM_FORBIDDEN` when the user is not `owner`. Treat that as “no permission”, not “wallet missing”. Missing membership is `404 WALLET_NOT_FOUND`.

## Data model for the UI

A “wallet” is a team the user belongs to. The API `id` is the team id. Use it in every `/api/v1/wallets/{id}/...` path and as `teamId` when charging.

```ts
type Wallet = {
  id: number;
  displayName: string | null;
  role: "owner" | "admin" | "member" | "viewer";
};

type Balance = {
  teamId: number;
  available: string;   // rials, e.g. "150000"
  restricted: string;  // rials; currently "0" for gateway credit/reverse
};

type LedgerRow = {
  id: number;
  type: "GatewayCredit" | "Reverse";
  amount: string;                  // credit positive, reverse negative
  availableBalanceAfter: string;
  restrictedBalanceAfter: string;
  gatewayAttemptId: number | null;
  createdAt: string;               // ISO-8601
};

type RefundRow = {
  id: number;
  transactionId: number;
  amount: string;
  status: "pending" | "processing" | "paid" | "rejected" | "failed";
  cardNumber: string;              // masked BIN+last4, e.g. "603799******1234"
  createdAt: string;
};
```

Never parse amounts with `Number` for money math. Use `BigInt` or a decimal library. Display toman only in the UI (`rials / 10n`); send **rials** to the API.

## Screens

```mermaid
flowchart TD
  list[GET /api/v1/wallets]
  list -->|empty or pick| create[POST /api/v1/wallets]
  list --> detail[GET /api/v1/wallets/id]
  detail --> ledger[GET /api/v1/wallets/id/transactions]
  detail --> topup[Enter amount + description]
  topup --> init[POST /api/v1/payments/zarinpal/initiate]
  init --> gate[Redirect browser to paymentUrl]
  gate --> cb[Zarinpal GET callback on API]
  cb --> ret[Redirect APP_URL?payment=success|failed&code=...]
  ret --> detail
  ledger --> reverse[POST reverse within 30 min]
  ledger --> refund[POST refund request + 16-digit card]
```

### 1. List wallets

`GET /api/v1/wallets` → `{ "wallets": Wallet[] }`

Empty array is valid: the user has no wallets yet. Charging without `teamId` will auto-create a wallet named `Personal wallet`. Prefer creating/listing explicitly so the UI has an `id`.

### 2. Create wallet

`POST /api/v1/wallets` `{ "displayName": "Travel" }` → **201** `{ "wallet": { "id", "displayName", "role": "owner" } }`

`displayName` trimmed length 1–120.

### 3. Balance and ledger

`GET /api/v1/wallets/{id}` → `{ "balance": { "teamId", "available", "restricted" } }`

No rows in the ledger ⇒ both balances `"0"`.

`GET /api/v1/wallets/{id}/transactions?limit=50` → `{ "transactions": LedgerRow[] }`

Newest first. `limit` 1–100, default 50. `Reverse` rows have a negative `amount` and a lower `availableBalanceAfter`.

Show `restricted` if it is not `"0"`. It is reserved funds, not spendable.

## Top-up (Zarinpal)

Only an **owner** can charge. Minimum **1000** rials, maximum **1_000_000_000** rials. `amount` may be a JSON integer or a digits-only string. `description` is required, 1–500 characters after trim (the gateway rejects empty text).

### Start payment

`POST /api/v1/payments/zarinpal/initiate`

```json
{
  "amount": 10000,
  "description": "Wallet charge",
  "teamId": 1
}
```

Omit `teamId` to charge the oldest owned wallet, or to create `Personal wallet` if none exist. Prefer sending `teamId` from the screen the user is on.

`200`:

```json
{
  "success": true,
  "data": {
    "attemptId": 42,
    "paymentUrl": "https://sandbox.zarinpal.com/pg/StartPay/S..."
  }
}
```

Keep `attemptId` in memory if you want to correlate the return; the callback does not send it to the SPA.

**Navigate the browser** to `paymentUrl` (`window.location.assign`). Do not try to capture the card form inside your app.

Rate limit: default 10 initiates per 15 minutes per user → `RATE_LIMITED`. Gateway down → `GATEWAY_UNAVAILABLE` (503). Gateway business reject → `GATEWAY_REJECTED` (502).

### Return to the app

Zarinpal calls the **API** (`GET /api/v1/payment/callback/zarinpal?...`). The SPA never implements that URL.

The API then **302** redirects to `APP_URL` with query:

| Query | Values |
| --- | --- |
| `payment` | `success` or `failed` |
| `code` | `OK` on success; otherwise a stable failure code |

Examples:

- `https://app.example.com/?payment=success&code=OK`
- `https://app.example.com/?payment=failed&code=PAYMENT_NOT_VERIFIED`

On the landing route:

1. Read `payment` and `code`.
2. Show success or the mapped error (table below).
3. Drop the query from the URL (`history.replaceState`) so a refresh does not re-toast.
4. Reload wallets: `GET /api/v1/wallets/{id}` and transactions. Credit appears **only after** server-side verify. Do not add the amount locally.

If the user closes the gateway tab, they never hit the callback. Balance stays unchanged until they finish payment or ops run reconciliation. Show “pending / incomplete” only as copy; there is no public “attempt status” endpoint.

### Suggested top-up UI

- Amount in toman for humans, convert to rials before POST (`toman * 10`).
- Disable submit below 1000 rials.
- Disable double-submit until `paymentUrl` returns or errors.
- After return, if `payment=success`, highlight the new `GatewayCredit` row (`amount` matches the charge).

## Reverse (void within 30 minutes)

Owner-only. Undoes a **successful** `GatewayCredit` by appending a negative `Reverse` row and asking Zarinpal to void. The original credit row stays.

Eligible when:

- Ledger `type` is `GatewayCredit`
- Less than **30 minutes** since `createdAt`
- Wallet still has enough `available` (user must not have spent the funds)
- Not already reversed

`POST /api/v1/payments/zarinpal/reverse`

```json
{ "transactionId": 15 }
```

`200`:

```json
{ "success": true, "data": { "reversed": true, "pending": false } }
```

| Result | UI |
| --- | --- |
| `reversed: true, pending: false` | Done. Refresh balance. |
| `reversed: false, pending: true` | Gateway timed out; ledger already debited. Show “reverse pending”. |

Hide the Reverse button when `Date.now() - Date.parse(createdAt) >= 30 * 60 * 1000`.

## Manual refund request

This is **not** an instant payout and **does not** change the ledger. It stores a request with an encrypted 16-digit card. Use it when reverse is no longer allowed.

Owner-only. One refund per credit transaction.

`POST /api/v1/wallets/{id}/refunds`

```json
{ "transactionId": 15, "cardNumber": "6037991234567890" }
```

Card: exactly 16 digits. Strip spaces before send. `201` `{ "refund": RefundRow }` with masked `cardNumber`.

`GET /api/v1/wallets/{id}/refunds` → `{ "refunds": RefundRow[] }` newest first. Never log or re-display the full PAN; the API only returns the mask.

Statuses are operator-driven (`pending` → `processing` / `paid` / `rejected` / `failed`). The SPA lists them; it cannot advance status.

## Error codes for wallet UI

| `code` | HTTP | UI |
| --- | --- | --- |
| `AMOUNT_INVALID` | 400 | Amount must be an integer rial value from 1000 to 1e9. |
| `DESCRIPTION_INVALID` | 400 | Description required, max 500 characters. |
| `CARD_INVALID` | 400 | Enter a 16-digit card number. |
| `INVALID_INPUT` | 400 | Path id / body failed validation. |
| `UNAUTHENTICATED` | 401 | Redirect to login. |
| `TEAM_FORBIDDEN` | 403 | Not the wallet owner. |
| `CSRF_REJECTED` | 403 | Refresh CSRF, retry once. |
| `WALLET_NOT_FOUND` | 404 | Wallet missing or not a member. |
| `INSUFFICIENT_BALANCE` | 409 | Not enough available balance to reverse. |
| `REVERSE_NOT_ALLOWED` | 409 | This row cannot be reversed. |
| `REVERSE_WINDOW_EXPIRED` | 409 | 30-minute reverse window closed. Offer refund instead. |
| `ALREADY_REVERSED` | 409 | Already reversed. |
| `REFUND_NOT_ALLOWED` | 409 | Not a credit on this wallet. |
| `ALREADY_REFUNDED` | 409 | A refund request already exists. |
| `RATE_LIMITED` | 429 | Too many payment attempts. Honor `Retry-After`. |
| `GATEWAY_REJECTED` | 502 | Payment gateway rejected the request. |
| `GATEWAY_UNAVAILABLE` | 503 | Gateway or security dependency down. Retry later. |
| `SERVICE_UNAVAILABLE` | 503 | Same copy as login: temporary outage, not a logout. |

Codes that appear on the **payment return URL** (`?payment=failed&code=`):

| `code` | Meaning for the user |
| --- | --- |
| `PAYMENT_NOT_VERIFIED` | Payment was cancelled or did not verify. Balance unchanged. |
| `ATTEMPT_NOT_FOUND` | Unknown payment session. |
| `INVALID_CALLBACK_SIGNATURE` | Callback rejected. Contact support if they paid. |
| `AMOUNT_MISMATCH` | Gateway amount did not match. Balance unchanged. |
| `GATEWAY_UNAVAILABLE` | Could not verify yet. Do not assume failure; refresh balance later. |

Success return is always `payment=success&code=OK`.

## Screen checklist

- [ ] Wallet list and create work with the shared API client (cookies + CSRF).
- [ ] Amounts rendered from strings; POST body uses rials, not tomans.
- [ ] Charge requires description and owner `teamId`.
- [ ] After initiate, full-page redirect to `paymentUrl`.
- [ ] Landing page reads `payment` + `code`, toasts, strips query, refetches balance.
- [ ] Reverse only on `GatewayCredit` younger than 30 minutes.
- [ ] Refund asks for 16-digit card and lists masked rows; does not expect instant balance change.
- [ ] `TEAM_FORBIDDEN` vs `WALLET_NOT_FOUND` are different empty/permission states.
- [ ] No merchant id, callback HMAC, or card PAN in frontend env or logs.
