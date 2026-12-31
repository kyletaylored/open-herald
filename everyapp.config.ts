import { defineEveryApp } from "@every-app/sdk";

// defineEveryApp types the manifest. The Gateway keeps it; the Worker gets
// the bindings it lists (env.DB, env.MEDIA), never the file.
export default defineEveryApp({
  id: "open-herald",
  name: "OpenHerald",
  description:
    "Social media scheduling, multi-channel composer, and content calendar.",
  resources: {
    d1: ["DB"],
    r2: ["MEDIA"],
  },
  // All routes stay private behind the EveryApp Gateway.
  capabilities: {
    members: {
      access: "read",
      why: "Shows workspace members with access to OpenHerald.",
    },
  },
  // Optional provider credentials for live publishing adapters.
  // The app runs out-of-the-box with the Mock/Dry-Run adapter when unset.
  features: {
    x: {
      name: "X (Twitter)",
      why: "Publish posts and threads directly to X via OAuth 2.0.",
      steps: [
        "Create an app in the X Developer Portal and enable OAuth 2.0.",
        "Set the callback URL to {appUrl}/api/oauth/x/callback.",
      ],
      secrets: [
        {
          name: "X_CLIENT_ID",
          how: "X Developer Portal -> User authentication settings -> Client ID",
        },
        {
          name: "X_CLIENT_SECRET",
          how: "X Developer Portal -> User authentication settings -> Client Secret",
        },
      ],
    },
    linkedin: {
      name: "LinkedIn",
      why: "Publish updates to LinkedIn profiles and organization pages.",
      steps: [
        "Create an app in the LinkedIn Developers Portal with w_member_social scope.",
        "Add {appUrl}/api/oauth/linkedin/callback as an authorized redirect URL.",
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
      why: "Publish text, media, and carousel threads to Meta Threads.",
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
    bluesky: {
      name: "Bluesky",
      why: "Publish posts and threads via AT Protocol app passwords.",
      steps: [
        "Create an App Password under Bluesky Settings -> Privacy and Security -> App Passwords.",
      ],
      settings: [
        {
          name: "BLUESKY_SERVICE_URL",
          type: "url",
          default: "https://bsky.social",
          how: "AT Protocol PDS URL (default https://bsky.social).",
        },
      ],
      secrets: [
        {
          name: "BLUESKY_APP_PASSWORD",
          how: "Bluesky App Password (never use your main account password).",
        },
      ],
    },
    mastodon: {
      name: "Mastodon",
      why: "Publish posts and threads to your Mastodon instance.",
      steps: [
        "Register an OAuth application on your Mastodon instance with write:statuses and write:media scopes.",
        "Set redirect URI to {appUrl}/api/oauth/mastodon/callback.",
      ],
      settings: [
        {
          name: "MASTODON_INSTANCE_URL",
          type: "url",
          how: "Base URL of your Mastodon server, e.g. https://mastodon.social",
        },
        {
          name: "MASTODON_CLIENT_ID",
          how: "Mastodon -> Preferences -> Development -> Your application -> Client key",
        },
      ],
      secrets: [
        {
          name: "MASTODON_CLIENT_SECRET",
          how: "Mastodon -> Preferences -> Development -> Your application -> Client secret",
        },
      ],
    },
    instagram: {
      name: "Instagram",
      why: "Publish image and carousel posts to Instagram Business/Creator accounts.",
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
      name: "Facebook",
      why: "Publish text, image, and video updates to Facebook Pages.",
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
      name: "TikTok",
      why: "Publish videos and photo carousels via the TikTok Content Posting API.",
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
      name: "YouTube",
      why: "Upload and schedule videos and Shorts via the YouTube Data API v3.",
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
      name: "Pinterest",
      why: "Publish image and video Pins to Pinterest boards.",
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
      name: "Reddit",
      why: "Submit text and media posts to Reddit communities.",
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
      name: "Discord",
      why: "Post announcements and media directly to a Discord channel via webhook.",
      steps: [
        "In Discord, open Channel Settings -> Integrations -> Webhooks -> New Webhook.",
        "Copy the generated webhook URL.",
      ],
      secrets: [
        {
          name: "DISCORD_WEBHOOK_URL",
          how: "Discord -> Channel Settings -> Integrations -> Webhooks -> Copy Webhook URL",
        },
      ],
    },
    slack: {
      name: "Slack",
      why: "Post scheduled updates to Slack channels with a bot token.",
      steps: [
        "Create a Slack App with the chat:write bot scope and install it to your workspace.",
        "Copy the Bot User OAuth Token.",
      ],
      secrets: [
        {
          name: "SLACK_BOT_TOKEN",
          how: "Slack API -> OAuth & Permissions -> Bot User OAuth Token (xoxb-...)",
        },
      ],
    },
  },
});
