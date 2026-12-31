# احراز هویت و ثبت‌نام

یک حساب با شماره نرمال‌شده `09XXXXXXXXX`. ورود با رمز، یا با کد یکبارمصرف. اگر حسابی نباشد، تأیید OTP یک حساب `ACTIVE` بدون رمز می‌سازد. ورود با رمز هرگز حساب نمی‌سازد.

هر کاربر یک `referralCode` پنج‌کاراکتری از الفبای Crockford Base32 دارد (`0123456789ABCDEFGHJKMNPQRSTVWXYZ`؛ بدون `I` `L` `O` `U`). نویسه تکراری مجاز است. ورودی دعوت حروف کوچک و معادل‌های `I`/`L`→`1` و `O`→`0` را می‌پذیرد. اگر تأیید OTP حساب تازه بسازد و `referralCode` معتبر باشد، `referredById` همان معرف ذخیره می‌شود. حساب موجود معرف را عوض نمی‌کند. `GET /api/v1/referrals` کد خود کاربر، `referredById` و تعداد دعوت‌شده‌ها را برمی‌گرداند. پاداش ریفرال در این مرحله وجود ندارد.

## راه‌اندازی محلی

1. `docker compose up -d` برای PostgreSQL 18.4 و Redis 8. هر دو فقط روی `127.0.0.1` گوش می‌دهند.
2. `.env.example` را به `.env` کپی کنید و secretها را جداگانه بسازید:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

3. `npm install`، سپس `npx prisma generate` و `npx prisma migrate deploy`.
4. `npm run dev`. در حالت توسعه درایور SMS برابر `mock` است و کد را در لاگ سرور چاپ می‌کند. این درایور در `NODE_ENV=production` اصلاً ساخته نمی‌شود. در تست، کد فقط در حافظه می‌ماند و در لاگ نوشته نمی‌شود.

## مهاجرت

مهاجرت‌ها در `prisma/migrations` هستند. آدرس دیتابیس در `prisma7.config.ts` است، نه در `schema.prisma`. محدودیت `CHECK (phone ~ '^09[0-9]{9}$')` داخل SQL مهاجرت است. در production از `db push` استفاده نکنید.

## چرخش کلیدها

- `SESSION_HMAC_SECRET`: فقط HMAC توکن نشست. با چرخش، همه نشست‌های فعال بی‌اعتبار می‌شوند چون هش کوکی دیگر پیدا نمی‌شود. کاربران باید دوباره وارد شوند.
- `CSRF_SIGNING_SECRET`: فقط امضای CSRF. با چرخش، توکن‌های باز بی‌اعتبار می‌شوند. یک بار تازه کردن صفحه توکن جدید می‌گیرد. نشست‌ها می‌مانند.
- `OTP_HMAC_SECRET`: کدهای OTP و توکن بازیابی باز بی‌اعتبار می‌شوند. نشست‌ها می‌مانند.
- `PAYMENT_CALLBACK_HMAC_SECRET`: امضای کال‌بک زرین‌پال.
- `REFUND_CARD_SECRET`: رمزنگاری شماره کارت بازپرداخت. با چرخش، ردیف‌های قبلی دیگر باز نمی‌شوند مگر با کلید قبلی.
- `TRUSTED_PROXY_SECRET`: در production اجباری است. فقط پروکسی که هدر `X-Proxy-Auth` را با همین مقدار می‌فرستد می‌تواند IP کلاینت را تعیین کند.

این مقدارها باید مستقل باشند. یکی را برای کار دیگری استفاده نکنید. هیچ‌کدام نباید با پیشوند `NEXT_PUBLIC_` به مرورگر بروند.

## پیامک

`SmsProvider.sendOtp` دو پیاده‌سازی دارد:

- `mock` برای توسعه.
- `http` با `SMS_PROVIDER_BASE_URL`، `SMS_PROVIDER_API_KEY` و `SMS_SENDER_NUMBER`. درخواست `POST` با `Authorization: Bearer` و بدنه JSON شامل `to`، `sender`، `purpose`، `text` و `expiresInSeconds` است. مهلت درخواست ۸ ثانیه است. کد در لاگ production نوشته نمی‌شود.

اگر درگاه پاسخ موفق ندهد، OTP ورود ذخیره نمی‌شود و کلاینت `SMS_SEND_FAILED` می‌گیرد. در بازیابی رمز، خطای درگاه به کاربر به‌صورت پاسخ عمومی برمی‌گردد تا وجود حساب لو نرود.

## استقرار

Next با `output: "standalone"` پشت Nginx و یک process manager اجرا می‌شود. پورت Next عمومی نیست.

