/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Kolkata"}
 */
import { attack } from '../../../../testSupport/zzFuzz';

attack('Asia/Kolkata');
