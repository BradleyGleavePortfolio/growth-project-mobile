/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * COACH-WEEK-M: the week's edges on a phone in America/Los_Angeles. Its clocks change on Mar 8 and Nov 1, 2026.
 */
import { weekIn } from '../../../../testSupport/weekZones';

weekIn('America/Los_Angeles', 420, [{ day: new Date(2026, 2, 8), hours: 167 }, { day: new Date(2026, 10, 1), hours: 169 }]);
