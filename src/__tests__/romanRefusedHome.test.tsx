/**
 * ROMAN-REFUSED-M, the sheet of the coach Home and of Find a client: when Roman cannot write, it says the true reason, and
 * it never says "Not sent" about a message that may have gone. The real sheet and the real calls; services/api is mocked
 * at its edge with the server's own answers.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import NetInfo from '@react-native-community/netinfo';
import { HomeSheet, type DraftAsk, type SheetList } from '../screens/coach/home-v11/DraftSheets';
import * as server from '../testSupport/romanAnswers';

const mockPost = jest.fn();
const mockPatch = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) },
}));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => {
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: jest.requireActual('react').createContext(insets) };
});
const mockGrant = jest.fn();
jest.mock('../api/coachAiConsentApi', () => ({ coachAiConsentApi: { grant: () => mockGrant(), decline: jest.fn(async () => ({ kind: 'ok' })) } }));

const CANNOT = "Roman can't write this right now. Nothing was sent.";
const MAYBE = 'Roman may have sent this already. Tap Send to check. It never goes out twice.';
const NOT_SENT = 'Not sent to Jordan. Try again.';
const OFFLINE = 'You’re offline. Connect before sending.';
const REPLY = 'Proud of you, Jordan. Seven days in a row.';
const ASK: DraftAsk = {
  clientName: 'Jordan Ellis', about: 'A congratulations for Jordan: Jordan hit a 7-day check-in streak.',
  request: { capability: 'draft.coach_message', subject_user_id: 'c1', message: 'Write a short congratulations.' } as DraftAsk['request'],
};
const written = { data: { enabled: true, provider: 'anthropic', reply: REPLY, approval: { required: true, draft_id: 'dr-1' } } };
const net = NetInfo as unknown as { __setState: (s: object) => void };
const signal = (on: boolean) => act(async () => { net.__setState({ isConnected: on, isInternetReachable: on }); });

const onSent = jest.fn();
const LIST: SheetList = { title: 'Wins this week', rows: [{ id: 'w1', title: 'Jordan hit a streak', label: 'Jordan', onPick: jest.fn() }] };
function Home({ ask = ASK, list = LIST }: { ask?: DraftAsk; list?: SheetList }) {
  const [open, setOpen] = React.useState(true);
  return <HomeSheet list={list} ask={open ? ask : null} onCloseList={jest.fn()} onCloseAsk={() => setOpen(false)} onSent={onSent} />;
}
type View = Awaited<ReturnType<typeof render>>;
const press = (v: View, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
const open = async (props: React.ComponentProps<typeof Home> = {}) => {
  const v = await render(<Home {...props} />);
  await act(async () => undefined);
  return v;
};
const asked = async (err: unknown, props?: React.ComponentProps<typeof Home>) => {
  mockPost.mockRejectedValueOnce(err);
  const v = await open(props);
  await press(v, 'home-draft-ask');
  return v;
};
const ready = async () => {
  const v = await open();
  await press(v, 'home-draft-ask');
  await waitFor(() => expect(v.getByTestId('home-draft-text')).toBeTruthy());
  return v;
};
const sends = () => mockPatch.mock.calls.filter(([, body]) => body.decision === 'approved').length;
const turnedDown = () => mockPatch.mock.calls.filter(([, body]) => body.decision === 'rejected').length;
const standing = (v: View) => ['home-draft-ask', 'home-draft-send', 'home-draft-close'].filter((id) => v.queryByTestId(id));

beforeEach(() => {
  jest.clearAllMocks();
  mockPost.mockReset().mockResolvedValue(written);
  mockPatch.mockReset().mockResolvedValue({ data: { status: 'approved' } });
  mockGrant.mockResolvedValue({ kind: 'ok', status: { granted: true } });
  net.__setState({ isConnected: true, isInternetReachable: true });
});

describe('asking Roman: the true reason', () => {
  it("the client's switch: says so and where the client turns it on; only Not now, never Try again", async () => {
    const v = await asked(server.clientSwitchOff());
    expect(v.getByText('AI help is off for this client')).toBeTruthy();
    expect(v.getByText(/turn AI help on in their app under Settings > Privacy/)).toBeTruthy();
    expect([standing(v), !!v.queryByText('Try again')]).toEqual([['home-draft-close'], false]);
    await press(v, 'home-draft-close');
    expect([!!v.queryByTestId('home-draft-sheet'), mockPatch.mock.calls]).toEqual([false, []]);
  });

  it("the coach's own Roman is off: Turn on Roman stands in the sheet, and after Allow the draft is written", async () => {
    const v = await asked(server.coachRomanOff());
    expect(standing(v)).toEqual(['home-draft-close']);
    await press(v, 'draft-refusal-turn-on');
    await press(v, 'draft-refusal-coach-sheet-allow');
    await waitFor(() => expect(v.getByTestId('home-draft-text').props.children).toBe(REPLY));
    expect([mockGrant.mock.calls.length, mockPost.mock.calls.length]).toEqual([1, 2]);
  });

  it.each([
    ['no day on the wire', server.creditsUsedUp(), 'AI credits for this month are used up. They reset at the start of the next billing period.'],
    ['with the day', server.creditsUsedUp('2027-01-15T12:00:00.000Z'), 'AI credits for this month are used up. They reset on January 15.'],
  ])('the credits are used up, %s: no Try again', async (_n, err, words) => {
    const v = await asked(err);
    expect(v.getByText(words)).toBeTruthy();
    expect(standing(v)).toEqual(['home-draft-close']);
  });

  it('a service problem: the reference for support, no Try again', async () => {
    const v = await asked(server.egressBlocked());
    expect(v.getByText('AI help is paused by a service problem')).toBeTruthy();
    expect(v.getByText('Reference: c0ffee00')).toBeTruthy();
    expect(standing(v)).toEqual(['home-draft-close']);
  });

  it.each([['a refused field', server.refusedField()], ['a block', server.blockedPair()], ['no such client', server.notFound()]])('%s: cannot, and only Not now', async (_n, err) => {
    const v = await asked(err);
    expect(v.getByText(CANNOT)).toBeTruthy();
    expect(standing(v)).toEqual(['home-draft-close']);
  });

  it('too many asks: says to wait, with Try again; a passing fault as before', async () => {
    const v = await asked(server.tooMany());
    expect(v.getByText('That is a lot of requests in an hour. Try again in a few minutes.')).toBeTruthy();
    expect(v.getByLabelText('Try again')).toBeTruthy();
    mockPost.mockRejectedValueOnce(server.brokeDown());
    await press(v, 'home-draft-ask');
    expect(v.getByText("Roman couldn't write this. Nothing was sent. Try again in a moment.")).toBeTruthy();
    await press(v, 'home-draft-ask');
    expect(v.getByTestId('home-draft-text')).toBeTruthy();
  });

  it('a plan that is no longer ended (404) tells the list, as before', async () => {
    const onGone = jest.fn();
    const v = await asked(server.notFound(), { ask: { ...ASK, churnedClientId: 'c1', onGone } });
    expect([!!v.getByText(CANNOT), standing(v), onGone.mock.calls.length]).toEqual([true, ['home-draft-close'], 1]);
  });

  it('two quick taps on Ask Roman ask once', async () => {
    mockPost.mockReturnValue(new Promise(() => undefined));
    const v = await open();
    const button = v.getByTestId('home-draft-ask');
    await act(async () => { fireEvent.press(button); fireEvent.press(button); });
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});

describe('sending: never "Not sent" about a message that may have gone', () => {
  it.each([['no answer', server.noAnswer()], ['a breakdown', server.materialiseFailed()], ['an earlier Send at work', server.raceInFlight()]])(
    '%s: it may be with the client; the next tap gets "Draft already approved" and is Sent, one call each', async (_n, err) => {
      const v = await ready();
      mockPatch.mockRejectedValueOnce(err);
      await press(v, 'home-draft-send');
      expect([!!v.getByText(MAYBE), !!v.queryByText(NOT_SENT), sends(), onSent.mock.calls.length]).toEqual([true, false, 1, 0]);
      expect(v.getByTestId('home-draft-text').props.children).toBe(REPLY);
      mockPatch.mockRejectedValueOnce(server.alreadyApproved());
      await press(v, 'home-draft-send');
      expect(v.getByText('Sent to Jordan')).toBeTruthy();
      expect([sends(), turnedDown(), onSent.mock.calls.length]).toEqual([2, 0, 1]);
      await press(v, 'home-draft-close');
      expect([turnedDown(), onSent.mock.calls.length]).toEqual([0, 1]);
    });

  it('after a lost answer, "too many" does not take back that it may have gone', async () => {
    const v = await ready();
    mockPatch.mockRejectedValueOnce(server.noAnswer()).mockRejectedValueOnce(server.tooMany());
    await press(v, 'home-draft-send');
    await press(v, 'home-draft-send');
    expect([!!v.getByText(MAYBE), !!v.queryByText(NOT_SENT)]).toEqual([true, false]);
  });

  it('a refusal: nothing was sent, no Send; Not now turns the draft down', async () => {
    const v = await ready();
    mockPatch.mockRejectedValueOnce(server.clientSwitchOff());
    await press(v, 'home-draft-send');
    expect([!!v.getByText(CANNOT), standing(v)]).toEqual([true, ['home-draft-close']]);
    await press(v, 'home-draft-close');
    expect([turnedDown(), onSent.mock.calls.length]).toEqual([1, 0]);
  });

  it('a Send the server did not take keeps today\'s sentence and Send', async () => {
    const v = await ready();
    mockPatch.mockRejectedValueOnce(server.tooMany());
    await press(v, 'home-draft-send');
    expect([!!v.getByText(NOT_SENT), standing(v)]).toEqual([true, ['home-draft-send', 'home-draft-close']]);
    await press(v, 'home-draft-send');
    expect([!!v.getByText('Sent to Jordan'), onSent.mock.calls.length]).toEqual([true, 1]);
  });

  it('no signal before Send: Send is off with one line and sends nothing; it is on again with the signal', async () => {
    const v = await ready();
    await signal(false);
    expect([!!v.getByText(OFFLINE), v.getByTestId('home-draft-send').props.accessibilityState]).toEqual([true, expect.objectContaining({ disabled: true })]);
    await press(v, 'home-draft-send');
    expect(sends()).toBe(0);
    await signal(true);
    expect([!!v.queryByText(OFFLINE), sends()]).toEqual([false, 0]);
    await press(v, 'home-draft-send');
    expect(v.getByText('Sent to Jordan')).toBeTruthy();
  });

  it('the signal goes right after Send: the sheet does not say Not sent, and one tap with the signal back is Sent', async () => {
    const v = await ready();
    let lose!: (err: unknown) => void;
    mockPatch.mockReturnValueOnce(new Promise((_r, reject) => { lose = reject; }));
    await press(v, 'home-draft-send');
    await signal(false);
    await act(async () => lose(server.noAnswer()));
    expect(v.queryByText(NOT_SENT)).toBeNull();
    expect(v.getByText(`You’re offline. ${MAYBE}`)).toBeTruthy();
    await signal(true);
    expect(v.getByText(MAYBE)).toBeTruthy();
    mockPatch.mockRejectedValueOnce(server.alreadyApproved());
    await press(v, 'home-draft-send');
    expect([!!v.getByText('Sent to Jordan'), sends()]).toEqual([true, 2]);
  });

  it('Not now after a lost answer turns the draft down, and then Home reads its lists again', async () => {
    const v = await ready();
    mockPatch.mockRejectedValueOnce(server.noAnswer());
    await press(v, 'home-draft-send');
    let answer!: (err: unknown) => void;
    mockPatch.mockReturnValueOnce(new Promise((_r, reject) => { answer = reject; }));
    await press(v, 'home-draft-close');
    expect([!!v.queryByTestId('home-draft-sheet'), turnedDown(), onSent.mock.calls.length]).toEqual([false, 1, 0]);
    await act(async () => answer(server.alreadyApproved()));
    expect(onSent).toHaveBeenCalledTimes(1);
  });

  it('Not now on a draft that was never sent reads nothing again', async () => {
    const v = await ready();
    await press(v, 'home-draft-close');
    expect([turnedDown(), onSent.mock.calls.length]).toEqual([1, 0]);
  });

  it('two quick taps on Send send once; the list behind may read again meanwhile', async () => {
    const v = await ready();
    let done!: (r: unknown) => void;
    mockPatch.mockReturnValueOnce(new Promise((r) => { done = r; }));
    const button = v.getByTestId('home-draft-send');
    await act(async () => { fireEvent.press(button); fireEvent.press(button); });
    expect(sends()).toBe(1);
    await v.rerender(<Home list={{ ...LIST, rows: [] }} ask={{ ...ASK }} />);
    expect(v.getByTestId('home-draft-text')).toBeTruthy();
    await act(async () => done({ data: { status: 'approved' } }));
    expect([!!v.getByText('Sent to Jordan'), onSent.mock.calls.length]).toEqual([true, 1]);
  });
});
