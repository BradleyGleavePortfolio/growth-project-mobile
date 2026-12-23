// A8: the server row of another account is taken
jest.mock('../../lib/profileOnboarding', () => jest.requireActual('../../lib/profileOnboarding.a8'));
require('../../lib/__tests__/profileOnboarding.signinMark.test');
export {};
