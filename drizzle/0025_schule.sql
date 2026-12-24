CREATE TABLE `school_block` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	`title` text NOT NULL,
	`kind` text NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `school_plan`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `school_block_plan_idx` ON `school_block` (`plan_id`);--> statement-breakpoint
CREATE TABLE `school_day_change` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`periods` text,
	`end_time` text,
	`reason` text,
	`bring` text,
	`note` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `school_day_change_person_date_idx` ON `school_day_change` (`person_id`,`date`);--> statement-breakpoint
CREATE TABLE `school_grade` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`date` text NOT NULL,
	`subject` text NOT NULL,
	`grade` text NOT NULL,
	`note` text,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `school_grade_person_date_idx` ON `school_grade` (`person_id`,`date`);--> statement-breakpoint
CREATE TABLE `school_lesson` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`weekday` integer NOT NULL,
	`period` integer NOT NULL,
	`subject_id` text NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `school_plan`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`subject_id`) REFERENCES `school_subject`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `school_lesson_plan_slot_idx` ON `school_lesson` (`plan_id`,`weekday`,`period`);--> statement-breakpoint
CREATE INDEX `school_lesson_subject_idx` ON `school_lesson` (`subject_id`);--> statement-breakpoint
CREATE TABLE `school_period` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`number` integer NOT NULL,
	`start` text NOT NULL,
	`end` text NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `school_plan`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `school_period_plan_number_idx` ON `school_period` (`plan_id`,`number`);--> statement-breakpoint
CREATE TABLE `school_plan` (
	`id` text PRIMARY KEY NOT NULL,
	`person_id` text NOT NULL,
	`valid_from` text NOT NULL,
	`created_by` text,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`created_by`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `school_plan_person_valid_from_idx` ON `school_plan` (`person_id`,`valid_from`);--> statement-breakpoint
CREATE TABLE `school_subject` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text NOT NULL,
	`name` text NOT NULL,
	`kuerzel` text NOT NULL,
	`farbe` text NOT NULL,
	`bring` text,
	FOREIGN KEY (`plan_id`) REFERENCES `school_plan`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `school_subject_plan_name_idx` ON `school_subject` (`plan_id`,lower("name"));