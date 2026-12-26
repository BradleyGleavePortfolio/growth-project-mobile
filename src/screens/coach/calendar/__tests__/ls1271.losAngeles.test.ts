/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 *
 * LS lens, round 1 of growth-project-mobile#1271.
 */
import { agrees } from '../../../../testSupport/ls1271';

agrees('America/Los_Angeles', ['America/Los_Angeles', 'America/New_York', 'Pacific/Kiritimati']);
