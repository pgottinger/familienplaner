/** Freigabe der Finanzen mit PIN (Issue #114, E-3) – gemeinsam für Server und Browser. */

/** Die Freigabe gilt so lange ohne Nutzung des Bereichs. */
export const FINANCE_UNLOCK_MS = 30 * 60 * 1000;

/** Nutzung wird höchstens so oft gemeldet bzw. gespeichert. */
export const FINANCE_TOUCH_MS = 60 * 1000;
