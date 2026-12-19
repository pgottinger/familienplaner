CREATE TABLE `fin_plan_main_account` (
	`plan_id` text NOT NULL,
	`account_id` text NOT NULL,
	PRIMARY KEY(`plan_id`, `account_id`),
	FOREIGN KEY (`plan_id`) REFERENCES `fin_plan`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`account_id`) REFERENCES `fin_account`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `fin_plan_main_account_account_idx` ON `fin_plan_main_account` (`account_id`);--> statement-breakpoint
DROP INDEX `fin_account_main_idx`;--> statement-breakpoint
-- Von Hand ergänzt (Issue #114, mehrere Hauptkonten): Jede Version behält ihr bisheriges
-- Hauptkonto. Versionen ohne Hauptkonto bleiben ohne. `fin_plan.main_account_id` bleibt
-- stehen (veraltet, nur für das Zurückrollen) und wird später entfernt.
INSERT INTO `fin_plan_main_account` (`plan_id`, `account_id`)
SELECT `id`, `main_account_id` FROM `fin_plan` WHERE `main_account_id` IS NOT NULL;
