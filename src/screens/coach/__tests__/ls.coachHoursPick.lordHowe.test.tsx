/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Lord_Howe"}
 *
 * COACH-HOURS-PICK-M: every case of coachHoursPick.test.tsx once more on a phone in Australia/Lord_Howe, for a coach in New York.
 */
import './coachHoursPick.test';

it('stands in that zone', () => expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Australia/Lord_Howe'));
