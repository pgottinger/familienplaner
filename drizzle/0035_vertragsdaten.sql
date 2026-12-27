ALTER TABLE `fin_account` ADD `power_of_attorney` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `fin_plan_item` ADD `provider` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `fin_plan_item` ADD `contract_number` text DEFAULT '' NOT NULL;