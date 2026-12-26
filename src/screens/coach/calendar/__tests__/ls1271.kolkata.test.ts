/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Kolkata"}
 *
 * LS lens, round 1 of growth-project-mobile#1271.
 */
import { agrees } from '../../../../testSupport/ls1271';

agrees('Asia/Kolkata', ['Asia/Kolkata', 'America/Los_Angeles']);
