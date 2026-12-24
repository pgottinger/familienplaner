CREATE TABLE `fin_pension` (
	`account_id` text PRIMARY KEY NOT NULL,
	`model_id` text NOT NULL,
	`beneficiary_person_id` text,
	`birth_date` text,
	`from_year` integer NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `fin_account`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`model_id`) REFERENCES `fin_subsidy_model`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`beneficiary_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `fin_pension_child` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`person_id` text,
	`name` text NOT NULL,
	`birth_year` integer NOT NULL,
	`until_year` integer,
	`position` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `fin_pension`(`account_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `fin_pension_child_account_idx` ON `fin_pension_child` (`account_id`);--> statement-breakpoint
CREATE TABLE `fin_pension_year` (
	`account_id` text NOT NULL,
	`year` integer NOT NULL,
	`own_contribution_cents` integer,
	`min_contribution_cents` integer,
	`received_cents` integer,
	`received_on` text,
	`tax_benefit_cents` integer,
	`comment` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `year`),
	FOREIGN KEY (`account_id`) REFERENCES `fin_pension`(`account_id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `fin_subsidy_model` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`key` text DEFAULT 'custom' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `fin_subsidy_rule` (
	`id` text PRIMARY KEY NOT NULL,
	`model_id` text NOT NULL,
	`from_year` integer NOT NULL,
	`params` text NOT NULL,
	`source` text NOT NULL,
	`checked_on` text,
	`note` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`model_id`) REFERENCES `fin_subsidy_model`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fin_subsidy_rule_model_year_idx` ON `fin_subsidy_rule` (`model_id`,`from_year`);