/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Sydney"}
 *
 * LS lens, round 1 of growth-project-mobile#1271.
 */
import { agrees } from '../../../../testSupport/ls1271';

agrees('Australia/Sydney', ['Australia/Sydney', 'America/New_York']);
