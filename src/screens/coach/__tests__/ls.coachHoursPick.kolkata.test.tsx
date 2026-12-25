/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Kolkata"}
 *
 * COACH-HOURS-PICK-M: every case of coachHoursPick.test.tsx once more on a phone in Asia/Kolkata, for a coach in New York.
 */
import './coachHoursPick.test';

it('stands in that zone', () => expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Kolkata'));
