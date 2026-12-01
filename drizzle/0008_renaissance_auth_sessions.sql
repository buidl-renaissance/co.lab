CREATE TABLE `renaissance_auth_sessions` (
	`token` text PRIMARY KEY NOT NULL,
	`expiresAt` integer NOT NULL,
	`userId` text,
	`consumedAt` integer,
	`createdAt` integer DEFAULT (strftime('%s', 'now')) NOT NULL
);
