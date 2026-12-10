CREATE TABLE `purchase` (
	`id` text PRIMARY KEY NOT NULL,
	`article_id` text,
	`name` text NOT NULL,
	`quantity` text,
	`list_id` text,
	`list_name` text NOT NULL,
	`person_id` text,
	`bought_at` integer NOT NULL,
	`source` text DEFAULT 'manuell' NOT NULL,
	FOREIGN KEY (`article_id`) REFERENCES `article`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`list_id`) REFERENCES `shopping_list`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `purchase_article_idx` ON `purchase` (`article_id`,`bought_at`);--> statement-breakpoint
CREATE INDEX `purchase_bought_at_idx` ON `purchase` (`bought_at`);