/**
 * COACH-REPORTS-M (C6CHAT-S-V2 k06, S2_k06_reports): Community reports as the owner's drawing has it. A report stands
 * closed: why, where and how long there is, with the words held back until the coach opens it. Opening shows who wrote it,
 * when, the words, the photo or the voice note, and then the four choices, each with its question before it. One report
 * open at a time, oldest first, and Apple's promise ("Each report is reviewed within 24 hours.") on the page.
 */
import React from 'react';
import { StyleSheet, type TextStyle, type ViewStyle } from 'react-native';
import { fireEvent, render, within, type RenderResult } from '@testing-library/react-native';
import { forestPop as fp, neutral } from '../../../theme/tokens';

jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockSetOptions = jest.fn();
const mockInFront = { current: true };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: mockNavigate, goBack: mockGoBack, setOptions: mockSetOptions, isFocused: () => mockInFront.current }),
  useFocusEffect: () => undefined,
}));
const mockPlayer = jest.fn();
jest.mock('../../../components/community/VoiceNotePlayer', () => ({
  __esModule: true,
  default: (props: { testID?: string }) => {
    mockPlayer(props.testID);
    return require('react').createElement(require('react-native').View, { testID: props.testID });
  },
}));
const mockQueue: { current: Record<string, unknown> } = { current: {} };
const mockDecide = jest.fn();
jest.mock('../../../hooks/useCoachCommunity', () => ({
  useCoachFlagged: () => mockQueue.current,
  useModerateFlagged: () => ({ mutate: mockDecide, isPending: false }),
  useCoachEmptyStatePayload: () => ({
    status: 'ready',
    payload: { text: 'Nothing waits', avatar_crop: 'smile', surface_key: 'coach_community_moderation_empty', voice_variant: 'roman_v2' },
  }),
}));

import CoachCommunityModerationScreen from '../CoachCommunityModerationScreen';

const HOUR = 3_600_000;
const NOW = Date.parse('2026-12-27T18:00:00.000Z');
const report = (id: string, hoursAgo: number, over: Record<string, unknown> = {}) => ({
  id,
  target_type: 'message',
  target_id: `target-${id}`,
  content: `Words of ${id}`,
  author_name: `Name-${id}`,
  cohort_name: 'Morning Mobility',
  reason: 'spam',
  removed: false,
  created_at: new Date(NOW - hoursAgo * HOUR).toISOString(),
  respond_by: new Date(NOW + (24 - hoursAgo) * HOUR).toISOString(),
  overdue: hoursAgo >= 24,
  ...over,
});
const answer = (over: Record<string, unknown>) => {
  mockQueue.current = { data: undefined, isLoading: false, isError: false, isRefetching: false, refetch: jest.fn(), ...over };
};
const queue = (...items: unknown[]) => answer({ data: items });
const id = (part: string, item: string) => `coach-community-flagged-${part}-${item}`;
const open = (view: RenderResult, item: string) => fireEvent.press(view.getByTestId(id('open', item)));
const flat = (style: unknown) => StyleSheet.flatten(style as ViewStyle & TextStyle) as ViewStyle & TextStyle;
type Host = { type?: unknown; props: Record<string, unknown>; children: (Host | string)[] };
/** Every word the page draws or speaks. */
const everyWord = (node: Host | string): string[] => (typeof node === 'string' ? [node] : [
  ...[node.props.accessibilityLabel, node.props.accessibilityHint].filter((w): w is string => typeof w === 'string'),
  ...(node.children ?? []).flatMap(everyWord),
]);
const words = (view: RenderResult) => everyWord(view.root as unknown as Host).join('\n');
const CHOICES = [
  ['hide', 'Hide this content'],
  ['warn', 'Warn this member'],
  ['ban', 'Ban this member'],
  ['dismiss', 'Dismiss this report'],
] as const;

