import { z } from "zod";

const PLACEHOLDER = /^replace-with-/;

const secretSchema = z
  .string()
  .min(32)
  .regex(/^[A-Za-z0-9_-]+$/)
  .refine((value) => !PLACEHOLDER.test(value), "Secret is still a placeholder");

const optionalSecret = z.union([secretSchema, z.literal("")]).optional().default("");

const intField = (fallback: number, min: number, max: number) =>
  z
    .string()
    .optional()
    .transform((value, ctx) => {
      if (value === undefined || value.trim() === "") return fallback;
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Invalid integer" });
        return z.NEVER;
      }
      return parsed;
    });

const envSchema = z
  .object({
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1),
    SESSION_HMAC_SECRET: secretSchema,
    CSRF_SIGNING_SECRET: secretSchema,
    OTP_HMAC_SECRET: secretSchema,
    SMS_PROVIDER_DRIVER: z.enum(["mock", "http"]).default("mock"),
    SMS_PROVIDER_API_KEY: z.string().optional().default(""),
    SMS_PROVIDER_BASE_URL: z.string().optional().default(""),
    SMS_SENDER_NUMBER: z.string().optional().default(""),
    APP_URL: z.string().url(),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    TRUSTED_PROXY_IP_HEADER: z.string().min(1).default("x-real-ip"),
    TRUSTED_PROXY_SECRET: optionalSecret,
    DOCS_ENABLED: z.enum(["true", "false"]).optional(),
    OTP_TTL_SECONDS: intField(120, 30, 600),
    OTP_RESEND_COOLDOWN_SECONDS: intField(60, 10, 300),
    OTP_MAX_ATTEMPTS: intField(5, 1, 10),
    OTP_MAX_SENDS_PER_WINDOW: intField(3, 1, 20),
    OTP_SEND_WINDOW_SECONDS: intField(900, 60, 86_400),
    OTP_FAIL_24H_MAX: intField(15, 1, 100),
    SESSION_IDLE_SECONDS: intField(1_800, 60, 86_400),
    SESSION_ABSOLUTE_SECONDS: intField(2_592_000, 3_600, 7_776_000),
    SESSION_MAX_CONCURRENT: intField(10, 1, 50),
    STEP_UP_FRESHNESS_SECONDS: intField(900, 60, 86_400),
    PASSWORD_FAIL_MAX_PER_PHONE: intField(5, 1, 50),
    PASSWORD_FAIL_MAX_PER_IP: intField(20, 1, 200),
    PASSWORD_FAIL_WINDOW_SECONDS: intField(900, 60, 86_400),
    SMS_DAILY_CAP_GLOBAL: intField(1_000, 1, 1_000_000),
    SMS_DAILY_CAP_PER_PHONE: intField(10, 1, 100),
    PASSWORD_PROMPT_SNOOZE_DAYS: intField(30, 1, 90),
    AUDIT_RETENTION_DAYS: intField(90, 90, 180),
    ARGON2_MEMORY_KIB: intField(19_456, 8_192, 1_048_576),
    ARGON2_TIME_COST: intField(2, 1, 10),
    ARGON2_PARALLELISM: intField(1, 1, 4),
    RESET_TOKEN_TTL_SECONDS: intField(600, 60, 1_800),
    CAPTCHA_AFTER_SENDS: intField(2, 0, 20),
    CAPTCHA_ENABLED: z.enum(["true", "false"]).optional(),
    TURNSTILE_SECRET_KEY: z.string().optional().default(""),
    TURNSTILE_SITE_KEY: z.string().optional().default(""),
    ZARINPAL_MERCHANT_ID: z.string().uuid(),
    ZARINPAL_SANDBOX: z.enum(["true", "false"]).optional(),
    PAYMENT_CALLBACK_HMAC_SECRET: secretSchema,
    REFUND_CARD_SECRET: secretSchema,
    PAYMENT_CALLBACK_BASE_URL: z.string().url(),
    PAYMENT_INITIATE_MAX_PER_WINDOW: intField(10, 1, 100),
    PAYMENT_CALLBACK_MAX_PER_WINDOW: intField(60, 1, 1_000),
    PAYMENT_RATE_WINDOW_SECONDS: intField(900, 60, 86_400),
  })
  .superRefine((value, ctx) => {
    const secrets = [
      value.SESSION_HMAC_SECRET,
      value.CSRF_SIGNING_SECRET,
      value.OTP_HMAC_SECRET,
      value.PAYMENT_CALLBACK_HMAC_SECRET,
      value.REFUND_CARD_SECRET,
    ];
    if (value.TRUSTED_PROXY_SECRET) secrets.push(value.TRUSTED_PROXY_SECRET);
    if (new Set(secrets).size !== secrets.length) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Auth secrets must be distinct" });
    }
    if (value.NODE_ENV === "production" && value.ZARINPAL_SANDBOX === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "ZARINPAL_SANDBOX must be true or false in production" });
    }
    if (value.NODE_ENV === "production" && !value.TRUSTED_PROXY_SECRET) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "TRUSTED_PROXY_SECRET is required in production" });
    }
    if (value.NODE_ENV === "production" && value.SMS_PROVIDER_DRIVER === "mock") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Mock SMS is blocked in production" });
    }
    if (value.SMS_PROVIDER_DRIVER === "http") {
      if (!value.SMS_PROVIDER_BASE_URL || !value.SMS_PROVIDER_API_KEY || !value.SMS_SENDER_NUMBER) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: "HTTP SMS provider is not configured" });
      }
    }
  });

type ParsedEnv = z.infer<typeof envSchema>;
export type Env = Omit<ParsedEnv, "CAPTCHA_ENABLED" | "ZARINPAL_SANDBOX" | "DOCS_ENABLED"> & {
  CAPTCHA_ENABLED: boolean;
  ZARINPAL_SANDBOX: boolean;
  DOCS_ENABLED: boolean;
};

let cached: Env | null = null;

// why: startup and tests need the same rules, including the placeholder and distinct-secret checks.
export function parseEnv(source: Record<string, string | undefined>): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((issue) => issue.path.join(".") || issue.message);
    throw new Error(`Invalid environment: ${issues.join("; ")}`);
  }
  const captchaDefault = parsed.data.NODE_ENV === "production";
  const captchaEnabled =
    parsed.data.CAPTCHA_ENABLED === undefined ? captchaDefault : parsed.data.CAPTCHA_ENABLED === "true";
  const sandboxEnabled = parsed.data.ZARINPAL_SANDBOX === undefined ? true : parsed.data.ZARINPAL_SANDBOX === "true";
  const docsDefault = parsed.data.NODE_ENV !== "production";
  const docsEnabled = parsed.data.DOCS_ENABLED === undefined ? docsDefault : parsed.data.DOCS_ENABLED === "true";
  return {
    ...parsed.data,
    TRUSTED_PROXY_IP_HEADER: parsed.data.TRUSTED_PROXY_IP_HEADER.toLowerCase(),
    CAPTCHA_ENABLED: captchaEnabled,
    ZARINPAL_SANDBOX: sandboxEnabled,
    DOCS_ENABLED: docsEnabled,
  };
}

// why: route handlers share one validated config instead of rereading process.env.
export function getEnv(): Env {
  if (!cached) cached = parseEnv(process.env);
  return cached;
}

// why: integration tests point the process at a fresh database without keeping the old config.
export function resetEnvCache(): void {
  cached = null;
}
