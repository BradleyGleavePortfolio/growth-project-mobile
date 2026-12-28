/**
 * CRISIS-LINE-CALL-M (alm-e159): wherever the app names 911 and 988, the words "call 911" and "call or text 988" can be
 * tapped, and an alert that holds the line carries the numbers as buttons. No byte of any text changes. Every page, sheet
 * and notice that draws a line is one row of PLACES, opened as the app opens it; the last block reads src, so a new place
 * without the function turns red. No call is ever made here: Linking.openURL is replaced in every test.
 */
import React from 'react';
import { readFileSync, readdirSync } from 'fs';
import * as path from 'path';
import { AccessibilityInfo, Alert, Linking, Platform, StyleSheet, type AlertButton } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { crisisButtons, drawnText, reachOut } from '../testSupport/crisisCall';

const mockPost = jest.fn();
const mockGet = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPost(...a), get: (...a: unknown[]) => mockGet(...a), delete: jest.fn() },
}));
const mockDisk = new Map<string, string>();
jest.mock('../storage/mmkv', () => {
  const store = {
    getString: () => undefined, getStringAsync: async (k: string) => mockDisk.get(k), getAllKeys: async () => [...mockDisk.keys()],
    set: async (k: string, v: string) => { mockDisk.set(k, v); }, delete: async (k: string) => { mockDisk.delete(k); },
  };
  return { ...jest.requireActual('../storage/mmkv'), cacheStorage: store, prefsStorage: store };
});
jest.mock('../services/secureStorage', () => ({ secureStorage: { getItem: jest.fn(async () => 'test-token') } }));
jest.mock('../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../lib/analytics', () => ({ ...jest.requireActual('../lib/analytics'), track: jest.fn(), capture: jest.fn() }));
jest.mock('../utils/logger', () => ({ logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn(), debug: jest.fn() } }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => jest.requireActual('../lib/userCache').readUserCacheSync() }));
jest.mock('../hooks/useCalendar', () => ({ useMyCoaches: () => ({ data: [] }) }));
jest.mock('../components/ai/useOpenSupport', () => ({ useOpenSupport: () => () => undefined })); // Contact support is on the page
jest.mock('../config/featureFlags', () => {
  const actual = jest.requireActual('../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communityChallenges: true, clientPathCopilot: true, romanChat: true, consultTilesV2: true } };
});
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), isFocused: () => true }),
  useRoute: () => ({ params: { challengeId: 'ch-1' } }),
  useFocusEffect: () => undefined,
}));
jest.mock('react-native-safe-area-context', () => jest.requireActual('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../components/SkeletonLoader', () => ({ SkeletonCard: () => null }));

import CommunityNameSheet from '../components/community/coach/CommunityNameSheet';
import CommunityTermsGate from '../components/community/CommunityTermsGate';
import { FormerCoachSheet } from '../components/community/FormerCoach';
import SafetyMenu from '../components/community/SafetyMenu';
import JoinCoachState from '../components/coachless/JoinCoachState';
import { ReportMessageSheet } from '../components/messaging/ReportMessageSheet';
import ClientPathCopilotScreen from '../screens/client/ClientPathCopilotScreen';
import CommunityScreen from '../screens/client/CommunityScreen';
import MessagesInboxScreen from '../screens/client/MessagesInboxScreen';
import CommunityChallengeDetailScreen from '../screens/community/CommunityChallengeDetailScreen';
import CommunitySafetyScreen from '../screens/community/CommunitySafetyScreen';
import QuestionScreen from '../screens/consultation/QuestionScreen';
import { screenById } from '../lib/consultation/definitions';
import type { ScreenDef } from '../lib/consultation/types';
import { communityChallengesApi } from '../api/communityChallengesApi';
import { communityWinsApi } from '../api/communityWinsApi';
import { communitySafetyApi } from '../api/communitySafetyApi';
import { clearUserCache, setUserCache } from '../lib/userCache';
import { logger } from '../utils/logger';

/** The app's lines, pinned here on purpose: not a byte of them changes. */
const LINE = 'If you are in danger, call 911. If you are struggling emotionally, call or text 988.';
const REPORT = 'If someone is in immediate danger, call 911. To reach the 988 Suicide & Crisis Lifeline, call or text 988.';
const GUIDE = `This space is not for emergencies. ${LINE}`;
const HEALTH = 'If you ever have chest pain, trouble breathing or feel faint, call 911. If you are struggling emotionally, call or text 988.';
const REFUSED = 'This message was not posted because it appears to contain abusive or explicit language. Please rephrase it.';
const refusal = {
  isAxiosError: true, message: 'Request failed with status code 422',
  response: { status: 422, headers: {}, data: { statusCode: 422, code: 'community.content.rejected', message: REFUSED, crisis_flag: true } },
};

type View = Awaited<ReturnType<typeof render>>;
type Part = ReturnType<View['getByTestId']>;
let client: QueryClient;
const draw = (page: React.ReactElement) => render(<QueryClientProvider client={client}>{page}</QueryClientProvider>);
const press = (part: Part) => act(async () => { await fireEvent.press(part); });
const noop = () => undefined;
const signIn = (more: object) => setUserCache({ id: 'me-1', email: 'me@example.test', firstName: 'Dana', ...more } as never);
const COACHLESS = { role: 'student' };
const COACH = { role: 'coach' };

const challenge = async () => {
  await signIn({ role: 'client', coach_id: 'coach-7' });
  const v = await draw(<CommunityChallengeDetailScreen />);
  await waitFor(() => expect(v.getByTestId('community-challenge-composer-field')).toBeTruthy());
  await fireEvent.changeText(v.getByTestId('community-challenge-composer-field'), 'Leg day went well');
  await press(v.getByTestId('community-challenge-composer-send'));
  return v;
};

/** Each page, sheet and notice that draws a line, what it says, and the part that says it. */
const PLACES: [place: string, text: string, open: () => Promise<View>, line: (v: View) => Part | Promise<Part>][] = [
  ['Roman without a coach', REPORT, async () => { await signIn(COACHLESS); return draw(<JoinCoachState title="Roman" body="Words" roman />); },
    (v) => v.getByTestId('join-coach-state-crisis')],
  ['Your path without a coach', REPORT, async () => { await signIn(COACHLESS); return draw(<ClientPathCopilotScreen />); },
    (v) => v.getByTestId('copilot-coach-lock-crisis')],
  ['Messages without a coach', REPORT, async () => { await signIn(COACHLESS); return draw(<MessagesInboxScreen navigation={{ navigate: noop } as never} />); },
    (v) => v.getByTestId('inbox-crisis')],
  ['the report sheet of a chat', `Reports are not for emergencies. ${LINE}`, async () => {
    const v = await draw(<ReportMessageSheet visible messagePreview="Words" onSubmit={async () => undefined} onClose={noop} />);
    await press(v.getByLabelText('Violence or threats'));
    return v;
  }, (v) => v.getByTestId('report-emergency-note')],
  ['the health question', HEALTH, () => draw(
    <QuestionScreen screen={screenById('P8') as ScreenDef} answers={{ P1: 'yes' }} progress={null} ctx={{ firstName: 'Maya', coachName: 'Bradley', now: new Date('2026-10-01T12:00:00Z') }}
      now={new Date('2026-10-01T12:00:00Z')} escape={() => null} onAnswer={noop} onNext={noop} onBack={noop} onFinishLater={noop} />,
  ), (v) => v.getByText(HEALTH)],
  ['the community terms', `\u2022 ${GUIDE}`, async () => { await signIn(COACH); return draw(<CommunityTermsGate>{null}</CommunityTermsGate>); },
    (v) => v.findByText(`\u2022 ${GUIDE}`)],
  ['the former coach\'s sheet', GUIDE, async () => {
    const v = await draw(<FormerCoachSheet visible name="Maya" coachId="c-1" reportMessageId="m-1" onClose={noop} onBlocked={noop} />);
    await press(v.getByTestId('former-sheet-report'));
    return v;
  }, (v) => v.getByText(GUIDE)],
  ['the community report sheet', GUIDE, async () => {
    const v = await draw(<SafetyMenu targetType="post" targetId="p-1" authorUserId="other-1" authorName="Sam" viewerUserId="me-1" testID="sm" />);
    await press(v.getByTestId('sm'));
    await press(v.getByTestId('sm-report'));
    return v;
  }, (v) => v.getByTestId('sm-emergency')],
  ['Community safety', GUIDE, () => draw(<CommunitySafetyScreen />), (v) => v.findByText(GUIDE)],
  ['the challenge\'s banner', `${LINE}\n\n${REFUSED}`, challenge, (v) => v.findByText(`${LINE}\n\n${REFUSED}`)],
  ['the wins sheet', `${LINE}\n\n${REFUSED}`, async () => {
    await signIn({ role: 'client', coach_id: 'coach-7' });
    const v = await draw(<CommunityScreen />);
    await press(await v.findByTestId('wins-share'));
    await fireEvent.changeText(v.getByTestId('wins-title'), 'Week one');
    await fireEvent.changeText(v.getByTestId('wins-description'), 'Leg day went well');
    await press(v.getByTestId('wins-submit'));
    return v;
  }, (v) => v.findByTestId('wins-post-error')],
  ['the sheet Community name', `${LINE}\n\n${REFUSED}`, async () => {
    await signIn(COACH);
    const standing = { of: { text: 'Northside', named: false }, opening: 1, visible: true, there: true, open: noop, close: noop, onGone: noop };
    const v = await draw(<CommunityNameSheet sheet={standing} workspaceId="ws-1" />);
    await press(v.getByTestId('community-name-save'));
    return v;
  }, (v) => v.findByTestId('community-name-why')],
];

/** What stands after the line and reaches over its own edge. Only these two have it, and crisisLineReach.test.tsx measures both. */
const REACHES: Record<string, string[]> = {
  'Roman without a coach': ['join-coach-state-help', 'join-coach-state-support'],
  'Your path without a coach': ['copilot-coach-lock-support'],
};

const realOS = Platform.OS;
const setOS = (os: string) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const clock = Date.now;
let ahead = 0; // every test starts a while after the one before, so a tap is never the second of a quick two
let openURL: jest.SpyInstance;
let alert: jest.SpyInstance;
const opened = () => openURL.mock.calls.map(([url]) => url);
const buttons = (call: number) => alert.mock.calls[call][2] as AlertButton[];
const tap = (call: number, text: string) => buttons(call).find((b) => b.text === text)?.onPress?.();
const dial = () => require('../lib/crisisDial') as {
  crisisWords: (text: string) => { children: React.ReactNode; accessibilityLabel?: string };
  crisisAlert: (title: string, message: string) => void;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockDisk.clear();
  ahead += 60_000;
  jest.spyOn(Date, 'now').mockImplementation(() => clock() + ahead);
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  mockGet.mockReset().mockRejectedValue(new Error('offline'));
  mockPost.mockReset().mockRejectedValue(refusal);
  openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  jest.spyOn(communitySafetyApi, 'getSafetyInfo').mockRejectedValue(new Error('offline'));
  jest.spyOn(communitySafetyApi, 'listBlocks').mockResolvedValue([]);
  jest.spyOn(communitySafetyApi, 'listNotices').mockResolvedValue({ notices: [], unread_count: 0 });
  jest.spyOn(communityWinsApi, 'getFeed').mockResolvedValue([]);
  jest.spyOn(communityChallengesApi, 'listComments').mockResolvedValue({ comments: [], next_cursor: null });
  jest.spyOn(communityChallengesApi, 'getLeaderboard').mockResolvedValue({ available: true, opted_in: false, rows: [], next_cursor: null });
  jest.spyOn(communityChallengesApi, 'getChallenge').mockResolvedValue({
    challenge: {
      id: 'ch-1', workspace_id: 'w-1', cohort_id: 'co-1', created_by_user_id: 'coach-7', title: 'March step challenge', description: 'Walk.',
      status: 'active', starts_at: null, ends_at: null, metric_key: 'steps', target_value: 100, unit: 'steps', leaderboard_enabled: false,
      created_at: '2026-11-10T12:00:00.000Z', updated_at: '2026-11-10T12:00:00.000Z', archived: false,
    },
    participation: {
      challenge_id: 'ch-1', user_id: 'me-1', progress_value: 25, target_value: 100, progress_fraction: 0.25, completed: false, completed_at: null,
      last_logged_at: '2026-11-10T12:00:00.000Z', leaderboard_opted_in: false,
    },
  } as never);
});
afterEach(async () => {
  setOS(realOS);
  jest.restoreAllMocks();
  await clearUserCache();
});

