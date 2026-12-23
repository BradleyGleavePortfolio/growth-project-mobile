// A4: the copy on the phone keeps the form list, not the joined one
jest.mock('../../screens/client/EditProfileScreen', () => jest.requireActual('../../screens/client/EditProfileScreen.a4'));
require('../../screens/client/__tests__/AllergyAnswerCache.composition.test');
export {};