نمونه Nginx:

```nginx
server {
  listen 443 ssl;
  server_name app.example.com;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Proxy-Auth "همان مقدار TRUSTED_PROXY_SECRET";
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

`TRUSTED_PROXY_IP_HEADER` باید همان هدری باشد که Nginx خودش می‌نویسد، پیش‌فرض `x-real-ip`. هدرهای دیگر مثل `X-Forwarded-For` خوانده نمی‌شوند. اگر `TRUSTED_PROXY_SECRET` تنظیم شده باشد، بدون `X-Proxy-Auth` درست، IP برابر `unknown` می‌شود. در development اگر secret خالی باشد، هدر IP مستقیم پذیرفته می‌شود.

`/docs` و `/api/v1/openapi` در production پیش‌فرض خاموش‌اند. برای باز کردن موقت `DOCS_ENABLED=true` بگذارید.

Redis باید AOF و `maxmemory-policy noeviction` داشته باشد. PostgreSQL و Redis فقط روی شبکه داخلی.

سلامت Redis:

```bash
npm run redis:health
```

پاکسازی روزانه:

```bash
npm run cleanup:auth
```

نمونه cron:

```cron
15 3 * * * cd /opt/app && /usr/bin/npm run cleanup:auth >> /var/log/auth-cleanup.log 2>&1
```

نشست‌هایی که `expiresAt` یا `revokedAt` آن‌ها بیش از ۳۰ روز گذشته حذف می‌شوند. لاگ ممیزی بعد از `AUDIT_RETENTION_DAYS` (پیش‌فرض ۹۰، بازه ۹۰ تا ۱۸۰) حذف می‌شود.

## پشتیبان PostgreSQL

هر روز، فقط از ماشین خود دیتابیس:

```bash
pg_dump "$DATABASE_URL" --format=custom --file "/var/backups/auth-$(date +%F).dump"
```

بازیابی:

```bash
pg_restore --clean --if-exists --dbname "$DATABASE_URL" /var/backups/auth-YYYY-MM-DD.dump
```

فایل دامپ را خارج از سرور کپی کنید. Redis منبع زنده نشست است و با AOF دوام می‌آورد؛ منبع حساب و ممیزی PostgreSQL است. از دست رفتن Redis کاربران را خارج می‌کند، ولی حساب‌ها را پاک نمی‌کند.

## رفتار قطع سرویس

اگر Redis در دسترس نباشد، مسیرهای احراز هویت `503` با `code: SERVICE_UNAVAILABLE` و `Retry-After` برمی‌گردانند. کوکی پاک نمی‌شود و پیام «نشست منقضی شده» داده نمی‌شود. کلاینت این متن را نشان می‌دهد: «سرویس موقتاً در دسترس نیست. لطفاً چند دقیقه دیگر دوباره تلاش کنید.»

## خارج از محدوده

نقش و دسترسی، تغییر شماره، حذف حساب، مقابله با تعویض سیم‌کارت، و پذیرش قوانین پیاده‌سازی نشده‌اند.

## چک‌لیست امنیت

- secretها جدا و طولانی هستند و مقدار نمونه `replace-with-` در production رد می‌شود.
- ورود با رمز برای شماره ناموجود، حساب بدون رمز، و رمز غلط همان `INVALID_CREDENTIALS` را برمی‌گرداند.
- تلاش ناموفق رمز در ورود، تغییر رمز، و step-up رمز روی یک شمارنده قفل حساب می‌شود.
- بدنه JSON حداکثر ۱۶ کیلوبایت است.
- رمز با Argon2id ذخیره می‌شود. OTP، توکن نشست و توکن بازیابی فقط به‌صورت HMAC در Redis هستند.
- شماره در ممیزی ماسک می‌شود.
- محدودیت نرخ و نشست در Redis است، نه در حافظه پروسه.
- CSRF با `CSRF_SIGNING_SECRET` امضا می‌شود و `Origin` یا `Referer` هم چک می‌شود.
- حساب `SUSPENDED` و `DISABLED` فقط بعد از اثبات هویت این وضعیت را می‌بینند.
- آماده production اعلام نمی‌شود مگر تست یکپارچه روی PostgreSQL و Redis واقعی سبز شده باشد.

## تست

```bash
npm test
npm run test:integration
```

تست یکپارچه به Docker نیاز دارد و اگر `docker info` شکست بخورد اجرا نمی‌شود. تست واحد قطع Redis به پورت بسته‌شده وصل می‌شود و نباید ادعای ارسال کد داشته باشد.
