/**
 * BELL-C-M: the notifications list and its settings wear Style C (C4 C_inbox, C_settings). The look only: what a row
 * says, opens and sends is covered by notificationCenter*.test.tsx and the settings suites beside this file.
 */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { fireEvent, render, within } from '@testing-library/react-native';
import { KIND_MARKS } from '../../../components/ForegroundNotificationBanner';
import { colors, gold, lightTokens, radius } from '../../../theme/tokens';

const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockNavigation = { navigate: mockNavigate, goBack: mockGoBack };
jest.mock('@react-navigation/native', () => ({ useNavigation: () => mockNavigation }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) =>
    require('react').createElement(require('react-native').View, { testID: `icon-${name}` }),
}));
jest.mock('../../../services/pushTapRouter', () => ({ routeInAppNotification: jest.fn(() => true), routePushTap: jest.fn() }));
jest.mock('../../../lib/consultation/report', () => ({ reportUnexpected: jest.fn() }));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'coach-a', role: 'coach' }) }));
jest.mock('../../../services/notificationsApi', () => ({
  KIND_PREFS_PREFIX: { message: 'message', check_in: 'nudge_missed_checkin' },
  fetchNotifications: jest.fn(),
  fetchUnreadCount: jest.fn(),
  markNotificationRead: jest.fn(),
  markAllNotificationsRead: jest.fn(),
  fetchNotificationPreferences: jest.fn(),
  saveNotificationPreferences: jest.fn(),
}));

const api = require('../../../services/notificationsApi') as Record<string, jest.Mock>;
const List = require('../NotificationCenterScreen').default as React.ComponentType;
const Settings = require('../NotificationPreferencesScreen').default as React.ComponentType;

const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const GREENS = [lightTokens.surface.masthead, lightTokens.surface.forestBand];

/** Noon today less whole calendar days, so no case depends on the hour or the zone it runs in. */
const daysAgo = (days: number): string => {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - days, days === 0 ? 0 : 12).toISOString();
};
const row = (id: string, days: number, extra: object = {}) =>
  ({ id, kind: 'system', title: `Title ${id}`, body: `Body ${id}`, read: true, createdAt: daysAgo(days), ...extra });
const load = (items: unknown[], unread = 0) => {
  api.fetchNotifications.mockResolvedValue({ items, nextCursor: null });
  api.fetchUnreadCount.mockResolvedValue(unread);
};
const PREFS = {
  muteAll: false,
  quietHours: { enabled: true, startTime: '21:00', endTime: '08:00' },
  channels: { message: { push: true, email: false, in_app: true }, check_in: { push: true, email: true, in_app: true } },
};

const textSize = (fontScale: number) =>
  Dimensions.set({ window: { width: 320, height: 568, scale: 2, fontScale }, screen: { width: 320, height: 568, scale: 2, fontScale } });

beforeEach(() => {
  jest.clearAllMocks();
  textSize(1);
  load([]);
  api.fetchNotificationPreferences.mockResolvedValue(PREFS);
});

describe('the notifications list', () => {
  it('stands on the forest ground with a light serif title', async () => {
    load([row('a', 0)]);
    const screen = await render(<List />);
    await screen.findByText('Title a');
    expect(GREENS).toContain(flat(screen.getByTestId('notification-center')).backgroundColor);
    const title = flat(screen.getByRole('header', { name: 'Notifications' }));
    expect(title.color).toBe(lightTokens.textOnAccent);
    expect(title.fontFamily).toMatch(/^CormorantGaramond/);
  });

  it('heads each day once, in order, and leaves the rows and their order as they came', async () => {
    const old = new Date(daysAgo(40)).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    load([row('a', 0), row('b', 0), row('c', 1), row('d', 3), row('e', 6), row('f', 40)]);
    const screen = await render(<List />);
    await screen.findByText('Title a');
    const heads = screen.getAllByRole('header').map((h) => h.props.children).filter((t) => t !== 'Notifications');
    expect(heads).toEqual(['Today', 'Yesterday', 'Earlier this week', old]);
    expect(screen.getAllByText(/^Title /).map((t) => t.props.children))
      .toEqual(['Title a', 'Title b', 'Title c', 'Title d', 'Title e', 'Title f']);
  });

  it('US-UNITS-M 7 l: names the day of an older row month first, on the day of the phone', async () => {
    const at = new Date(new Date().getFullYear() - 1, 9, 14, 23, 30).toISOString();
    load([row('a', 0, { createdAt: at })]);
    const screen = await render(<List />);
    expect(await screen.findByText('Oct 14')).toBeTruthy();
  });

  it('gives a row the server sent without a time no heading', async () => {
    load([row('a', 0), row('b', 0, { createdAt: new Date(0).toISOString() })]);
    const screen = await render(<List />);
    await screen.findByText('Title b');
    expect(screen.getByRole('header', { name: 'Today' })).toBeTruthy();
    expect(screen.queryByText(/1970/)).toBeNull();
  });

  it('draws the in-app banner\'s icon for every kind, from the server\'s own row', async () => {
    const { normalizeNotification } = jest.requireActual('../../../services/notificationsApi');
    const kinds = [...Object.keys(KIND_MARKS), 'workout_assigned', 'constructor'];
    load(kinds.map((kind) => normalizeNotification({ id: kind, kind, title: `Title ${kind}`, body: '', createdAt: daysAgo(0), read: true })));
    const screen = await render(<List />);
    // The list draws ten rows at first; lay it out tall enough for all of them.
    await screen.findByText(`Title ${kinds[0]}`);
    const { data, renderItem } = screen.getByTestId('notification-list').props;
    const all = await render(<>{data.map((item: { id: string }) => <React.Fragment key={item.id}>{renderItem({ item })}</React.Fragment>)}</>);
    const drawn = kinds.map((kind) => within(all.getByLabelText(`Title ${kind}`))
      .getByTestId(/^icon-/, { includeHiddenElements: true }).props.testID.slice(5));
    expect(drawn).toEqual(kinds.map((kind) => (Object.keys(KIND_MARKS).includes(kind) ? KIND_MARKS[kind] : 'notifications-outline')));
  });

  it('draws the banner\'s safety mark on a safety alert', async () => {
    load([row('a', 0, { serverKind: 'coach_alert', actionScreen: 'CoachSafetyAlert' })]);
    const screen = await render(<List />);
    expect(within(await screen.findByLabelText('Title a. Body a')).getByTestId('icon-warning-outline', { includeHiddenElements: true })).toBeTruthy();
  });

  it('marks an unread row with a gold-brown dot and writes small text in graphite', async () => {
    // Yesterday's first minute: a day old or more at any hour. Yesterday noon says "12h ago" until noon today.
    const now = new Date();
    const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).toISOString();
    load([row('a', 0, { read: false }), row('b', 1, { createdAt: yesterday })], 1);
    const screen = await render(<List />);
    await screen.findByText('Title a');
    expect(flat(screen.getByLabelText('Unread')).backgroundColor).toBe(gold[700]);
    expect(flat(screen.getByText('Body a')).color).toBe(colors.graphite);
    // "Yesterday" twice: the day heading, then the row's own time.
    expect(screen.getAllByText('Yesterday').map((t) => flat(t).color)).toEqual([colors.graphite, colors.graphite]);
  });
});

