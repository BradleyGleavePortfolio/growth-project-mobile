/**
 * SETTINGS-C-M (owner #ALM-E182): the one shared part of the pages behind You. The top is the You page's deep forest,
 * from the very top edge, with a light status bar that goes back when the page closes; below it white cards of
 * one-line rows. Each case reads the parts by name, so a missing part is a red case and not a dead file.
 */
jest.mock('../../src/ui/layout/StyleCYouPage', () => jest.requireActual('./StyleCYouPage'));
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { colors, gold, layout, lightTokens, radius, typography } from '../../src/theme/tokens';
import { StatusBarBand, STATUS_BAR_BONE } from '../../src/components/StatusBarBand';
import { Screen } from '../../src/ui/layout/Screen';
import { StyleCMasthead } from '../../src/ui/layout/StyleCPage';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) => require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext({}),
  useFocusEffect: (cb: () => void) => require('react').useEffect(cb, [cb]),
}));
let mockFontScale = 1;
let mockWidth = 390;
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true, default: () => ({ width: mockWidth, height: 844, scale: 3, fontScale: mockFontScale }),
}));

const kit = () => require('../../src/ui/layout/StyleCYouPage') as typeof import('../../src/ui/layout/StyleCYouPage');
const flat = (node: { props: { style?: unknown } }) => StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const INSETS = { top: 47, bottom: 34, left: 0, right: 0 };

function Page({ onBack = jest.fn(), open = true, children }: { onBack?: () => void; open?: boolean; children?: React.ReactNode }) {
  const { StyleCYouBar, StyleCYouBody, StyleCYouMasthead, styleCYouContent } = kit();
  return (
    <SafeAreaInsetsContext.Provider value={INSETS}>
      {open ? (
        <Screen edges={['top']} testID="page" contentStyle={styleCYouContent} header={<StyleCYouBar onBack={onBack} />}>
          <StyleCYouMasthead title="Settings" line="A small line" eyebrow="Over it" />
          <StyleCYouBody>{children}</StyleCYouBody>
        </Screen>
      ) : null}
      <StatusBarBand />
    </SafeAreaInsetsContext.Provider>
  );
}

beforeEach(() => { mockFontScale = 1; mockWidth = 390; });

describe('the green top', () => {
  it('is the You page green from the very top edge, and the status bar goes back when the page closes', async () => {
    const ui = await render(<Page />);
    const deep = lightTokens.surface.masthead;
    expect(flat(ui.getByTestId('status-bar-band')).backgroundColor).toBe(deep);
    const inset = flat(ui.getByTestId('you-bar-inset', { includeHiddenElements: true }));
    expect(inset).toMatchObject({ backgroundColor: deep, height: INSETS.top, bottom: '100%' });
    // The page itself stays the page colour, so a bounce at its foot or a closing keyboard never shows green.
    expect(flat(ui.getByTestId('page'))).toMatchObject({ backgroundColor: lightTokens.bgPrimary, paddingTop: INSETS.top + layout.statusBarGap });
    await ui.rerender(<Page open={false} />);
    expect(flat(ui.getByTestId('status-bar-band')).backgroundColor).toBe(STATUS_BAR_BONE);
  });

  it('has Back outside the scroll area, a serif heading and one small light line', async () => {
    const onBack = jest.fn();
    const ui = await render(<Page onBack={onBack} />);
    const back = ui.getByRole('button', { name: 'Back' });
    expect(flat(back)).toMatchObject({ width: 44, height: 44 });
    expect(within(ui.getByTestId('page-scroll')).queryByLabelText('Back')).toBeNull();
    await fireEvent.press(back);
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(flat(ui.getByRole('header', { name: 'Settings' }))).toMatchObject({
      fontFamily: typography.h1.fontFamily, fontSize: 32, lineHeight: 40, color: lightTokens.textOnAccent,
    });
    expect(flat(ui.getByText('A small line')).color).toBe(lightTokens.textOnMastheadMuted);
    expect(flat(ui.getByText('Over it')).color).toBe(lightTokens.textOnMastheadMuted);
  });

  it('ends in round corners with no gold rule, and the Food masthead keeps its own green, size and rule', async () => {
    const ui = await render(<Page />);
    const mast = flat(ui.getByRole('header', { name: 'Settings' }).parent as never);
    expect(mast).toMatchObject({ borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet, backgroundColor: lightTokens.surface.masthead });
    expect(JSON.stringify(ui.toJSON())).not.toContain(gold[300]);
    const food = await render(<SafeAreaInsetsContext.Provider value={INSETS}><StyleCMasthead title="Kitchen" /><StatusBarBand /></SafeAreaInsetsContext.Provider>);
    expect(flat(food.getByTestId('status-bar-band')).backgroundColor).toBe(lightTokens.surface.forestBand);
    expect(flat(food.getByRole('header', { name: 'Kitchen' })).fontSize).toBe(40);
    expect(JSON.stringify(food.toJSON())).toContain(gold[300]);
  });
});

