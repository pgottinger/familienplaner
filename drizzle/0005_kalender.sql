CREATE TABLE `calendar_event` (
	`id` text PRIMARY KEY NOT NULL,
	`summary` text DEFAULT '' NOT NULL,
	`all_day` integer NOT NULL,
	`start_raw` text NOT NULL,
	`end_raw` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`start_time` text,
	`end_time` text,
	`location` text,
	`description` text,
	`html_link` text,
	`attendees` text DEFAULT '[]' NOT NULL,
	`status` text,
	`updated` text,
	`recurring_event_id` text
);
--> statement-breakpoint
CREATE INDEX `calendar_event_range_idx` ON `calendar_event` (`start_date`,`end_date`);--> statement-breakpoint
CREATE TABLE `calendar_sync_state` (
	`id` text PRIMARY KEY NOT NULL,
	`calendar_id` text,
	`sync_token` text,
	`last_sync_at` integer,
	`last_full_sync_at` integer,
	`last_error` text,
	`last_error_at` integer
);
--> statement-breakpoint
ALTER TABLE `person` ADD `google_email` text;