describe('the largest text', () => {
  it('puts a row time under its title and stops the title before a word breaks', async () => {
    textSize(3.1);
    load([row('a', 0)]);
    const screen = await render(<List />);
    const title = await screen.findByText('Title a');
    expect(title.props.maxFontSizeMultiplier).toBe(2.4);
    expect(flat(title.parent!.parent as never).flexDirection).toBe('column');
  });

  it('puts the Mute all switch under its words, and leaves a short channel row on one line', async () => {
    textSize(3.1);
    const screen = await render(<Settings />);
    const mute = await screen.findByLabelText('Mute all notifications');
    expect(flat(mute.parent as never).flexDirection).toBe('column');
    expect(flat(screen.getByLabelText('Direct messages via Push').parent as never).flexDirection).toBe('row');
  });

  it('lets the failed settings scroll, so Try again is never cut', async () => {
    textSize(3.1);
    api.fetchNotificationPreferences.mockRejectedValue(new Error('Network Error'));
    const screen = await render(<Settings />);
    let node = (await screen.findByLabelText('Try again')).parent;
    while (node && node.type !== 'RCTScrollView') node = node.parent;
    expect(node).toBeTruthy();
  });
});

describe('the notification settings', () => {
  it('groups each kind in a white card with one row per channel', async () => {
    const screen = await render(<Settings />);
    const toggle = await screen.findByLabelText('Direct messages via Push');
    const line = toggle.parent as unknown as { props: { style?: unknown }; parent: { props: { style?: unknown } } };
    expect(flat(line).flexDirection).toBe('row');
    expect(within(line as never).getByText('Push')).toBeTruthy();
    const card = flat(line.parent);
    expect(card.backgroundColor).toBe(lightTokens.bgSurface);
    expect(card.borderRadius).toBe(radius.card);
    expect(toggle.props.trackColor?.true ?? toggle.props.onTintColor).toBe(lightTokens.accent);
  });

  it.each([
    ['loading', () => api.fetchNotificationPreferences.mockReturnValue(new Promise(() => undefined)), 'Loading preferences'],
    ['failed', () => api.fetchNotificationPreferences.mockRejectedValue(new Error('Network Error')), 'Try again'],
    ['loaded', () => undefined, 'Mute all notifications'],
  ])('keeps the forest masthead, its title and Back while %s', async (_state, arrange, shows) => {
    arrange();
    const screen = await render(<Settings />);
    await screen.findByLabelText(shows);
    expect(GREENS).toContain(flat(screen.getByTestId('notification-preferences')).backgroundColor);
    expect(flat(screen.getByRole('header', { name: 'Notification settings' })).color).toBe(lightTokens.textOnAccent);
    fireEvent.press(screen.getByLabelText('Go back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });
});

it('names one green for both screens', async () => {
  const list = await render(<List />);
  const listGround = flat(list.getByTestId('notification-center')).backgroundColor;
  const settings = await render(<Settings />);
  expect(GREENS).toContain(listGround);
  expect(flat(settings.getByTestId('notification-preferences')).backgroundColor).toBe(listGround);
});
