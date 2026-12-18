-- Von Hand ergänzt: drizzle-kit lässt beim ADD COLUMN die Löschregel weg (Snapshot: set null).
ALTER TABLE `fin_plan` ADD `main_account_id` text REFERENCES fin_account(id) ON DELETE set null;--> statement-breakpoint
-- Von Hand ergänzt (Issue #114, Review Stufe 1): bestehende Versionen rechnen mit dem
-- aktuellen Hauptkonto weiter.
UPDATE `fin_plan` SET `main_account_id` = (SELECT `id` FROM `fin_account` WHERE `is_main` = 1);
