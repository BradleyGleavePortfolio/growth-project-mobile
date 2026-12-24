/** LO lens, round 1 of #1217: break E; the author's own cases must turn red. */
jest.mock('../screens/client/MessagesScreen', () => jest.requireActual('../screens/client/MessagesScreenLoE'));
require('./blockMyCoach.test');
