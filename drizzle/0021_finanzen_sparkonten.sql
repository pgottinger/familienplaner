CREATE TABLE `fin_balance` (
	`account_id` text NOT NULL,
	`month` text NOT NULL,
	`balance_cents` integer NOT NULL,
	`contribution_cents` integer,
	`comment` text DEFAULT '' NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`account_id`, `month`),
	FOREIGN KEY (`account_id`) REFERENCES `fin_account`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `fin_savings_plan` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`from_month` text NOT NULL,
	`start_balance_cents` integer,
	`rate_cents` integer DEFAULT 0 NOT NULL,
	`rate_months` integer DEFAULT 4095 NOT NULL,
	`return_milli_pct` integer DEFAULT 0 NOT NULL,
	`target_cents` integer,
	`target_month` text,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`account_id`) REFERENCES `fin_account`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fin_savings_plan_account_month_idx` ON `fin_savings_plan` (`account_id`,`from_month`);--> statement-breakpoint
ALTER TABLE `fin_account` ADD `start_from_balance` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- Bestehende Konten mit Liquiditätsverlauf nehmen den Startstand künftig aus dem letzten
-- Monatsstand (Entscheidung E3); solange es keinen gibt, gilt weiter der Startstand von Hand.
UPDATE `fin_account` SET `start_from_balance` = 1 WHERE `liquidity` = 1;