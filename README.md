# احراز هویت و کیف‌پول

سرویس API برای ورود با شماره موبایل ایرانی و رمز عبور، یا کد یکبارمصرف، به‌همراه کیف‌پول چندگانه و شارژ زرین‌پال. رابط کاربری داخل این مخزن نیست. جزئیات نصب، مهاجرت، Nginx، پشتیبان‌گیری و چرخش کلیدها در [docs/auth.md](docs/auth.md) است. سندباکس، cutover و ثبت IP درگاه در [docs/wallet.md](docs/wallet.md) است.

```bash
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

سند API در [http://localhost:3000/docs](http://localhost:3000/docs) و JSON آن در `/api/v1/openapi` است. مسیر رسمی APIها `/api/v1/...` است.

PostgreSQL و Redis فقط روی localhost بالا می‌آیند:

```bash
docker compose up -d
```
