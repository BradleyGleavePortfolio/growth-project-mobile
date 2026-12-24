/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Asia/Kolkata"}
 */
import { fuzz } from '../../../../testSupport/attackFuzz';
jest.setTimeout(600_000);
it('fuzz: a phone in Asia/Kolkata', () => {
  const { seen, report } = fuzz('Asia/Kolkata', ['America/Los_Angeles','America/New_York','Asia/Kolkata'], [new Date(2027, 0, 11), new Date(2027, 2, 8), new Date(2027, 10, 1)], 900, 5);
  expect({ seen, report }).toEqual({ seen: 6300, report: {} });
});
