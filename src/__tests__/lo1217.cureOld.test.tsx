/** LO lens, round 1 of #1217: the author's cases with the tried cures. */
jest.mock('../screens/client/MessagesScreen', () => jest.requireActual('../screens/client/MessagesScreenLoCure'));
jest.mock('../hooks/useCoachChatClosed', () => jest.requireActual('../hooks/useCoachChatClosedLoCure'));
require('./blockMyCoach.test');
