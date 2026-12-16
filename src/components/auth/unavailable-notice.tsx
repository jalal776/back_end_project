import { faMessage } from "@/lib/client/messages";

// why: a Redis outage is a temporary state and must not look like a signed-out session.
export function UnavailableNotice() {
  return (
    <main className="mx-auto flex min-h-screen max-w-lg items-center px-4">
      <section role="status" className="w-full rounded-2xl border border-[var(--line)] bg-[var(--card)] p-6 text-start">
        <h1 className="text-xl font-semibold">سرویس موقتاً در دسترس نیست</h1>
        <p className="mt-3 text-[var(--muted)]">{faMessage("SERVICE_UNAVAILABLE")}</p>
      </section>
    </main>
  );
}
