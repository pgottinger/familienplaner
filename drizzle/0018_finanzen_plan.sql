CREATE TABLE `fin_account` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`kind` text DEFAULT 'giro' NOT NULL,
	`bank` text DEFAULT '' NOT NULL,
	`owner_person_id` text,
	`description` text DEFAULT '' NOT NULL,
	`position` real NOT NULL,
	`is_main` integer DEFAULT false NOT NULL,
	`liquidity` integer DEFAULT false NOT NULL,
	`cycle_start_day` integer DEFAULT 1 NOT NULL,
	`start_balance_cents` integer DEFAULT 0 NOT NULL,
	`buffer_cents` integer DEFAULT 0 NOT NULL,
	`archived_at` integer,
	`created_by` text,
	`created_at` integer NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`owner_person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fin_account_main_idx` ON `fin_account` (`is_main`) WHERE "fin_account"."is_main" = 1;--> statement-breakpoint
CREATE TABLE `fin_category` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`stage` text DEFAULT 'other' NOT NULL,
	`position` real NOT NULL
);
--> statement-breakpoint
CREATE TABLE `fin_plan` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`valid_from` text NOT NULL,
	`lock_mode` text DEFAULT 'auto' NOT NULL,
	`locked_at` integer,
	`copied_from_id` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `fin_plan_valid_from_idx` ON `fin_plan` (`valid_from`);--> statement-breakpoint
CREATE TABLE `fin_plan_item` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`category_id` text NOT NULL,
	`amount_basis` text DEFAULT 'month' NOT NULL,
	`due_months` integer DEFAULT 4095 NOT NULL,
	`booking_day` integer,
	`valid_from` text,
	`valid_to` text,
	`end_uncertain` integer DEFAULT false NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`position` real NOT NULL,
	`updated_by` text,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `fin_plan`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `fin_category`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`updated_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `fin_plan_item_plan_idx` ON `fin_plan_item` (`plan_id`);--> statement-breakpoint
CREATE TABLE `fin_plan_leg` (
	`item_id` text NOT NULL,
	`account_id` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`position` integer DEFAULT 0 NOT NULL,
	PRIMARY KEY(`item_id`, `account_id`),
	FOREIGN KEY (`item_id`) REFERENCES `fin_plan_item`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `fin_account`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `fin_plan_leg_account_idx` ON `fin_plan_leg` (`account_id`);--> statement-breakpoint
ALTER TABLE `session` ADD `finance_unlocked_at` integer;--> statement-breakpoint
-- Von Hand ergänzt (Issue #114, E-9): Startliste der Kategorien aus dem Aufbau der bisherigen
-- Tabelle, jede mit ihrer Kaskadenstufe (AN-4). Eltern können sie umbenennen und ergänzen.
INSERT INTO `fin_category` (`id`, `name`, `stage`, `position`) VALUES
	('28f2169f-5c49-4ffd-9fb6-a0b86538eecc', 'Einnahmen', 'income', 1),
	('702c2329-2175-4674-8282-13c7264d197b', 'Laufende Kosten', 'running', 2),
	('a69390d3-4223-4863-9aea-98bfba39ebcf', 'Sparen', 'saving', 3),
	('8ba8b580-4ebd-4c8a-af73-9884ce9b9f94', 'Lebensmittel und Einkäufe', 'other', 4),
	('09e66ae5-b987-4da1-a9b6-dc1264dc411c', 'Haus', 'other', 5),
	('69fb2376-bc17-4415-8eaf-c79605f20261', 'Versicherungen', 'other', 6),
	('c3fd9b51-f667-4eb7-8997-09f5226c6f61', 'Kinder', 'other', 7),
	('9e633d3c-604b-48d7-a3f7-0d339b93030c', 'Sonstiges', 'other', 8),
	('ee636e73-b972-435b-8004-4d4a7d1214fa', 'Streaming', 'other', 9);
