/** LO lens: the attack cases on the page with the tried cure. */
jest.mock('../screens/client/MessagesScreen', () => jest.requireActual('../screens/client/MessagesScreenLoCure'));
require('./lo1217.attack.test');
