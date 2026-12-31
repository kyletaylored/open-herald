import type { SocialProviderId } from "@/shared/providers";
import { decryptChannelSecret, encryptChannelSecret } from "./security";
import { ProviderReconnectError } from "./types";

export const NATIVE_OAUTH_PROVIDER_IDS = [
  "linkedin",
  "threads",
  "instagram",
  "facebook",
  "youtube",
  "tiktok",
  "pinterest",
  "reddit",
] as const;

export type NativeOAuthProviderId = (typeof NATIVE_OAUTH_PROVIDER_IDS)[number];

export interface NativeOAuthProviderConfig {
  id: NativeOAuthProviderId;
  label: string;
  authorizeUrl: string;
  tokenUrl: string;
  clientIdEnv: string;
  clientSecretEnv: string;
  scopes: readonly string[];
  scopeSeparator: "space" | "comma";
  pkce: boolean;
  usesBasicAuth?: boolean;
  profileUrl?: string;
}

export const NATIVE_OAUTH_PROVIDERS: Record<
  NativeOAuthProviderId,
  NativeOAuthProviderConfig
> = {
  linkedin: {
    id: "linkedin",
    label: "LinkedIn",
    authorizeUrl: "https://www.linkedin.com/oauth/v2/authorization",
    tokenUrl: "https://www.linkedin.com/oauth/v2/accessToken",
    clientIdEnv: "LINKEDIN_CLIENT_ID",
    clientSecretEnv: "LINKEDIN_CLIENT_SECRET",
    scopes: ["openid", "profile", "w_member_social"],
    scopeSeparator: "space",
    pkce: false,
    profileUrl: "https://api.linkedin.com/v2/userinfo",
  },
  threads: {
    id: "threads",
    label: "Threads",
    authorizeUrl: "https://threads.net/oauth/authorize",
    tokenUrl: "https://graph.threads.net/oauth/access_token",
    clientIdEnv: "THREADS_APP_ID",
    clientSecretEnv: "THREADS_APP_SECRET",
    scopes: ["threads_basic", "threads_content_publish"],
    scopeSeparator: "comma",
    pkce: false,
    profileUrl: "https://graph.threads.net/v1.0/me?fields=id,username",
  },
  instagram: {
    id: "instagram",
    label: "Instagram",
    authorizeUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v21.0/oauth/access_token",
    clientIdEnv: "INSTAGRAM_APP_ID",
    clientSecretEnv: "INSTAGRAM_APP_SECRET",
    scopes: ["instagram_basic", "instagram_content_publish", "pages_show_list"],
    scopeSeparator: "comma",
    pkce: false,
    profileUrl: "https://graph.facebook.com/v21.0/me?fields=id,name",
  },
  facebook: {
    id: "facebook",
    label: "Facebook",
    authorizeUrl: "https://www.facebook.com/v21.0/dialog/oauth",
    tokenUrl: "https://graph.facebook.com/v21.0/oauth/access_token",
    clientIdEnv: "FACEBOOK_APP_ID",
    clientSecretEnv: "FACEBOOK_APP_SECRET",
    scopes: ["pages_show_list", "pages_manage_posts", "pages_read_engagement"],
    scopeSeparator: "comma",
    pkce: false,
    profileUrl: "https://graph.facebook.com/v21.0/me?fields=id,name",
  },
  youtube: {
    id: "youtube",
    label: "YouTube",
    authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
    tokenUrl: "https://oauth2.googleapis.com/token",
    clientIdEnv: "YOUTUBE_CLIENT_ID",
    clientSecretEnv: "YOUTUBE_CLIENT_SECRET",
    scopes: ["https://www.googleapis.com/auth/youtube.upload", "openid"],
    scopeSeparator: "space",
    pkce: true,
    profileUrl: "https://openidconnect.googleapis.com/v1/userinfo",
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    authorizeUrl: "https://www.tiktok.com/v2/auth/authorize/",
    tokenUrl: "https://open.tiktokapis.com/v2/oauth/token/",
    clientIdEnv: "TIKTOK_CLIENT_KEY",
    clientSecretEnv: "TIKTOK_CLIENT_SECRET",
    scopes: ["user.info.basic", "video.publish"],
    scopeSeparator: "comma",
    pkce: true,
    profileUrl:
      "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name",
  },
  pinterest: {
    id: "pinterest",
    label: "Pinterest",
    authorizeUrl: "https://www.pinterest.com/oauth/",
    tokenUrl: "https://api.pinterest.com/v5/oauth/token",
    clientIdEnv: "PINTEREST_APP_ID",
    clientSecretEnv: "PINTEREST_APP_SECRET",
    scopes: ["boards:read", "pins:write", "user_accounts:read"],
    scopeSeparator: "comma",
    pkce: false,
    usesBasicAuth: true,
    profileUrl: "https://api.pinterest.com/v5/user_account",
  },
  reddit: {
    id: "reddit",
    label: "Reddit",
    authorizeUrl: "https://www.reddit.com/api/v1/authorize",
    tokenUrl: "https://www.reddit.com/api/v1/access_token",
    clientIdEnv: "REDDIT_CLIENT_ID",
    clientSecretEnv: "REDDIT_CLIENT_SECRET",
    scopes: ["identity", "submit"],
    scopeSeparator: "space",
    pkce: false,
    usesBasicAuth: true,
    profileUrl: "https://oauth.reddit.com/api/v1/me",
  },
};

