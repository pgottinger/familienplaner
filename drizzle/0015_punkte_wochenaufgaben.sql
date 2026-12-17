ALTER TABLE `activity` ADD `points` integer;--> statement-breakpoint
ALTER TABLE `chore` ADD `points` integer DEFAULT 10 NOT NULL;