/** LS lens, round 1 on #1184: the portion page over the number pad, laid out by the phone's own engine. */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import FoodSearchModal from '../FoodSearchModal';
import { QuantityPickerContent } from '../QuantityPickerModal';
import type { SearchResult } from '../../../utils/log/types';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';

jest.setTimeout(300000);
const nothing = () => undefined;
const long: SearchResult = { name: 'Bacon, thick cut, applewood smoked, cured, cooked in the oven', brand: 'Fictional Farm Foods', calories: 468, protein: 34, carbs: 2, fat: 35,
  serving_size: '2 PAN FRIED SLICES', serving_size_grams: 16, nutrient_basis: 'PER_100G', supports_volume_units: true, cup_grams: 100, tbsp_grams: 7, tsp_grams: 3 };
const fields = { foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' };
const failure = { title: "Couldn't log food", message: 'This food was not added. Check the connection and try again.', retry: 'addAnother' as const };
const page = (failed: boolean) => (
  <FoodSearchModal visible activeMealType="lunch" onClose={nothing} searchQuery="" onSearchChange={nothing} onClearSearch={nothing}
    onRetrySearch={nothing} searching={false} showSlowMessage={false} searchError={null} searchResults={[]} didYouMean={[]} recentTab="recent"
    onRecentTabChange={nothing} recentFoods={[]} frequentFoods={[]} onSelectFood={nothing} manualMode={false} onEnterManualMode={nothing}
    onExitManualMode={nothing} manualFields={fields} onManualFieldChange={nothing} onManualLog={nothing}
    portionPicker={<QuantityPickerContent inSheet selectedFood={long} quantityInput="150" selectedUnit="cup" mealLabel="Lunch" dayLeft={{ kcal: 90000, protein: 9000 }}
      onQuantityChange={nothing} onUnitChange={nothing} onConfirm={nothing} onCancel={nothing} onAddAnother={nothing}
      saveFailure={failed ? failure : null} confirmLabel={failed ? 'Try again' : undefined} />} />
);
const emit = (name: string, screenY: number, height: number) => act(async () => {
  DeviceEventEmitter.emit(name, { endCoordinates: { screenX: 0, screenY, width: 375, height }, duration: 0, easing: 'keyboard' });
});
beforeEach(() => jest.replaceProperty(Platform, 'OS', 'ios'));
afterEach(async () => { await emit('keyboardWillHide', 844, 0); jest.restoreAllMocks(); });

const PHONES = [[320, 568, 20, 0, 216], [360, 640, 24, 0, 216], [375, 667, 20, 0, 216], [390, 844, 47, 34, 291]] as const;
it.each(PHONES.flatMap((p) => [1, 1.3, 2].flatMap((t) => [false, true].map((f) => [...p, t, f] as const))))(
  '%i by %i (insets %i, %i; pad %i), text %f, failed %s', async (width, height, top, bottom, pad, fontScale, failed) => {
    const phone = { width, height, scale: 3, fontScale };
    Dimensions.set({ window: phone, screen: phone });
    const insets = { top, bottom, left: 0, right: 0 };
    await render(<SafeAreaProvider initialMetrics={{ insets, frame: { x: 0, y: 0, width, height } }}>{page(failed)}</SafeAreaProvider>);
    const place = () => onPhone([screen.toJSON() as unknown as Part], { ...phone, insets });
    const find = (all: Placed[], id: string) => all.find((a) => a.part.props.testID === id || a.part.props.accessibilityLabel === id)!;
    const scroll = (all: Placed[]) => all.find((a) => /ScrollView/.test(a.part.type))!;
    // Every keyboard view hears its own frame from its parent, as the phone tells it.
    const before = place();
    for (let n = screen.getByTestId('quantity-add-another').parent; n; n = n.parent) {
      if (n.type !== 'View' || !n.props.onLayout) continue;
      const inSheet = before.find((a) => a.part.props.testID === 'food-search-frame')!;
      let above = n.parent; let inside = false;
      while (above) { if (above.props.testID === 'food-search-frame') inside = true; above = above.parent; }
      await fireEvent(n, 'layout', { nativeEvent: { layout: inside ? { x: 0, y: 0, width, height: inSheet.height } : { x: 0, y: 0, width, height } }, persist: nothing });
    }
    await emit('keyboardWillShow', height - pad, pad);
    const all = place();
    const list = scroll(all);
    const edge = list.y + list.height;
    expect(edge).toBeLessThanOrEqual(height - pad + 0.5);
    expect(list.y).toBeGreaterThanOrEqual(top - 0.5);
    for (const id of ['Food quantity', 'portion-ruler', 'quantity-log-food', 'quantity-add-another']) expect(find(all, id).height).toBeLessThan(list.height);
    // The amount stands in sight without a scroll, so a person sees what is typed.
    const box = find(all, 'Food quantity');
    const list0 = all.map((a) => [a.part.props.testID ?? a.part.props.accessibilityLabel, Math.round(a.y), Math.round(a.height)]).filter((a) => a[0]);
    if (box.y + box.height > edge + 0.5) throw new Error(`NOT AT REST: amount ends ${Math.round(box.y + box.height)}, list ${Math.round(list.y)} to ${Math.round(edge)}, pad from ${height - pad} :: ${JSON.stringify(list0).slice(0, 900)}`);
    for (const id of ['quantity-log-food', 'quantity-add-another']) expect(find(all, id).height).toBeGreaterThanOrEqual(43.9);
  });
