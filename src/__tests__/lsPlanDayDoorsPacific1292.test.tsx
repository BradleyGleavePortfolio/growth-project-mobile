/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 */
import './planDayDoors.test';
import './lsPlanDayDoors1292.test';

it('runs in Los Angeles', () => expect(new Date(2026, 11, 29).getTimezoneOffset()).toBe(480));
