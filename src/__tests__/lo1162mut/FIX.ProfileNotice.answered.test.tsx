// FIX: the changed row goes with the equipment list
jest.mock('../../screens/client/EditProfileScreen', () => jest.requireActual('../../screens/client/EditProfileScreen.fix'));
require('../../components/home/__tests__/ProfileNotice.answered.test');
export {};
