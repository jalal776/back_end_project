const MESSAGES: Record<string, string> = {
  INVALID_INPUT: "اطلاعات واردشده معتبر نیست.",
  INVALID_PHONE: "شماره موبایل معتبر نیست.",
  INVALID_CREDENTIALS: "شماره یا رمز عبور نادرست است.",
  PASSWORD_LOGIN_UNAVAILABLE: "برای این شماره هنوز رمزی تعیین نشده است. با کد یکبارمصرف وارد شوید.",
  UNAUTHENTICATED: "نشست شما پایان یافته است. دوباره وارد شوید.",
  ACCOUNT_SUSPENDED: "این حساب معلق شده است.",
  ACCOUNT_DISABLED: "این حساب غیرفعال شده است.",
  STEP_UP_REQUIRED: "برای ادامه باید هویت خود را دوباره تأیید کنید.",
  CSRF_REJECTED: "درخواست رد شد. صفحه را تازه‌سازی کنید.",
  CANNOT_REVOKE_CURRENT_SESSION: "برای پایان‌دادن به همین نشست از خروج استفاده کنید.",
  OTP_EXPIRED: "کد منقضی شده است. کد جدید بگیرید.",
  OTP_INVALID: "کد واردشده نادرست است.",
  PASSWORD_REJECTED: "این رمز قابل قبول نیست. دست‌کم ۸ نویسه انتخاب کنید و از رمزهای خیلی رایج استفاده نکنید.",
  CURRENT_PASSWORD_INVALID: "رمز فعلی نادرست است.",
  RESET_TOKEN_INVALID: "درخواست بازیابی نامعتبر یا منقضی شده است.",
  CAPTCHA_REQUIRED: "لطفاً تأیید امنیتی را کامل کنید.",
  CAPTCHA_FAILED: "تأیید امنیتی ناموفق بود.",
  SESSION_NOT_FOUND: "این نشست پیدا نشد.",
  PASSWORD_ALREADY_SET: "برای این حساب قبلاً رمز تعیین شده است.",
  RESEND_COOLDOWN: "کمی بعد می‌توانید دوباره کد بگیرید.",
  RATE_LIMITED: "تلاش‌های زیادی انجام شده است. کمی بعد دوباره تلاش کنید.",
  OTP_LOCKED: "به‌خاطر تلاش‌های ناموفق، موقتاً امکان تأیید کد نیست.",
  SMS_CAP_EXCEEDED: "سقف ارسال پیامک پر شده است. بعداً دوباره تلاش کنید.",
  SMS_SEND_FAILED: "ارسال پیامک انجام نشد. دوباره تلاش کنید.",
  SERVICE_UNAVAILABLE: "سرویس موقتاً در دسترس نیست. لطفاً چند دقیقه دیگر دوباره تلاش کنید.",
  INTERNAL: "خطای داخلی رخ داد. دوباره تلاش کنید.",
};

// why: the API returns codes, and Persian copy stays on the client.
export function faMessage(code: string): string {
  return MESSAGES[code] ?? MESSAGES.INTERNAL;
}
