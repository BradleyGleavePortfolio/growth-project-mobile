/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Sydney"}
 */
import { sweep } from '../ls1244/sweep';

sweep('Australia/Sydney', [-660, -600], ['4-4', '2:00 AM GMT+11', '2:30 AM GMT+11', '2:00 AM GMT+10', '2:30 AM GMT+10']);
