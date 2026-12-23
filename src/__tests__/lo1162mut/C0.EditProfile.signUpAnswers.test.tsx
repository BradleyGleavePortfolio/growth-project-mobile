// C0: control: nothing changed
jest.mock('../../lib/foodRestrictions', () => jest.requireActual('../../lib/foodRestrictions.c0'));
require('../../screens/client/__tests__/EditProfile.signUpAnswers.test');
export {};
