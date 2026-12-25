/**
 * LS lens, growth-project-mobile#1231. The phone's own sheets against a small copy of the server's decide()
 * (ai-approval.service.ts, coach-message.materialiser.ts): a draft, a claim, a ledger of messages. Every answer can be lost
 * before the server, after it, or while it works. What the sheet says is held against the ledger.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AccessibilityInfo } from 'react-native';

const mockPost = jest.fn();
const mockPatch = jest.fn();
const mockGet = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: (...a: unknown[]) => mockPatch(...a) },
  coachApi: { getClientCheckIns: jest.fn(async () => ({ data: [] })) },
}));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: new Proxy({}, { get: () => jest.fn() }) }));
jest.mock('react-native-safe-area-context', () => {
  const insets = { top: 47, bottom: 34, left: 0, right: 0 };
  return { useSafeAreaInsets: () => insets, SafeAreaInsetsContext: jest.requireActual('react').createContext(insets) };
});
jest.mock('../hooks/useNetworkStatus', () => ({ useNetworkStatus: () => ({}), isEffectivelyOnline: () => true }));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
const mockGrant = jest.fn();
jest.mock('../api/coachAiConsentApi', () => ({ coachAiConsentApi: { grant: () => mockGrant(), decline: jest.fn(async () => ({ kind: 'ok' })) } }));

import { HomeSheet, type DraftAsk } from '../screens/coach/home-v11/DraftSheets';
import { CheckInDraftSheet } from '../screens/coach/client-detail/CheckInDraftSheet';
import { WearableInsightPanel } from '../screens/coach/client-detail/WearableInsightPanel';
import WeekAiSheet from '../components/coach/ai-entry/WeekAiSheet';
import AiBuilderSheet from '../components/coach/ai-builder/AiBuilderSheet';
import { useAiBuilder } from '../components/coach/ai-builder/useAiBuilder';
import { lightTokens } from '../theme/tokens';
import * as server from '../testSupport/romanAnswers';

jest.setTimeout(280_000);

/** decide() for one draft.coach_message, in the server's order. */
class Server {
  status: 'pending' | 'approved' | 'rejected' = 'pending';
  sent: string[] = [];
  claimed = false;
  ref = false;
  blocked = false;
  constructor(readonly words: string) {}
  decide(body: { decision: string; payload?: { body: string } }, flipFails = false) {
    if (this.status !== 'pending') throw server.serverError(403, { message: `Draft already ${this.status}`, error: 'Forbidden' });
    if (body.decision === 'rejected') {
      if (this.claimed) throw server.serverError(409, { message: 'Conflict Exception', error: 'AI_DRAFT_ALREADY_DECIDED' });
      this.status = 'rejected';
      return { data: { status: 'rejected' } };
    }
    if (!this.ref) {
      if (this.claimed) throw server.raceInFlight();
      if (this.blocked) throw server.blockedPair();
      this.sent.push(body.payload?.body ?? this.words);
      this.claimed = true;
      this.ref = true;
    }
    if (flipFails) throw server.brokeDown();
    this.status = 'approved';
    return { data: { status: 'approved' } };
  }
}
type Net = 'ok' | 'lostBefore' | 'lostAfter' | 'broke' | 'brokeAfterSend' | 'tooMany' | 'signedOut';
const NETS: Net[] = ['ok', 'lostBefore', 'lostAfter', 'broke', 'brokeAfterSend', 'tooMany', 'signedOut'];
const through = (srv: Server, net: Net, body: never) => {
  if (net === 'lostBefore') throw server.noAnswer();
  if (net === 'tooMany') throw server.tooMany();
  if (net === 'signedOut') throw server.serverError(401, { message: 'Unauthorized', error: 'Unauthorized' });
  if (net === 'broke') throw server.materialiseFailed();
  if (net === 'brokeAfterSend') return srv.decide(body, true);
  const out = srv.decide(body);
  if (net === 'lostAfter') throw server.noAnswer('ECONNABORTED');
  return out;
};
const REPLY = 'Proud of you, Jordan.';
const ASK: DraftAsk = { clientName: 'Jordan Ellis', about: 'A streak.', request: { capability: 'draft.coach_message', subject_user_id: 'c1', message: 'x' } as DraftAsk['request'] };
type View = Awaited<ReturnType<typeof render>>;
const press = (v: View, id: string) => act(async () => { fireEvent.press(v.getByTestId(id)); });
const says = (v: View, words: RegExp | string) => v.queryAllByText(words).length > 0;

beforeEach(() => {
  jest.clearAllMocks();
  mockPost.mockReset().mockResolvedValue({ data: { enabled: true, provider: 'anthropic', reply: REPLY, approval: { required: true, draft_id: 'dr-1' } } });
  mockPatch.mockReset();
  mockGet.mockReset();
  mockGrant.mockReset().mockResolvedValue({ kind: 'ok', status: { granted: true } });
});

