/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Santiago"}
 *
 * LS lens, round 1 of growth-project-mobile#1271.
 */
import { agrees } from '../../../../testSupport/ls1271';

agrees('America/Santiago', ['America/Santiago', 'America/New_York']);
