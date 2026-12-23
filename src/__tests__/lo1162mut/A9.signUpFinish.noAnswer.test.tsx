// A9: the finish says Nothing
jest.mock('../../navigation/ConsultationOnboardingNavigator', () => jest.requireActual('../../navigation/ConsultationOnboardingNavigator.a9'));
require('../../navigation/__tests__/signUpFinish.noAnswer.test');
export {};