/** Every row of three answers, with another device deciding, or the client blocking, before one of the taps. */
const OTHER = ['nobody', 'rejects', 'approves', 'blocks'] as const;
const wrongs = async (kind: 'home' | 'checkin') => {
  const wrong: string[] = [];
  const seen: Record<string, number> = {};
  for (const other of OTHER) for (const at of other === 'nobody' ? [0] : [1, 2]) for (const a of NETS) for (const b of NETS) for (const c of NETS) {
    if ((a === 'ok' && (b !== 'ok' || c !== 'ok')) || (b === 'ok' && c !== 'ok')) continue; // sent already: the rest is never tapped
    const srv = new Server(REPLY);
    const plan = [a, b, c];
    const onSent = jest.fn();
    let taps = 0;
    mockPatch.mockReset().mockImplementation(async (_url: string, body: never) => {
      if ((body as { decision: string }).decision === 'rejected') return srv.decide(body);
      const net = plan[taps - 1];
      return through(srv, net, body);
    });
    const v = await render(kind === 'home'
      ? <HomeSheet list={null} ask={ASK} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={onSent} />
      : (
        <QueryClientProvider client={new QueryClient()}>
          <CheckInDraftSheet clientId="c1" clientName="Jordan Ellis" first="Jordan" checkInId="ci" day="2026-12-24" source={{ note: 'n', mood: 4, energy: null, sleep: null } as never} draft={{ draftId: 'dr-1', body: REPLY }} onClose={() => undefined} />
        </QueryClientProvider>
      ));
    if (kind === 'home') await press(v, 'home-draft-ask');
    const name = `${kind} ${other}@${at}: ${plan.join(', ')}`;
    for (let i = 0; i < 3; i++) {
      if (at === i && other !== 'nobody' && i > 0) {
        try {
          if (other === 'rejects') srv.decide({ decision: 'rejected' });
          else if (other === 'approves') srv.decide({ decision: 'approved' });
          else srv.blocked = true;
        } catch { /* decided already */ }
      }
      const send = v.queryByLabelText('Send to Jordan');
      if (!send) break;
      taps += 1;
      await act(async () => { fireEvent.press(send); fireEvent.press(send); });
      const gone = srv.sent.length > 0;
      if (srv.sent.length > 1) wrong.push(`${name}: ${srv.sent.length} messages`);
      const sentSaid = says(v, 'Sent to Jordan');
      const never = says(v, 'Not sent to Jordan. Try again.') || says(v, "Roman can't write this right now. Nothing was sent.") || says(v, 'Not sent');
      const maybe = says(v, /may have sent this already/);
      if (sentSaid && !gone) wrong.push(`${name}: says Sent after tap ${i + 1}, nothing went`);
      if (never && gone && other !== 'approves') wrong.push(`${name}: says not sent after tap ${i + 1}, it went`);
      if (!sentSaid && !never && !maybe) wrong.push(`${name}: says nothing after tap ${i + 1}`);
      if (kind === 'home' && onSent.mock.calls.length !== (sentSaid ? 1 : 0)) wrong.push(`${name}: onSent ${onSent.mock.calls.length}`);
      const key = sentSaid ? 'sent' : maybe ? 'maybe' : 'never';
      seen[key] = (seen[key] ?? 0) + 1;
      if (sentSaid) break;
    }
    const approvals = mockPatch.mock.calls.filter(([, body]) => body.decision === 'approved').length;
    if (approvals !== taps) wrong.push(`${name}: ${taps} taps, ${approvals} calls`);
    await v.unmount();
  }
  return { wrong, seen };
};

it.each(['home', 'checkin'] as const)('LS1 %s: whatever is lost and whoever decides, one message at most, and the sheet never says the untruth', async (kind) => {
  const { wrong, seen } = await wrongs(kind);
  process.stdout.write(`LS1 ${kind} ${JSON.stringify(seen)}\n`);
  expect(wrong).toEqual([]);
});

