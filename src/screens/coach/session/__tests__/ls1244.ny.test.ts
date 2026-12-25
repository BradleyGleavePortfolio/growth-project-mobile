/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 */
import { sweep } from '../ls1244/sweep';

sweep('America/New_York', [300, 240], ['11-7', '1:00 AM EDT', '1:30 AM EDT', '1:00 AM EST', '1:30 AM EST']);
