# GitHub integration setup

GitHub features are optional for local analysis. In this checkout, OAuth repository listing/linking and signed webhook intake exist, but no GitHub credentials are configured and PR diff analysis is not implemented.

## OAuth App

1. On GitHub, open **Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Set the application homepage to `http://localhost:5173` for local development.
3. Set **Authorization callback URL** to `http://localhost:4000/api/v1/github/callback` (or the exact public backend origin plus `/api/v1/github/callback` in deployment).
4. Create the app and copy its client ID and client secret into the untracked root `.env`.
5. Generate a separate 32-byte token-encryption key: `openssl rand -base64 32`.

```dotenv
GITHUB_CLIENT_ID=your_oauth_app_client_id
GITHUB_CLIENT_SECRET=your_oauth_app_client_secret
GITHUB_CALLBACK_URL=http://localhost:4000/api/v1/github/callback
TOKEN_ENCRYPTION_KEY=replace_with_openssl_generated_32_byte_key
GITHUB_WEBHOOK_SECRET=replace_with_a_long_random_webhook_secret
```

Keep `.env` private. Do not paste OAuth secrets, encryption keys, or webhook secrets into issue reports or commits. The application requests repository read access to list and link repositories. It does not request permission to write pull request reviews; automated review comments are not implemented.

## Webhook setup

1. In the OAuth App or repository webhook settings, choose **Add webhook**.
2. Use content type `application/json` and the secret matching `GITHUB_WEBHOOK_SECRET`.
3. For local testing, expose the local backend only through a tunnel you control, then set the URL to `<public-backend-origin>/api/v1/github/webhook`.
4. Select only events that the integration consumes. Current code verifies the raw body signature and records delivery metadata idempotently; it does not fetch or analyze pull-request diffs.
5. Inspect GitHub's delivery response and server logs. A local configuration without a public tunnel cannot receive GitHub deliveries.

## Local verification

Start the app and database/Redis, then connect from **Repositories**. The callback must exactly match the value registered with GitHub. Verify that the connected state is shown, repositories can be listed and linked, disconnect removes the stored connection, and a signed webhook returns success. A missing/mismatched secret must be rejected. Do not verify by enabling PR write permissions: that feature is not available.

No credentials are required for normal CI. OAuth and webhook verification against GitHub remain unverified until credentials and network access are available.
