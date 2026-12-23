// A6: a saved answer without a choice leaves the page once unpicked
jest.mock('../../screens/client/EditProfileScreen', () => jest.requireActual('../../screens/client/EditProfileScreen.a6'));
require('../../screens/client/__tests__/EditProfile.signUpAnswers.test');
export {};
