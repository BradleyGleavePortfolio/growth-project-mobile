/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Kolkata"}
 */
import { sweep } from '../ls1244/sweep';

sweep('Asia/Kolkata', [-330, -330], []);
