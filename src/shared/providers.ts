export const SOCIAL_PROVIDERS = [
  "x",
  "linkedin",
  "threads",
  "bluesky",
  "mastodon",
  "instagram",
  "facebook",
  "tiktok",
  "youtube",
  "pinterest",
  "reddit",
  "discord",
  "slack",
] as const;

export type SocialProviderId = (typeof SOCIAL_PROVIDERS)[number];

export interface ProviderSpec {
  id: SocialProviderId;
  label: string;
  shortLabel: string;
  characterLimit: number;
  maxMediaPerItem: number;
  maxThreadLength: number;
  requiresMedia: boolean;
  mockUrlTemplate: string;
}

export const PROVIDER_SPECS: Record<SocialProviderId, ProviderSpec> = {
  x: {
    id: "x",
    label: "X (Twitter)",
    shortLabel: "X",
    characterLimit: 280,
    maxMediaPerItem: 4,
    maxThreadLength: 25,
    requiresMedia: false,
    mockUrlTemplate: "https://x.com/{handle}/status/{id}",
  },
  linkedin: {
    id: "linkedin",
    label: "LinkedIn",
    shortLabel: "IN",
    characterLimit: 3000,
    maxMediaPerItem: 9,
    maxThreadLength: 1,
    requiresMedia: false,
    mockUrlTemplate: "https://www.linkedin.com/feed/update/{id}",
  },
  threads: {
    id: "threads",
    label: "Threads",
    shortLabel: "TH",
    characterLimit: 500,
    maxMediaPerItem: 10,
    maxThreadLength: 20,
    requiresMedia: false,
    mockUrlTemplate: "https://www.threads.net/@{handle}/post/{id}",
  },
  bluesky: {
    id: "bluesky",
    label: "Bluesky",
    shortLabel: "BS",
    characterLimit: 300,
    maxMediaPerItem: 4,
    maxThreadLength: 25,
    requiresMedia: false,
    mockUrlTemplate: "https://bsky.app/profile/{handle}/post/{id}",
  },
  mastodon: {
    id: "mastodon",
    label: "Mastodon",
    shortLabel: "MA",
    characterLimit: 500,
    maxMediaPerItem: 4,
    maxThreadLength: 20,
    requiresMedia: false,
    mockUrlTemplate: "https://mastodon.social/@{handle}/{id}",
  },
  instagram: {
    id: "instagram",
    label: "Instagram",
    shortLabel: "IG",
    characterLimit: 2200,
    maxMediaPerItem: 10,
    maxThreadLength: 1,
    requiresMedia: true,
    mockUrlTemplate: "https://www.instagram.com/p/{id}/",
  },
  facebook: {
    id: "facebook",
    label: "Facebook",
    shortLabel: "FB",
    characterLimit: 63206,
    maxMediaPerItem: 10,
    maxThreadLength: 1,
    requiresMedia: false,
    mockUrlTemplate: "https://www.facebook.com/{handle}/posts/{id}",
  },
  tiktok: {
    id: "tiktok",
    label: "TikTok",
    shortLabel: "TT",
    characterLimit: 2200,
    maxMediaPerItem: 10,
    maxThreadLength: 1,
    requiresMedia: true,
    mockUrlTemplate: "https://www.tiktok.com/@{handle}/video/{id}",
  },
  youtube: {
    id: "youtube",
    label: "YouTube",
    shortLabel: "YT",
    characterLimit: 5000,
    maxMediaPerItem: 1,
    maxThreadLength: 1,
    requiresMedia: true,
    mockUrlTemplate: "https://www.youtube.com/watch?v={id}",
  },
  pinterest: {
    id: "pinterest",
    label: "Pinterest",
    shortLabel: "PI",
    characterLimit: 500,
    maxMediaPerItem: 1,
    maxThreadLength: 1,
    requiresMedia: true,
    mockUrlTemplate: "https://www.pinterest.com/pin/{id}/",
  },
  reddit: {
    id: "reddit",
    label: "Reddit",
    shortLabel: "RD",
    characterLimit: 40000,
    maxMediaPerItem: 20,
    maxThreadLength: 1,
    requiresMedia: false,
    mockUrlTemplate: "https://www.reddit.com/r/{handle}/comments/{id}/",
  },
  discord: {
    id: "discord",
    label: "Discord",
    shortLabel: "DC",
    characterLimit: 2000,
    maxMediaPerItem: 10,
    maxThreadLength: 1,
    requiresMedia: false,
    mockUrlTemplate: "https://discord.com/channels/{handle}/{id}",
  },
  slack: {
    id: "slack",
    label: "Slack",
    shortLabel: "SL",
    characterLimit: 4000,
    maxMediaPerItem: 10,
    maxThreadLength: 1,
    requiresMedia: false,
    mockUrlTemplate: "https://slack.com/archives/{handle}/p{id}",
  },
};

export interface ContentItemInput {
  content: string;
  mediaIds: string[];
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  characterLimit: number;
  maxMediaPerItem: number;
  maxThreadLength: number;
}

export function validateProviderContent(
  provider: SocialProviderId,
  items: ContentItemInput[],
): ValidationResult {
  const spec = PROVIDER_SPECS[provider];
  const errors: string[] = [];
  const warnings: string[] = [];

  if (items.length === 0) {
    errors.push(`${spec.label}: at least one post item is required.`);
  }

  if (items.length > spec.maxThreadLength) {
    if (spec.maxThreadLength === 1) {
      errors.push(
        `${spec.label} does not support multi-item threads (got ${items.length} items).`,
      );
    } else {
      errors.push(
        `${spec.label} allows at most ${spec.maxThreadLength} items in a thread (got ${items.length}).`,
      );
    }
  }

  items.forEach((item, index) => {
    const label = items.length > 1 ? `Item ${index + 1}` : "Post";
    const length = item.content.length;

    if (length === 0 && item.mediaIds.length === 0) {
      errors.push(`${spec.label} (${label}): content or media is required.`);
    }

    if (length > spec.characterLimit) {
      errors.push(
        `${spec.label} (${label}): exceeds ${spec.characterLimit} character limit (${length}/${spec.characterLimit}).`,
      );
    } else if (length > Math.floor(spec.characterLimit * 0.9)) {
      warnings.push(
        `${spec.label} (${label}): approaching character limit (${length}/${spec.characterLimit}).`,
      );
    }

    if (item.mediaIds.length > spec.maxMediaPerItem) {
      errors.push(
        `${spec.label} (${label}): allows at most ${spec.maxMediaPerItem} media attachments (got ${item.mediaIds.length}).`,
      );
    }
  });

  if (spec.requiresMedia) {
    const totalMedia = items.reduce((sum, item) => sum + item.mediaIds.length, 0);
    if (totalMedia === 0) {
      errors.push(
        `${spec.label} requires at least one image or video attachment.`,
      );
    }
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    characterLimit: spec.characterLimit,
    maxMediaPerItem: spec.maxMediaPerItem,
    maxThreadLength: spec.maxThreadLength,
  };
}
