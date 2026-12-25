/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Kolkata"}
 *
 * COACH-MONTH-M: the month on a phone in Asia/Kolkata, half an hour off the full one and never on another clock.
 */
import { monthIn } from '../../../../testSupport/coachMonth';

monthIn('Asia/Kolkata', -330, 14, []);
