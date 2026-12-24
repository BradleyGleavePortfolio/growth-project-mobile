/** LO lens, round 1 of #1217: break B; the author's own cases must turn red. */
jest.mock('../hooks/useCoachChatClosed', () => jest.requireActual('../hooks/useCoachChatClosedLoB'));
require('./blockMyCoach.test');
