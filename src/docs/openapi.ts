import { AUTH_CODES } from "@/domain/errors/auth-error";
import { WALLET_CODES } from "@/domain/errors/wallet-error";

type Doc = Record<string, unknown>;

const errorCodes = [...Object.values(AUTH_CODES), ...Object.values(WALLET_CODES)];

const publicUser: Doc = {
  type: "object",
  required: ["id", "phone", "hasPassword", "fullName", "referralCode"],
  properties: {
    id: { type: "integer", example: 1 },
    phone: { type: "string", example: "0912***6789", description: "شماره ماسک‌شده" },
    hasPassword: { type: "boolean" },
    fullName: { type: "string", nullable: true },
    referralCode: { type: "string", nullable: true, example: "A1B2C", description: "کد دعوت ۵ کاراکتری Crockford" },
  },
};

const passwordPrompt: Doc = {
  type: "object",
  required: ["shouldShow"],
  properties: {
    shouldShow: { type: "boolean" },
  },
};

const sessionRow: Doc = {
  type: "object",
  required: ["id", "deviceInfo", "ipAddress", "createdAt", "lastActivityAt", "current"],
  properties: {
    id: { type: "string", format: "uuid" },
    deviceInfo: { type: "string", nullable: true },
    ipAddress: { type: "string", nullable: true },
    createdAt: { type: "string", format: "date-time" },
    lastActivityAt: { type: "string", format: "date-time" },
    current: { type: "boolean" },
  },
};

// why: success responses share one envelope so the UI can branch on `success` before reading `data`.
function ok(data: Doc, description: string): Doc {
  return {
    description,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["success", "data"],
          properties: {
            success: { type: "boolean", enum: [true] },
            data,
          },
        },
      },
    },
  };
}

// why: error bodies carry a stable code and never a user-facing sentence.
function fail(description: string, retryAfter = false): Doc {
  return {
    description,
    headers: retryAfter
      ? {
          "Retry-After": {
            description: "ثانیه انتظار، وقتی مقدارش مشخص باشد",
            schema: { type: "string" },
          },
        }
      : undefined,
    content: {
      "application/json": {
        schema: { $ref: "#/components/schemas/ErrorEnvelope" },
      },
    },
  };
}

const csrf = [{ csrfHeader: [] }];
const session = [{ sessionCookie: [] }];
const sessionAndCsrf = [{ sessionCookie: [], csrfHeader: [] }];

const phoneField: Doc = {
  type: "string",
  minLength: 1,
  maxLength: 32,
  example: "09123456789",
  description: "رقم فارسی و عربی و پیشوند +98 پذیرفته می‌شود و به 09XXXXXXXXX نرمال می‌شود",
};

const passwordField: Doc = { type: "string", minLength: 8, maxLength: 128 };
const otpField: Doc = { type: "string", pattern: "^\\d{6}$", example: "123456" };
const captchaField: Doc = { type: "string", minLength: 1, maxLength: 2048 };

