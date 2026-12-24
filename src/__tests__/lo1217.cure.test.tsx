/** LO lens, round 1 of #1217: the attack cases with the tried cures. */
jest.mock('../screens/client/MessagesScreen', () => jest.requireActual('../screens/client/MessagesScreenLoCure'));
jest.mock('../hooks/useCoachChatClosed', () => jest.requireActual('../hooks/useCoachChatClosedLoCure'));
require('./lo1217.attack.test');
