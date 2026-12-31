import { defineEveryApp } from "@every-app/sdk";

// defineEveryApp types the manifest. The Gateway keeps it; the Worker gets
// the bindings it lists (env.DB, env.MEDIA), never the file.
//
// Top-level `providers`, `capabilities`, `secrets`, and `settings` power the
// Gateway's "• Needs setup" tile pill and "Set up OpenHerald" modal.
// Entries under `features` (required: false) show in the Optional section.
export default defineEveryApp({
  id: "open-herald",
  name: "OpenHerald",
  description:
    "Social media scheduling, multi-channel composer, and content calendar.",
  icon: "/everyapp-icon.svg",
  access: "everyone",
  resources: {
    d1: ["DB"],
    r2: ["MEDIA"],
  },
  // Required AI provider held by the Gateway (never stored inside OpenHerald).
  // Triggers the Gateway's "Needs setup" modal until OpenRouter is configured.
  providers: [
    {
      id: "openrouter",
      why: "AI caption adaptation in the post composer runs on it.",
    },
  ],
  capabilities: {
    members: {
      access: "read",
      why: "Shows workspace members with access to OpenHerald.",
    },
    "x-oauth": {
      scopes: ["tweet.read", "tweet.write", "users.read", "offline.access"],
      why: "Publish posts and threads to X via EveryApp Gateway OAuth.",
    },
    slack: {
      scopes: ["chat:write", "channels:read"],
      why: "Publish scheduled messages to Slack channels via EveryApp Gateway OAuth or Composio.",
    },
  },
  // Auto-generated AES-256-GCM key used to encrypt Tier 1 & Tier 3 channel credentials in D1.
  secrets: [
    {
      name: "OPEN_HERALD_CREDENTIAL_KEY",
      generate: true,
      why: "AES-256-GCM key used to encrypt channel credentials at rest in D1.",
    },
  ],
  // Optional platform integrations shown under "Optional" in the Gateway setup modal.
  features: {
    x: {
      name: "X (Twitter)",
      why: "Publish posts and threads to X through EveryApp Gateway OAuth.",
      capabilities: ["x-oauth"],
      steps: [
        "Create a Web App (Confidential Client) with OAuth 2.0 enabled: https://console.x.com",
        "Redirect URI: {gatewayUrl}/connect/x-oauth/callback",
        "Register the client on your Gateway with: everyapp provider add x-oauth",
      ],
    },
    slack: {
      name: "Slack",
      why: "Publish scheduled messages to Slack channels via Gateway OAuth or Composio.",
      capabilities: ["slack"],
      steps: [
        "Create a Slack app with chat:write and channels:read bot scopes: https://api.slack.com/apps",
        "Redirect URI: {gatewayUrl}/connect/slack/callback",
        "Register on your Gateway with: everyapp provider add slack (or enable Composio with: everyapp workspace composio on).",
      ],
    },
    bluesky: {
      name: "Bluesky",
      why: "Publish posts, images, and threads via AT Protocol handle and app password.",
      steps: [
        "Create an App Password in Bluesky Settings -> Privacy and Security -> App Passwords: https://bsky.app/settings/app-passwords",
        "Connect the channel directly inside OpenHerald Channels using Tier 1 Token authentication.",
      ],
      settings: [
        {
          name: "BLUESKY_SERVICE_URL",
          type: "url",
          default: "https://bsky.social",
          how: "Default AT Protocol PDS URL (https://bsky.social).",
        },
      ],
    },
    mastodon: {
      name: "Mastodon",
      why: "Publish posts, media, and threads to your Mastodon instance with an access token.",
      steps: [
        "Create an access token with write:statuses and write:media scopes in Mastodon -> Preferences -> Development.",
        "Connect the channel directly inside OpenHerald Channels using Tier 1 Token authentication.",
      ],
      settings: [
        {
          name: "MASTODON_INSTANCE_URL",
          type: "url",
          how: "Optional default Mastodon instance URL, e.g. https://mastodon.social",
        },
      ],
    },
    linkedin: {
      name: "LinkedIn",
      why: "Publish updates to LinkedIn profiles via direct OAuth 2.0.",
      steps: [
        "Create an app with Share on LinkedIn enabled: https://www.linkedin.com/developers/apps",
        "Redirect URI: {appUrl}/api/oauth/linkedin/callback",
      ],
      secrets: [
        {
          name: "LINKEDIN_CLIENT_ID",
          how: "LinkedIn Developer Portal -> Auth -> Client ID",
        },
        {
          name: "LINKEDIN_CLIENT_SECRET",
          how: "LinkedIn Developer Portal -> Auth -> Primary Client Secret",
        },
      ],
    },
    threads: {
      name: "Threads",
      why: "Publish text and threads to Meta Threads via direct OAuth 2.0.",
      steps: [
        "Create a Meta App with the Threads API product enabled: https://developers.facebook.com/apps",
        "Redirect URI: {appUrl}/api/oauth/threads/callback",
      ],
      secrets: [
        {
          name: "THREADS_APP_ID",
          how: "Meta App Dashboard -> Use cases -> Threads API -> Threads app ID",
        },
        {
          name: "THREADS_APP_SECRET",
          how: "Meta App Dashboard -> Use cases -> Threads API -> Threads app secret",
        },
      ],
    },
    instagram: {
      name: "Instagram",
      why: "Publish image and Reel posts to Instagram Business/Creator accounts.",
      steps: [
        "Create a Meta App with Instagram Graph API permissions: https://developers.facebook.com/apps",
        "Redirect URI: {appUrl}/api/oauth/instagram/callback",
      ],
      secrets: [
        {
          name: "INSTAGRAM_APP_ID",
          how: "Meta App Dashboard -> Instagram -> Graph API App ID",
        },
        {
          name: "INSTAGRAM_APP_SECRET",
          how: "Meta App Dashboard -> Instagram -> App Secret",
        },
      ],
    },
    facebook: {
      name: "Facebook",
      why: "Publish updates to Facebook Pages via direct OAuth 2.0.",
      steps: [
        "Create a Meta App with pages_manage_posts and pages_read_engagement: https://developers.facebook.com/apps",
        "Redirect URI: {appUrl}/api/oauth/facebook/callback",
      ],
      secrets: [
        {
          name: "FACEBOOK_APP_ID",
          how: "Meta App Dashboard -> Settings -> Basic -> App ID",
        },
        {
          name: "FACEBOOK_APP_SECRET",
          how: "Meta App Dashboard -> Settings -> Basic -> App Secret",
        },
      ],
    },
    tiktok: {
      name: "TikTok",
      why: "Publish videos via the TikTok Content Posting API.",
      steps: [
        "Create an app with Content Posting API enabled: https://developers.tiktok.com/apps",
        "Redirect URI: {appUrl}/api/oauth/tiktok/callback",
      ],
      secrets: [
        {
          name: "TIKTOK_CLIENT_KEY",
          how: "TikTok Developer Portal -> Manage apps -> Client key",
        },
        {
          name: "TIKTOK_CLIENT_SECRET",
          how: "TikTok Developer Portal -> Manage apps -> Client secret",
        },
      ],
    },
    youtube: {
      name: "YouTube",
      why: "Upload videos and Shorts via the YouTube Data API v3.",
      steps: [
        "Enable the YouTube Data API v3: https://console.cloud.google.com/apis/library/youtube.googleapis.com",
        "Create an OAuth 2.0 Web client: https://console.cloud.google.com/apis/credentials",
        "Redirect URI: {appUrl}/api/oauth/youtube/callback",
      ],
      secrets: [
        {
          name: "YOUTUBE_CLIENT_ID",
          how: "Google Cloud Console -> APIs & Services -> Credentials -> OAuth Client ID",
        },
        {
          name: "YOUTUBE_CLIENT_SECRET",
          how: "Google Cloud Console -> APIs & Services -> Credentials -> Client Secret",
        },
      ],
    },
    pinterest: {
      name: "Pinterest",
      why: "Publish image and video Pins to Pinterest boards.",
      steps: [
        "Create an app with boards:read and pins:write scopes: https://developers.pinterest.com/apps/",
        "Redirect URI: {appUrl}/api/oauth/pinterest/callback",
      ],
      secrets: [
        {
          name: "PINTEREST_APP_ID",
          how: "Pinterest Developers -> My apps -> App ID",
        },
        {
          name: "PINTEREST_APP_SECRET",
          how: "Pinterest Developers -> My apps -> App secret key",
        },
      ],
    },
    reddit: {
      name: "Reddit",
      why: "Submit text and community posts to Reddit via OAuth 2.0.",
      steps: [
        "Create a web app in Reddit App Preferences: https://www.reddit.com/prefs/apps",
        "Redirect URI: {appUrl}/api/oauth/reddit/callback",
      ],
      secrets: [
        {
          name: "REDDIT_CLIENT_ID",
          how: "Reddit App Preferences -> Client ID (under app name)",
        },
        {
          name: "REDDIT_CLIENT_SECRET",
          how: "Reddit App Preferences -> Secret",
        },
      ],
    },
  },
});
