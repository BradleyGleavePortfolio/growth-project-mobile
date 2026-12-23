// A3: a pick already on the server is added twice
jest.mock('../../lib/foodRestrictions', () => jest.requireActual('../../lib/foodRestrictions.a3'));
require('../../screens/client/__tests__/EditProfile.signUpAnswers.test');
export {};
