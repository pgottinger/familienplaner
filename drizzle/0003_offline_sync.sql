CREATE TABLE `shopping_sync_op` (
	`id` text PRIMARY KEY NOT NULL,
	`client_item_id` text,
	`item_id` text,
	`status` text NOT NULL,
	`processed_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `shopping_sync_op_client_item_idx` ON `shopping_sync_op` (`client_item_id`);--> statement-breakpoint
CREATE INDEX `shopping_sync_op_processed_idx` ON `shopping_sync_op` (`processed_at`);