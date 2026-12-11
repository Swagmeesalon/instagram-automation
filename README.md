# Instagram Automation — backend + MCP starter

This is a deploy-ready **starter source project**, not a live connected Instagram app. It includes an Instagram OAuth callback, encrypted token storage, an HTTP MCP endpoint, and initial tools for account status/profile/media/insights and image publishing.

## What is implemented

- Instagram Login OAuth authorization redirect and state validation.
- Short-lived token exchange followed by long-lived token exchange.
- Encrypted access-token storage using AES-256-GCM in SQLite.
- Automatic account-type check; only Business and Creator are accepted.
- MCP tools: `instagram_status`, `instagram_profile`, `instagram_recent_media`, `instagram_publish_image`, `instagram_account_insights`.
- Health endpoint and Docker deployment file.

## Not yet live / important limits

- No Meta app exists yet, so OAuth cannot complete until you create one and configure its Instagram product, redirect URI, valid OAuth settings, permissions and app roles/review.
- No hosting account/domain exists yet. Deploy this service to a public HTTPS host before connecting ChatGPT to `/mcp`.
- The ChatGPT plugin cannot be connected until a stable public MCP URL exists. Do not put a guessed URL into the plugin manifest.
- Personal accounts are not supported by the Instagram Platform API; convert to Business or Creator in Instagram first.
- Publishing currently implements single-image posts only. Reels, carousels, Stories, scheduling, content calendar, audience segmentation, automated creative generation and optimization loops are later milestones.
- Meta permissions, insight metrics, token behavior and API versions can change. Verify against current Meta documentation and App Review before production.

## Required secrets

Copy `.env.example` to `.env` and fill values only in your hosting provider's secret manager. Generate secrets, for example:

```bash
openssl rand -hex 32
```

Use separate random values for `SESSION_SECRET` and `MCP_BEARER_TOKEN`, plus a separate 32-byte hex value for `TOKEN_ENCRYPTION_KEY`. Never commit `.env`, paste tokens into chat, or expose `META_APP_SECRET` to the browser.

## Meta setup

1. Create a Meta developer account and a Meta app.
2. Add the Instagram product / Instagram API with Instagram Login.
3. Configure the exact redirect URI: `https://YOUR-DOMAIN/auth/instagram/callback`.
4. Add the required Instagram permissions and add your account as an app tester/developer while in development mode.
5. Set `META_APP_ID`, `META_APP_SECRET`, `META_REDIRECT_URI`, `PUBLIC_BASE_URL`, and the encryption/session secrets in the host.
6. Deploy the container and confirm `/health` returns `{ "ok": true }`.
7. Open `https://YOUR-DOMAIN/auth/instagram` and complete Instagram's official consent screen.
8. Verify `/mcp` using an MCP-compatible client before registering it in ChatGPT.

Use Meta's current docs: https://developers.facebook.com/docs/instagram-platform/ and https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api

## Deploy

The project is container-ready. Choose a host that supports Docker, persistent storage for `./data`, HTTPS, and environment secrets. Attach a persistent volume at `/app/data` and set `DATABASE_PATH=/app/data/instagram.sqlite`. Deploy from this folder. A free-tier host that sleeps or loses local disk is not suitable for production token storage.

## Security and production hardening still required

Before real customer use, add authenticated admin access to `/disconnect`, rate limits, CSRF/origin controls, audit logs, encrypted backups, token refresh job, webhook verification, per-user tenancy, data deletion/export, error redaction, and Meta App Review. This starter intentionally does not expose token values through MCP tools.
