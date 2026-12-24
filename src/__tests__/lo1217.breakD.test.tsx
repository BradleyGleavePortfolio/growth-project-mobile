/** LO lens, round 1 of #1217: break D; the author's own cases must turn red. */
jest.mock('../screens/client/MessagesScreen', () => jest.requireActual('../screens/client/MessagesScreenLoD'));
require('./blockMyCoach.test');
