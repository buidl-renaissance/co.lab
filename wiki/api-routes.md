# API Routes

This document provides complete documentation for all REST API endpoints in Co.Lab.

## Base URL

Development: `http://localhost:3000`  
Production: `https://co.lab.builddetroit.xyz`

## Authentication

Collaboration endpoints require one of:

- `Authorization: Bearer <access token>` from the PKI flow
- `Authorization: Bearer clb_...` named API key
- The signed `colab_session` cookie, set after a verified sign-in (Renaissance app QR/deep-link on `/link-device`, mini app Quick Auth, Sign in with Farcaster, or `/api/auth/verify`)

The old `user_session` cookie no longer authenticates anything. An invalid Bearer token returns 401 even if a session cookie is present. Cookie-authenticated `POST`/`PUT`/`DELETE` requests from origins that aren't on the CORS allowlist are rejected.

Results are limited to collaborations the caller is a member of (owner, or listed participant). A collaboration the caller can't see returns 404; an action reserved for the owner returns 403.

---

## Collaboration APIs

### Create Collaboration

**POST** `/api/create`

Creates a new collaboration from a transcript.

**Request Body:**
```json
{
  "transcript": "string (required)",
  "templateId": "string (required)"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Generated Title",
    "description": "Generated description",
    "template": { "id": "event", "name": "Host an Event", ... },
    "participants": ["user1", "user2"],
    "answers": {},
    "status": "active",
    "analysis": { ... },
    "transcripts": ["..."],
    "summary": "...",
    "createdAt": "ISO date",
    "updatedAt": "ISO date"
  }
}
```

**Template IDs:** `event`, `artwork`, `contest`, `fundraise`, `workshop`, `webproduct`

---

### List Collaborations

**GET** `/api/collaborations`

Lists the caller's collaborations, with support for pagination and filtering. Requires auth and the `collab:read` scope. The old `username` query parameter is ignored. JSON columns such as `tags` are decoded without throwing, so a bare string like `artwork` (rows written before JSON encoding) still returns as `["artwork"]` instead of 500ing the list.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| `username` | string | Filter by participant username (legacy mode) |
| `q` | string | Search in title and description |
| `template` | string | Filter by template ID (e.g., `event`, `artwork`) |
| `status` | string | Filter by status (`active`, `completed`, `archived`) |
| `tag` | string | Filter by tag |
| `limit` | number | Page size (default: 20) |
| `offset` | number | Pagination offset (default: 0) |

**Response (with pagination params):**
```json
{
  "success": true,
  "data": {
    "collaborations": [
      { "id": "...", "title": "...", ... }
    ],
    "total": 42,
    "limit": 20,
    "offset": 0,
    "hasMore": true
  }
}
```

**Response (legacy mode - username only):**
```json
{
  "success": true,
  "data": [
    { "id": "...", "title": "...", ... }
  ]
}
```

---

### Get Collaboration

**GET** `/api/collaborations/[id]`

Retrieves a single collaboration by ID, with the same access rules as `GET /api/collaborations/[id]`. `PUT` requires membership and the `collab:write` scope, and can't change `shareToken`, `shareMode`, or ownership. Members can read it; anyone can read a collaboration with shareMode `public`. Otherwise returns 404.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "...",
    "shareToken": "uuid (if shared)",
    "shareMode": "private | link | public",
    "tags": ["tag1", "tag2"],
    ...
  }
}
```

---

### Get Collaboration (Legacy)

**GET** `/api/collaboration/[id]`

Retrieves a single collaboration by ID.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "...",
    ...
  }
}
```

---

### Update Collaboration

**PUT** `/api/collaboration/[id]`

Updates an existing collaboration.

**Request Body:** Partial `Collaboration` object with fields to update.

**Response:**
```json
{
  "success": true,
  "data": { ... }
}
```

---

### Add Transcript

**POST** `/api/collaboration/[id]/add`

Adds a new transcript to an existing collaboration and re-analyzes.

**Request Body:**
```json
{
  "transcript": "string (required)"
}
```

**Response:**
```json
{
  "success": true,
  "data": { ... }
}
```

---

### Update Transcript

**POST** `/api/collaboration/[id]/update`

Updates an existing transcript at a specific index.

**Request Body:**
```json
{
  "transcript": "string (required)",
  "transcriptIndex": "number (required)"
}
```

---

## Sharing APIs

### Generate Share Link

**POST** `/api/collaborations/[id]/share`

Generates a share token and sets shareMode to `link`. Owner only; requires the `collab:share` scope.

