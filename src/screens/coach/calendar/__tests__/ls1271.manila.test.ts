/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Manila"}
 *
 * LS lens, round 1 of growth-project-mobile#1271.
 */
import { agrees } from '../../../../testSupport/ls1271';

agrees('Asia/Manila', ['Asia/Manila', 'America/New_York']);
