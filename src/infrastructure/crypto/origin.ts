// why: cookie-authenticated mutations must come from this application, not another site.
export function originAllowed(appUrl: string, origin: string | null, referer: string | null): boolean {
  let expected: string;
  try {
    expected = new URL(appUrl).origin;
  } catch {
    return false;
  }
  if (origin) return origin === expected;
  if (!referer) return false;
  try {
    return new URL(referer).origin === expected;
  } catch {
    return false;
  }
}
