import type { AccountGroupKey } from '#lib/finance/accounts.ts';

/** Farbfeld je Kontogruppe, gleich im Balken und in den Listen (Issue #184). */
export const GROUP_COLORS: Record<AccountGroupKey, string> = {
	giro: 'bg-sky-600 dark:bg-sky-500',
	saving: 'bg-teal-700 dark:bg-teal-500',
	depot: 'bg-amber-500',
	pension: 'bg-violet-600 dark:bg-violet-500',
	other: 'bg-slate-400 dark:bg-slate-500'
};
