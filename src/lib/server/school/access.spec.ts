import { describe, expect, it } from 'vitest';
import { isSchoolDeviceBlocked } from './access.ts';

describe('Schule am Familiengerät (E-5)', () => {
	it('sperrt Pläne anlegen und bearbeiten sowie die Noten', () => {
		for (const id of [
			'/(app)/schule/neu',
			'/(app)/schule/plaene',
			'/(app)/schule/plan/[planId]',
			'/(app)/schule/plan/[planId]/zeitraster',
			'/(app)/schule/plan/[planId]/faecher/[subjectId]',
			'/(app)/schule/noten',
			'/(app)/schule/noten/[id]'
		]) {
			expect(isSchoolDeviceBlocked(id), id).toBe(true);
		}
	});

	it('lässt den Stundenplan und andere Bereiche offen', () => {
		for (const id of [
			'/(app)/schule',
			'/(app)',
			'/(app)/schulen',
			'/(app)/todos',
			null,
			undefined
		]) {
			expect(isSchoolDeviceBlocked(id), String(id)).toBe(false);
		}
	});
});
