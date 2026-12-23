// FIX: the changed row goes with the equipment list
jest.mock('../../screens/client/EditProfileScreen', () => jest.requireActual('../../screens/client/EditProfileScreen.fix'));
require('../../__tests__/profileSaveTwoPeople.test');
export {};
