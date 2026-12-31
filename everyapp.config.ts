import { defineEveryApp } from "@every-app/sdk";

// defineEveryApp types the manifest. The Gateway keeps it; the Worker gets
// the bindings it lists (env.DB, env.MEDIA), never the file.
export default defineEveryApp({
  id: "open-herald",
  name: "OpenHerald",
  description:
    "Social media scheduling, multi-channel composer, and content calendar.",
  icon: "/everyapp-icon.svg",
  resources: {
    d1: ["DB"],
    r2: ["MEDIA"],
  },
  // All routes stay private behind the EveryApp Gateway.
  providers: ["openrouter"],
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
  // Generated AES-256-GCM key used to encrypt Tier 1 channel credentials at rest in D1.
  secrets: [
    {
      name: "OPEN_HERALD_CREDENTIAL_KEY",
      generate: true,
      why: "AES-256-GCM key used to encrypt Tier 1 channel credentials at rest in D1.",
    },
  ],
  // Optional provider credentials and Gateway OAuth capabilities.
  // The app runs out-of-the-box with the Tier 0 Mock/Dry-Run adapter when unset.
  features: {
    "ai-drafting": {
      name: "AI Caption Adaptation",
      why: "Adapts base posts to each platform's tone and character limit via the EveryApp Gateway.",
      providers: ["openrouter"],
      steps: [
        "Add OpenRouter on your Gateway: everyapp provider add openrouter.",
      ],
    },
    x: {
      name: "X (Twitter) — Gateway OAuth",
      why: "Publish posts and threads to X using EveryApp Gateway-brokered OAuth.",
      capabilities: ["x-oauth"],
      steps: [
        "Register the x-oauth preset on your Gateway: everyapp provider add x-oauth.",
        "Connect your X account in Settings -> Linked accounts (or from OpenHerald Channels).",
      ],
    },
    slack: {
      name: "Slack — Gateway OAuth / Composio",
      why: "Publish scheduled messages to Slack channels via Gateway OAuth or Composio.",
      capabilities: ["slack"],
      steps: [
        "Add a Slack OAuth client (everyapp provider add slack) or enable Composio (everyapp workspace composio on).",
        "Connect your Slack account in OpenHerald Channels.",
      ],
    },
    bluesky: {
      name: "Bluesky (Tier 1 Token)",
      why: "Publish posts and threads via AT Protocol handle + app password.",
      steps: [
        "Create an App Password under Bluesky Settings -> Privacy and Security -> App Passwords.",
        "Connect the channel directly in OpenHerald Channels using Tier 1 Token authentication.",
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
      name: "Mastodon (Tier 1 Token)",
      why: "Publish posts and threads to your Mastodon instance with an access token.",
      steps: [
        "Create an access token under Mastodon -> Preferences -> Development with write:statuses and write:media scopes.",
        "Connect the channel directly in OpenHerald Channels using Tier 1 Token authentication.",
      ],
      settings: [
        {
          name: "MASTODON_INSTANCE_URL",
          type: "url",
          how: "Optional default Mastodon server URL, e.g. https://mastodon.social",
        },
      ],
    },
    linkedin: {
      name: "LinkedIn (Tier 3 Hook)",
      why: "Placeholder configuration for future direct OAuth publishing to LinkedIn.",
      steps: [
        "Create an app in the LinkedIn Developers Portal with w_member_social scope.",
        "Set the callback URL to {appUrl}/api/oauth/linkedin/callback.",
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
      name: "Threads (Tier 3 Hook)",
      why: "Placeholder configuration for future direct OAuth publishing to Meta Threads.",
      steps: [
        "Create a Meta App with the Threads API product enabled.",
        "Configure the redirect URI as {appUrl}/api/oauth/threads/callback.",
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
      name: "Instagram (Tier 3 Hook)",
      why: "Placeholder configuration for future direct OAuth publishing to Instagram Business/Creator accounts.",
      steps: [
        "Create a Meta App with Instagram Graph API permissions.",
        "Set the redirect URI to {appUrl}/api/oauth/instagram/callback.",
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
      name: "Facebook (Tier 3 Hook)",
      why: "Placeholder configuration for future direct OAuth publishing to Facebook Pages.",
      steps: [
        "Create a Meta App with pages_manage_posts and pages_read_engagement permissions.",
        "Set the redirect URI to {appUrl}/api/oauth/facebook/callback.",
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
      name: "TikTok (Tier 3 Hook)",
      why: "Placeholder configuration for future direct OAuth publishing to TikTok.",
      steps: [
        "Create an app in the TikTok Developer Portal and enable Content Posting API.",
        "Add {appUrl}/api/oauth/tiktok/callback as a redirect URI.",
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
      name: "YouTube (Tier 3 Hook)",
      why: "Placeholder configuration for future direct OAuth publishing via YouTube Data API v3.",
      steps: [
        "Enable the YouTube Data API v3 in Google Cloud Console.",
        "Create an OAuth 2.0 Client ID with redirect URI {appUrl}/api/oauth/youtube/callback.",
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
      name: "Pinterest (Tier 3 Hook)",
      why: "Placeholder configuration for future direct OAuth publishing to Pinterest.",
      steps: [
        "Create an app in the Pinterest Developers Portal with pins:write scope.",
        "Add {appUrl}/api/oauth/pinterest/callback as a redirect URI.",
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
      name: "Reddit (Tier 3 Hook)",
      why: "Placeholder configuration for future direct OAuth publishing to Reddit.",
      steps: [
        "Create a web app at https://www.reddit.com/prefs/apps.",
        "Set the redirect URI to {appUrl}/api/oauth/reddit/callback.",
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
    discord: {
      name: "Discord (Tier 3 Hook)",
      why: "Placeholder configuration for future webhook publishing to Discord.",
      steps: [
        "In Discord, open Channel Settings -> Integrations -> Webhooks -> New Webhook.",
      ],
      secrets: [
        {
          name: "DISCORD_WEBHOOK_URL",
          how: "Discord -> Channel Settings -> Integrations -> Webhooks -> Copy Webhook URL",
        },
      ],
    },
  },
});
