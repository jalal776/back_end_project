// why: handlers, payment callbacks, and docs share one public version prefix.
export const API_VERSION = "v1";
export const API_PREFIX = `/api/${API_VERSION}`;

const UNVERSIONED_API_ROOTS = ["auth", "wallets", "payments", "payment", "referrals", "openapi"] as const;

// why: callers pass a path under the version root, not a second copy of `/api`.
export function apiPath(path: string): string {
  const suffix = path.startsWith("/") ? path : `/${path}`;
  return `${API_PREFIX}${suffix}`;
}

// why: the current SPA and pending Zarinpal callbacks still call the unversioned URLs.
export function unversionedApiRewrites(): Array<{ source: string; destination: string }> {
  return UNVERSIONED_API_ROOTS.flatMap((root) => [
    { source: `/api/${root}`, destination: `${API_PREFIX}/${root}` },
    { source: `/api/${root}/:path*`, destination: `${API_PREFIX}/${root}/:path*` },
  ]);
}