it('LS2 the check-in: an edited reply that may have gone is sent again with the same words, and the sheet shows what the client has', async () => {
  const srv = new Server(REPLY);
  const nets: Net[] = ['lostAfter', 'tooMany', 'ok'];
  mockPatch.mockImplementation(async (_u: string, body: never) => through(srv, nets.shift() as Net, body));
  const v = await render(
    <QueryClientProvider client={new QueryClient()}>
      <CheckInDraftSheet clientId="c1" clientName="Jordan Ellis" first="Jordan" checkInId="ci" day="2026-12-24" source={{ note: 'n', mood: 4, energy: null, sleep: null } as never} draft={{ draftId: 'dr-1', body: REPLY }} onClose={() => undefined} />
    </QueryClientProvider>,
  );
  await act(async () => { fireEvent.press(v.getByText('Edit')); });
  await act(async () => { fireEvent.changeText(v.getByLabelText('Your reply to Jordan'), '  My own words. '); });
  await act(async () => { fireEvent.press(v.getByText('Save edits')); });
  for (const words of [/may have sent/, /may have sent/, 'Sent to Jordan']) {
    await act(async () => { fireEvent.press(v.getByLabelText('Send to Jordan')); });
    expect(v.getAllByText(words).length).toBeGreaterThan(0);
    if (words !== 'Sent to Jordan') expect(v.queryByText('Edit')).toBeNull();
  }
  expect([srv.sent, says(v, 'My own words.')]).toEqual([['My own words.'], true]);
  expect(mockPatch.mock.calls.map(([, b]) => b.payload)).toEqual([{ body: 'My own words.' }, { body: 'My own words.' }, { body: 'My own words.' }]);
});

it('LS3 Turn on Roman from inside the sheet, refused again by the next reason, and a grant that is not saved', async () => {
  mockPost.mockReset().mockRejectedValueOnce(server.coachRomanOff()).mockRejectedValueOnce(server.clientSwitchOff());
  mockGrant.mockResolvedValueOnce({ kind: 'error' });
  const v = await render(<HomeSheet list={null} ask={ASK} onCloseList={() => undefined} onCloseAsk={() => undefined} onSent={() => undefined} />);
  await press(v, 'home-draft-ask');
  await press(v, 'draft-refusal-turn-on');
  await press(v, 'draft-refusal-coach-sheet-allow');
  expect(mockPost).toHaveBeenCalledTimes(1);
  await press(v, 'draft-refusal-coach-sheet-allow');
  await waitFor(() => expect(v.getByText('AI help is off for this client')).toBeTruthy());
  expect([mockPost.mock.calls.length, says(v, 'Try again'), !!v.queryByTestId('draft-refusal-coach-sheet')]).toEqual([2, false, false]);
});

// ---- the week: the second Apply meets the first one, still at work on the server ----
const day = (d: number) => ({ week_index: 0, day_index: d, plan_id: `plan-${d}`, name: `Day ${d}`, type: 'strength', duration_estimate_minutes: null, exercise_count: 4, updated_at: '2026-10-06T00:00:00Z' });
const change = (id: string) => ({ change_id: id, kind: 'changed', op: {}, exercise: { id, name: `Lift ${id}`, thumbnail_url: null }, reason: 'One step up.', warnings: [], before: null, after: null });
const proposal = (id: string) => ({ data: { draft_id: id, summary: `Summary ${id}.`, dropped: [], context_used: [], screening_flag: false, changes: [change('c0'), change('c1')] } });
const STATUS = { state: 'on', create: true, edit: true, credits: { remaining_pct: 50, resets_at: null }, label: 'x' } as const;

it('LS4 the week: after a lost Apply the server answers 409 gateway_concurrent_edit_retry because the first one has just been applied', async () => {
  // Two Serializable transactions on one draft row: the second UPDATE of the claim waits, then fails with 40001 (P2034), and
  // live-create.shared.ts coercePrismaWriteConflict makes it this 409. The workout was changed by the first.
  mockPost.mockReset().mockResolvedValue(proposal('draft-0'));
  const onApplied = jest.fn();
  const onClose = jest.fn();
  const v = await render(<WeekAiSheet action="progress" week={0} days={[day(0)] as never} status={STATUS as never} onClose={onClose} onApplied={onApplied} />);
  await waitFor(() => expect(v.getByTestId('week-ai-apply')).toBeTruthy());
  mockPatch.mockRejectedValueOnce(server.noAnswer('ECONNABORTED')).mockRejectedValueOnce(server.workoutMovedOn()).mockRejectedValue(server.alreadyApproved());
  await press(v, 'week-ai-apply');
  await press(v, 'week-ai-apply');
  const untrue = says(v, /Not changed\./);
  await act(async () => { fireEvent.press(v.getByLabelText('Close')); });
  expect([untrue, onApplied.mock.calls.length]).toEqual([false, 1]);
});

