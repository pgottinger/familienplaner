CREATE TABLE `fin_audit` (
	`id` text PRIMARY KEY NOT NULL,
	`at` integer NOT NULL,
	`person_id` text,
	`person_name` text NOT NULL,
	`action` text NOT NULL,
	`entity` text NOT NULL,
	`entity_id` text,
	`label` text NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `fin_audit_at_idx` ON `fin_audit` (`at`);--> statement-breakpoint
ALTER TABLE `person` ADD `role` text DEFAULT 'child' NOT NULL;--> statement-breakpoint
-- Von Hand ergänzt (Issue #114, US-1): Bestand übernehmen – wer Admin ist, wird Eltern.
UPDATE `person` SET `role` = 'parent' WHERE `is_admin` = 1;
