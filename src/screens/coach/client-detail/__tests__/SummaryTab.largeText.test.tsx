/**
 * #CABO-E10: a client's Summary page at 200 percent text, laid out by the phone's own engine with the app's own letters
 * (testSupport/phoneScreen). Every word stays whole and inside its card or button. Up to 130 percent (135 on an iPhone)
 * the page is as it was, to the last style.
 */
import React from 'react';
import * as RN from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, waitFor } from '@testing-library/react-native';
import Colors from '../../../../constants/colors';
import { layout } from '../../../../theme/tokens';
import type { ThemeColors } from '../../../../theme/ThemeProvider';
import type { ClientProfile } from '../../../../types';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { SummaryTab } from '../SummaryTab';
import { makeStyles } from '../styles';

const mockWindow = { width: 360, height: 800, scale: 3, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ ...mockWindow }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ navigate: () => undefined }) }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: jest.requireActual('../../../../constants/colors').default }) }));
jest.mock('../../../../hooks/useMacros', () => ({ useCurrentMacrosForClient: () => ({ data: { calories_kcal: 1850, protein_g: 135, carbs_g: 185, fats_g: 60 }, isLoading: false, isError: false }) }));
jest.mock('../../../../hooks/useCoachRoleType', () => ({ useCoachTeamStatus: () => ({ role: 'head_coach' }) }));
jest.mock('../../../../lib/money/headCoachRole', () => ({ useHeadCoachHandlesMoney: () => false }));
jest.mock('../../../../api/coachAi', () => ({ __esModule: true, default: { status: async () => ({ data: { ready: true } }), listDrafts: async () => ({ data: [] }) }, isTimeoutError: () => false, isAiDisabledError: () => false }));
jest.mock('../../../../api/coachConsultationApi', () => ({ ...jest.requireActual('../../../../api/coachConsultationApi'), loadClientConsultation: async () => ({ kind: 'none' }) }));
// The engine is built once, by the first case.
jest.setTimeout(120_000);

const colors = { ...Colors, dark: Colors.textPrimary, gold: Colors.warning, orange: Colors.error } as ThemeColors;
const styles = makeStyles(colors);
const flat = (style: unknown) => (RN.StyleSheet.flatten(style as RN.TextStyle) ?? {}) as RN.TextStyle;
const profile = (limits: string[]) => ({ primary_goal: 'fat_loss', activity_level: 'moderately_active', current_weight_lbs: 152, target_weight_lbs: 140, workout_experience: 'intermediate', onboardingCompleted: true, dietary_restrictions: limits }) as unknown as ClientProfile;
const noop = () => undefined;
const BUTTONS = ['Open messages', 'Send nudge notification', 'Review client macros', 'Open client workouts', 'Open payments, refunds and billing', 'Ask Roman to draft a check-in nudge'];
let client: QueryClient;
beforeEach(() => { client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } }); });
afterEach(() => client.clear());

async function draw(width: number, fontScale: number, limits = ['vegetarian']) {
  Object.assign(mockWindow, { width, fontScale });
  const v = await render(
    <QueryClientProvider client={client}>
      <RN.View style={{ paddingHorizontal: layout.gutter }}>
        <SummaryTab profile={profile(limits)} answer="read" weightLogs={[]} totals={{ calories: 1450, protein: 112, carbs: 148, fat: 46 }} clientId="c1" clientName="Maya Chen" nudgeSuccess
          onOpenMessages={noop} onOpenNudge={noop} onOpenMacrosReview={noop} onOpenWorkoutBuilder={noop} onOpenPayments={noop} onOpenAskAi={noop} colors={colors} styles={styles} />
      </RN.View>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(client.isFetching()).toBe(0));
  await v.findByText('Generate workout program');
  return v;
}
type Drawn = Awaited<ReturnType<typeof draw>>;
const tree = (v: Drawn) => [v.toJSON() as unknown as Part].flat();
const said = (part: Part) => (part.children ?? []).join('');
/** Every text of the page that is no sign, with its place and the parts around it. */
function texts(v: Drawn, width: number, fontScale: number) {
  const page = tree(v);
  const laid = onPhone(page, { width, height: 20_000, fontScale });
  const at = new Map(laid.map((p) => [p.part, p]));
  const found: { p: Placed; around: Placed[] }[] = [];
  const walk = (part: Part, around: Placed[]) => {
    const p = at.get(part) as Placed;
    if (part.type === 'Text' && said(part).length > 1) found.push({ p, around });
    (part.children ?? []).forEach((c) => { if (typeof c !== 'string') walk(c, [...around, p]); });
  };
  page.forEach((part) => walk(part, []));
  return found;
}
/** The widest word of a text, as wide as it is with all the room it wants. */
const widest = (part: Part, fontScale: number) => Math.max(...onPhone([{ type: 'View', props: { style: { alignItems: 'flex-start' } },
  children: said(part).split(/\s+/).filter(Boolean).map((word): Part => ({ ...part, children: [word] })) }], { width: 5000, height: 5000, fontScale }).filter((p) => p.part.type === 'Text').map((p) => p.width));

describe.each([[360, ['vegetarian']], [390, ['vegetarian']], [412, ['vegetarian']], [360, ['vegetarian', 'gluten_free', 'dairy_free', 'nut_allergy']]])('200 percent text, %i wide, food limits %p', (width, limits) => {
  it('no word is broken, and none stands over the edge of its card or button', async () => {
    const all = texts(await draw(width, 2, limits), width, 2);
    expect(all.map(({ p }) => said(p.part))).toEqual(expect.arrayContaining(['1450', '/ 1850 kcal', 'Protein', 'Food limits', 'Consultation', 'Messages', 'Send Nudge', 'Macros', 'Workouts', 'Payments', 'Ask Roman', 'Nudge sent', 'Roman', 'Generate workout program']));
    expect(all.filter(({ p }) => widest(p.part, 2) > p.width + 0.5).map(({ p }) => said(p.part))).toEqual([]);
    expect(all.filter(({ p, around }) => around.some((a) => p.x < a.x - 0.5 || p.x + p.width > a.x + a.width + 0.5)).map(({ p }) => said(p.part))).toEqual([]);
  });

  it('the buttons stand one under another, all as wide as the page', async () => {
    const v = await draw(width, 2, limits);
    const laid = onPhone(tree(v), { width, height: 20_000, fontScale: 2 });
    const buttons = BUTTONS.map((label) => laid.find((p) => p.part.props.accessibilityLabel === label) as Placed);
    expect(buttons.map((b) => [b.x, b.width])).toEqual(BUTTONS.map(() => [layout.gutter, width - 2 * layout.gutter]));
    buttons.slice(1).forEach((b, i) => expect(Math.round(b.y - buttons[i].y - buttons[i].height)).toBe(10));
  });
});

it.each([1, 1.3, 1.353])('at a text size of %d nothing on the page moves', async (scale) => {
  const v = await draw(360, scale);
  const over = (text: string) => flat(v.getByText(text).parent?.props.style);
  for (const label of BUTTONS) expect(flat(v.getByLabelText(label).props.style)).toEqual(expect.objectContaining(flat(styles.actionPill)));
  expect([over('Protein'), over('1450'), over('Food limits'), flat(v.getByText('Vegetarian').props.style), flat(v.getByText('Protein').parent?.parent?.props.style)])
    .toEqual([styles.macroCard, styles.calorieMain, styles.profileRow, styles.profileValue, styles.macroGrid].map(flat));
});
