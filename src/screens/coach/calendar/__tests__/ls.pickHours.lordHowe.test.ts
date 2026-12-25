/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Lord_Howe"}
 *
 * COACH-HOURS-PICK-M: every case of pickHours.test.ts once more on a phone in Australia/Lord_Howe, for a coach in New York.
 */
import './pickHours.test';

it('stands in that zone', () => expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Australia/Lord_Howe'));
