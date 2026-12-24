/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Pacific/Auckland"}
 */
import { attack } from '../../../../testSupport/zzFuzz';

attack('Pacific/Auckland');