export function isNativeOAuthProvider(
  provider: string,
): provider is NativeOAuthProviderId {
  return Object.hasOwn(NATIVE_OAUTH_PROVIDERS, provider);
}

export interface NativeOAuthConfigStatus {
  provider: NativeOAuthProviderId;
  label: string;
  configured: boolean;
  clientIdEnv: string;
  clientSecretEnv: string;
}

export function getNativeOAuthConfigStatuses(
  env?: Record<string, unknown>,
): NativeOAuthConfigStatus[] {
  return NATIVE_OAUTH_PROVIDER_IDS.map((id) => {
    const cfg = NATIVE_OAUTH_PROVIDERS[id];
    const hasId =
      typeof env?.[cfg.clientIdEnv] === "string" &&
      (env[cfg.clientIdEnv] as string).trim().length > 0;
    const hasSecret =
      typeof env?.[cfg.clientSecretEnv] === "string" &&
      (env[cfg.clientSecretEnv] as string).trim().length > 0;
    return {
      provider: id,
      label: cfg.label,
      configured: hasId && hasSecret,
      clientIdEnv: cfg.clientIdEnv,
      clientSecretEnv: cfg.clientSecretEnv,
    };
  });
}

export interface OAuthTokenBundle {
  accessToken: string;
  refreshToken?: string;
  expiresAt?: string;
  accountId?: string;
  handle?: string;
  extra?: Record<string, string>;
}

export function serializeTokenBundle(bundle: OAuthTokenBundle): string {
  return JSON.stringify(bundle);
}

