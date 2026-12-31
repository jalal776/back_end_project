export const REFERRAL_CODE_LENGTH = 5;

// Crockford Base32 drops I, L, O, and U so handwritten codes stay unambiguous.
export const CROCKFORD_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const CROCKFORD_SET = new Set(CROCKFORD_ALPHABET.split(""));

// why: invite codes are stored in one canonical form after Crockford aliases are folded.
export function normalizeReferralCode(input: string): string | null {
  const folded = foldCrockford(input);
  if (folded.length !== REFERRAL_CODE_LENGTH) return null;
  for (const char of folded) {
    if (!CROCKFORD_SET.has(char)) return null;
  }
  return folded;
}

// why: Crockford maps look-alike glyphs onto the digits they resemble.
function foldCrockford(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "")
    .replace(/[IL]/g, "1")
    .replace(/O/g, "0");
}
