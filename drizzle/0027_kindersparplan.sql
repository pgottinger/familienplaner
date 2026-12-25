CREATE TABLE `kid_savings_account` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `kid_savings_account_person_id_unique` ON `kid_savings_account` (`person_id`);--> statement-breakpoint
CREATE TABLE `kid_savings_entry` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`cents` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `kid_savings_account`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `kid_savings_entry_account_date_idx` ON `kid_savings_entry` (`account_id`,`date`);--> statement-breakpoint
CREATE TABLE `kid_savings_rule` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`from_month` text NOT NULL,
	`rate_cents` integer NOT NULL,
	`interest_bp` integer NOT NULL,
	`interval` text NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `kid_savings_account`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `kid_savings_rule_account_month_idx` ON `kid_savings_rule` (`account_id`,`from_month`);