// why: Swagger reads one document that lists the HTTP contract without calling Redis or Postgres.
export function authOpenApiDocument(): Doc {
  return {
    openapi: "3.0.3",
    info: {
      title: "Auth and Wallet API",
      version: "1.0.0",
      description:
        "ورود با رمز یا کد یکبارمصرف روی یک حساب، به‌همراه کیف‌پول و شارژ زرین‌پال. پاسخ موفق `{ success: true, data }` و خطا `{ success: false, code }` است. " +
        "درخواست‌های تغییردهنده به کوکی CSRF و هدر `x-csrf-token` با همان مقدار نیاز دارند. " +
        "در development نام کوکی‌ها `session` و `csrf` است و در production `__Host-session` و `__Host-csrf`. " +
        "مسیر رسمی همه APIها با `/api/v1` شروع می‌شود. مسیرهای بدون نسخه فعلاً به همان handlerها rewrite می‌شوند. " +
        "اول `GET /api/v1/auth/csrf` را بزنید و `data.token` را در Authorize قرار دهید. " +
        "مبالغ کیف‌پول رشته ریال هستند.",
    },
    servers: [{ url: "/" }],
    tags: [
      { name: "Docs" },
      { name: "CSRF" },
      { name: "Login" },
      { name: "Session" },
      { name: "Step-up" },
      { name: "Password" },
      { name: "Profile" },
      { name: "Referral" },
      { name: "Wallet" },
      { name: "Payment" },
    ],
    components: {
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "session",
          description: "کوکی HttpOnly نشست. در production نام آن `__Host-session` است.",
        },
        csrfHeader: {
          type: "apiKey",
          in: "header",
          name: "x-csrf-token",
          description: "همان مقداری که کوکی csrf نگه می‌دارد.",
        },
      },
      schemas: {
        ErrorEnvelope: {
          type: "object",
          required: ["success", "code"],
          properties: {
            success: { type: "boolean", enum: [false] },
            code: { type: "string", enum: errorCodes },
          },
        },
        PublicUser: publicUser,
        PasswordPrompt: passwordPrompt,
        Session: sessionRow,
        Wallet: {
          type: "object",
          required: ["id", "displayName", "role"],
          properties: {
            id: { type: "integer" },
            displayName: { type: "string", nullable: true },
            role: { type: "string" },
          },
        },
        WalletBalance: {
          type: "object",
          required: ["teamId", "available", "restricted"],
          properties: {
            teamId: { type: "integer" },
            available: { type: "string", example: "0" },
            restricted: { type: "string", example: "0" },
          },
        },
      },
    },
    paths: {
      "/api/v1/openapi": {
        get: {
          tags: ["Docs"],
          summary: "سند OpenAPI",
          responses: { "200": { description: "سند JSON" } },
        },
      },
      "/api/v1/auth/csrf": {
        get: {
          tags: ["CSRF"],
          summary: "صدور توکن CSRF",
          responses: {
            "200": ok(
              { type: "object", required: ["token"], properties: { token: { type: "string" } } },
              "توکن در بدنه و کوکی غیر HttpOnly",
            ),
            "503": fail("Redis یا سرویس وابسته در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/login/password": {
        post: {
          tags: ["Login"],
          summary: "ورود با رمز",
          description: "حساب جدید نمی‌سازد. شماره ناموجود، رمز غلط، یا حساب بدون رمز همگی INVALID_CREDENTIALS برمی‌گردانند.",
          security: csrf,
          requestBody: jsonBody({
            type: "object",
            required: ["phone", "password"],
            properties: { phone: phoneField, password: passwordField },
          }),
          responses: {
            "200": ok(loginData(), "کوکی نشست تنظیم می‌شود و shouldShow همیشه false است"),
            "400": fail("ورودی نامعتبر"),
            "401": fail("اعتبار ورود نادرست است"),
            "403": fail("CSRF رد شد یا حساب بعد از اثبات هویت مسدود است"),
            "429": fail("محدودیت تلاش", true),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/login/otp/send": {
        post: {
          tags: ["Login"],
          summary: "ارسال کد ورود",
          security: csrf,
          requestBody: jsonBody({
            type: "object",
            required: ["phone"],
            properties: { phone: phoneField, captchaToken: captchaField },
          }),
          responses: {
            "200": ok(accepted(), "ارسال پذیرفته شد"),
            "400": fail("شماره یا کپچا نامعتبر است"),
            "429": fail("سقف ارسال، قفل یا cooldown", true),
            "500": fail("ارسال پیامک ناموفق بود"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/login/otp/verify": {
        post: {
          tags: ["Login"],
          summary: "تأیید کد ورود",
          description: "اگر حسابی نباشد ساخته می‌شود. اگر shouldShow true باشد، قبل از پاسخ روی همان نشست علامت زده می‌شود. referralCode فقط برای حساب تازه اعمال می‌شود.",
          security: csrf,
          requestBody: jsonBody({
            type: "object",
            required: ["phone", "code"],
            properties: {
              phone: phoneField,
              code: otpField,
              referralCode: {
                type: "string",
                minLength: 1,
                maxLength: 16,
                example: "A1B2C",
                description: "کد دعوت اختیاری. حروف کوچک و معادل‌های Crockford مثل I و O پذیرفته می‌شود.",
              },
            },
          }),
          responses: {
            "200": ok(loginData(), "کوکی نشست و تصمیم نمایش پیشنهاد رمز"),
            "400": fail("کد نامعتبر یا منقضی یا کد دعوت نامعتبر"),
            "403": fail("CSRF یا وضعیت حساب بعد از اثبات هویت"),
            "429": fail("قفل کد", true),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/me": {
        get: {
          tags: ["Session"],
          summary: "کاربر نشست جاری",
          security: session,
          responses: {
            "200": ok(
              { type: "object", required: ["user"], properties: { user: { $ref: "#/components/schemas/PublicUser" } } },
              "کاربر ماسک‌شده",
            ),
            "401": fail("نشست نیست"),
            "403": fail("حساب فعال نیست"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/logout": {
        post: {
          tags: ["Session"],
          summary: "خروج از همین دستگاه",
          security: sessionAndCsrf,
          responses: {
            "200": ok(flag("loggedOut"), "کوکی نشست پاک می‌شود"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF رد شد"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/logout-all": {
        post: {
          tags: ["Session"],
          summary: "خروج از همه دستگاه‌ها",
          description: "به تأیید تازه (step-up) در ۱۵ دقیقه اخیر نیاز دارد.",
          security: sessionAndCsrf,
          responses: {
            "200": ok(flag("loggedOut"), "همه نشست‌ها باطل و کوکی پاک می‌شود"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF یا STEP_UP_REQUIRED"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/sessions": {
        get: {
          tags: ["Session"],
          summary: "فهرست نشست‌های زنده",
          security: session,
          responses: {
            "200": ok(
              {
                type: "object",
                required: ["sessions"],
                properties: { sessions: { type: "array", items: { $ref: "#/components/schemas/Session" } } },
              },
              "فقط نشست‌هایی که Redis هنوز زنده می‌داند",
            ),
            "401": fail("نشست نیست"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/sessions/{id}": {
        delete: {
          tags: ["Session"],
          summary: "باطل کردن یک نشست دیگر",
          description: "حذف نشست جاری ممنوع است و به step-up نیاز دارد.",
          security: sessionAndCsrf,
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } },
          ],
          responses: {
            "200": ok(flag("revoked"), "نشست حذف شد"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF، step-up، یا حذف نشست جاری"),
            "404": fail("نشست پیدا نشد"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/step-up/otp/send": {
        post: {
          tags: ["Step-up"],
          summary: "ارسال کد تأیید تازه",
          description: "شماره از حساب نشست خوانده می‌شود و شماره داخل بدنه نادیده گرفته می‌شود.",
          security: sessionAndCsrf,
          requestBody: jsonBody({
            type: "object",
            properties: { captchaToken: captchaField },
          }),
          responses: {
            "200": ok(accepted(), "کد به شماره خود حساب فرستاده شد"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF رد شد"),
            "429": fail("سقف ارسال", true),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/step-up/verify": {
        post: {
          tags: ["Step-up"],
          summary: "تأیید تازه و چرخش توکن",
          security: sessionAndCsrf,
          requestBody: jsonBody({
            oneOf: [
              {
                type: "object",
                required: ["method", "code"],
                properties: { method: { type: "string", enum: ["otp"] }, code: otpField },
              },
              {
                type: "object",
                required: ["method", "password"],
                properties: { method: { type: "string", enum: ["password"] }, password: passwordField },
              },
            ],
          }),
          responses: {
            "200": ok(flag("verified"), "کوکی نشست با توکن جدید عوض می‌شود"),
            "400": fail("کد نامعتبر"),
            "401": fail("رمز نادرست یا نشست نیست"),
            "403": fail("CSRF رد شد"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/password/set": {
        post: {
          tags: ["Password"],
          summary: "تعیین رمز اولیه",
          description: "فقط وقتی passwordHash خالی است و نشست تازه تأیید شده باشد.",
          security: sessionAndCsrf,
          requestBody: jsonBody({
            type: "object",
            required: ["newPassword"],
            properties: { newPassword: passwordField },
          }),
          responses: {
            "200": ok(flag("passwordSet"), "رمز ذخیره شد"),
            "400": fail("رمز رد شد"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF یا STEP_UP_REQUIRED"),
            "409": fail("رمز از قبل تنظیم شده"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/password/change": {
        post: {
          tags: ["Password"],
          summary: "تغییر رمز",
          description: "رمز فعلی همان اثبات تازه است. نشست‌های دیگر باطل می‌شوند و توکن همین نشست می‌چرخد.",
          security: sessionAndCsrf,
          requestBody: jsonBody({
            type: "object",
            required: ["currentPassword", "newPassword"],
            properties: { currentPassword: passwordField, newPassword: passwordField },
          }),
          responses: {
            "200": ok(flag("passwordChanged"), "کوکی جدید تنظیم می‌شود"),
            "400": fail("رمز جدید رد شد"),
            "401": fail("رمز فعلی نادرست است"),
            "403": fail("CSRF رد شد"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/password/forgot": {
        post: {
          tags: ["Password"],
          summary: "درخواست بازیابی رمز",
          description: "پاسخ همیشه accepted است و وجود حساب را لو نمی‌دهد.",
          security: csrf,
          requestBody: jsonBody({
            type: "object",
            required: ["phone"],
            properties: { phone: phoneField, captchaToken: captchaField },
          }),
          responses: {
            "200": ok(accepted(), "درخواست پذیرفته شد"),
            "400": fail("ورودی نامعتبر"),
            "403": fail("CSRF رد شد"),
            "429": fail("سقف ارسال", true),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/password/reset": {
        post: {
          tags: ["Password"],
          summary: "بازیابی رمز در دو مرحله",
          description: "مرحله verify یک resetToken می‌دهد. مرحله confirm رمز را می‌گذارد، همه نشست‌ها را باطل می‌کند و وارد حساب نمی‌شود.",
          security: csrf,
          requestBody: jsonBody({
            oneOf: [
              {
                type: "object",
                required: ["step", "phone", "code"],
                properties: {
                  step: { type: "string", enum: ["verify"] },
                  phone: phoneField,
                  code: otpField,
                },
              },
              {
                type: "object",
                required: ["step", "resetToken", "newPassword"],
                properties: {
                  step: { type: "string", enum: ["confirm"] },
                  resetToken: { type: "string", minLength: 20, maxLength: 256 },
                  newPassword: passwordField,
                },
              },
            ],
          }),
          responses: {
            "200": ok(
              {
                oneOf: [
                  { type: "object", required: ["resetToken"], properties: { resetToken: { type: "string" } } },
                  { type: "object", required: ["reset"], properties: { reset: { type: "boolean", enum: [true] } } },
                ],
              },
              "توکن بازیابی یا پایان تغییر رمز",
            ),
            "400": fail("کد، توکن یا رمز نامعتبر است"),
            "403": fail("CSRF یا وضعیت حساب"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/password/prompt-dismiss": {
        post: {
          tags: ["Password"],
          summary: "بعداً برای پیشنهاد رمز",
          description: "مدت snooze از کلاینت خوانده نمی‌شود و ۳۰ روز سمت سرور نوشته می‌شود.",
          security: sessionAndCsrf,
          responses: {
            "200": ok(flag("dismissed"), "پیشنهاد به تعویق افتاد"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF رد شد"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/auth/profile": {
        patch: {
          tags: ["Profile"],
          summary: "به‌روزرسانی نام",
          security: sessionAndCsrf,
          requestBody: jsonBody({
            type: "object",
            required: ["fullName"],
            properties: { fullName: { type: "string", maxLength: 120 } },
          }),
          responses: {
            "200": ok(
              { type: "object", required: ["user"], properties: { user: { $ref: "#/components/schemas/PublicUser" } } },
              "رشته خالی نام را پاک می‌کند",
            ),
            "400": fail("ورودی نامعتبر"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF رد شد"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/referrals": {
        get: {
          tags: ["Referral"],
          summary: "کد دعوت کاربر جاری",
          security: session,
          responses: {
            "200": ok(
              {
                type: "object",
                required: ["referral"],
                properties: {
                  referral: {
                    type: "object",
                    required: ["referralCode", "referredById", "inviteCount"],
                    properties: {
                      referralCode: { type: "string", example: "A1B2C" },
                      referredById: { type: "integer", nullable: true },
                      inviteCount: { type: "integer", example: 0 },
                    },
                  },
                },
              },
              "کد دعوت، معرف، و تعداد دعوت‌شده‌ها",
            ),
            "401": fail("نشست نیست"),
            "403": fail("حساب فعال نیست"),
            "503": fail("سرویس امنیتی در دسترس نیست", true),
          },
        },
      },
      "/api/v1/wallets": {
        get: {
          tags: ["Wallet"],
          summary: "فهرست کیف‌پول‌ها",
          security: session,
          responses: {
            "200": ok(
              { type: "object", required: ["wallets"], properties: { wallets: { type: "array", items: { $ref: "#/components/schemas/Wallet" } } } },
              "کیف‌پول‌های عضویت فعال",
            ),
            "401": fail("نشست نیست"),
          },
        },
        post: {
          tags: ["Wallet"],
          summary: "ساخت کیف‌پول",
          security: sessionAndCsrf,
          requestBody: jsonBody({
            type: "object",
            required: ["displayName"],
            properties: { displayName: { type: "string", minLength: 1, maxLength: 120 } },
          }),
          responses: {
            "201": ok({ type: "object", required: ["wallet"], properties: { wallet: { $ref: "#/components/schemas/Wallet" } } }, "کیف ساخته شد"),
            "400": fail("ورودی نامعتبر"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF رد شد"),
          },
        },
      },
      "/api/v1/wallets/{id}": {
        get: {
          tags: ["Wallet"],
          summary: "موجودی کیف‌پول",
          security: session,
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
          responses: {
            "200": ok(
              { type: "object", required: ["balance"], properties: { balance: { $ref: "#/components/schemas/WalletBalance" } } },
              "آخرین available_balance_after",
            ),
            "401": fail("نشست نیست"),
            "404": fail("کیف پیدا نشد"),
          },
        },
      },
      "/api/v1/wallets/{id}/transactions": {
        get: {
          tags: ["Wallet"],
          summary: "دفترکل کیف‌پول",
          security: session,
          parameters: [
            { name: "id", in: "path", required: true, schema: { type: "integer" } },
            { name: "limit", in: "query", required: false, schema: { type: "integer", minimum: 1, maximum: 100 } },
          ],
          responses: {
            "200": ok({ type: "object", required: ["transactions"], properties: { transactions: { type: "array" } } }, "ردیف‌های جدیدتر اول"),
            "401": fail("نشست نیست"),
            "404": fail("کیف پیدا نشد"),
          },
        },
      },
      "/api/v1/wallets/{id}/refunds": {
        get: {
          tags: ["Wallet"],
          summary: "فهرست درخواست بازپرداخت",
          security: session,
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
          responses: {
            "200": ok({ type: "object", required: ["refunds"], properties: { refunds: { type: "array" } } }, "کارت ماسک‌شده"),
            "401": fail("نشست نیست"),
            "403": fail("مالک نیست"),
          },
        },
        post: {
          tags: ["Wallet"],
          summary: "درخواست بازپرداخت دستی",
          security: sessionAndCsrf,
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
          requestBody: jsonBody({
            type: "object",
            required: ["transactionId", "cardNumber"],
            properties: {
              transactionId: { type: "integer" },
              cardNumber: { type: "string", pattern: "^\\d{16}$" },
            },
          }),
          responses: {
            "201": ok({ type: "object", required: ["refund"], properties: { refund: { type: "object" } } }, "درخواست ثبت شد"),
            "400": fail("کارت یا ورودی نامعتبر"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF یا مالک نبودن"),
            "409": fail("قبلاً ثبت شده یا تراکنش مجاز نیست"),
          },
        },
      },
      "/api/v1/payments/zarinpal/initiate": {
        post: {
          tags: ["Payment"],
          summary: "شروع شارژ زرین‌پال",
          security: sessionAndCsrf,
          requestBody: jsonBody({
            type: "object",
            required: ["amount", "description"],
            properties: {
              amount: { type: "integer", minimum: 1000, description: "مبلغ به ریال" },
              description: { type: "string", maxLength: 500 },
              teamId: { type: "integer" },
            },
          }),
          responses: {
            "200": ok(
              {
                type: "object",
                required: ["attemptId", "paymentUrl"],
                properties: { attemptId: { type: "integer" }, paymentUrl: { type: "string" } },
              },
              "آدرس StartPay",
            ),
            "400": fail("مبلغ یا توضیح نامعتبر"),
            "401": fail("نشست نیست"),
            "403": fail("CSRF یا مالک نبودن کیف"),
            "429": fail("محدودیت نرخ", true),
            "502": fail("درگاه رد کرد"),
            "503": fail("درگاه در دسترس نیست", true),
          },
        },
      },
      "/api/v1/payments/zarinpal/reverse": {
        post: {
          tags: ["Payment"],
          summary: "برگشت شارژ تا ۳۰ دقیقه",
          security: sessionAndCsrf,
          requestBody: jsonBody({
            type: "object",
            required: ["transactionId"],
            properties: { transactionId: { type: "integer" } },
          }),
          responses: {
            "200": ok(
              { type: "object", required: ["reversed", "pending"], properties: { reversed: { type: "boolean" }, pending: { type: "boolean" } } },
              "ریورس انجام شد یا در انتظار ماند",
            ),
            "401": fail("نشست نیست"),
            "403": fail("CSRF یا مالک نبودن"),
            "409": fail("مجاز نیست، موجودی کافی نیست، یا قبلاً برگشت خورده"),
            "502": fail("درگاه رد کرد"),
          },
        },
      },
      "/api/v1/payment/callback/zarinpal": {
        get: {
          tags: ["Payment"],
          summary: "بازگشت از زرین‌پال",
          parameters: [
            { name: "Authority", in: "query", schema: { type: "string" } },
            { name: "Status", in: "query", schema: { type: "string" } },
            { name: "sig", in: "query", schema: { type: "string" } },
          ],
          responses: {
            "302": { description: "ریدایرکت به APP_URL با payment و code" },
            "429": fail("محدودیت نرخ", true),
          },
        },
      },
    },
  };
}

// why: request bodies are JSON only, matching the route parsers.
function jsonBody(schema: Doc): Doc {
  return { required: true, content: { "application/json": { schema } } };
}

// why: login responses always include the masked user and the server-owned prompt flag.
function loginData(): Doc {
  return {
    type: "object",
    required: ["user", "passwordPrompt"],
    properties: {
      user: { $ref: "#/components/schemas/PublicUser" },
      passwordPrompt: { $ref: "#/components/schemas/PasswordPrompt" },
    },
  };
}

// why: several commands answer with a single boolean flag.
function flag(name: string): Doc {
  return {
    type: "object",
    required: [name],
    properties: { [name]: { type: "boolean", enum: [true] } },
  };
}

// why: send and forgot share the same accepted acknowledgement.
function accepted(): Doc {
  return flag("accepted");
}
