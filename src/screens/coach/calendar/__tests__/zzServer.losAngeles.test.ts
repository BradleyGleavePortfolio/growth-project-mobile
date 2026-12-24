/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 */
import { against } from '../../../../testSupport/zzServer';
jest.setTimeout(300000);
against('America/Los_Angeles');
