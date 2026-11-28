CREATE TABLE `audit_events` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`ref_id` text,
	`actor` text NOT NULL,
	`occurred_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "audit_events_kind_ck" CHECK("audit_events"."kind" IN ('alert_raised', 'alert_delivered', 'emergency_started', 'contact_notified', 'call_launched', 'emergency_ended', 'target_changed'))
);
--> statement-breakpoint
CREATE INDEX `audit_events_kind_idx` ON `audit_events` (`kind`);--> statement-breakpoint
CREATE TABLE `bp_readings` (
	`id` text PRIMARY KEY NOT NULL,
	`systolic_mmhg` integer NOT NULL,
	`diastolic_mmhg` integer NOT NULL,
	`pulse_bpm` integer,
	`measured_at` integer NOT NULL,
	`time_zone` text NOT NULL,
	`arm` text,
	`position` text,
	`source` text NOT NULL,
	`note` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`version` integer DEFAULT 0 NOT NULL,
	CONSTRAINT "bp_readings_order_ck" CHECK("bp_readings"."systolic_mmhg" > "bp_readings"."diastolic_mmhg")
);
--> statement-breakpoint
CREATE INDEX `bp_readings_measured_at_idx` ON `bp_readings` (`measured_at`);--> statement-breakpoint
CREATE TABLE `bp_targets` (
	`id` text PRIMARY KEY NOT NULL,
	`systolic_upper_mmhg` integer NOT NULL,
	`systolic_lower_mmhg` integer,
	`diastolic_upper_mmhg` integer NOT NULL,
	`diastolic_lower_mmhg` integer,
	`pulse_lower_bpm` integer,
	`pulse_upper_bpm` integer,
	`set_by` text NOT NULL,
	`effective_from` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`version` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE INDEX `bp_targets_effective_from_idx` ON `bp_targets` (`effective_from`);