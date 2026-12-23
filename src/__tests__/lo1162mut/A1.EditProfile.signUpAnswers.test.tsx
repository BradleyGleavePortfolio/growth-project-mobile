// A1: hyphens are not folded
jest.mock('../../lib/foodRestrictions', () => jest.requireActual('../../lib/foodRestrictions.a1'));
require('../../screens/client/__tests__/EditProfile.signUpAnswers.test');
export {};
