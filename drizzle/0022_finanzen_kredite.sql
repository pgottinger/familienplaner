CREATE TABLE `fin_loan` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`bank` text DEFAULT '' NOT NULL,
	`account_id` text,
	`principal_cents` integer NOT NULL,
	`disbursed_on` text,
	`first_payment_month` text NOT NULL,
	`rate_milli_pct` integer NOT NULL,
	`payment_cents` integer NOT NULL,
	`fixed_until_month` text,
	`special_limit_bp` integer,
	`convention` text DEFAULT 'monthly_30_360' NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `fin_account`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `fin_loan_actual` (
	`id` text PRIMARY KEY NOT NULL,
	`loan_id` text NOT NULL,
	`date` text NOT NULL,
	`residual_cents` integer NOT NULL,
	`comment` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`loan_id`) REFERENCES `fin_loan`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fin_loan_actual_loan_date_idx` ON `fin_loan_actual` (`loan_id`,`date`);--> statement-breakpoint
CREATE TABLE `fin_loan_period` (
	`id` text PRIMARY KEY NOT NULL,
	`loan_id` text NOT NULL,
	`from_month` text NOT NULL,
	`rate_milli_pct` integer NOT NULL,
	`payment_cents` integer NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`loan_id`) REFERENCES `fin_loan`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fin_loan_period_loan_month_idx` ON `fin_loan_period` (`loan_id`,`from_month`);--> statement-breakpoint
CREATE TABLE `fin_loan_special` (
	`id` text PRIMARY KEY NOT NULL,
	`loan_id` text NOT NULL,
	`kind` text NOT NULL,
	`month` integer,
	`from_month` text NOT NULL,
	`to_month` text,
	`amount_cents` integer NOT NULL,
	`comment` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`loan_id`) REFERENCES `fin_loan`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `fin_loan_special_loan_idx` ON `fin_loan_special` (`loan_id`);--> statement-breakpoint
-- Verweis eines Plan-Postens auf einen Kredit (E-20). drizzle-kit lässt bei ALTER TABLE die
-- Löschregel weg; ergänzt, damit sie zum Schema passt (Kredit gelöscht → Verweis leer).
ALTER TABLE `fin_plan_item` ADD `loan_id` text REFERENCES fin_loan(id) ON DELETE set null;--> statement-breakpoint
ALTER TABLE `fin_plan_item` ADD `loan_part` text;--> statement-breakpoint
CREATE INDEX `fin_plan_item_loan_idx` ON `fin_plan_item` (`loan_id`);