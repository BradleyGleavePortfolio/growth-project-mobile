/**
 * The coach's file of a client, Summary, "Profile": every row was a dash for every client, because the page read names the
 * server does not send. The row here is as the server stores it (prisma/schema.prisma UserProfile, sent whole by
 * CoachService.getClientSummary); the words are those the client reads on Profile and at sign-up.
 */
import React from 'react';
import { render } from '@testing-library/react-native';
import { EATS_EVERYTHING, SIGNED_UP, SPORT_GOAL } from '../../../../lib/__fixtures__/savedProfileRows';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import type { ClientProfile, WeightLog } from '../../../../types';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import { ProgressTab } from '../ProgressTab';
import { SummaryTab } from '../SummaryTab';
import { makeStyles } from '../styles';

const mockWindow = { width: 390, height: 844, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockWindow }) }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: null, isLoading: false, isError: false }) }));
jest.mock('../../../../components/coach/CoachAiSection', () => () => null);
jest.mock('../ConsultationSummaryCard', () => ({ ConsultationSummaryCard: () => null }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: {} }) }));

const colors = {} as ThemeColors;
const noop = () => undefined;
const weighIn = (weight: number, date: string) => ({ id: `${date} ${weight}`, weight, unit: 'lbs', date, notes: '' }) as unknown as WeightLog;
const draw = (profile: object | null, weightLogs: WeightLog[] = []) => render(<SummaryTab profile={profile as ClientProfile | null} answer="read" weightLogs={weightLogs} totals={{ calories: 0, protein: 0, carbs: 0, fat: 0 }}
  clientId="c1" clientName="Maya Chen" nudgeSuccess={false} onOpenMessages={noop} onOpenMacrosReview={noop} onOpenWorkoutBuilder={noop} colors={colors} styles={makeStyles(colors)} />);
type Node = { type: string; props: Record<string, any>; children: Array<Node | string> | null };
const texts = (node: Node | string): Node[] => (typeof node === 'string' ? [] : node.type === 'Text' ? [node] : (node.children ?? []).flatMap(texts));
/** The rows as they are drawn: a label, its value, and whether the page puts capitals into it. */
async function rows(profile: object | null, weightLogs?: WeightLog[]) {
  const all = texts({ type: 'View', props: {}, children: [(await draw(profile, weightLogs)).toJSON() as unknown as Node].flat() });
  const said = all.map((t) => String(t.children?.join('')));
  const from = said.indexOf('Profile') + 1;
  const until = said.indexOf('Actions');
  const style = JSON.stringify(all.slice(from, until).map((t) => t.props.style));
  expect(style).not.toContain('capitalize'); // "172 lbs" is not "172 Lbs"
  return Object.fromEntries(said.slice(from, until).flatMap((t, i, list) => (i % 2 ? [] : [[t, list[i + 1]]])));
}

it.each<[string, object | null, Record<string, string>]>([
  ['sign-up finished', SIGNED_UP, { Goal: 'Lose weight', Activity: 'Moderately active', 'Profile weight': '172 lbs', Target: '165 lbs', Fitness: 'New to it', 'Food limits': 'Dairy allergy' }],
  ['other answers, a weight with a half and no target', { ...SIGNED_UP, ...EATS_EVERYTHING, ...SPORT_GOAL, activity_level: 'very_active', workout_experience: 'advanced', current_weight_lbs: 172.5, target_weight_lbs: null },
    { Goal: 'Performance', Activity: 'Very active', 'Profile weight': '172.5 lbs', Target: '—', Fitness: 'Experienced', 'Food limits': 'None named' }],
  ['in the middle of sign-up: what the server filled in by itself is no answer', { ...SIGNED_UP, ...EATS_EVERYTHING, onboardingCompleted: false, dietary_pattern: null, target_weight_lbs: null },
    { Goal: '—', Activity: '—', 'Profile weight': '172 lbs', Target: '—', Fitness: '—', 'Food limits': 'Has not said yet' }],
  ['nothing on file', null, { Goal: '—', Activity: '—', Weight: '—', Target: '—', Fitness: '—', 'Food limits': 'Has not said yet' }],
])('%s', async (_, profile, expected) => expect(await rows(profile)).toEqual(expected));

describe('the weight is the one of the newest day the client weighed in on; the profile keeps the one of sign-up or Edit profile', () => {
  const at190 = { ...SIGNED_UP, current_weight_lbs: 190 };
  it.each<[string, object | null, WeightLog[], string, string]>([
    ['a weigh-in since sign-up', at190, [weighIn(170.25, '2026-12-23'), weighIn(188, '2026-12-01')], 'Weight', '170.3 lbs'],
    ['an older day that was entered late stands first in the list', at190, [weighIn(188, '2026-12-01'), weighIn(170, '2026-12-23')], 'Weight', '170 lbs'],
    ['the last one of the year before', at190, [weighIn(171, '2025-12-31'), weighIn(170, '2026-01-01')], 'Weight', '170 lbs'],
    ['none in the answer, or taken away again', at190, [], 'Profile weight', '190 lbs'],
    ['a weigh-in and no weight in the profile', { ...at190, current_weight_lbs: null }, [weighIn(170, '2026-12-23')], 'Weight', '170 lbs'],
    ['a weigh-in and no profile', null, [weighIn(170, '2026-12-23')], 'Weight', '170 lbs'],
    ['no number at all', { ...at190, current_weight_lbs: null }, [], 'Weight', '—'],
  ])('%s', async (_, profile, logs, label, value) => {
    const said = await rows(profile, logs);
    expect([Object.keys(said)[2], said[label]]).toEqual([label, value]);
    expect(Object.keys(said).filter((name) => /weight/i.test(name))).toEqual([label]);
  });

  it('two on one day: the one the tab Progress calls Latest', async () => {
    const logs = [weighIn(171, '2026-12-23'), weighIn(169, '2026-12-23'), weighIn(188, '2026-12-01')];
    const progress = texts({ type: 'View', props: {}, children: [(await render(<ProgressTab weightLogs={logs} colors={colors} styles={makeStyles(colors)} />)).toJSON() as unknown as Node].flat() })
      .map((t) => String(t.children?.join('')));
    expect((await rows(at190, logs)).Weight).toBe(`${progress[progress.indexOf('Latest') - 1]} lbs`);
  });
});

it('twelve limits and a word of 140 letters stay on the page at 320 wide, with text at 200 percent', async () => {
  for (const fontScale of [1, 1.3, 2]) {
    Object.assign(mockWindow, { width: 320, height: 568, fontScale });
    const view = await draw({ ...SIGNED_UP, dietary_restrictions: ['nuts', 'peanuts', 'shellfish', 'eggs', 'dairy', 'soy', 'sesame', 'fish', 'gluten', 'pork', 'halal', 'k'.repeat(140)] });
    const all = onPhone([view.toJSON() as unknown as Part].flat(), { width: 320, height: 568, fontScale });
    const limits = all.filter((a) => a.part.type === 'Text' && /^(Food limits|Nut allergy, )/.test(String(a.part.children?.join(''))));
    expect(limits.map((a) => a.x + a.width <= 304.5 && a.x >= 15.5)).toEqual([true, true]);
    // Beside its label; at 200 percent, where there is no room beside, under it (#CABO-E10), to the pixel.
    if (fontScale < 2) expect(limits[0].x + limits[0].width).toBeLessThanOrEqual(limits[1].x);
    else expect(limits[0].y + limits[0].height).toBeLessThan(limits[1].y + 1);
    await view.unmount();
  }
});
