CREATE TABLE `activity` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`person_id` text,
	`at` integer NOT NULL,
	`ref_id` text NOT NULL,
	`period` text,
	`title` text NOT NULL,
	`taken_over` integer DEFAULT false NOT NULL,
	`count` integer,
	FOREIGN KEY (`person_id`) REFERENCES `person`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `activity_at_idx` ON `activity` (`at`);--> statement-breakpoint
CREATE INDEX `activity_ref_idx` ON `activity` (`kind`,`ref_id`);--> statement-breakpoint
-- Bisherige Erledigungen nachtragen (Issue #28), damit die Wertung nicht bei null beginnt.
INSERT INTO `activity` (`id`, `kind`, `person_id`, `at`, `ref_id`, `title`)
SELECT lower(hex(randomblob(16))), 'todo', `done_by`, `done_at`, `id`, `title`
FROM `todo_item` WHERE `done_at` IS NOT NULL;
--> statement-breakpoint
INSERT INTO `activity` (`id`, `kind`, `person_id`, `at`, `ref_id`, `period`, `title`, `taken_over`)
SELECT lower(hex(randomblob(16))), 'chore', o.`done_by`, o.`done_at`, o.`chore_id`, o.`period_start`, c.`name`,
	CASE WHEN o.`taken_by` IS NOT NULL AND o.`taken_by` = o.`done_by` THEN 1 ELSE 0 END
FROM `chore_occurrence` o JOIN `chore` c ON c.`id` = o.`chore_id`
WHERE o.`done_at` IS NOT NULL;
--> statement-breakpoint
INSERT INTO `activity` (`id`, `kind`, `person_id`, `at`, `ref_id`, `title`)
SELECT lower(hex(randomblob(16))), 'rating', r.`person_id`, r.`rated_at`, r.`recipe_id`, re.`title`
FROM `recipe_rating` r JOIN `recipe` re ON re.`id` = r.`recipe_id`;
--> statement-breakpoint
-- Einkäufe: alle Käufe einer Liste an einem Tag (Berlin, Winterzeit genügt) = ein Einkauf;
-- die Punkte bekommt, wer dabei am meisten abgehakt hat.
INSERT INTO `activity` (`id`, `kind`, `person_id`, `at`, `ref_id`, `title`, `count`)
WITH t AS (
	SELECT coalesce(`list_id`, 'name:' || `list_name`) AS k, `list_id`, `list_name`,
		date(`bought_at` / 1000, 'unixepoch', '+1 hours') AS d, `person_id`, `bought_at`
	FROM `purchase`
), g AS (
	SELECT k, d, max(`list_id`) AS lid, max(`list_name`) AS ln, max(`bought_at`) AS at, count(*) AS n
	FROM t GROUP BY k, d
), p AS (
	SELECT k, d, `person_id`,
		row_number() OVER (PARTITION BY k, d ORDER BY count(*) DESC) AS rn
	FROM t WHERE `person_id` IS NOT NULL GROUP BY k, d, `person_id`
)
SELECT lower(hex(randomblob(16))), 'shopping', p.`person_id`, g.at, coalesce(g.lid, g.k), g.ln, g.n
FROM g LEFT JOIN p ON p.k = g.k AND p.d = g.d AND p.rn = 1;
