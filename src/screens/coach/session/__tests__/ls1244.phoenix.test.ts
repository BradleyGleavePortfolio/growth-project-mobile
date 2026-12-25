/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Phoenix"}
 */
import { sweep } from '../ls1244/sweep';

sweep('America/Phoenix', [420, 420], []);
