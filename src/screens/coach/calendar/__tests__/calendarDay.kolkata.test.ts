/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Kolkata"}
 *
 * COACH-DAY-M: a day on a phone in Asia/Kolkata. A half hour zone whose clocks never change.
 */
import { dayIn } from '../../../../testSupport/coachDay';

dayIn('Asia/Kolkata', -330, '14', [{ day: new Date(2027, 2, 14), hours: 24 }, { day: new Date(2027, 10, 7), hours: 24 }]);
