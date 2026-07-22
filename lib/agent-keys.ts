import { createHash, randomBytes } from "crypto";

export function generateAgentKey(): {
  key: string;
  hash: string;
  prefix: string;
} {
  const bytes = randomBytes(32);
  const key = `iab_live_${bytes.toString("base64url")}`;
  return { key, hash: hashAgentKey(key), prefix: key.slice(0, 12) };
}

export function hashAgentKey(key: string): string {
  return createHash("sha256").update(key).digest("hex");
}
