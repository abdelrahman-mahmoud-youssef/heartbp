CREATE TABLE `assistant_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`role` text NOT NULL,
	`kind` text NOT NULL,
	`text` text NOT NULL,
	`red_flags` text NOT NULL,
	`actions` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `assistant_messages_created_at_idx` ON `assistant_messages` (`created_at`);