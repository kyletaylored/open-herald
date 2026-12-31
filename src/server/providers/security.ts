import { ConfigurationError } from "@every-app/sdk/server";

const DEV_FALLBACK_KEY = "open-herald-dev-only-credential-key-do-not-use-in-prod";
const ENVELOPE_PREFIX = "v1:";

function isPrivateOrReservedIpv4(hostname: string): boolean {
  const parts = hostname.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  if (nums.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  const [a, b] = nums as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a >= 224) return true; // Multicast / reserved
  return false;
}

function isPrivateOrReservedIpv6(hostname: string): boolean {
  const stripped = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!stripped.includes(":")) return false;
  if (stripped === "::" || stripped === "::1") return true;
  if (stripped.startsWith("fc") || stripped.startsWith("fd")) return true; // ULA fc00::/7
  if (
    stripped.startsWith("fe8") ||
    stripped.startsWith("fe9") ||
    stripped.startsWith("fea") ||
    stripped.startsWith("feb")
  ) {
    return true; // Link-local fe80::/10
  }
  if (stripped.includes("::ffff:")) {
    const v4 = stripped.split("::ffff:")[1];
    if (v4 && isPrivateOrReservedIpv4(v4)) return true;
  }
  return false;
}

/**
 * Validates that a user-supplied instance/service URL is a safe public HTTPS origin.
 * Blocks SSRF targets (plain HTTP, credentials in URL, localhost, private/link-local IPs).
 * Returns the normalized origin (e.g. "https://mastodon.social").
 */
export function assertSafePublicHttpsUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Instance URL is required.");
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Instance URL must be a valid HTTPS URL.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Instance URL must use https://.");
  }

  if (parsed.username || parsed.password) {
    throw new Error("Instance URL must not include embedded credentials.");
  }

  const host = parsed.hostname.toLowerCase();
  if (!host) {
    throw new Error("Instance URL is missing a hostname.");
  }

  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa")
  ) {
    throw new Error("Instance URL cannot target local or internal hosts.");
  }

  if (isPrivateOrReservedIpv4(host) || isPrivateOrReservedIpv6(host)) {
    throw new Error(
      "Instance URL cannot target private, loopback, or reserved IP addresses.",
    );
  }

  return parsed.origin;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array {
  const padded = input
    .replace(/-/g, "+")
    .replace(/_/g, "/")
    .padEnd(Math.ceil(input.length / 4) * 4, "=");
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function resolveRawKey(env?: Record<string, unknown>): string {
  const configured =
    typeof env?.OPEN_HERALD_CREDENTIAL_KEY === "string"
      ? env.OPEN_HERALD_CREDENTIAL_KEY.trim()
      : "";
  if (configured.length > 0) {
    return configured;
  }

  if (env?.EVERYAPP_DEV === "1") {
    return DEV_FALLBACK_KEY;
  }

  throw new ConfigurationError(
    "OPEN_HERALD_CREDENTIAL_KEY is not configured. Run `everyapp configure open-herald` before storing Tier 1 credentials.",
  );
}

async function deriveAesKey(env?: Record<string, unknown>): Promise<CryptoKey> {
  const raw = resolveRawKey(env);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(raw),
  );
  return crypto.subtle.importKey(
    "raw",
    digest,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Encrypts a Tier 1 channel secret (app password / access token) using AES-256-GCM.
 */
export async function encryptChannelSecret(
  plaintext: string,
  env?: Record<string, unknown>,
): Promise<string> {
  const key = await deriveAesKey(env);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    encoded,
  );
  return `${ENVELOPE_PREFIX}${bytesToBase64Url(iv)}:${bytesToBase64Url(new Uint8Array(cipherBuffer))}`;
}

/**
 * Decrypts a Tier 1 channel secret encrypted with `encryptChannelSecret()`.
 */
export async function decryptChannelSecret(
  ciphertext: string,
  env?: Record<string, unknown>,
): Promise<string> {
  if (!ciphertext.startsWith(ENVELOPE_PREFIX)) {
    throw new Error("Unsupported encrypted credential format.");
  }
  const rest = ciphertext.slice(ENVELOPE_PREFIX.length);
  const sep = rest.indexOf(":");
  if (sep <= 0) {
    throw new Error("Malformed encrypted credential payload.");
  }
  const iv = base64UrlToBytes(rest.slice(0, sep));
  const cipher = base64UrlToBytes(rest.slice(sep + 1));
  const key = await deriveAesKey(env);
  const plainBuffer = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    cipher as BufferSource,
  );
  return new TextDecoder().decode(plainBuffer);
}
