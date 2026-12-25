/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Sao_Paulo"}
 *
 * COACH-HOURS-PICK-M: every case of pickHours.test.ts once more on a phone in America/Sao_Paulo, for a coach in New York.
 */
import './pickHours.test';

it('stands in that zone', () => expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Sao_Paulo'));
