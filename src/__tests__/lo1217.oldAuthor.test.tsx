/** LO lens, round 1 of #1217: the author's cases on the code before this change. */
jest.mock('../components/messaging/closedRefusal', () => jest.requireActual('../components/messaging/closedRefusalOld'));
jest.mock('../components/messaging/ConversationClosed', () => jest.requireActual('../components/messaging/ConversationClosedOld'));
jest.mock('../hooks/useCoachChatClosed', () => jest.requireActual('../hooks/useCoachChatClosedOld'));
jest.mock('../screens/client/MessagesScreen', () => jest.requireActual('../screens/client/MessagesScreenOld'));
jest.mock('../screens/messaging/ContactView', () => jest.requireActual('../screens/messaging/ContactViewOld'));
require('./blockMyCoach.test');
