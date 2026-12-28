/** AIB-5 Ask AI: API client, copy, sheet + hook (plan section 6). Screen entry + undo: coachWorkoutBuilderUndo.test.tsx. */
import React from 'react';
import { Animated, StyleSheet } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import { aiBuilderApi, toAiBuilderError } from '../../../../api/aiBuilderApi';
import { lightTokens } from '../../../../theme/tokens';
import AiBuilderSheet from '../AiBuilderSheet';
import { useAiBuilder } from '../useAiBuilder';
import { describeAiBuilderError } from '../aiBuilderCopy';
import { COACH_AI_CONSENT_COPY } from '../../../../lib/ai/coachAiConsentCopy';

const mockApi = { get: jest.fn(), post: jest.fn(), patch: jest.fn() };
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockApi.get(...a), post: (...a: unknown[]) => mockApi.post(...a), patch: (...a: unknown[]) => mockApi.patch(...a) },
}));
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(async () => undefined), selectionAsync: jest.fn(async () => undefined), notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
let mockReduceMotion = false;
jest.mock('../../../../screens/client/wearables/components/useReduceMotion', () => ({ useReduceMotion: () => mockReduceMotion }));

const httpError = (status: number, data: unknown = {}) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const STATUS_ON = { state: 'on', create: true, edit: true, credits: { remaining_pct: 80, resets_at: null }, label: 'AI-suggested, coach-approved' };
const change = (id: string, kind: string, name: string, extra: object) => ({
  change_id: id, kind, op: {}, exercise: { id: name, name, thumbnail_url: null }, reason: `Reason ${id}.`, warnings: [], ...extra,
});
const PROPOSAL = {
  draft_id: 'draft-1', summary: '2 changes. Knee-friendly swaps.', dropped: [{ reason: 'not in your exercise library.' }], context_used: ['goal'], screening_flag: false,
  changes: [
    change('c1', 'changed', 'Goblet squat', { before: { sets: 3, reps_or_duration_seconds: 8, weight_lbs: 135 }, after: { sets: 3, reps_or_duration_seconds: 10, weight_lbs: 115 } }),
    change('c2', 'added', 'Glute bridge', { after: { sets: 2, reps_or_duration_seconds: 12 }, warnings: ['Loads the hip.'] }),
  ],
};

const mockPrepare = jest.fn();
const mockOnApplied = jest.fn();
function Harness() {
  const ai = useAiBuilder({ planId: 'plan-1', isBlank: false, prepare: mockPrepare, onApplied: mockOnApplied });
  return <AiBuilderSheet open onClose={jest.fn()} ai={ai} isBlank={false} sc={lightTokens} />;
}
type Screen = Awaited<ReturnType<typeof render>>;
const press = (s: Screen, id: string) => act(async () => { fireEvent.press(s.getByTestId(id)); });
async function proposeFromInput(s: Screen) {
  await act(async () => { fireEvent.changeText(s.getByTestId('ai-builder-input'), 'swap squats for something knee-friendly'); });
  await press(s, 'ai-builder-send');
}
const proposeCall = (fields: object) => expect(mockApi.post).toHaveBeenCalledWith('/ai/gateway/workout-builder/propose', expect.objectContaining(fields), expect.anything());

beforeEach(() => {
  [jest.clearAllMocks(), (mockReduceMotion = false), mockOnApplied.mockResolvedValue(undefined), mockApi.get.mockResolvedValue({ data: STATUS_ON }), mockPrepare.mockResolvedValue({ ok: true, lockToken: 'abcdefabcdefabcd' })];
});

import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
it('attack: the head of the sheet at odd sizes', async () => {
  const s = await render(<Harness />);
  await waitFor(() => expect(s.getByTestId('ai-builder-input')).toBeTruthy());
  const head = (s.getByTestId('ai-builder-head') as unknown as { toJSON: () => Part }).toJSON();
  const out: string[] = [];
  const text = (p: Part) => (p.children ?? []).filter((c) => typeof c === 'string').join('');
  const alone = (p: Part, word: string, fontScale: number) => onPhone([{ type: 'View', props: { style: { alignItems: 'flex-start' } }, children: [{ ...p, children: [word] }] }], { width: 2000, height: 400, fontScale }).find((x) => x.part.type === 'Text')?.width ?? 0;
  for (const width of [320, 360, 412]) for (const fontScale of [1, 1.3, 1.5, 2]) {
    const all = onPhone([head], { width: width - 48, height: 500, fontScale });
    for (const one of all.filter((x) => x.part.type === 'Text')) {
      const longest = Math.max(...text(one.part).split(' ').map((w) => alone(one.part, w, fontScale)));
      out.push(['HEADROW', width, fontScale, text(one.part), 'x' + Math.round(one.x), 'w' + Math.round(one.width), 'h' + Math.round(one.height), 'longest word ' + Math.round(longest), longest > one.width + 0.5 ? 'BREAKS' : 'whole', one.x + one.width > width - 48 + 0.5 ? 'OUT' : 'in'].join(' '));
    }
  }
  console.log(out.join('\n'));
}, 300000);
