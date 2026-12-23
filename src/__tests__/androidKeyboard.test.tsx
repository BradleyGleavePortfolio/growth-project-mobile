/**
 * ANDROID-KEYBOARD-M: on Android the keyboard no longer covers the message box, a form's fields or a sheet's buttons.
 *
 * The app draws edge to edge (Expo 56, React Native 0.85), so neither the screen nor a Modal's window shrinks for the
 * keyboard: the page must lift itself. Each kind of place is rendered for real, one per rule:
 *   - a full screen, a bottom sheet and a page sheet (both in a Modal), and a scroll view that lifts itself on iPhone
 *     only (automaticallyAdjustKeyboardInsets, which Android ignores);
 *   - the shared Screen's footer, for the parts of the rule: the bar above it, the offline band, the event Android
 *     sends when the keyboard goes, a sheet opened with the keyboard already up;
 *   - the saved meal sheet, which also sizes itself from the keyboard's height.
 * The phone is 360 x 800 with a 24 status bar and a 48 bottom bar; its keyboard starts 504 down. The two events are the
 * ones ReactRootView.java sends: on hide, screenY is the height between the two bars (728), not the screen's bottom.
 * `place` stands in for what the phone answers when a view asks where it is (measure). iPhone rows are the control:
 * React Native's own padding view, the same numbers before and after.
 */
import React from 'react';
import { DeviceEventEmitter, Keyboard, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
// The sign-up step's own fade (reanimated, with its switch on) is not under test here.
jest.mock('../components/onboarding/StepTransitionView', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }));

import OnboardingLayout from '../components/OnboardingLayout';
import { ReportMessageSheet } from '../components/messaging/ReportMessageSheet';
import { Frame } from '../screens/consultation/components';
import { KitchenSheet } from '../screens/client/kitchen/SavedMealSheet';
import { AddHabitSheet } from '../screens/client/habits/AddHabitSheet';
import { makeStyles as habitStyles } from '../screens/client/habits/styles';
import { ScreenArea } from '../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../ui/layout/KeyboardAvoidingView';
import { Screen } from '../ui/layout/Screen';
import { lightTokens } from '../theme/tokens';

type Rendered = Awaited<ReturnType<typeof render>>;
type Node = { type: string; parent: Node | null; props: Record<string, unknown> };

const PHONE = { width: 360, height: 800, status: 24, bar: 48, keyboardTop: 504 };
const SHOWN = { endCoordinates: { screenX: 0, screenY: 504, width: 360, height: 800 - 504 - 48 }, duration: 0, easing: 'keyboard' };
const HIDDEN = { endCoordinates: { screenX: 0, screenY: 800 - 24 - 48, width: 360, height: 0 }, duration: 0, easing: 'keyboard' };
/** What the phone answers when the keyboard view asks for its place on the screen. */
let place = { pageY: 0, height: PHONE.height };

const realOS = Platform.OS;
const answerAs = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
const emit = (name: string, event: unknown) => act(async () => { DeviceEventEmitter.emit(name, event); });

beforeEach(() => {
  place = { pageY: 0, height: PHONE.height };
  jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, PHONE.width, place.height, 0, place.pageY));
});
afterEach(async () => {
  await emit('keyboardDidHide', HIDDEN);
  jest.restoreAllMocks();
  answerAs(realOS);
});

/** The keyboard view around a node (by test id or spoken name): its nearest view that hears its own layout. */
function avoider(view: Rendered, id: string): Node | null {
  const inside = view.queryByTestId(id) ?? view.getByLabelText(id);
  for (let n = inside.parent as unknown as Node | null; n; n = n.parent) {
    if (n.type === 'View' && typeof n.props.onLayout === 'function') return n;
  }
  return null;
}
const lift = (view: Rendered, id: string) => {
  const node = avoider(view, id);
  return node ? (StyleSheet.flatten(node.props.style as never) as { paddingBottom?: number }).paddingBottom ?? 0 : 'no keyboard view';
};
const layOut = async (view: Rendered, id: string, y: number, height: number) => {
  const node = avoider(view, id);
  if (node) await fireEvent(node as never, 'layout', { nativeEvent: { layout: { x: 0, y, width: PHONE.width, height } }, persist: () => undefined });
};