export function parseTokenBundle(raw: string | undefined): OAuthTokenBundle {
  if (!raw) {
    throw new ProviderReconnectError("Channel has no stored OAuth tokens.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new ProviderReconnectError("Stored OAuth token bundle is malformed.");
  }
  if (
    !parsed ||
    typeof parsed !== "object" ||
    typeof (parsed as { accessToken?: unknown }).accessToken !== "string" ||
    !(parsed as { accessToken: string }).accessToken
  ) {
    throw new ProviderReconnectError(
      "Stored OAuth token bundle is missing accessToken.",
    );
  }
  return parsed as OAuthTokenBundle;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function generatePkcePair(): Promise<{
  codeVerifier: string;
  codeChallenge: string;
}> {
  const verifierBytes = crypto.getRandomValues(new Uint8Array(32));
  const codeVerifier = toBase64Url(verifierBytes);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(codeVerifier),
  );
  return {
    codeVerifier,
    codeChallenge: toBase64Url(new Uint8Array(digest)),
  };
}

export interface OAuthStatePayload {
  orgId: string;
  userId: string;
  provider: NativeOAuthProviderId;
  codeVerifier?: string;
  exp: number;
}

export async function sealOAuthState(
  payload: Omit<OAuthStatePayload, "exp">,
  env?: Record<string, unknown>,
  ttlMs = 10 * 60 * 1000,
): Promise<string> {
  const full: OAuthStatePayload = {
    ...payload,
    exp: Date.now() + ttlMs,
  };
  return encryptChannelSecret(JSON.stringify(full), env);
}

export async function unsealOAuthState(
  sealed: string,
  env?: Record<string, unknown>,
): Promise<OAuthStatePayload> {
  const raw = await decryptChannelSecret(sealed, env);
  const parsed = JSON.parse(raw) as Partial<OAuthStatePayload>;
  if (
    !parsed.orgId ||
    !parsed.userId ||
    !parsed.provider ||
    !isNativeOAuthProvider(parsed.provider) ||
    typeof parsed.exp !== "number"
  ) {
    throw new Error("Invalid OAuth state payload.");
  }
  if (Date.now() > parsed.exp) {
    throw new Error("OAuth state has expired. Please try connecting again.");
  }
  return parsed as OAuthStatePayload;
}

export function buildAuthorizeUrl(
  provider: NativeOAuthProviderId,
  options: {
    redirectUri: string;
    state: string;
    codeChallenge?: string;
    env?: Record<string, unknown>;
  },
): string {
  const cfg = NATIVE_OAUTH_PROVIDERS[provider];
  const clientId =
    typeof options.env?.[cfg.clientIdEnv] === "string"
      ? (options.env[cfg.clientIdEnv] as string).trim()
      : "";
  if (!clientId) {
    throw new Error(
      `${cfg.clientIdEnv} is not configured. Run \`everyapp configure open-herald\`.`,
    );
  }

  const url = new URL(cfg.authorizeUrl);
  if (provider === "tiktok") {
    url.searchParams.set("client_key", clientId);
  } else {
    url.searchParams.set("client_id", clientId);
  }
  url.searchParams.set("redirect_uri", options.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set(
    "scope",
    cfg.scopes.join(cfg.scopeSeparator === "comma" ? "," : " "),
  );
  url.searchParams.set("state", options.state);

  if (cfg.pkce && options.codeChallenge) {
    url.searchParams.set("code_challenge", options.codeChallenge);
    url.searchParams.set("code_challenge_method", "S256");
  }
  if (provider === "youtube") {
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
  }
  if (provider === "reddit") {
    url.searchParams.set("duration", "permanent");
  }

  return url.toString();
}

function getClientCreds(
  provider: NativeOAuthProviderId,
  env?: Record<string, unknown>,
): { clientId: string; clientSecret: string } {
  const cfg = NATIVE_OAUTH_PROVIDERS[provider];
  const clientId =
    typeof env?.[cfg.clientIdEnv] === "string"
      ? (env[cfg.clientIdEnv] as string).trim()
      : "";
  const clientSecret =
    typeof env?.[cfg.clientSecretEnv] === "string"
      ? (env[cfg.clientSecretEnv] as string).trim()
      : "";
  if (!clientId || !clientSecret) {
    throw new Error(
      `${cfg.clientIdEnv} and ${cfg.clientSecretEnv} must be configured.`,
    );
  }
  return { clientId, clientSecret };
}

export async function exchangeOAuthCode(
  provider: NativeOAuthProviderId,
  params: { code: string; redirectUri: string; codeVerifier?: string },
  env?: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthTokenBundle> {
  const cfg = NATIVE_OAUTH_PROVIDERS[provider];
  const { clientId, clientSecret } = getClientCreds(provider, env);

  const form = new URLSearchParams();
  form.set("grant_type", "authorization_code");
  form.set("code", params.code);
  form.set("redirect_uri", params.redirectUri);
  if (cfg.pkce && params.codeVerifier) {
    form.set("code_verifier", params.codeVerifier);
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  if (cfg.usesBasicAuth) {
    headers.Authorization = `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
  } else if (provider === "tiktok") {
    form.set("client_key", clientId);
    form.set("client_secret", clientSecret);
  } else {
    form.set("client_id", clientId);
    form.set("client_secret", clientSecret);
  }

  const res = await fetchImpl(cfg.tokenUrl, {
    method: "POST",
    headers,
    body: form.toString(),
  });
  if (!res.ok) {
    throw new Error(`${cfg.label} token exchange failed (${res.status}).`);
  }
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new Error(`${cfg.label} token response did not include access_token.`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt:
      typeof data.expires_in === "number"
        ? new Date(Date.now() + data.expires_in * 1000).toISOString()
        : undefined,
  };
}

export async function refreshOAuthToken(
  provider: NativeOAuthProviderId,
  bundle: OAuthTokenBundle,
  env?: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<OAuthTokenBundle> {
  if (!bundle.refreshToken) {
    throw new ProviderReconnectError(
      `No refresh token stored for ${NATIVE_OAUTH_PROVIDERS[provider].label}. Please reconnect.`,
    );
  }
  const cfg = NATIVE_OAUTH_PROVIDERS[provider];
  const { clientId, clientSecret } = getClientCreds(provider, env);

  const form = new URLSearchParams();
  form.set("grant_type", "refresh_token");
  form.set("refresh_token", bundle.refreshToken);

  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
    Accept: "application/json",
  };
  if (cfg.usesBasicAuth) {
    headers.Authorization = `Basic ${btoa(`${clientId}:${clientSecret}`)}`;
  } else if (provider === "tiktok") {
    form.set("client_key", clientId);
    form.set("client_secret", clientSecret);
  } else {
    form.set("client_id", clientId);
    form.set("client_secret", clientSecret);
  }

  const res = await fetchImpl(cfg.tokenUrl, {
    method: "POST",
    headers,
    body: form.toString(),
  });
  if (res.status === 400 || res.status === 401) {
    throw new ProviderReconnectError(
      `${cfg.label} token refresh failed (${res.status}). Please reconnect.`,
    );
  }
  if (!res.ok) {
    throw new Error(`${cfg.label} token refresh failed (${res.status}).`);
  }

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
  };
  if (!data.access_token) {
    throw new ProviderReconnectError(
      `${cfg.label} refresh response did not include access_token.`,
    );
  }

  return {
    ...bundle,
    accessToken: data.access_token,
    refreshToken: data.refresh_token ?? bundle.refreshToken,
    expiresAt:
      typeof data.expires_in === "number"
        ? new Date(Date.now() + data.expires_in * 1000).toISOString()
        : bundle.expiresAt,
  };
}

export function isTokenExpiringSoon(
  bundle: OAuthTokenBundle,
  bufferMs = 5 * 60 * 1000,
): boolean {
  if (!bundle.expiresAt) return false;
  const exp = Date.parse(bundle.expiresAt);
  if (!Number.isFinite(exp)) return false;
  return exp - Date.now() <= bufferMs;
}

export type SupportedTier3Provider = Extract<
  SocialProviderId,
  NativeOAuthProviderId
>;
