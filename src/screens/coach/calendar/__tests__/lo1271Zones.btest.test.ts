/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Sydney"}
 */
import { monthIn } from '../../../../testSupport/coachMonth';

monthIn('Australia/Sydney', -660, 14, [new Date(2027, 3, 4), new Date(2027, 9, 3), new Date(2027, 2, 14), new Date(2027, 10, 7)]);
