/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Pacific/Honolulu"}
 *
 * LO-1292: every case of loPlanRoad.test.tsx with the coach's phone in Honolulu, where the client's day is still to come.
 */
import './loPlanRoad.test';

it('runs in Honolulu', () => expect(new Date(2026, 11, 29).getTimezoneOffset()).toBe(600));
