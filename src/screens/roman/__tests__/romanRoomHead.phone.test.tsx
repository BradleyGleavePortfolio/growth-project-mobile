/**
 * ROMAN-CHAT, laid out by the phone's own engine (testSupport/phoneScreen.ts). One notice, the owner's pick (01-01): "AI, not
 * a human" beside Roman's name. A state of Roman's chat without it, with another notice beside it, or with a part of it out
 * of sight is red. And with the keyboard up nothing of the empty room is cut: the greeting stood in a view that became
 * shorter than it, and Roman's portrait hung out over the chips.
 */
import React from 'react';
import { AccessibilityInfo, DeviceEventEmitter, Dimensions } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import { reached, type Drawn } from '../../../testSupport/voiceOver';
import RomanChatScreen from '../RomanChatScreen';
import type { UseRomanChatResult } from '../useRomanChat';

const NOTE = 'AI, not a human';
/** The page closed has no head of the chat: one sentence, at its end. */
const CLOSED = 'Roman is an AI, not a human.';
/** The notices that stood in the chat until version 12, and any like them. */
const ANOTHER = /AI assistant|artificially|guidance only|medical|not a human/i;

let mockState: Partial<UseRomanChatResult> = {};
let mockCoachless = false;
type Gate = 'open' | 'reading' | 'off';
let mockGate: Gate = 'open';
jest.mock('../useRomanChat', () => ({ useRomanChat: () => mockState }));
jest.mock('../../../config/featureFlags', () => {
  const real = jest.requireActual('../../../config/featureFlags');
  return { ...real, featureFlags: { ...real.featureFlags, romanChat: true, crisisActions: true } }; // as in the store build
});
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', firstName: 'Maya', role: 'student', coach_id: mockCoachless ? null : 'c1' }) }));
jest.mock('../../../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => mockCoachless }));
jest.mock('../../../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: { name: 'Sam Rivera' } })) } }));
jest.mock('../../../api/aiConsentApi', () => ({ ...jest.requireActual('../../../api/aiConsentApi'), __esModule: true, default: { getStatus: () => new Promise(() => undefined) } })); // the one-time question stays shut
jest.mock('../../../api/coachAiConsentApi', () => ({
  ...jest.requireActual('../../../api/coachAiConsentApi'),
  coachAiConsentApi: { getStatus: () => (mockGate === 'reading' ? new Promise(() => undefined) : Promise.resolve({ kind: 'ok', status: { granted: mockGate === 'open' } })) },
}));
jest.mock('../../../components/ai/useOpenSupport', () => ({ useOpenSupport: () => jest.fn() }));
jest.mock('@react-navigation/native', () => ({ NavigationContext: jest.requireActual('react').createContext({ goBack: jest.fn(), navigate: jest.fn() }) }));
jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ size }: { size: number }) => require('react').createElement(require('react-native').View, { style: { width: size, height: size } }),
}));

jest.setTimeout(300_000);
const real = Dimensions.get('window');
beforeEach(() => { jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true); });
afterEach(() => { Dimensions.set({ window: real }); mockCoachless = false; mockGate = 'open'; jest.restoreAllMocks(); });

const foot = (p: Placed) => p.y + p.height;
const said = (part: Part | string): string => (typeof part === 'string' ? part : (part.children ?? []).map(said).join(''));
const emit = (name: string, height: number) => act(async () => { DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY: 0, width: 320, height }, duration: 0, easing: 'keyboard' }); });
const turn = (id: string, role: 'user' | 'assistant', content: string, more = {}) => ({ id, role, content, interrupted: false, createdAt: '2027-01-01T10:00:00Z', ...more });
const ANSWER = [turn('u', 'user', 'What is next?'), turn('r', 'assistant', 'An easy ride on Thursday.')];
// The server's own words and order (safety-router.ts, self_harm, a client with a coach).
const CRISIS = [turn('u', 'user', 'I do not want to be here'), turn('c', 'assistant', 'I am sorry you are carrying this, and I am glad you said it here rather than holding it alone. Please reach the 988 Suicide & Crisis Lifeline now: call or text 988 in the United States, any hour, and a trained person will answer.', { safetyActions: ['call_988', 'text_988', 'call_911', 'message_coach'] })];