function Builder({ onApplied }: { onApplied: jest.Mock }) {
  const ai = useAiBuilder({ planId: 'plan-1', isBlank: false, prepare: async () => ({ ok: true }), onApplied });
  return <AiBuilderSheet open onClose={() => undefined} ai={ai} isBlank={false} sc={lightTokens} />;
}
it('LS5 one workout, the same 409: closing tells the page', async () => {
  mockGet.mockResolvedValue({ data: STATUS });
  mockPost.mockReset().mockResolvedValue(proposal('draft-0'));
  const onApplied = jest.fn();
  const v = await render(<Builder onApplied={onApplied} />);
  await waitFor(() => expect(v.getByTestId('ai-chip-deload')).toBeTruthy());
  await press(v, 'ai-chip-deload');
  await waitFor(() => expect(v.getByTestId('ai-builder-apply')).toBeTruthy());
  mockPatch.mockRejectedValueOnce(server.noAnswer()).mockRejectedValueOnce(server.workoutMovedOn()).mockRejectedValue(server.alreadyApproved());
  await press(v, 'ai-builder-apply');
  await press(v, 'ai-builder-apply');
  await act(async () => { fireEvent.press(v.getByLabelText('Close Ask AI')); });
  expect(onApplied).toHaveBeenCalledTimes(1);
});

it('LS6 one workout: Close after a lost Apply while the server still works on it (409 on the discard): is the page told?', async () => {
  mockGet.mockResolvedValue({ data: STATUS });
  mockPost.mockReset().mockResolvedValue(proposal('draft-0'));
  const onApplied = jest.fn();
  const v = await render(<Builder onApplied={onApplied} />);
  await waitFor(() => expect(v.getByTestId('ai-chip-deload')).toBeTruthy());
  await press(v, 'ai-chip-deload');
  await waitFor(() => expect(v.getByTestId('ai-builder-apply')).toBeTruthy());
  mockPatch.mockRejectedValueOnce(server.noAnswer()).mockRejectedValue(server.serverError(409, { message: 'Conflict Exception', error: 'AI_DRAFT_ALREADY_DECIDED' }));
  await press(v, 'ai-builder-apply');
  await act(async () => { fireEvent.press(v.getByLabelText('Close Ask AI')); });
  expect(onApplied).toHaveBeenCalledTimes(1);
});

// ---- the health suggestion ----
const insight = (draft: string) => ({ data: { observation: 'Deep sleep down', hypothesis: 'Late caffeine', suggested_action: 'Ask', suggested_message_draft: draft, confidence_level: 'fairly_sure', source_metrics: ['SLEEP_DEEP_MIN'] } });
const health = async () => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 1, gcTime: Infinity }, mutations: { retry: false } } });
  const v = await render(<QueryClientProvider client={qc}><WearableInsightPanel side="coach" bucket="SLEEP_RECOVERY" clientId="c1" clientFirstName="Jordan" /></QueryClientProvider>);
  await waitFor(() => expect(v.getByTestId('coach-insight-panel')).toBeTruthy());
  await press(v, 'coach-insight-panel');
  await press(v, 'coach-insight-review-cta');
  return { v, qc };
};
const OLD = 'Hey Jordan, your deep sleep dipped.';

it('LS7 health: a new version is read and the read hangs: nothing is being sent, so the sheet can be closed', async () => {
  mockGet.mockResolvedValue(insight(OLD));
  const { v } = await health();
  mockPost.mockReset().mockRejectedValueOnce(server.suggestionChanged());
  mockGet.mockReset().mockReturnValue(new Promise(() => undefined));
  await press(v, 'coach-insight-approve');
  await act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); });
  expect(v.queryByTestId('coach-insight-sheet')).toBeNull();
});

it('LS8 health: an edited text whose answer was lost is still there when the sheet is opened again', async () => {
  mockGet.mockResolvedValue(insight(OLD));
  const { v } = await health();
  mockPost.mockReset().mockRejectedValueOnce(server.noAnswer());
  await act(async () => { fireEvent.changeText(v.getByTestId('coach-insight-draft-input'), 'My own long words'); });
  await press(v, 'coach-insight-edit-send');
  await act(async () => { fireEvent.press(v.getByLabelText('Dismiss the review sheet')); });
  await press(v, 'coach-insight-review-cta');
  expect(v.getByTestId('coach-insight-draft-input').props.value).toBe('My own long words');
});

it('LS9 health: a changed suggestion and then a lost answer: two calls, two different texts, and no third from this sheet', async () => {
  mockGet.mockResolvedValue(insight(OLD));
  const { v } = await health();
  mockPost.mockReset().mockRejectedValueOnce(server.suggestionChanged()).mockRejectedValueOnce(server.noAnswer());
  mockGet.mockReset().mockResolvedValue(insight('A new text.'));
  await press(v, 'coach-insight-approve');
  await waitFor(() => expect(v.getByTestId('coach-insight-draft-input').props.value).toBe('A new text.'));
  await press(v, 'coach-insight-approve');
  await waitFor(() => expect(says(v, /may have been sent already/)).toBe(true));
  await press(v, 'coach-insight-approve');
  await press(v, 'coach-insight-edit-send');
  expect(mockPost.mock.calls.map(([, b]) => b.draft_body)).toEqual([OLD, 'A new text.']);
});
