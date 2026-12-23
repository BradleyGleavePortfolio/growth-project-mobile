// A2: None stays beside a new pick
jest.mock('../../lib/foodRestrictions', () => jest.requireActual('../../lib/foodRestrictions.a2'));
require('../../screens/client/__tests__/EditProfile.signUpAnswers.test');
export {};
