CREATE TABLE `fin_retirement_rule` (
	`from_year` integer PRIMARY KEY NOT NULL,
	`params` text NOT NULL,
	`source_pension` text DEFAULT '' NOT NULL,
	`source_health` text DEFAULT '' NOT NULL,
	`source_tax` text DEFAULT '' NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`checked_on` text,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
ALTER TABLE `fin_retirement` ADD `joint_tax` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `fin_retirement` ADD `reform` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `fin_retirement_income` ADD `tax` text;