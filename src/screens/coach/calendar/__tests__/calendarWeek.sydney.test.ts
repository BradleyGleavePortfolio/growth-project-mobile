/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Sydney"}
 *
 * COACH-WEEK-M: the week's edges on a phone in Australia/Sydney. Its clocks change on Oct 4 and Apr 5, 2026.
 */
import { weekIn } from '../../../../testSupport/weekZones';

weekIn('Australia/Sydney', -660, [{ day: new Date(2026, 9, 4), hours: 167 }, { day: new Date(2026, 3, 5), hours: 169 }]);
