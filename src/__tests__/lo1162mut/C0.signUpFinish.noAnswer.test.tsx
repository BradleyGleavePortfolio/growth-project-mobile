// C0: control: nothing changed
jest.mock('../../lib/foodRestrictions', () => jest.requireActual('../../lib/foodRestrictions.c0'));
require('../../navigation/__tests__/signUpFinish.noAnswer.test');
export {};