const nothing = () => undefined;
const sc = lightTokens as unknown as React.ComponentProps<typeof AddHabitSheet>['sc'];
const PLACES: Array<[string, string, () => React.ReactElement]> = [
  ['a full screen (sign-up steps)', 'field', () => (
    <OnboardingLayout step={1} totalSteps={3} title="About" onContinue={nothing}><TextInput testID="field" /></OnboardingLayout>
  )],
  ['a bottom sheet in a Modal (New habit)', 'add-habit-sheet', () => (
    <AddHabitSheet visible onClose={nothing} newName="" setNewName={nothing} newTarget="" setNewTarget={nothing} newUnit="" setNewUnit={nothing}
      onAdd={nothing} isSaving={false} sc={sc} styles={habitStyles(sc)} />
  )],
  ['a page sheet in a Modal (Report message)', 'Close report sheet', () => (
    <ReportMessageSheet visible messagePreview="Hi" onSubmit={async () => undefined} onClose={nothing} />
  )],
];
const SCROLLS: Array<[string, string, () => React.ReactElement]> = [
  ['the consultation page', 'consult-scroll', () => (
    <Frame testID="consult-page" progress={null} onBack={nothing}><TextInput testID="field" /></Frame>
  )],
];

describe('Android: the page lifts itself clear of the keyboard', () => {
  beforeEach(() => answerAs('android'));

  it.each([...PLACES, ...SCROLLS])('%s: nothing at rest, clear of the keyboard while it is up, nothing again after', async (_name, id, page) => {
    const view = await render(page());
    await layOut(view, id, 0, PHONE.height);
    expect(lift(view, id)).toBe(0);
    await emit('keyboardDidShow', SHOWN);
    expect(lift(view, id)).toBe(PHONE.height - PHONE.keyboardTop);
    await emit('keyboardDidHide', HIDDEN);
    expect(lift(view, id)).toBe(0);
  });
});

describe("Android: the shared Screen's footer, part by part", () => {
  beforeEach(() => answerAs('android'));
  const page = (
    <Screen footer={<Text testID="send">Send to Sam</Text>}><TextInput testID="field" /></Screen>
  );

  it('sits on the keyboard, and back at the bottom when it goes (no gap the height of the two bars)', async () => {
    const view = await render(page);
    await layOut(view, 'send', 36, 764);
    place = { pageY: 36, height: 764 };
    await emit('keyboardDidShow', SHOWN);
    expect(lift(view, 'send')).toBe(296);
    await emit('keyboardDidHide', HIDDEN);
    expect(StyleSheet.flatten(avoider(view, 'send')!.props.style as never)).toEqual({ flex: 1 });
  });

  it('counts what sits above it: under the offline band (96 down) and a 56 bar, its bottom is still the screen bottom', async () => {
    const view = await render(
      <SafeAreaProvider initialMetrics={{ insets: { top: 24, bottom: 48, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 360, height: 800 } }}>
        <ScreenArea>{page}</ScreenArea>
      </SafeAreaProvider>,
    );
    // Inside its parent it starts at 0 and is 648 high; on the screen it starts 152 down.
    await layOut(view, 'send', 0, 648);
    place = { pageY: 152, height: 648 };
    await emit('keyboardDidShow', SHOWN);
    expect(lift(view, 'send')).toBe(296);
  });

  it('above a tab bar it lifts only the part the keyboard covers, and again when the tab bar steps aside', async () => {
    const view = await render(page);
    place = { pageY: 0, height: 720 };
    await layOut(view, 'send', 0, 720);
    await emit('keyboardDidShow', SHOWN);
    expect(lift(view, 'send')).toBe(216);
    place = { pageY: 0, height: 800 };
    await layOut(view, 'send', 0, 800);
    expect(lift(view, 'send')).toBe(296);
  });

  it('opened with the keyboard already up, it starts clear of it', async () => {
    await emit('keyboardDidShow', SHOWN);
    expect(Keyboard.isVisible()).toBe(true);
    const view = await render(page);
    await layOut(view, 'send', 0, 800);
    expect(lift(view, 'send')).toBe(296);
  });

  it('KEYBOARD-COACH-2-M: drawn in the moment the keyboard goes, it does not keep room for it', async () => {
    await emit('keyboardDidShow', SHOWN);
    const listen = Keyboard.addListener.bind(Keyboard);
    // The phone's word comes after the first drawing and before the view listens.
    const spy = jest.spyOn(Keyboard, 'addListener').mockImplementationOnce((name, heard) => {
      DeviceEventEmitter.emit('keyboardDidHide', HIDDEN);
      return listen(name, heard);
    });
    const view = await render(page);
    await layOut(view, 'send', 0, 800);
    expect([spy.mock.calls[0]?.[0], lift(view, 'send')]).toEqual(['keyboardDidShow', 0]);
  });

  it('a place that ends above the keyboard does not move', async () => {
    const view = await render(page);
    place = { pageY: 100, height: 300 };
    await layOut(view, 'send', 100, 300);
    await emit('keyboardDidShow', SHOWN);
    expect(lift(view, 'send')).toBe(0);
  });
});

