import type {
  SocialProviderId,
  ValidationResult,
} from "@/shared/providers";

export type ProviderAuthTier =
  | "mock"
  | "token"
  | "gateway_oauth"
  | "native_oauth";

export type ConnectionState =
  | "connected"
  | "needs_reconnect"
  | "disconnected";

export interface ProviderCapabilities {
  characterLimit: number;
  maxMediaCount: number;
  supportedMimeTypes: readonly string[];
  supportsThreads: boolean;
  maxThreadLength: number;
  requiresMedia: boolean;
}

export interface ConnectionHealthResult {
  ok: boolean;
  state: ConnectionState | "mock";
  error?: string;
  connectUrl?: string;
  accountLabel?: string;
}

export interface ProviderChannelContext {
  id: string;
  orgId: string;
  provider: SocialProviderId;
  name: string;
  handle: string;
  authTier: ProviderAuthTier;
  mode: "mock" | "live";
  status: "active" | "paused" | "error";
  simulateFailure: boolean;
  instanceUrl: string | null;
  gatewayProviderId: string | null;
  gatewayConnectionOwnerUserId: string | null;
  // Server-only decrypted Tier 1 secret; never serialized to clients or logs.
  decryptedSecret?: string;
}

export interface PublishMediaAttachment {
  id: string;
  r2Key?: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  altText: string | null;
}

export interface PublishPostItemPayload {
  position: number;
  content: string;
  media: PublishMediaAttachment[];
}

export interface PublishPostPayload {
  postId: string;
  items: PublishPostItemPayload[];
}

export interface PublishPostResult {
  externalId: string;
  url?: string;
}

export interface ProviderRuntimeContext {
  env?: Record<string, unknown>;
  mediaBucket?: R2Bucket;
  fetchImpl?: typeof fetch;
  returnTo?: string;
  isBackground?: boolean;
  // Invoked when a Tier 3 OAuth adapter refreshes an expiring token bundle so the caller can persist it encrypted.
  onTokenRefreshed?: (serializedBundle: string) => Promise<void>;
}

export class ProviderReconnectError extends Error {
  readonly needsReconnect = true;
  readonly connectUrl?: string;

  constructor(message: string, connectUrl?: string) {
    super(message);
    this.name = "ProviderReconnectError";
    this.connectUrl = connectUrl;
  }
}

export interface SocialProviderAdapter {
  readonly provider: SocialProviderId;
  readonly tier: ProviderAuthTier;
  getCapabilities(): ProviderCapabilities;
  getCharacterLimit(): number;
  validateContent(payload: PublishPostPayload): ValidationResult;
  publishPost(
    channel: ProviderChannelContext,
    payload: PublishPostPayload,
    runtime?: ProviderRuntimeContext,
  ): Promise<PublishPostResult>;
  checkConnectionHealth(
    channel: ProviderChannelContext,
    runtime?: ProviderRuntimeContext,
  ): Promise<ConnectionHealthResult>;
}
