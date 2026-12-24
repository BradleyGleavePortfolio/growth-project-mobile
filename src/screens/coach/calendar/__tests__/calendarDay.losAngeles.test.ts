/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * COACH-DAY-M: a day on a phone in America/Los_Angeles, whose clocks change on Mar 14 and Nov 7 2027.
 */
import { dayIn } from '../../../../testSupport/coachDay';

dayIn('America/Los_Angeles', 480, '13', [{ day: new Date(2027, 2, 14), hours: 23 }, { day: new Date(2027, 10, 7), hours: 25 }]);
