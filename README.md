# احراز هویت

اپ Next.js برای ورود با شماره موبایل ایرانی و رمز عبور، یا کد یکبارمصرف. جزئیات نصب، مهاجرت، Nginx، پشتیبان‌گیری و چرخش کلیدها در [docs/auth.md](docs/auth.md) است.

```bash
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

سند API در [http://localhost:3000/docs](http://localhost:3000/docs) و JSON آن در `/api/openapi` است.

PostgreSQL و Redis فقط روی localhost بالا می‌آیند:

```bash
docker compose up -d
```
