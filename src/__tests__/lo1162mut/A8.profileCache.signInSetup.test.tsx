// A8: the server row of another account is taken
jest.mock('../../lib/profileOnboarding', () => jest.requireActual('../../lib/profileOnboarding.a8'));
require('../../__tests__/profileCache.signInSetup.test');
export {};
