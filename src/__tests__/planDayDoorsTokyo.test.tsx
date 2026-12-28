/**
 * @jest-environment ./src/__tests__/helpers/lo917Tokyo.cjs
 *
 * PLAN-DAY-DOORS-M: every case of planDayDoors.test.tsx with the coach's phone in Tokyo, where the client's day is over.
 */
import './planDayDoors.test';

it('runs in Tokyo', () => expect(new Date(2026, 11, 29).getTimezoneOffset()).toBe(-540));
