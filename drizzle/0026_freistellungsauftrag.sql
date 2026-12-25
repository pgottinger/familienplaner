ALTER TABLE `fin_account` ADD `tax_allowance_cents` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `fin_account` ADD `partial_exemption_bp` integer DEFAULT 3000 NOT NULL;--> statement-breakpoint
ALTER TABLE `fin_account` ADD `church_tax_bp` integer DEFAULT 0 NOT NULL;