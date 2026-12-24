/**
 * FOOD-PAGES-WEEK-ONE-M (a point of the sweep of 12-23): in Add food the portion step stands inside the sheet, which
 * starts 85 points down a 375 by 667 phone and 123 down a 390 by 844. React Native's keyboard view counts its place
 * from its parent, so one inside the sheet ends that much too low and the number pad covered "Add another food". The
 * step uses the sheet's own view, which starts at the top of the phone; the stand-alone sheet keeps its own.
 */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import FoodSearchModal from '../FoodSearchModal';
import QuantityPickerModal, { QuantityPickerContent } from '../QuantityPickerModal';
import type { SearchResult } from '../../../utils/log/types';

const nothing = () => undefined;
const bacon: SearchResult = { name: 'Bacon', calories: 468, protein: 34, carbs: 2, fat: 35, serving_size: '2 slices (16g)', serving_size_grams: 16, nutrient_basis: 'PER_100G' };
const portion = { selectedFood: bacon, quantityInput: '1', selectedUnit: 'serving', onQuantityChange: nothing, onUnitChange: nothing, onConfirm: nothing, onCancel: nothing, onAddAnother: nothing };
const fields = { foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' };
const sheet = (
  <FoodSearchModal visible activeMealType="lunch" onClose={nothing} searchQuery="" onSearchChange={nothing} onClearSearch={nothing}
    onRetrySearch={nothing} searching={false} showSlowMessage={false} searchError={null} searchResults={[]} didYouMean={[]} recentTab="recent"
    onRecentTabChange={nothing} recentFoods={[]} frequentFoods={[]} onSelectFood={nothing} manualMode={false} onEnterManualMode={nothing}
    onExitManualMode={nothing} manualFields={fields} onManualFieldChange={nothing} onManualLog={nothing}
    portionPicker={<QuantityPickerContent {...portion} inSheet />} />
);
type Node = { type: string; parent: Node | null; props: { onLayout?: unknown; style?: never; testID?: string } };
/** The views around a control, from the control outwards. */
const around = (label: string) => {
  const out: Node[] = [];
  for (let n = (screen.queryByTestId(label) ?? screen.getByLabelText(label)) as unknown as Node | null; n; n = n.parent) out.push(n);
  return out;
};
const styleOf = (n: Node) => StyleSheet.flatten(n.props.style) as { height?: number; paddingBottom?: number } | undefined;
const emit = (name: string, screenY: number, height: number) => act(async () => {
  DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY, width: 375, height }, duration: 0, easing: 'keyboard' });
});

beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(async () => { await emit('keyboardWillHide', 844, 0); jest.restoreAllMocks(); });

const PHONES = [[375, 667, 20, 0, 216], [390, 844, 47, 34, 291]] as const;
it.each(PHONES.flatMap((phone) => [1, 1.3].map((text) => [...phone, text] as const)))(
  '%i by %i (insets %i and %i, a number pad of %i, text %f): the amount, Log and "Add another food" can all be brought above the pad', async (width, height, top, bottom, pad, fontScale) => {
    const phone = { width, height, scale: 2, fontScale };
    Dimensions.set({ window: phone, screen: phone });
    await render(<SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>{sheet}</SafeAreaProvider>);
    const chain = around('quantity-add-another');
    const frame = chain.findIndex((n) => n.props.testID === 'food-search-frame');
    const tall = styleOf(chain[frame])?.height ?? 0;
    // Every keyboard view hears its place as the phone tells it: from its parent, which for one in the sheet is the sheet.
    for (const n of chain.filter((v) => v.type === 'View' && v.props.onLayout)) {
      await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: chain.indexOf(n) < frame ? tall : height } }, persist: nothing });
    }
    await emit('keyboardWillShow', height - pad, pad);
    // The three stand in one list that scrolls; it ends above the pad, with room to show each of them whole.
    const list = chain.findIndex((n) => n.type === 'RCTScrollView');
    for (const label of ['Food quantity', 'quantity-log-food']) expect(around(label)).toContain(chain[list]);
    const under = chain.slice(list + 1).reduce((sum, n) => sum + (styleOf(n)?.paddingBottom ?? 0), 0);
    expect(under).toBeGreaterThanOrEqual(pad);
    expect(Math.min(tall, height - top) - under).toBeGreaterThan(200);
  });

it('the stand-alone sheet (a coach adds a food to a plan) keeps a keyboard view of its own', async () => {
  await render(<QuantityPickerModal visible {...portion} />);
  const own = around('quantity-log-food').filter((n) => n.type === 'View' && n.props.onLayout);
  await fireEvent(own[0] as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } }, persist: nothing });
  await emit('keyboardWillShow', 553, 291);
  expect(styleOf(own[0])?.paddingBottom).toBe(291);
});