describe('the white card and its rows', () => {
  it('draws one hairline between two rows, and a row that draws nothing adds no height', async () => {
    const { StyleCGroup, StyleCRow } = kit();
    const Nothing = () => null;
    const ui = await render(<StyleCGroup testID="card"><StyleCRow label="One" /><Nothing />{null}<StyleCRow label="Two" /></StyleCGroup>);
    const card = ui.getByTestId('card');
    expect(flat(card)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.card, overflow: 'hidden' });
    const slots = card.children as Array<{ children: Array<{ props: { style?: unknown } }>; props: { style?: unknown } }>;
    expect(slots).toHaveLength(3);
    const lines = slots.map((slot) => slot.children.filter((c) => flat(c).position === 'absolute').length);
    expect(lines).toEqual([0, 1, 1]);
    // Out of the flow, so the empty row's line lies under the next one.
    expect(slots[1].children).toHaveLength(1);
    expect(slots[1].props.style).toBeUndefined();
  });

  it('a section title is a heading in graphite; a plain label is not a heading', async () => {
    const { StyleCSection } = kit();
    const ui = await render(<><StyleCSection title="Support" testID="sec" /><StyleCSection title="Appearance" heading={false} /></>);
    expect(ui.getAllByRole('header').map((h) => h.props.children)).toEqual(['Support']);
    expect(flat(ui.getByText('Appearance'))).toMatchObject({ color: colors.graphite, fontSize: typography.eyebrow.fontSize });
    expect(flat(ui.getByTestId('sec')).backgroundColor).toBeUndefined();
  });

  it('a row reads label, detail, value; it opens with a chevron and is at least 56 tall', async () => {
    const { StyleCRow } = kit();
    const onPress = jest.fn();
    const ui = await render(<><StyleCRow label="Email" value="alex@example.com" /><StyleCRow label="Support" detail="Chat with the team." icon="help-buoy-outline" onPress={onPress} accessibilityHint="Opens it" testID="row" /></>);
    expect(ui.getByLabelText('Email, alex@example.com').props.accessible).toBe(true);
    const row = ui.getByRole('button', { name: 'Support, Chat with the team.' });
    expect(row.props.accessibilityHint).toBe('Opens it');
    expect(flat(row).minHeight).toBe(layout.rowMinHeight);
    expect(within(row).getByTestId('icon-chevron-forward')).toBeTruthy();
    expect(flat(ui.getByText('Chat with the team.')).color).toBe(colors.graphite);
    await fireEvent.press(row);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('the ring of a choice is one exported part, and a row draws that very ring (PROFILE-EDIT-C-M, 5)', async () => {
    const { StyleCRing, StyleCRow } = kit();
    for (const on of [true, false]) {
      const alone = await render(<StyleCRing on={on} />);
      const ring = alone.toJSON() as unknown as { props: { style: unknown }; children: { props: { style: unknown } }[] | null };
      expect(StyleSheet.flatten(ring.props.style as never)).toMatchObject({ width: 22, height: 22, borderWidth: 1.5, borderRadius: radius.chip, borderColor: on ? lightTokens.accent : lightTokens.textMuted });
      expect((ring.children ?? []).map((dot) => StyleSheet.flatten(dot.props.style as never))).toEqual(on ? [{ width: 11, height: 11, borderRadius: radius.chip, backgroundColor: lightTokens.accent }] : []);
      await alone.unmount();
      const row = await render(<StyleCRow label="Imperial" checked={on} onPress={jest.fn()} />);
      expect((row.toJSON() as unknown as { children: unknown[] }).children[0]).toEqual(ring);
      await row.unmount();
    }
  });

  it('a long value keeps to its side and goes under the label with large text', async () => {
    const { StyleCRow } = kit();
    const row = <StyleCRow label="Name" value="Alexandria Montgomery-Featherstone" />;
    const ui = await render(row);
    const value = () => flat(ui.getByText('Alexandria Montgomery-Featherstone'));
    expect(value()).toMatchObject({ maxWidth: '60%', textAlign: 'right' });
    mockFontScale = 2;
    await ui.rerender(React.cloneElement(row, { testID: 'again' }));
    expect(value().maxWidth).toBeUndefined();
    expect(value().textAlign).toBeUndefined();
  });

  it.each([[390, 1, true, false], [360, 1.3, true, false], [320, 1.3, false, false], [390, 2, false, true]])(
    'at %i wide and text times %s no word breaks: the icon and the place of the value follow the room there is', async (width, scale, icon, under) => {
      const { StyleCGroup, StyleCRow } = kit();
      mockWidth = width; mockFontScale = scale;
      const ui = await render(<StyleCGroup><StyleCRow icon="person-outline" label="Name" value="Riley Hartwell" /></StyleCGroup>);
      expect(!!ui.queryByTestId('icon-person-outline')).toBe(icon);
      expect((ui.getByText('Name').parent as never as { children: unknown[] }).children.length > 1).toBe(under);
    });

  it('a value with no room left goes under its label before a word breaks', async () => {
    const { StyleCRow } = kit();
    mockWidth = 320;
    const ui = await render(<StyleCRow icon="person-outline" label="Name" value="Alexandria Featherstonehaugh" />);
    expect((ui.getByText('Name').parent as never as { children: unknown[] }).children).toHaveLength(2);
  });

  it('an address too wide for its line may turn after the at sign, never by a letter, and is read out unchanged', async () => {
    const { StyleCRow } = kit();
    const row = () => <StyleCRow label="Email" detail="riley.hartwell@example.com" />;
    expect((await render(row())).getByText('riley.hartwell@example.com')).toBeTruthy();
    mockWidth = 320; mockFontScale = 1.3;
    const ui = await render(row());
    expect(ui.getByText('riley.\u200Bhartwell@\u200Bexample.com')).toBeTruthy();
    expect(ui.getByLabelText('Email, riley.hartwell@example.com')).toBeTruthy();
  });

  // m and w are the widest letters: at 100 percent Inter draws Wimmermann 105 pt wide, not the 80 of ten average letters.
  it('a name with wide letters (m, w) goes under its label before its last letter breaks off', async () => {
    const { StyleCRow } = kit();
    mockWidth = 320; mockFontScale = 1.4;
    const ui = await render(<StyleCRow icon="person-outline" label="Name" value="Eva Wimmermann" />);
    expect((ui.getByText('Name').parent as never as { children: unknown[] }).children).toHaveLength(2);
  });

  it.each([
    ['beside its icon, 390 wide', 390, 'mail-outline', 'emma.thompson@example.com', 'emma.\u200Bthompson@\u200Bexample.com'],
    ['with wide letters, 320 wide', 320, undefined, 'w.wimmermann@example.com', 'w.\u200Bwimmermann@\u200Bexample.com'],
  ])('an address too wide for its line, %s, turns after the at sign at 130 percent', async (_where, width, icon, address, turns) => {
    const { StyleCRow } = kit();
    mockWidth = width; mockFontScale = 1.3;
    const ui = await render(<StyleCRow icon={icon} label="Email" detail={address} />);
    expect(ui.getByText(turns)).toBeTruthy();
    expect(ui.getByLabelText(`Email, ${address}`)).toBeTruthy();
  });

  it('a wide control (a stepper) goes under its label when the words need the room', async () => {
    const { StyleCRow } = kit();
    const row = () => <StyleCRow testID="row" label="Water goal" wide trailing={<Text>- 100 +</Text>} />;
    expect(flat((await render(row())).getByTestId('row')).flexDirection).toBe('row');
    mockWidth = 320; mockFontScale = 1.3;
    expect(flat((await render(row())).getByTestId('row')).flexDirection).toBe('column');
  });

  it('a choice is a radio with the ring filled forest, and a switch keeps its own label', async () => {
    const { StyleCRow, StyleCSwitchRow } = kit();
    const pick = jest.fn();
    const flip = jest.fn();
    const ui = await render(<>
      <StyleCRow label="Light" checked={false} onPress={pick} /><StyleCRow label="System" checked onPress={pick} />
      <StyleCSwitchRow label="Haptics" detail="Small taps." on onChange={flip} />
    </>);
    const radios = ui.getAllByRole('radio');
    expect(radios.map((r) => [r.props.accessibilityLabel, r.props.accessibilityState.checked])).toEqual([['Light', false], ['System', true]]);
    expect(within(radios[1]).queryByTestId('icon-chevron-forward')).toBeNull();
    await fireEvent.press(radios[0]);
    expect(pick).toHaveBeenCalledTimes(1);
    const control = ui.getByLabelText('Haptics');
    expect(control.props).toMatchObject({ value: true, accessibilityHint: 'Small taps.' });
    await act(async () => { fireEvent(control, 'valueChange', false); });
    expect(flip).toHaveBeenCalledWith(false);
  });

  it('a field is white, and takes the drawn forest edge at the left while it is in use', async () => {
    const { StyleCInput } = kit();
    const ui = await render(<StyleCInput accessibilityLabel="Coach code" placeholder="Coach code" style={{ letterSpacing: 1 }} />);
    const field = () => flat(ui.getByLabelText('Coach code'));
    const rest = field();
    expect(rest).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: radius.input, borderWidth: 1, letterSpacing: 1 });
    expect(ui.getByLabelText('Coach code').props.placeholderTextColor).toBe(colors.graphite);
    await fireEvent(ui.getByLabelText('Coach code'), 'focus');
    expect(field()).toMatchObject({ borderLeftWidth: 3, borderLeftColor: lightTokens.accent });
    // The words do not move when the edge comes.
    expect(Number(field().borderLeftWidth) + Number(field().paddingLeft)).toBe(Number(rest.borderWidth) + Number(rest.paddingHorizontal));
    await fireEvent(ui.getByLabelText('Coach code'), 'blur');
    expect(field()).toEqual(rest);
  });

  it('what went wrong stands on a warm line with the gold edge and is read out', async () => {
    const { StyleCProblem } = kit();
    const ui = await render(<><StyleCProblem live="assertive" testID="why">It was not saved.</StyleCProblem><Text>next</Text></>);
    const words = ui.getByTestId('why');
    expect(words.props.accessibilityLiveRegion).toBe('assertive');
    expect(flat(words).color).toBe(lightTokens.textPrimary);
    expect(flat(words.parent as never)).toMatchObject({ borderLeftWidth: 3, borderLeftColor: gold[500] });
  });

  it('reads every colour from the theme', () => {
    const code = fs.readFileSync(path.join(__dirname, '..', 'StyleCYouPage.tsx'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/#[0-9A-Fa-f]{3,8}\b/);
    expect(code.match(/surface\.masthead/g)).toHaveLength(1);
  });
});
