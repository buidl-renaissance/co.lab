ALTER TABLE collaborations ADD COLUMN ownerUserId TEXT;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS collaborations_ownerUserId_idx ON collaborations (ownerUserId);
--> statement-breakpoint
ALTER TABLE users ADD COLUMN usernameVerifiedAt INTEGER;
--> statement-breakpoint
ALTER TABLE refresh_tokens ADD COLUMN scopes TEXT;
