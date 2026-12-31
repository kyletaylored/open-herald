import type {
  SocialProviderId,
  ValidationResult,
} from "@/shared/providers";

export interface ProviderChannelContext {
  id: string;
  provider: SocialProviderId;
  name: string;
  handle: string;
  mode: "mock" | "live";
  simulateFailure: boolean;
}

export interface PublishMediaAttachment {
  id: string;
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

export interface SocialProviderAdapter {
  readonly provider: SocialProviderId;
  publishPost(
    channel: ProviderChannelContext,
    payload: PublishPostPayload,
  ): Promise<PublishPostResult>;
  validateContent(
    content: string,
    media: PublishMediaAttachment[],
  ): ValidationResult;
  getCharacterLimit(): number;
}
