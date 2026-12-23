// MAIN: equipment line of main in this head
jest.mock('../../screens/client/profileDisplay', () => jest.requireActual('../../screens/client/profileDisplay.main'));
require('../../screens/client/__tests__/LO1162.oneClient.test');
export {};
