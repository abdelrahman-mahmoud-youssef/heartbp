CREATE TABLE `sync_cursor` (
	`id` integer PRIMARY KEY NOT NULL,
	`cursor` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sync_outbox` (
	`seq` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text NOT NULL,
	`base_version` integer NOT NULL,
	`failed_code` text
);
--> statement-breakpoint
CREATE INDEX `sync_outbox_entity_id_idx` ON `sync_outbox` (`entity_id`);--> statement-breakpoint
CREATE TABLE `dose_events` (
	`id` text PRIMARY KEY NOT NULL,
	`medication_id` text NOT NULL,
	`schedule_id` text NOT NULL,
	`scheduled_local` text NOT NULL,
	`scheduled_at` integer NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`acted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`version` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "dose_events_status_ck" CHECK("dose_events"."status" IN ('pending', 'taken', 'skipped', 'missed'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `dose_events_medication_local_uq` ON `dose_events` (`medication_id`,`scheduled_local`);--> statement-breakpoint
CREATE INDEX `dose_events_scheduled_at_idx` ON `dose_events` (`scheduled_at`);--> statement-breakpoint
CREATE INDEX `dose_events_status_idx` ON `dose_events` (`status`);--> statement-breakpoint
CREATE TABLE `medication_schedules` (
	`id` text PRIMARY KEY NOT NULL,
	`medication_id` text NOT NULL,
	`time_of_day` text NOT NULL,
	`weekdays` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`version` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "medication_schedules_weekdays_ck" CHECK("medication_schedules"."weekdays" BETWEEN 1 AND 127)
);
--> statement-breakpoint
CREATE INDEX `medication_schedules_medication_idx` ON `medication_schedules` (`medication_id`);--> statement-breakpoint
CREATE TABLE `medications` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`dose_text` text NOT NULL,
	`instructions` text,
	`start_date` text NOT NULL,
	`end_date` text,
	`active` integer DEFAULT true NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`version` integer DEFAULT 0 NOT NULL
);
