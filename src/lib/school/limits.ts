/**
 * Höchstlängen und Obergrenzen im Bereich Schule (Issue #66). Geprüft wird auf dem Server
 * (`src/lib/server/school/parse.ts`); die Formulare nutzen dieselben Werte für `maxlength`.
 */
export const SUBJECT_NAME_MAX = 40;
export const BRING_MAX = 80;
export const BLOCK_TITLE_MAX = 40;
export const REASON_MAX = 60;
export const NOTE_MAX = 200;
export const GRADE_SUBJECT_MAX = 40;

/** Obergrenzen (Sicherheitsregel „Mengen begrenzen“). */
export const LIMITS = {
	periods: 12,
	subjects: 30,
	blocks: 20,
	plansPerPerson: 10,
	changesPerPerson: 400,
	gradesPerPerson: 1000
} as const;
