CREATE TABLE `article` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`default_quantity` text,
	`recurring` integer DEFAULT false NOT NULL,
	`interval_days` integer,
	`last_bought_at` integer,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `article_name_key_unique` ON `article` (`name_key`);--> statement-breakpoint
CREATE TABLE `shopping_item` (
	`id` text PRIMARY KEY NOT NULL,
	`list_id` text NOT NULL,
	`article_id` text,
	`name` text NOT NULL,
	`quantity` text,
	`position` real DEFAULT 0 NOT NULL,
	`source` text DEFAULT 'manuell' NOT NULL,
	`checked_at` integer,
	`checked_by` text,
	`added_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`list_id`) REFERENCES `shopping_list`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`article_id`) REFERENCES `article`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`checked_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`added_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `shopping_item_list_id_idx` ON `shopping_item` (`list_id`);--> statement-breakpoint
CREATE INDEX `shopping_item_article_id_idx` ON `shopping_item` (`article_id`);--> statement-breakpoint
CREATE TABLE `shopping_list` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`position` real DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `todo_item` (
	`id` text PRIMARY KEY NOT NULL,
	`list_id` text NOT NULL,
	`title` text NOT NULL,
	`note` text,
	`due_date` text,
	`position` real DEFAULT 0 NOT NULL,
	`done_at` integer,
	`done_by` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`list_id`) REFERENCES `todo_list`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`done_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `todo_item_list_id_idx` ON `todo_item` (`list_id`);--> statement-breakpoint
CREATE TABLE `todo_item_assignee` (
	`item_id` text NOT NULL,
	`person_id` text NOT NULL,
	PRIMARY KEY(`item_id`, `person_id`),
	FOREIGN KEY (`item_id`) REFERENCES `todo_item`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `todo_item_assignee_person_idx` ON `todo_item_assignee` (`person_id`);--> statement-breakpoint
CREATE TABLE `todo_list` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`position` real DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL
);