**Response:**
```json
{
  "success": true,
  "data": {
    "shareToken": "uuid",
    "shareUrl": "https://co.lab.builddetroit.xyz/share/uuid"
  }
}
```

Also available at: `POST /api/collaboration/[id]/share` (legacy singular path)

---

### Revoke Share Link

**DELETE** `/api/collaborations/[id]/share`

Revokes the share token and sets shareMode back to `private`. Owner only; requires the `collab:share` scope.

**Response:**
```json
{
  "success": true
}
```

Also available at: `DELETE /api/collaboration/[id]/share` (legacy singular path)

---

### Get Collaboration by Share Token

**GET** `/api/collaborations/public/[shareToken]`

Retrieves a collaboration by its share token. No authentication required.
Only works for collaborations with shareMode `link` or `public`.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "...",
    ...
  }
}
```

**Error Responses:**
- `404` - Collaboration not found or not shared

---

### Guest links

A guest link is a separate URL from the permanent share token. It opens a public page until a chosen window ends. Default is 7 days. Allowed windows are 1, 7, 30, and 90 days. Anyone with the URL can open it during that window. The collaboration's share token is not included in the page.

**POST** `/api/collaborations/[id]/guest-link`

Requires `Authorization: Bearer` (JWT or `clb_` API key) with scope `collab:share` or `*`. The caller must be the collaboration's creator, a collaborator, or a participant.

**Request Body:**
```json
{ "days": 7 }
```

`days` may be omitted (7), or `1`, `7`, `30`, or `90`.

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "url": "https://co.lab.builddetroit.xyz/g/<token>",
    "days": 7,
    "expiresAt": "ISO-8601",
    "createdAt": "ISO-8601",
    "savedEmails": []
  }
}
```

**GET** lists guest links that have not been turned off. **DELETE** with `{ "id": "<guest link id>" }` turns one off. Turning it off also stops the direct links saved from it.

**GET** `/api/guest/[token]`

No authentication. `data.kind` is `open` (public title, description, and summary, plus `expiresAt`) or `expired` (title and `expiresAt` only). A missing or turned-off link is `404`.

**POST** `/api/guest/[token]/save`

```json
{ "email": "person@example.com" }
```

While the guest link is open, this stores that email and returns a direct URL (`/d/<token>`) that does not expire with the guest window. The same email returns the same direct URL. After the guest link expires, the same email still returns that direct URL. A new email after expiry gets `410`. co.lab keeps the email as the key for that direct link. It does not send mail.

**GET** `/api/direct/[token]`

No authentication. Returns the same public view while the guest link it came from has not been turned off. Expiry of the guest window does not affect it.

---

## Event APIs

### Update Event Details

**POST/PUT** `/api/collaboration/[id]/event-details`

Updates event details for an event-type collaboration.

**Request Body:**
```json
{
  "eventDetails": {
    "eventTitle": "string (required)",
    "date": "YYYY-MM-DD (required)",
    "time": "HH:MM AM/PM (required)",
    "location": "string (required)",
    "endTime": "string (optional)",
    "timezone": "string (optional)",
    "tags": ["tag1", "tag2"],
    "eventType": "standard | renaissance"
  }
}
```

---

### Generate Flyer

**POST** `/api/collaboration/[id]/generate-flyer`

Generates an AI promotional flyer using DALL-E 3.

**Request Body:**
```json
{
  "style": "optional style hint"
}
```

**Response:**
```json
{
  "success": true,
  "data": { ... },
  "flyerUrl": "https://..."
}
```

**Requirements:**
- Collaboration must be of type `event`
- Event details must include `eventTitle`

---

### Publish Event

**POST** `/api/collaboration/[id]/publish-event`

Publishes an event to the external events platform.

**Response:**
```json
{
  "success": true,
  "data": { ... },
  "externalEventId": 12345
}
```

**Requirements:**
- Event must have title, date, and location
- Requires `EVENTS_API_URL` and `EVENTS_API_KEY` environment variables

---

## Audio/Media APIs

### Transcribe Audio

**POST** `/api/transcribe`

Transcribes audio to text using OpenAI Whisper.

**Request Body:**
```json
{
  "audio": "data:audio/wav;base64,..."
}
```

**Response:**
```json
{
  "success": true,
  "transcript": "Transcribed text..."
}
```

**Config:** Max body size: 10MB

---

### Upload File

**POST** `/api/upload`

Uploads an image file to DigitalOcean Spaces.

**Request Body:**
```json
{
  "file": "base64 encoded file",
  "fileName": "image.png",
  "contentType": "image/png"
}
```

**Response:**
```json
{
  "success": true,
  "url": "https://..."
}
```

---

## Authentication APIs