beforeAll(() => { jest.useFakeTimers({ doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'], now: NOW }); });
afterAll(() => { jest.useRealTimers(); });
beforeEach(() => {
  [mockNavigate, mockGoBack, mockSetOptions, mockDecide, mockPlayer].forEach((f) => f.mockReset());
  mockInFront.current = true;
});

describe('a report stands closed', () => {
  it('says why, where and how long there is, and holds back who and the words', async () => {
    queue(report('a', 4));
    const view = await render(<CoachCommunityModerationScreen />);
    const card = within(view.getByTestId(id('row', 'a')));
    expect(card.getByText('Reported for: Spam or scams')).toBeTruthy();
    expect(card.getByText('Reported in Morning Mobility')).toBeTruthy();
    expect(view.getByTestId(id('due', 'a')).props.children).toBe('Review within 20h');
    expect(card.getByText('Held from the preview. Open it to review.')).toBeTruthy();
    expect(card.getByText('Open report')).toBeTruthy();
    expect(words(view)).not.toMatch(/Words of a|Name-a/);
    expect(view.queryByTestId(id('content', 'a'))).toBeNull();
  });

  it('shows no photo and mounts no voice player before it is opened', async () => {
    queue(
      report('photo', 5, { content: '', image: { url: 'https://img.example/p.jpg', width: 600, height: 800 } }),
      report('voice', 4, { target_type: 'voice_note', content: 'Voice note, 0:42', media: { kind: 'voice_note', url: 'https://audio.example/n.m4a', duration_ms: 42_000, mime_type: 'audio/mp4' } }),
    );
    const view = await render(<CoachCommunityModerationScreen />);
    expect(view.queryByTestId(id('photo', 'photo'))).toBeNull();
    expect(view.queryByTestId(id('voice', 'voice'))).toBeNull();
    expect(mockPlayer).not.toHaveBeenCalled();
    await open(view, 'photo');
    expect(view.getByTestId(`${id('photo', 'photo')}-thumb`)).toBeTruthy();
    expect(mockPlayer).not.toHaveBeenCalled();
    await open(view, 'voice');
    expect(view.getByTestId(id('player', 'voice'))).toBeTruthy();
    expect(view.queryByTestId(id('photo', 'photo'))).toBeNull();
  });

  it('offers no choice: the four stand on an open report only', async () => {
    queue(report('a', 5), report('b', 4));
    const view = await render(<CoachCommunityModerationScreen />);
    const drawn = (item: string) => CHOICES.filter(([action]) => view.queryByTestId(id(action, item)) !== null).length;
    expect([drawn('a'), drawn('b')]).toEqual([0, 0]);
    await open(view, 'b');
    expect([drawn('a'), drawn('b')]).toEqual([0, 4]);
  });

  it('a report that names no space has no "Reported in" line', async () => {
    queue(report('a', 4, { cohort_name: null }));
    const view = await render(<CoachCommunityModerationScreen />);
    expect(view.queryByText(/^Reported in/)).toBeNull();
  });
});

describe('a report that is open', () => {
  it('shows who wrote it, how long ago and the words, then the four choices in the drawn order', async () => {
    queue(report('a', 4));
    const view = await render(<CoachCommunityModerationScreen />);
    await open(view, 'a');
    const card = view.getByTestId(id('row', 'a'));
    for (const said of ['Name-a', '4h', 'Words of a']) expect(within(card).getByText(said)).toBeTruthy();
    expect(within(card).queryByText('Held from the preview. Open it to review.')).toBeNull();
    const said = everyWord(card as unknown as Host);
    const places = CHOICES.map(([, label]) => said.indexOf(label));
    expect(places.every((at) => at > said.indexOf('Words of a'))).toBe(true);
    expect([...places].sort((x, y) => x - y)).toEqual(places);
    expect(within(card).queryByText('View post')).toBeNull();
  });

  it('is the only one: opening another closes it, and "Show less" closes it again', async () => {
    queue(report('a', 5), report('b', 4));
    const view = await render(<CoachCommunityModerationScreen />);
    const state = (item: string) => view.getByTestId(id('open', item)).props.accessibilityState?.expanded;
    expect([state('a'), state('b')]).toEqual([false, false]);
    await open(view, 'a');
    expect([state('a'), state('b')]).toEqual([true, false]);
    await open(view, 'b');
    expect([state('a'), state('b')]).toEqual([false, true]);
    expect([view.queryByText('Words of a'), !!view.getByText('Words of b')]).toEqual([null, true]);
    expect(within(view.getByTestId(id('open', 'b'))).getByText('Show less')).toBeTruthy();
    await open(view, 'b');
    expect(view.queryByText('Words of b')).toBeNull();
  });

  it('a reported post opens its page from "View post", in the open report only', async () => {
    queue(report('p', 4, { target_type: 'post' }));
    const view = await render(<CoachCommunityModerationScreen />);
    expect(view.queryByText('View post')).toBeNull();
    await open(view, 'p');
    expect(view.getByText('View post')).toBeTruthy();
    await fireEvent.press(view.getByTestId(id('content', 'p')));
    expect(mockNavigate).toHaveBeenCalledWith('CoachCommunityPostDetail', { postId: 'target-p', flagged: true });
  });

  it('stays open when the server refuses the decision and the report comes back', async () => {
    const both = [report('a', 5), report('b', 4)];
    queue(...both);
    const view = await render(<CoachCommunityModerationScreen />);
    await open(view, 'a');
    queue(both[1]);
    await view.rerender(<CoachCommunityModerationScreen />);
    expect(view.queryByTestId(id('row', 'a'))).toBeNull();
    queue(...both);
    await view.rerender(<CoachCommunityModerationScreen />);
    expect(view.getByText('Words of a')).toBeTruthy();
  });

  it.each([
    ['hide', 'Hide this message from Name-a? It is removed from the space for everyone.', 'Hide'],
    ['warn', 'Warn Name-a about this message from Name-a? They keep their access, and the warning is saved for them to read in Community safety.', 'Warn'],
    ['ban', 'Remove Name-a from this community space and hide this message from Name-a? They lose access to every space in your community.', 'Ban'],
    ['dismiss', 'Close the report on this message from Name-a without taking action?', 'Dismiss'],
  ])('%s asks first, in the words of a space, and sends that decision once', async (action, question, confirm) => {
    queue(report('a', 4));
    const view = await render(<CoachCommunityModerationScreen />);
    await open(view, 'a');
    await fireEvent.press(view.getByTestId(id(action, 'a')));
    expect(view.getByText(question)).toBeTruthy();
    expect(mockDecide).not.toHaveBeenCalled();
    const yes = view.getByTestId('coach-community-moderation-hide-confirm-confirm');
    expect(within(yes).getByText(confirm)).toBeTruthy();
    await fireEvent.press(yes);
    expect(mockDecide.mock.calls.map(([sent]) => [sent.item.id, sent.action])).toEqual([['a', action]]);
  });
});

describe('the page', () => {
  it('oldest first, whatever order the answer has', async () => {
    queue(report('young', 1), report('late', 30), report('middle', 9), report('older', 20));
    const view = await render(<CoachCommunityModerationScreen />);
    const rows = view.getAllByTestId(/^coach-community-flagged-row-/).map((row) => String(row.props.testID).replace(id('row', ''), ''));
    expect(rows).toEqual(['late', 'older', 'middle', 'young']);
  });

  it('the oldest closed report has the dark button; every other one, and an open one, an outline', async () => {
    queue(report('a', 5), report('b', 4));
    const view = await render(<CoachCommunityModerationScreen />);
    const fill = (item: string) => flat(view.getByTestId(id('open', item)).props.style).backgroundColor;
    expect([fill('a'), fill('b')]).toEqual([fp.forest, fp.surface]);
    await open(view, 'b');
    expect([fill('a'), fill('b')]).toEqual([fp.forest, fp.surface]);
    await open(view, 'a');
    expect([fill('a'), fill('b')]).toEqual([fp.surface, fp.surface]);
  });

  it('past 24 hours the tag says so, in red words on sage', async () => {
    queue(report('late', 30), report('a', 4));
    const view = await render(<CoachCommunityModerationScreen />);
    const tag = (item: string) => {
      const said = view.getByTestId(id('due', item));
      return [said.props.children, flat(said.props.style).color, flat((said.parent as unknown as Host).props.style).backgroundColor];
    };
    expect(tag('late')).toEqual(['Past 24 hours, review now', fp.error, fp.sage]);
    expect(tag('a')).toEqual(['Review within 20h', fp.forest, fp.sage]);
  });

  it("draws its own white bar with Back, and Apple's promise under it, with reports and with none", async () => {
    for (const items of [[report('a', 4)], []]) {
      queue(...items);
      const view = await render(<CoachCommunityModerationScreen />);
      expect(view.getByRole('header', { name: 'Community reports' })).toBeTruthy();
      expect(view.getByText('Oldest first. Each report is reviewed within 24 hours.')).toBeTruthy();
      expect(flat(view.getByTestId('coach-community-moderation-screen').props.style)).toMatchObject({ backgroundColor: fp.surface, paddingTop: 47 });
      expect(mockSetOptions).toHaveBeenCalledWith({ headerShown: false, title: 'Community reports' });
      await fireEvent.press(view.getByLabelText('Back'));
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      mockInFront.current = false; // the page is leaving: a second quick tap goes no further back
      await fireEvent.press(view.getByLabelText('Back'));
      expect(mockGoBack).toHaveBeenCalledTimes(1);
      await view.unmount();
      mockGoBack.mockReset();
      mockInFront.current = true;
    }
  });

  it.each([
    ['while it loads', { isLoading: true }, 'coach-community-moderation-loading'],
    ['when it did not load', { isError: true, error: new Error('offline') }, 'coach-community-moderation-error'],
  ])('keeps the bar and its Back %s', async (_when, state, shown) => {
    answer(state);
    const view = await render(<CoachCommunityModerationScreen />);
    expect(view.getByTestId(shown)).toBeTruthy();
    expect(view.getByRole('header', { name: 'Community reports' })).toBeTruthy();
    await fireEvent.press(view.getByLabelText('Back'));
    expect(mockGoBack).toHaveBeenCalledTimes(1);
  });

  it('never says "room" or "Moderation", on the page or in its four questions', async () => {
    queue(report('a', 30), report('b', 4, { target_type: 'post' }));
    const view = await render(<CoachCommunityModerationScreen />);
    for (const item of ['a', 'b']) {
      await open(view, item);
      for (const [action] of CHOICES) {
        await fireEvent.press(view.getByTestId(id(action, item)));
        expect(words(view)).toContain('?');
        expect(words(view)).not.toMatch(/\brooms?\b|moderation/i);
        await fireEvent.press(view.getByTestId('coach-community-moderation-hide-confirm-cancel'));
      }
    }
    expect(mockDecide).not.toHaveBeenCalled();
  });

  it('as drawn: white cards with a sage line, choices 44 high on white, red on Ban alone', async () => {
    queue(report('a', 4));
    const view = await render(<CoachCommunityModerationScreen />);
    await open(view, 'a');
    expect(flat(view.getByTestId(id('row', 'a')).props.style)).toMatchObject({ backgroundColor: neutral[0], borderColor: fp.sageLine, borderWidth: 1, borderRadius: 16 });
    for (const [action, label] of CHOICES) {
      const button = view.getByTestId(id(action, 'a'));
      expect(flat(button.props.style)).toMatchObject({ minHeight: 44, borderRadius: 12, backgroundColor: neutral[0], borderColor: fp.sageLine });
      expect(flat(within(button).getByText(label).props.style)).toMatchObject({ fontSize: 13.5, color: action === 'ban' ? fp.error : fp.forest });
      expect(button.props.accessibilityLabel).toBe(`${label}, Name-a`);
    }
  });
});
