// A5: recipes are not read again after a changed list
jest.mock('../../screens/client/EditProfileScreen', () => jest.requireActual('../../screens/client/EditProfileScreen.a5'));
require('../../screens/client/__tests__/AllergyAnswerCache.composition.test');
export {};
