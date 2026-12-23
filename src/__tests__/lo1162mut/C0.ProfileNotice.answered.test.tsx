// C0: control: nothing changed
jest.mock('../../lib/foodRestrictions', () => jest.requireActual('../../lib/foodRestrictions.c0'));
require('../../components/home/__tests__/ProfileNotice.answered.test');
export {};
