ALTER TABLE `activity` ADD `list_id` text;--> statement-breakpoint
ALTER TABLE `activity` ADD `list_name` text;--> statement-breakpoint
ALTER TABLE `activity` ADD `due_date` text;--> statement-breakpoint
-- Liste und Fälligkeit für schon protokollierte, noch vorhandene Todos nachtragen.
UPDATE `activity` SET
	`list_id` = (SELECT i.`list_id` FROM `todo_item` i WHERE i.`id` = `activity`.`ref_id`),
	`list_name` = (SELECT l.`name` FROM `todo_item` i JOIN `todo_list` l ON l.`id` = i.`list_id` WHERE i.`id` = `activity`.`ref_id`),
	`due_date` = (SELECT i.`due_date` FROM `todo_item` i WHERE i.`id` = `activity`.`ref_id`)
WHERE `kind` = 'todo';
