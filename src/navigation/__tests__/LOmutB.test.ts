/**
 * COACH-CHAT-BOX-M: when the bottom bar steps aside for the chat between a client and the coach. The ways in and out with
 * the real navigators are in backToOrigin.test.tsx (client) and coachTabsV2.test.tsx (coach); here is what they cannot
 * see: the first draw of a tab, before its stack has a state, and the options really handed over by both navigators.
 */
import fs from 'fs';
import path from 'path';
import { chatHidesTabBar } from '../chatTabBarMB';

const tabs = (state?: object) => ({ getState: () => ({ routes: [{ key: 'other', name: 'Other' }, { key: 'k', name: 'Messages', state }] }) }) as never;
const stack = (...names: string[]) => ({ index: names.length - 1, routes: names.map((name) => ({ name })) });
const route = (params?: object) => ({ key: 'k', name: 'Messages', params });

it.each([
  ['the client over Home', stack('HomeMain', 'Messages'), true],
  ['the coach over the list', stack('MessagesInbox', 'ClientMessages'), true],
  ['the contact page over the chat', stack('MessagesInbox', 'ClientMessages', 'ContactView'), false],
  ['the list of chats', stack('HomeMain', 'MessagesInbox'), false],
  ["the client's chat, the first page of its tab", stack('Messages'), false],
  ["the coach's chat, the first page of its tab", stack('ClientMessages'), false],
  ['a state with no index yet, its last page in front', { routes: stack('HomeMain', 'Messages').routes }, true],
])('%s: away %s', (_name, state, away) => {
  expect(chatHidesTabBar(route(), tabs(state))).toBe(away);
  expect(chatHidesTabBar({ ...route(), state } as never, tabs())).toBe(away);
});

it.each([
  [{ screen: 'ClientMessages', initial: false }, true],
  [{ screen: 'ClientMessages' }, false],
  [{ screen: 'ContactView', initial: false }, false],
  [undefined, false],
])('a tab that was never opened, with %p: the first draw is right already', (params, away) => {
  expect(chatHidesTabBar(route(params), tabs())).toBe(away);
});

it('what a tab was once opened with does not count once it has pages of its own', () => {
  expect(chatHidesTabBar(route({ screen: 'ClientMessages', initial: false }), tabs(stack('MessagesInbox')))).toBe(false);
});

it.each(['ClientNavigator.tsx', 'CoachNavigator.tsx'])('%s asks it for every tab', (file) => {
  expect(fs.readFileSync(path.join(__dirname, '..', file), 'utf8')).toMatch(/chatHidesTabBar\(route, navigation\)[^\n]*&& \{ display: 'none' /);
});