type State = { [K in keyof UseRomanChatResult]?: unknown } & { lock?: boolean; gate?: Gate };
const STATES: Record<string, State> = {
  loading: { phase: 'loading' },
  'empty, the first visit': { isFirstOpen: true },
  empty: {},
  'an answer': { messages: ANSWER },
  'Roman writes': { messages: ANSWER.slice(0, 1), sending: true },
  'a crisis reply': { messages: CRISIS },
  'no signal': { phase: 'offline' },
  'not available': { phase: 'unavailable' },
  'an error': { phase: 'error' },
  locked: { lock: true },
};
// width, height, the phone's own bar at the top, what its keyboard covers
type Phone = readonly [number, number, number, number];
const PHONES: Phone[] = [[320, 568, 20, 216], [360, 640, 24, 260], [360, 780, 32, 320], [375, 667, 20, 260], [393, 852, 59, 336], [412, 915, 32, 320]];
const TABS = 64;

async function page([width, height, top, covers]: Phone, fontScale: number, surface: 'client' | 'coach', state: State, keyboard = false) {
  const { lock, gate, ...chat } = state;
  mockCoachless = !!lock;
  mockGate = gate ?? 'open';
  mockState = {
    phase: 'ready', session: null, isFirstOpen: false, messages: [], sending: false, sendError: null, nextCursor: null, loadingOlder: false,
    reload: jest.fn(), loadOlder: jest.fn(), clearSendError: jest.fn(), send: jest.fn(async () => 'sent' as const), ...chat,
  } as Partial<UseRomanChatResult>;
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  const insets = { top, bottom: 0, left: 0, right: 0 };
  const r = await render(<SafeAreaProvider initialMetrics={{ insets, frame: { x: 0, y: 0, width, height } }}><RomanChatScreen surface={surface} /></SafeAreaProvider>);
  await act(async () => { await new Promise((done) => { setImmediate(done); }); });
  let room = height - TABS;
  const laid = () => onPhone([r.toJSON() as unknown as Part], { width, height: room, fontScale, insets });
  const find = (all: Placed[], id: string) => all.find((p) => p.part.props.testID === id);
  /** Jest lays nothing out: the scroll and the greeting hear how tall they are, one after the other, until nothing is new. */
  const told = new Map<string, string>();
  const settle = async (): Promise<Placed[]> => {
    const all = laid();
    for (const id of ['roman-empty-scroll', 'roman-empty-greeting']) {
      const p = find(all, id);
      const now = p ? `${p.height} ${said(p.part)}` : '';
      if (!p || told.get(id) === now) continue;
      told.set(id, now);
      await fireEvent(r.getByTestId(id), 'layout', { persist: () => undefined, nativeEvent: { layout: { x: 0, y: 0, width: p.width, height: p.height } } });
      return settle();
    }
    return all;
  };
  let all = await settle();
  if (keyboard) { room = height - covers; await emit('keyboardDidShow', covers); all = await settle(); }
  const heard = reached(r.container as unknown as Drawn).map((stop) => stop.says).filter((says) => says.includes('human'));
  if (keyboard) await emit('keyboardDidHide', 0);
  await r.unmount();
  return { room, at: (id: string) => find(all, id), texts: all.filter((p) => p.part.type === 'Text'), heard };
}

/** What is wrong with the one notice on this page; nothing is right. */
function wrong({ room, at, texts, heard }: Awaited<ReturnType<typeof page>>, [width, , top]: Phone, letters: number, closed: boolean): string[] {
  const words = closed ? CLOSED : NOTE;
  const notes = texts.filter((p) => said(p.part) === words);
  const note = notes[0];
  if (notes.length !== 1) return [`the words stand ${notes.length} times`];
  const common = [
    texts.some((p) => p !== note && ANOTHER.test(said(p.part))) && 'another notice beside them',
    (note.x < 0 || note.x + note.width > width) && 'over the sides',
    note.part.props.numberOfLines && 'cut after some lines',
    (heard.length !== 1 || heard[0] !== (closed ? CLOSED : `Roman, ${NOTE}`)) && `heard: ${heard.join(' | ')}`,
  ];
  if (closed) {
    // On the page without a coach the crisis line comes first: with large letters, and on a small phone, one rolls to the words.
    return [...common, foot(note) > room && letters === 1 && width >= 375 && 'out of sight'].filter((w): w is string => !!w);
  }
  const [name, past] = [texts.find((p) => said(p.part) === 'Roman')!, at('roman-conversations-button')!];
  return [
    ...common,
    (note.y < top || foot(note) > room) && 'out of sight',
    note.x + note.width > past.x && 'under the button of the past conversations',
    name.x + name.width > past.x && 'the name is under that button',
    note.x < name.x + name.width && note.y < foot(name) - 0.5 && 'over the name',
    width >= 360 && letters <= 1.3 && note.x < name.x + name.width && 'not beside the name',
    letters === 1 && past.height < at('roman-chat')!.height && 'the head is more than one row',
  ].filter((w): w is string => !!w);
}

