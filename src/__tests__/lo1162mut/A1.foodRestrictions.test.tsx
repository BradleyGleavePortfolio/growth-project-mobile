// A1: hyphens are not folded
jest.mock('../../lib/foodRestrictions', () => jest.requireActual('../../lib/foodRestrictions.a1'));
require('../../lib/__tests__/foodRestrictions.test');
export {};
