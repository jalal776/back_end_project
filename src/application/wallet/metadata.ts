import type { Prisma } from "@/generated/prisma/client";

// why: later gateway fields must merge into metadata without dropping keys stored at initiate.
export function mergeMetadata(
  current: Prisma.JsonValue | null,
  extra: Record<string, unknown>,
): Prisma.InputJsonValue {
  const base =
    current && typeof current === "object" && !Array.isArray(current)
      ? { ...(current as Record<string, unknown>) }
      : {};
  return { ...base, ...extra } as Prisma.InputJsonValue;
}
