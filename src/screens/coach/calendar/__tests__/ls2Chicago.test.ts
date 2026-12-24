/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/Chicago"}
 */
import { report } from '../../../../testSupport/ls2attack';

jest.setTimeout(900_000);
it('the server function against the page, phone in America/Chicago', () => {
  expect(new Date(2027, 0, 11).getTimezoneOffset()).not.toBe(0);
  expect(report('America/Chicago', 700, 11)).toEqual({});
});