### Verify Auth

**POST** `/api/auth/verify`

Verifies Farcaster authentication (Quick Auth JWT or SIWF).

**Request Body (Quick Auth):**
```json
{
  "token": "JWT token"
}
```

**Request Body (SIWF):**
```json
{
  "message": "hex message",
  "signature": "signature",
  "authMethod": "siwf"
}
```

**Response:**
```json
{
  "success": true,
  "user": {
    "id": "user-id",
    "fid": "12345",
    "username": "alice",
    "displayName": "Alice",
    "pfpUrl": "https://..."
  }
}
```

---

### Get Current User

**GET** `/api/user/me`

Retrieves the currently authenticated user.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| `userId` | string | Optional user ID fallback |

**Response:**
```json
{
  "user": {
    "id": "...",
    "fid": "...",
    "username": "...",
    "displayName": "...",
    "pfpUrl": "..."
  }
}
```

**Note:** Checks Authorization header (Bearer token), query param, then cookie.

---

## Session APIs

### Get Session

**GET** `/api/auth/session` returns `{ "success": true, "data": { "user": { ... } | null } }` for the signed `colab_session` cookie. **DELETE** signs out.

### Sign in with Renaissance

Primary `/link-device` path. Matches the Renaissance app QR protocol used by people.builddetroit.xyz: the browser starts a short-lived session, shows `renaissance://authenticate?token=&callbackUrl=&appName=co.lab`, and the app signs `Authenticate session: {token}` with the user's wallet.

**POST** `/api/auth/renaissance/start` creates a pending session in Turso, sets a signed `colab_renaissance` cookie, and returns `{ "url", "expiresIn" }` (`expiresIn` is 300 seconds).

**POST** `/api/auth/renaissance/complete` is the app callback. Body: `{ "token", "signature", "publicAddress" }`. It recovers the signer, looks up the People user at `PEOPLE_API_URL` (default `https://people.builddetroit.xyz`) `/api/users/address/:address`, upserts a co.lab user (Farcaster fid when People has a positive `farcasterId`, otherwise `r:{peopleId}`), and marks the session complete. It does not set `colab_session`. Username/displayName from the request body are ignored.

**POST** `/api/auth/renaissance/status` is polled by the originating browser. It returns `{ "state": "pending" }` until complete, then sets `colab_session` and returns `{ "state": "completed", "user": { ... } }`.

### Sign in with Farcaster

Secondary `/link-device` path.

**POST** `/api/auth/siwf/start` opens a Farcaster relay channel and returns `{ "url", "expiresIn" }`. Show `url` as a link or QR code.

**POST** `/api/auth/siwf/status` polls the channel. It returns `{ "state": "pending" }` until the user approves, then verifies the signed message and its nonce, sets the session cookie, and returns `{ "state": "completed", "user": { ... } }`. If the Farcaster relay is down, it stays `{ "state": "pending" }` so the UI can retry instead of failing the sign-in.

### Mini App Sign-in

**POST** `/api/auth/miniapp` with `{ fid, username, displayName, pfpUrl, quickAuthToken }`. A session is only issued when `quickAuthToken` (from `sdk.quickAuth.getToken()`) verifies for the same fid; the username is then taken from Neynar or the Farcaster name registry, not from the request.

---

## PKI Authentication APIs

### Register Public Key

**POST** `/api/auth/pki/register-key`

Registers an Ed25519 public key for the signed-in user. Requires the `colab_session` cookie; Bearer tokens and API keys are rejected with 401, so a device can only be linked by someone signed in on the web. Native apps should open `/link-device?pk=<hex>&label=<name>&redirect_uri=drifter://colab-linked`, which signs the user in with Renaissance (Farcaster SIWF is secondary), asks for approval, calls this endpoint, and redirects with `status=linked&keyId=<id>` or `status=cancelled`.

Returns 201 for a new key, 200 if the key is already yours, 403 if `userId` is sent and isn't the session user, and 409 if another user holds the key.

**Request Body:**
```json
{
  "userId": "string (optional, must match the session user)",
  "publicKey": "string (required, 64-char hex Ed25519 public key)",
  "label": "string (required)"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "key-uuid",
    "publicKey": "...",
    "label": "...",
    "createdAt": "ISO date"
  }
}
```

---

### Request Challenge

**POST** `/api/auth/pki/challenge`

Requests a challenge nonce for signature verification.

**Request Body:**
```json
{
  "publicKey": "string (required, 64-char hex)"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "nonce": "32-char-random-string",
    "expiresIn": 120
  }
}
```

**Rate Limit:** 10 requests per minute per IP.

---

