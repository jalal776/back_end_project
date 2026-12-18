// why: sandbox and production authorities must not be mixed, or a test payment could be credited live.
export function authorityMatchesSandbox(authority: string, sandbox: boolean): boolean {
  if (authority.length < 2) return false;
  if (sandbox) return authority.startsWith("S");
  return authority.startsWith("A");
}
