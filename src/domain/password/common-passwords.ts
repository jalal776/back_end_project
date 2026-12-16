import { readFileSync } from "node:fs";
import path from "node:path";

let cached: ReadonlySet<string> | null = null;

// why: the blocklist is local so password checks never call an online service.
export function loadCommonPasswords(
  filePath: string = path.join(process.cwd(), "data", "common-passwords.txt"),
): ReadonlySet<string> {
  if (cached) return cached;
  const lines = readFileSync(filePath, "utf8").split(/\r?\n/);
  cached = new Set(
    lines
      .map((line) => line.trim().toLowerCase())
      .filter((line) => line.length > 0 && !line.startsWith("#")),
  );
  return cached;
}

// why: tests need a fresh read after the process cached a previous file.
export function clearCommonPasswordCache(): void {
  cached = null;
}