describe.each(PLACES)('%s', (place, text, open, find) => {
  it('nothing beside the line reaches over the words: what stands after it keeps to its own box, or is measured', async () => {
    const line = await find(await open());
    await waitFor(() => expect(reachOut(line)).toEqual(REACHES[place] ?? [])); // the health question holds off every press for its first third of a second
  });

  it('says the same bytes, with the two phrases underlined in the line\'s own ink, and each opens its number', async () => {
    const v = await open();
    const line = await find(v);
    expect(drawnText(line)).toBe(text);
    const links = within(line).getAllByRole('link');
    expect(links.map(drawnText)).toEqual(['call 911', 'call or text 988']);
    for (const link of links) expect(StyleSheet.flatten(link.props.style)).toEqual({ textDecorationLine: 'underline' }); // no ink, size or face of its own
    expect(line.props.accessibilityLabel).toBe(text.replace('call 911', 'call 9 1 1'));
    alert.mockClear();

    await press(links[0]);
    expect(opened()).toEqual(['tel:911']);
    expect(alert).not.toHaveBeenCalled();
    await press(links[1]);
    expect(alert.mock.calls).toEqual([['', undefined, [
      { text: 'Call 988', onPress: expect.any(Function) }, { text: 'Text 988', onPress: expect.any(Function) }, { text: 'Cancel', style: 'cancel' },
    ]]]);
    tap(0, 'Call 988');
    tap(0, 'Text 988');
    expect(opened()).toEqual(['tel:911', 'tel:988', 'sms:988']);
    expect(drawnText(await find(v))).toBe(text); // still there, and as it was
    await v.unmount();
  });
});

