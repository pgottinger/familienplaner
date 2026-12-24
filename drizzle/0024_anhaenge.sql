CREATE TABLE `attachment` (
	`id` text PRIMARY KEY NOT NULL,
	`todo_item_id` text,
	`event_id` text,
	`mime` text NOT NULL,
	`size` integer NOT NULL,
	`keep` integer DEFAULT false NOT NULL,
	`event_end_date` text,
	`missing_since` integer,
	`deleted_at` integer,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`todo_item_id`) REFERENCES `todo_item`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `attachment_todo_item_idx` ON `attachment` (`todo_item_id`);--> statement-breakpoint
CREATE INDEX `attachment_event_idx` ON `attachment` (`event_id`);