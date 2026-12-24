/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Kolkata"}
 *
 * COACH-WEEK-M: the week's edges on a phone in Asia/Kolkata. A half hour zone whose clocks never change.
 */
import { weekIn } from '../../../../testSupport/weekZones';

weekIn('Asia/Kolkata', -330, [{ day: new Date(2026, 2, 8), hours: 168 }, { day: new Date(2026, 10, 1), hours: 168 }]);
