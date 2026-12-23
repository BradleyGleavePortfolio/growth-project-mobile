// A7: a tap no longer counts as answered on the button
jest.mock('../../screens/client/EditProfileScreen', () => jest.requireActual('../../screens/client/EditProfileScreen.a7'));
require('../../screens/client/__tests__/EditProfile.signUpAnswers.test');
export {};