describe('Android: a view told to stay put', () => {
  it('does not move while it is off (Food search under its open portion sheet), and lifts once it is on', async () => {
    answerAs('android');
    const view = await render(<KeyboardAvoidingView enabled={false} style={{ flex: 1 }}><TextInput testID="field" /></KeyboardAvoidingView>);
    await layOut(view, 'field', 0, 800);
    await emit('keyboardDidShow', SHOWN);
    expect(lift(view, 'field')).toBe(0);
    await view.rerender(<KeyboardAvoidingView enabled style={{ flex: 1 }}><TextInput testID="field" /></KeyboardAvoidingView>);
    expect(lift(view, 'field')).toBe(296);
  });
});

describe('Android: a saved meal sheet, which sizes itself to the room above the keyboard', () => {
  it('stops 8 under the status bar, not under it (the event leaves the bottom bar out of the keyboard height)', async () => {
    answerAs('android');
    const view = await render(
      <SafeAreaProvider initialMetrics={{ insets: { top: 24, bottom: 48, left: 0, right: 0 }, frame: { x: 0, y: 0, width: 360, height: 800 } }}>
        <KitchenSheet visible title="Rename" onClose={nothing} footer={<TextInput testID="field" />} testID="sheet" />
      </SafeAreaProvider>,
    );
    await emit('keyboardDidShow', SHOWN);
    const sheet = StyleSheet.flatten(view.getByTestId('sheet').props.style) as { maxHeight?: number };
    expect(sheet.maxHeight).toBe(PHONE.keyboardTop - 24 - 8);
  });
});

describe('iPhone (control): as before, to the pixel', () => {
  beforeEach(() => answerAs('ios'));
  const up = { endCoordinates: { screenX: 0, screenY: 508, width: 390, height: 336 }, duration: 250, easing: 'keyboard' };

  it.each(PLACES)("%s: React Native's own padding view, whose bottom padding is 0 at rest", async (_name, id, page) => {
    const view = await render(page());
    await layOut(view, id, 0, 844);
    expect((StyleSheet.flatten(avoider(view, id)!.props.style as never) as { paddingBottom?: number }).paddingBottom).toBe(0);
    await emit('keyboardWillShow', up);
    expect(lift(view, id)).toBe(336);
    await emit('keyboardWillHide', { ...up, endCoordinates: { ...up.endCoordinates, screenY: 844, height: 0 } });
    expect(lift(view, id)).toBe(0);
  });

  it.each(SCROLLS)('%s: lifts itself, with no view added around it', async (_name, id, page) => {
    const view = await render(page());
    const scroll = view.getByTestId(id);
    expect(scroll.props.automaticallyAdjustKeyboardInsets).toBe(true);
    expect((scroll.parent as unknown as Node).props.testID).toBe('consult-page');
  });
});
