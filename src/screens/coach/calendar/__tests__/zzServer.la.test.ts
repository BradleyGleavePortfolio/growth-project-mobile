/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Los_Angeles"}
 */
import { attack } from '../../../../testSupport/zzFuzz';

attack('America/Los_Angeles');
