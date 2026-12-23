// C0: control: nothing changed
jest.mock('../../lib/foodRestrictions', () => jest.requireActual('../../lib/foodRestrictions.c0'));
require('../../lib/__tests__/foodRestrictions.test');
export {};