### Verify Signature

**POST** `/api/auth/pki/verify`

Verifies the Ed25519 signature and issues tokens.

**Request Body:**
```json
{
  "publicKey": "string (required)",
  "signature": "string (required, 128-char hex Ed25519 signature)",
  "nonce": "string (required)",
  "scopes": ["user:read", "collab:read", "collab:write", "collab:share"]
}
```

`scopes` is optional and defaults to `["*"]`. Allowed values: `*`, `user:read`, `collab:read`, `collab:write`, `collab:share`, `collab:delete`, `github:read`. Unknown scopes return 400. Refreshed tokens keep the same scopes.

**Response:**
```json
{
  "success": true,
  "data": {
    "accessToken": "JWT",
    "refreshToken": "64-char-token",
    "expiresIn": 900,
    "tokenType": "Bearer",
    "scopes": ["user:read", "collab:read", "collab:write", "collab:share"]
  }
}
```

---

### Refresh Token

**POST** `/api/auth/pki/refresh`

Rotates the refresh token and issues new access token.

**Request Body:**
```json
{
  "refreshToken": "string (required)"
}
```

**Response:** Same as verify endpoint.

---

## API Key Management APIs

All API key management endpoints require a valid access token in the Authorization header.

### List API Keys

**GET** `/api/auth/api-keys`

Lists all active API keys for the authenticated user.

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "key-uuid",
      "keyPrefix": "clb_AbCdEf12",
      "label": "...",
      "scopes": ["*"],
      "lastUsedAt": "ISO date or null",
      "expiresAt": "ISO date or null",
      "createdAt": "ISO date"
    }
  ]
}
```

---

### Create API Key

**POST** `/api/auth/api-keys`

Creates a new API key.

**Request Body:**
```json
{
  "label": "string (required)",
  "scopes": ["string array (required)"],
  "expiresAt": "ISO date (optional)"
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "id": "key-uuid",
    "rawKey": "clb_...",
    "keyPrefix": "clb_AbCdEf12",
    "label": "...",
    "scopes": ["*"],
    "expiresAt": null,
    "createdAt": "ISO date"
  }
}
```

**Note:** `rawKey` is only returned once. Store it securely.

---

### Revoke API Key

**DELETE** `/api/auth/api-keys/[id]`

Revokes an API key.

**Response:**
```json
{
  "success": true
}
```

---

## Public Key Management APIs

### List Public Keys

**GET** `/api/auth/public-keys`

Lists all active public keys for the authenticated user.

**Response:**
```json
{
  "success": true,
  "data": [
    {
      "id": "key-uuid",
      "publicKey": "64-char-hex",
      "label": "...",
      "createdAt": "ISO date"
    }
  ]
}
```

---

### Revoke Public Key

**DELETE** `/api/auth/public-keys/[id]`

Revokes a public key.

**Response:**
```json
{
  "success": true
}
```

---

## Frame APIs

### Frame Start

**POST** `/api/frames/start`

Handles Farcaster frame button press to start a collaboration.

**Response:**
```json
{
  "image": "https://.../co.lab-start.jpg",
  "text": "You're ready to start a Collab session from Farcaster.",
  "buttons": [{ "label": "Open Collabs", "action": "post_redirect" }],
  "postUrl": "https://.../collabs"
}
```

---

## MCP API

### MCP Endpoint

**POST** `/api/mcp`

Model Context Protocol endpoint for AI agent integration.

See [MCP Integration Documentation](./mcp-integration.md) for complete details.

---

## Contact API

### Submit Contact Form

**POST** `/api/contact`

Submits a contact form message.

**Request Body:**
```json
{
  "name": "string (required)",
  "email": "string (required)",
  "subject": "string (required)",
  "message": "string (required)"
}
```

---

## GitHub APIs

### Start OAuth

**GET** `/api/github/oauth/start`

Initiates GitHub OAuth flow.

**Query Parameters:**
| Parameter | Type | Description |
|-----------|------|-------------|
| `redirectTo` | string | Post-auth redirect URL |

---

### OAuth Callback

**GET** `/api/github/oauth/callback`

Handles GitHub OAuth callback after user authorization.

---

## Error Responses

All endpoints return consistent error responses:

```json
{
  "success": false,
  "error": "Error message description"
}
```

**HTTP Status Codes:**
| Code | Description |
|------|-------------|
| 400 | Bad Request - Invalid parameters |
| 401 | Unauthorized - Authentication required |
| 404 | Not Found - Resource doesn't exist |
| 405 | Method Not Allowed |
| 429 | Rate Limit Exceeded |
| 500 | Internal Server Error |
