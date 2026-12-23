// A11: an unknown list is sent when the read fails
jest.mock('../../screens/client/EditProfileScreen', () => jest.requireActual('../../screens/client/EditProfileScreen.a11'));
require('../../screens/client/__tests__/EditProfile.signUpAnswers.test');
export {};
