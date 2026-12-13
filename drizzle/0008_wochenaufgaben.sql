CREATE TABLE `chore` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`note` text,
	`frequency_unit` text NOT NULL,
	`frequency_count` integer DEFAULT 1 NOT NULL,
	`start_date` text NOT NULL,
	`assign_mode` text NOT NULL,
	`rotation_unit` text,
	`rotation_count` integer,
	`rotation_anchor` text,
	`rotation_anchor_index` integer,
	`position` real DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `chore_occurrence` (
	`chore_id` text NOT NULL,
	`period_start` text NOT NULL,
	`taken_by` text,
	`done_at` integer,
	`done_by` text,
	PRIMARY KEY(`chore_id`, `period_start`),
	FOREIGN KEY (`chore_id`) REFERENCES `chore`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`taken_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`done_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `chore_occurrence_period_idx` ON `chore_occurrence` (`period_start`);--> statement-breakpoint
CREATE TABLE `chore_person` (
	`chore_id` text NOT NULL,
	`person_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`chore_id`, `person_id`),
	FOREIGN KEY (`chore_id`) REFERENCES `chore`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
