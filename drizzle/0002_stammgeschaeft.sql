-- drizzle-kit lässt bei ADD COLUMN die ON-DELETE-Klausel weg; von Hand ergänzt (siehe Snapshot: onDelete set null).
ALTER TABLE `article` ADD `list_id` text REFERENCES shopping_list(id) ON UPDATE no action ON DELETE set null;
