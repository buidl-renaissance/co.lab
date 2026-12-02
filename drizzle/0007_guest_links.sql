-- Time-boxed guest links and the direct links saved from them by email.
CREATE TABLE guest_links (
  id TEXT PRIMARY KEY,
  collaborationId TEXT NOT NULL,
  token TEXT NOT NULL,
  durationDays INTEGER NOT NULL,
  expiresAt INTEGER NOT NULL,
  createdByUserId TEXT NOT NULL,
  revokedAt INTEGER,
  createdAt INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX guest_links_token_unique ON guest_links (token);
--> statement-breakpoint
CREATE INDEX guest_links_collaborationId_idx ON guest_links (collaborationId);
--> statement-breakpoint
CREATE TABLE saved_links (
  id TEXT PRIMARY KEY,
  guestLinkId TEXT NOT NULL,
  collaborationId TEXT NOT NULL,
  email TEXT NOT NULL,
  token TEXT NOT NULL,
  createdAt INTEGER NOT NULL DEFAULT (strftime('%s', 'now'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX saved_links_token_unique ON saved_links (token);
--> statement-breakpoint
CREATE UNIQUE INDEX saved_links_guest_email_unique ON saved_links (guestLinkId, email);
