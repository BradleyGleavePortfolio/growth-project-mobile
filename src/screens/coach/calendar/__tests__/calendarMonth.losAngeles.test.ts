/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * COACH-MONTH-M: the month on a phone in America/Los_Angeles. Its clocks change on Mar 14 and Nov 7, 2027.
 */
import { monthIn } from '../../../../testSupport/coachMonth';

monthIn('America/Los_Angeles', 480, 13, [new Date(2027, 2, 14), new Date(2027, 10, 7)]);
