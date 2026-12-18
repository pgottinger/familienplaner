-- Issue #94: Persönliche Anmeldung am Familiengerät läuft kurz ab. ON DELETE cascade von Hand
-- ergänzt (drizzle-kit lässt es bei ADD COLUMN weg): Wird das Gerät entfernt, endet die Sitzung.
ALTER TABLE `session` ADD `device_id` text REFERENCES device(id) ON UPDATE no action ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `session` ADD `max_expires_at` integer;
