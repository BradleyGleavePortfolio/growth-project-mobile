/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Sydney"}
 */
import { report } from '../../../../testSupport/ls2attack';

jest.setTimeout(900_000);
it('the server function against the page, phone in Australia/Sydney', () => {
  expect(new Date(2027, 0, 11).getTimezoneOffset()).not.toBe(0);
  expect(report('Australia/Sydney', 700, 33)).toEqual({});
});
