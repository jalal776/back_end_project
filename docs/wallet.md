# کیف‌پول و زرین‌پال

هر کاربر چند کیف‌پول می‌سازد. موجودی از آخرین ردیف دفترکل خوانده می‌شود. شارژ فقط بعد از verify سمت سرور به دفترکل اضافه می‌شود.

## سندباکس

تا وقتی پذیرنده ثبت‌نام نکرده:

- `ZARINPAL_SANDBOX=true`
- `ZARINPAL_MERCHANT_ID` یک UUID دلخواه
- همهٔ درخواست‌ها، StartPay و reverse روی `https://sandbox.zarinpal.com`
- authority سندباکس با `S` شروع می‌شود

حداقل شارژ ۱۰۰۰ ریال است. واحد ذخیره و ارسال `IRR` است.

`PAYMENT_CALLBACK_BASE_URL` باید برای زرین‌پال قابل دسترس باشد. در توسعه محلی معمولاً به تونل یا دامنه عمومی نیاز است. کال‌بک:

`{PAYMENT_CALLBACK_BASE_URL}/api/v1/payment/callback/zarinpal?sig=...`

زرین‌پال کال‌بک را با GET برمی‌گرداند، بنابراین `sig` در query string است. لاگ دسترسی نباید query string این مسیر را نگه دارد. پاسخ‌ها `Referrer-Policy: no-referrer` دارند.

بعد از پرداخت، مرورگر به `APP_URL` با `payment=success|failed` و `code` برمی‌گردد.

## cutover

بعد از ثبت‌نام در [زرین‌پال](https://next.zarinpal.com/auth/register?ref_id=1tjG3k):

1. `ZARINPAL_MERCHANT_ID` را با مرچنت ۳۶ کاراکتری صادرشده عوض کنید.
2. `ZARINPAL_SANDBOX=false` بگذارید تا میزبان `https://payment.zarinpal.com` شود.
3. در تنظیمات درگاه IP همین سرور را ثبت کنید. بدون آن درخواست ممکن است `-10` و reverse ممکن است `-62` بدهد.
4. authority تولید با `A` شروع می‌شود. authority سندباکس در حالت تولید verify و credit نمی‌شود.

در production مقدار `ZARINPAL_SANDBOX` باید دقیقاً `true` یا `false` باشد.

## کلیدها

`PAYMENT_CALLBACK_HMAC_SECRET` و `REFUND_CARD_SECRET` باید حداقل ۳۲ کاراکتر باشند و با بقیه secretها فرق کنند. در ریپو commit نشوند.

## بازیابی کال‌بک

اگر خریدار پرداخت کند و به کال‌بک نرسد:

```bash
npm run reconcile:payments
```

این کار فهرست `unVerified` را می‌گیرد و برای authority منطبق با تلاش pending همان مسیر verify و credit را اجرا می‌کند. `inquiry` موجودی را تغییر نمی‌دهد.

## reverse و refund

Reverse فقط برای `gateway_credit` موفق، تا ۳۰ دقیقه، و فقط توسط owner همان کیف است. ردیف credit پاک نمی‌شود؛ یک ردیف `reverse` منفی اضافه می‌شود.

Refund دستی یک ردیف `refund_requests` است، نه شارژ دوباره. شماره کارت با AES-256-GCM و `REFUND_CARD_SECRET` ذخیره می‌شود و در فهرست فقط ۶ رقم اول و ۴ رقم آخر دیده می‌شود. ردیف‌های قدیمی ۱۶ رقمی هنوز خوانده می‌شوند.
