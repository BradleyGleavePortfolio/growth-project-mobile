// A2: None stays beside a new pick
jest.mock('../../lib/foodRestrictions', () => jest.requireActual('../../lib/foodRestrictions.a2'));
require('../../lib/__tests__/foodRestrictions.test');
export {};