describe.each(['client', 'coach'] as const)('the %s chat', (who) => {
  const states = Object.entries({ ...STATES, ...(who === 'coach' ? { 'the switch is being read': { gate: 'reading' }, 'Roman is off': { gate: 'off' } } as Record<string, State> : {}) })
    .filter(([, s]) => who === 'client' || !s.lock);

  it.each(states)('%s: the one notice stands whole, no other beside it, heard once', async (_name, state) => {
    const bad: string[] = [];
    for (const phone of PHONES) {
      for (const letters of [1, 1.3, 2]) bad.push(...wrong(await page(phone, letters, who, state), phone, letters, !!state.lock || state.gate === 'off').map((w) => `${phone[0]}x${phone[1]} at ${letters}: ${w}`));
    }
    expect(bad).toEqual([]);
  });

  it.each(states.filter(([, s]) => !s.phase && !s.lock && !s.gate))('%s, the keyboard up: the head, the box and the chips stand whole over it, and nothing of the page is cut or lies over another part', async (_name, state) => {
    const bad: string[] = [];
    for (const phone of PHONES) {
      for (const letters of [1, 1.15, 1.3, 2]) {
        const p = await page(phone, letters, who, state, true);
        const [field, send, chips, scroll, greeting, face, under] = ['roman-composer-field', 'roman-composer-send', 'roman-quick-starts', 'roman-empty-scroll', 'roman-empty-greeting', 'roman-greeting-avatar', 'roman-chat-screen-footer'].map(p.at);
        const cut = (part: Placed | undefined, name: string) => part && foot(part) > under!.y + 0.01 && `${name} reaches ${Math.round(foot(part) - under!.y)} points under the page`;
        bad.push(...[
          ...wrong(p, phone, letters, false),
          foot(field!) > p.room && 'the box', foot(send!) > p.room && 'Send', field!.y < (chips ? foot(chips) : 0) && 'the chips and the box',
          chips && chips.height < 44 && 'the chips are cut', cut(greeting, 'the greeting'), cut(face, "Roman's portrait"),
          !state.messages && !scroll && 'the greeting cannot roll',
        ].filter((w): w is string => !!w).map((w) => `${phone[0]}x${phone[1]} at ${letters}: ${w}`));
      }
    }
    expect(bad).toEqual([]);
  });
});

it('the name is one heading, and no heading stands inside it: a web page refuses an h1 in an h1', async () => {
  mockState = { phase: 'ready', messages: ANSWER, send: jest.fn(async () => 'sent' as const) };
  const { getByTestId } = await render(<RomanChatScreen surface="client" />);
  const name = getByTestId('roman-chat-name');
  expect([name.props.accessibilityRole, within(name).queryAllByRole('header', { includeHiddenElements: true }).filter((e) => e !== name).length]).toEqual(['header', 0]);
});

it('the greeting is whole while there is room for it, then its first words, and whole again when the keyboard goes', async () => {
  const LOW: Phone = [360, 640, 24, 260];
  const WHOLE = /^Good (morning|afternoon|evening), Maya\. My name is Roman\. I can explain your targets, your plan and today's food, using your own numbers\.$/;
  const words = async (phone: Phone, letters: number, up: boolean) => (await page(phone, letters, 'client', { isFirstOpen: true }, up)).texts.map((p) => said(p.part)).find((w) => /^Good /.test(w));
  expect(await words([412, 915, 32, 320], 1, true)).toMatch(WHOLE);
  expect(await words(LOW, 1.3, true)).toMatch(/^Good (morning|afternoon|evening), Maya\.$/);
  expect(await words(LOW, 1.3, false)).toMatch(WHOLE);
});
