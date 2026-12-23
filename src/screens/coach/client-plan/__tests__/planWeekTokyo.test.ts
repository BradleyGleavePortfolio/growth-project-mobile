/**
 * @jest-environment ./src/__tests__/helpers/lo917Tokyo.cjs
 *
 * PLAN-DAY-PAGE-M: every case of planWeek.test.ts with the coach's phone in Tokyo.
 */
import './planWeek.test';

it('runs in Tokyo', () => expect(new Date(2026, 9, 13).getTimezoneOffset()).toBe(-540));
