/**
 * Gemeinsames der Kredit-Routen (Issue #114, Stufe 3): Kredit oder 404, Formularwerte,
 * Kontoauswahl, Löschen (Bearbeiten-Seite) und „Rückgängig“ (Liste) für Abschnitte,
 * Sondertilgungen und Bankstände (US-21). Jede Action prüft zuerst `requireFinance`.
 */
import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db/index.ts';
import {
	deleteLoanPart,
	deletedPartLabel,
	getLoan,
	listAccounts,
	restoreLoanPart,
	type Loan,
	type LoanPartKind,
	type LoanValues
} from '#lib/server/finance/index.ts';
import { isUuid } from '#lib/server/finance/parse.ts';
import { euroInput } from '#lib/finance/money.ts';
import { formId, notifyFinance, requireFinance } from '../shared.server.ts';

export function loanOr404(id: string): Loan {
	const loan = isUuid(id) ? getLoan(db, id) : null;
	if (!loan) error(404, 'Kredit nicht gefunden');
	return loan;
}

/** 3800 mit 3 Stellen → „3,800“; 500 mit 2 Stellen → „5“, 250 → „2,5“. */
export function pctInput(value: number, decimals: number): string {
	const base = 10 ** decimals;
	const whole = Math.floor(value / base);
	const rest = String(value % base).padStart(decimals, '0');
	if (decimals === 3) return `${whole},${rest}`;
	const trimmed = rest.replace(/0+$/, '');
	return trimmed ? `${whole},${trimmed}` : String(whole);
}

export function loanValues(l: Loan): LoanValues {
	return {
		name: l.name,
		bank: l.bank,
		accountId: l.accountId ?? '',
		principal: euroInput(l.principalCents),
		disbursedOn: l.disbursedOn ?? '',
		firstPaymentMonth: l.firstPaymentMonth,
		ratePct: pctInput(l.rateMilliPct, 3),
		paymentMode: 'rate',
		payment: euroInput(l.paymentCents),
		repaymentPct: '',
		fixedUntil: l.fixedUntilMonth ?? '',
		specialLimitPct: l.specialLimitBp === null ? '' : pctInput(l.specialLimitBp, 2),
		convention: l.convention,
		description: l.description,
		loaded: String(l.updatedAt.getTime())
	};
}

/** Fehler zur Rate steht bei „anfängliche Tilgung“, wenn die Rate daraus gerechnet wurde. */
export function loanErrorField(field: string | undefined, values: LoanValues): string {
	if (field === 'payment' && values.paymentMode === 'repayment') return 'repaymentPct';
	return field ?? 'form';
}

/** Konten für „Rate von Konto“: aktive und das schon eingetragene. */
export function accountOptions(own: string | null = null) {
	return listAccounts(db)
		.filter((a) => !a.archivedAt || a.id === own)
		.map((a) => ({ id: a.id, name: a.name }));
}

type PartEvent = {
	params: { id: string };
	locals: App.Locals;
	url: URL;
	request: Request;
	isDataRequest?: boolean;
};

const LIST_PATH: Record<LoanPartKind, string> = {
	loan_period: 'abschnitte',
	loan_special: 'sondertilgungen',
	loan_actual: 'bank'
};

/**
 * Löschen von der Bearbeiten-Seite (US-21): nur mit `loaded` (Konfliktprüfung, sonst 409),
 * danach Weiterleitung auf die Liste mit `?geloescht=<Schlüssel>` – dort steht „Rückgängig“,
 * und Neuladen sendet nichts erneut. Der Schlüssel taugt nur für die Person, die gelöscht hat.
 */
export async function deletePart(event: PartEvent, kind: LoanPartKind, id: string) {
	const actor = requireFinance(event);
	const loan = loanOr404(event.params.id);
	const loaded = Number(formId(await event.request.formData(), 'loaded') ?? '');
	const result = deleteLoanPart(
		db,
		kind,
		id,
		loan.id,
		Number.isSafeInteger(loaded) && loaded > 0 ? loaded : null,
		actor
	);
	if (!result.ok) return fail(409, { deleteError: result.error });
	notifyFinance();
	redirect(303, `/finanzen/kredite/${loan.id}/${LIST_PATH[kind]}?geloescht=${result.token}`);
}

/** Toast der Liste nach dem Löschen: Name und Schlüssel, solange „Rückgängig“ möglich ist. */
export function deletedToast(
	event: PartEvent,
	kind: LoanPartKind,
	loanId: string
): { label: string; token: string } | null {
	const token = event.url.searchParams.get('geloescht');
	if (!token || !isUuid(token)) return null;
	const label = deletedPartLabel(db, kind, token, loanId, requireFinance(event));
	return label === null ? null : { label, token };
}

/** „Rückgängig“ auf der Liste (US-21). */
export function restoreAction(kind: LoanPartKind) {
	return async (event: PartEvent) => {
		const actor = requireFinance(event);
		const loan = loanOr404(event.params.id);
		const token = formId(await event.request.formData(), 'token');
		if (!token || !isUuid(token)) {
			return fail(400, { partError: 'Wiederherstellen nicht möglich.' });
		}
		const result = restoreLoanPart(db, kind, token, loan.id, actor);
		if (!result.ok) return fail(409, { partError: result.error });
		notifyFinance();
		return { restored: true };
	};
}
