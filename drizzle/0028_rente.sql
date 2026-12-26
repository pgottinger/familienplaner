CREATE TABLE `fin_retirement` (
	`id` text PRIMARY KEY NOT NULL,
	`consume` integer DEFAULT true NOT NULL,
	`consume_until_age` integer DEFAULT 95 NOT NULL,
	`reserve_cents` integer DEFAULT 0 NOT NULL,
	`housing` text DEFAULT 'owned' NOT NULL,
	`maintenance_cents` integer DEFAULT 0 NOT NULL,
	`rent_cents` integer DEFAULT 0 NOT NULL,
	`rent_growth_milli_pct` integer DEFAULT 2000 NOT NULL,
	`inflation_milli_pct` integer DEFAULT 2000 NOT NULL,
	`pension_growth_milli_pct` integer DEFAULT 2000 NOT NULL,
	`return_before_milli_pct` integer DEFAULT 5000 NOT NULL,
	`return_after_milli_pct` integer DEFAULT 3000 NOT NULL,
	`deduct_statutory_bp` integer DEFAULT 2000 NOT NULL,
	`deduct_company_bp` integer DEFAULT 2500 NOT NULL,
	`deduct_private_bp` integer DEFAULT 1500 NOT NULL,
	`deduct_pension_bp` integer DEFAULT 1500 NOT NULL,
	`deduct_assets_bp` integer DEFAULT 1000 NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `fin_retirement_account` (
	`account_id` text PRIMARY KEY NOT NULL,
	`included` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `fin_account`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `fin_retirement_extra` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`position` real NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `fin_retirement_income` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`reached_cents` integer,
	`stated_on` text,
	`value_basis` text DEFAULT 'today' NOT NULL,
	`payout` text DEFAULT 'monthly' NOT NULL,
	`from_month` text,
	`growth_milli_pct` integer DEFAULT 0 NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `fin_retirement_income_person_idx` ON `fin_retirement_income` (`person_id`);--> statement-breakpoint
CREATE TABLE `fin_retirement_item` (
	`key` text PRIMARY KEY NOT NULL,
	`mode` text NOT NULL,
	`amount_cents` integer,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `fin_retirement_person` (
	`person_id` text PRIMARY KEY NOT NULL,
	`birth_date` text NOT NULL,
	`retire_age_months` integer NOT NULL,
	`insurance` text DEFAULT 'statutory' NOT NULL,
	`insurance_cents` integer DEFAULT 0 NOT NULL,
	`insurance_subsidy_cents` integer DEFAULT 0 NOT NULL,
	`insurance_growth_milli_pct` integer DEFAULT 4000 NOT NULL,
	`salary_cents` integer,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade
);
