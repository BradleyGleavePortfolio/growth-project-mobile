/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Europe/Berlin"}
 */
import { against } from '../../../../testSupport/zzServer';
jest.setTimeout(300000);
against('Europe/Berlin');
