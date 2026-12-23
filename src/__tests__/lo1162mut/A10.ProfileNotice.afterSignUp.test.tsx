// A10: the notice never lets go of the copy
jest.mock('../../hooks/useSavedUser', () => jest.requireActual('../../hooks/useSavedUser.a10'));
require('../../components/home/__tests__/ProfileNotice.afterSignUp.test');
export {};