describe('the words', () => {
  it('a text without the phrases comes back as it is, with no label', () => {
    for (const text of ['Be kind to each other', 'The 911 and 988 lines', 'Recall 911', 'call 9110', '']) expect(dial().crisisWords(text)).toEqual({ children: text });
  });

  it('the server\'s own list: "Call 911" first in a sentence and a number named twice are links, other words are not', async () => {
    const own = 'Call 911 in danger. If in doubt, call 911, or call or text 988.';
    jest.spyOn(communitySafetyApi, 'getSafetyInfo').mockResolvedValue({ contact_email: 'a@example.test', report_reasons: [], guidelines: ['Be kind', own], response_commitment: 'Soon.' });
    const v = await draw(<CommunitySafetyScreen />);
    const line = await v.findByText(own);
    expect(within(line).getAllByRole('link').map(drawnText)).toEqual(['Call 911', 'call 911', 'call or text 988']);
    expect(line.props.accessibilityLabel).toBe('Call 9 1 1 in danger. If in doubt, call 9 1 1, or call or text 988.');
    expect(within(v.getByText('Be kind')).queryAllByRole('link')).toEqual([]);
    expect(v.getByText('Be kind').props.accessibilityLabel).toBeUndefined();
  });

  it('a phone that cannot call: the words stay, nothing is said, and the log names no person and no number', async () => {
    openURL.mockRejectedValue(new Error('no phone app'));
    const v = await draw(<SafetyMenu targetType="post" targetId="p-1" authorUserId="other-1" authorName="Sam" viewerUserId="me-1" testID="sm" />);
    await press(v.getByTestId('sm'));
    await press(v.getByTestId('sm-report'));
    await press(within(v.getByTestId('sm-emergency')).getAllByRole('link')[0]);
    expect(opened()).toEqual(['tel:911']);
    expect(drawnText(v.getByTestId('sm-emergency'))).toBe(GUIDE);
    expect(alert).not.toHaveBeenCalled();
    expect((logger.warn as jest.Mock).mock.calls).toEqual([['roman.crisis_action_open_failed', 'tel']]);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('a quick double tap opens one call and one choice; a later tap opens again, also when the clock was set back', async () => {
    await signIn(COACHLESS);
    const v = await draw(<ClientPathCopilotScreen />);
    const [call, choice] = within(v.getByTestId('copilot-coach-lock-crisis')).getAllByRole('link');
    for (const link of [choice, choice, call, call]) await press(link);
    expect(opened()).toEqual(['tel:911']);
    expect(alert).toHaveBeenCalledTimes(1);
    ahead += 1500;
    await press(call);
    ahead -= 3_600_000;
    await press(call);
    expect(opened()).toEqual(['tel:911', 'tel:911', 'tel:911']);
    ahead += 3_600_000;
  });

  it('Roman without a coach: "Join a coach" stands outside what scrolls, so a tap meant for it never lands on a number', async () => {
    await signIn(COACHLESS);
    const v = await draw(<JoinCoachState title="Roman" body="Words" roman />);
    const scrolls = (part: Part | null): boolean => part !== null && (part.type === 'RCTScrollView' || scrolls(part.parent));
    const [line, join] = [v.getByTestId('join-coach-state-crisis'), v.getByTestId('join-coach-state-join')];
    expect([scrolls(line), scrolls(join)]).toEqual([true, false]);
    for (const link of within(line).getAllByRole('link')) expect(link.props.hitSlop).toBeUndefined(); // no wider than its words
    await press(join);
    expect(opened()).toEqual([]);
  });
});

describe('the challenge\'s banner', () => {
  const banner = (v: View) => v.getByTestId('community-challenge-action-error');

  it('a tap on a number leaves it, a tap beside one closes it, and a screen reader gets the three as actions', async () => {
    const v = await challenge();
    await waitFor(() => expect(banner(v)).toBeTruthy());
    for (const link of within(banner(v)).getAllByRole('link')) await press(link);
    expect(opened()).toEqual(['tel:911']);
    expect(banner(v).props.accessibilityLabel).toBe(`${LINE}\n\n${REFUSED}`);
    expect(banner(v).props.accessibilityActions).toEqual([
      { name: 'call_911', label: 'Call 9 1 1' }, { name: 'call_988', label: 'Call 988' }, { name: 'text_988', label: 'Text 988' },
    ]);
    ahead += 1500;
    for (const actionName of ['call_911', 'call_988', 'text_988', 'magicTap']) await fireEvent(banner(v), 'accessibilityAction', { nativeEvent: { actionName } });
    expect(opened()).toEqual(['tel:911', 'tel:911', 'tel:988', 'sms:988']);
    await press(banner(v));
    expect(v.queryByTestId('community-challenge-action-error')).toBeNull();
  });

  it('a banner without the line is today\'s: its label, no action, no link', async () => {
    mockPost.mockRejectedValue({ ...refusal, response: { ...refusal.response, data: { ...refusal.response.data, crisis_flag: undefined } } });
    const v = await challenge();
    await waitFor(() => expect(banner(v)).toBeTruthy());
    expect(drawnText(banner(v))).toBe(REFUSED);
    expect(within(banner(v)).queryAllByRole('link')).toEqual([]);
    expect([banner(v).props.accessibilityLabel, banner(v).props.accessibilityActions]).toEqual(['Dismiss this message', undefined]);
  });

  it('a note that is refused after Back is told as an alert, with the numbers', async () => {
    let refuse = noop as (err: unknown) => void;
    mockPost.mockImplementation(() => new Promise((_resolve, reject) => { refuse = reject; }));
    const v = await challenge();
    await v.unmount();
    await act(async () => { refuse(refusal); });
    await waitFor(() => expect(alert.mock.calls).toEqual([['Not saved', `${LINE}\n\n${REFUSED}`, crisisButtons()]]));
  });
});

describe('the alerts', () => {
  it.each([['ios', REPORT], ['android', REPORT], ['ios', LINE], ['android', LINE]] as const)('%s: the numbers first, OK last, each opens its address', (os, line) => {
    setOS(os);
    dial().crisisAlert('Report sent', `${line}\n\nThank you.`);
    expect(alert.mock.calls).toEqual([['Report sent', `${line}\n\nThank you.`, crisisButtons(os)]]);
    for (const { text } of buttons(0)) tap(0, String(text));
    expect(opened()).toEqual(['tel:911', 'tel:988', ...(os === 'ios' ? ['sms:988'] : [])]); // OK opens nothing
  });

  it('an alert without the line is the same to the byte: title and message, no third argument', () => {
    dial().crisisAlert('Report sent', 'Thank you.');
    expect(alert.mock.calls).toEqual([['Report sent', 'Thank you.']]);
  });

  it('on iPhone the line still waits for the sheet to go, and never reaches another account', async () => {
    const { crisisLineOwner, holdCrisisLine, showCrisisLineFor } = require('../lib/communityCrisisLine') as typeof import('../lib/communityCrisisLine');
    setOS('ios');
    await signIn(COACHLESS);
    for (const other of [false, true]) {
      const gone = holdCrisisLine();
      showCrisisLineFor({ crisis_flag: true }, crisisLineOwner());
      if (other) await signIn({ ...COACHLESS, id: 'someone-else' });
      expect(alert).toHaveBeenCalledTimes(other ? 1 : 0);
      gone();
      expect(alert.mock.calls).toEqual([['', LINE, crisisButtons()]]);
    }
  });
});

describe('the source', () => {
  const src = path.join(__dirname, '..');
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.tsx?$/.test(f) && !/__tests__|__fixtures__|testSupport|\.test\./.test(f))
    .map((f) => ({ file: f.split(path.sep).join('/'), code: readFileSync(path.join(src, f), 'utf8') }));

  it('the three addresses stand in one file', () => {
    expect(files.filter(({ code }) => /['"`](tel|sms):(911|988)/.test(code)).map(({ file }) => file)).toEqual(['lib/crisisDial.tsx']);
  });

  /** Where a line's texts are built, not drawn (communityCrisisLine's one alert is raised above, on both systems). */
  const BUILT = ['constants/crisisLines.ts', 'api/communitySafetyApi.ts', 'api/messagesApi.ts', 'api/communityErrors.ts', 'lib/communityCrisisLine.ts'];
  const HOLDS = /\b(CRISIS_LINE_911_988|COMMUNITY_REPORT_CRISIS_LINE|COMMUNITY_GUIDELINES|REPORT_EMERGENCY_NOTE|P8_COPY\.emergency|EMERGENCY_LINE|guidelines\.map|communityReportSentMessage|coachReportSent|withCrisisLine)\b/;
  const GOES = /crisis(Words|Alert)\(/;
  const blank = (s: string) => s.replace(/[^\n]/g, '');

  it('every place that draws or raises a line goes through crisisWords or crisisAlert', () => {
    const bare = files.filter(({ file }) => !BUILT.includes(file)).flatMap(({ file, code }) => {
      const lines = code.replace(/^import[^;]*;/gm, blank).replace(/\/\*[^]*?\*\/|\/\/.*/g, blank).split('\n');
      // A name given to a text is no place; a list is one where its rows are drawn, just below.
      return lines.flatMap((line, i) => (HOLDS.test(line) && !/^\s*const /.test(line)
        && !GOES.test(line.includes('.map(') ? lines.slice(i, i + 4).join(' ') : line) ? [`${file}:${i + 1} ${line.trim()}`] : []));
    });
    expect(bare).toEqual([]);
  });

  it('every screen that shows why a send was refused can show the line, so it goes through one of the two', () => {
    const refusals = files.filter(({ file, code }) => !BUILT.includes(file) && /describeCommunityFailure\([^;]*'send_|contentRejectedMessage\(/.test(code));
    expect(refusals.length).toBeGreaterThan(8);
    // The server marks no answer to these three: a board's switch and name, and a new chat, which sends no words.
    expect(refusals.filter(({ code }) => !GOES.test(code)).map(({ file }) => file).sort()).toEqual([
      'screens/client/LeaderboardScreen.tsx', 'screens/client/LeaderboardSettingsScreen.tsx', 'screens/community/coach-dm/CoachDmNewScreen.tsx',
    ]);
  });
});
