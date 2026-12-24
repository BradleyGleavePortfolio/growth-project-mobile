/** LO lens, round 1 of #1217: break A; the author's own cases must turn red. */
jest.mock('../components/messaging/closedRefusal', () => jest.requireActual('../components/messaging/closedRefusalLoA'));
require('./blockMyCoach.test');
