// why: the dashboard opens even when the user has not chosen a password yet.
export default function DashboardPage() {
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 text-start">
      <h1 className="text-2xl font-semibold">داشبورد</h1>
      <p className="mt-2 text-[var(--muted)]">ورود انجام شد. تعیین رمز اختیاری است و از بخش حساب هم ممکن است.</p>
    </section>
  );
}
