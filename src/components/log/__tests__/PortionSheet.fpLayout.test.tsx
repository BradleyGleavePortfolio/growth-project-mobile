/** Scratch: the portion page over the number pad, laid out by the phone's own engine. Never committed. */
import React from 'react';
import { DeviceEventEmitter, Dimensions, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import FoodSearchModal from '../FoodSearchModal';
import { QuantityPickerContent } from '../QuantityPickerModal';
import { onPhone, type Part } from '../../../testSupport/phoneScreen';

const nothing = () => undefined;
const food = { name: 'Bacon, cooked, thick cut', brand: 'Madeup Farms', calories: 468, protein: 34, carbs: 2, fat: 35, serving_size: '2 slices (16g)', serving_size_grams: 16, nutrient_basis: 'PER_100G' as const };
const fields = { foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' };
afterEach(() => jest.restoreAllMocks());
const PHONES = [[320, 568, 20, 0, 216], [360, 640, 24, 0, 260], [375, 667, 20, 0, 216], [390, 844, 47, 34, 291]] as const;
it.each(PHONES.flatMap((p) => [1, 1.3, 2].map((f) => [...p, f] as const)))('%i by %i (%i, %i, pad %i) text %f', async (width, height, top, bottom, pad, fontScale) => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const phone = { width, height, scale: 2, fontScale };
  Dimensions.set({ window: phone, screen: phone });
  await render(
    <SafeAreaProvider initialMetrics={{ insets: { top, bottom, left: 0, right: 0 }, frame: { x: 0, y: 0, width, height } }}>
      <FoodSearchModal visible activeMealType="lunch" onClose={nothing} searchQuery="" onSearchChange={nothing} onClearSearch={nothing}
        onRetrySearch={nothing} searching={false} showSlowMessage={false} searchError={null} searchResults={[]} didYouMean={[]} recentTab="recent"
        onRecentTabChange={nothing} recentFoods={[]} frequentFoods={[]} onSelectFood={nothing} manualMode={false} onEnterManualMode={nothing}
        onExitManualMode={nothing} manualFields={fields} onManualFieldChange={nothing} onManualLog={nothing}
        portionPicker={<QuantityPickerContent inSheet selectedFood={food} quantityInput="1" selectedUnit="serving" mealLabel="Breakfast" dayLeft={{ kcal: 1850, protein: 150 }}
          onQuantityChange={nothing} onUnitChange={nothing} onConfirm={nothing} onCancel={nothing} onAddAnother={nothing} />} />
    </SafeAreaProvider>,
  );
  const place = () => {
    const tree = screen.toJSON() as unknown as Part | Part[];
    const all = onPhone(Array.isArray(tree) ? tree : [tree], { width, height, fontScale, insets: { top, bottom, left: 0, right: 0 } });
    const by = (id: string) => all.find((p) => p.part.props.testID === id || p.part.props.accessibilityLabel === id)!;
    const list = all.find((p) => /ScrollView/.test(p.part.type))!;
    return { list, sheet: by('food-search-frame'), amount: by('Food quantity'), log: by('quantity-log-food'), another: by('quantity-add-another'), all };
  };
  // Every keyboard view hears its place as the engine gives it, from its parent.
  const at = place();
  for (let n = screen.getByTestId('quantity-add-another').parent; n; n = n.parent) {
    if (n.type !== 'View' || !n.props.onLayout) continue;
    const inSheet = !!at && n.props.testID !== undefined ? false : (() => { for (let m = n.parent; m; m = m.parent) if (m.props.testID === 'food-search-frame') return true; return false; })();
    await fireEvent(n as never, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width, height: inSheet ? at.sheet.height : height } }, persist: nothing });
  }
  await act(async () => { DeviceEventEmitter.emit('keyboardWillShow', { endCoordinates: { screenX: 0, screenY: height - pad, width, height: pad }, duration: 0, easing: 'keyboard' }); });
  const up = place();
  const low = up.list.y + up.list.height;
  const end = up.another.y + up.another.height + 40; // the page's own room under its last link
  const scroll = Math.max(0, end - low);
  console.log(JSON.stringify({ width, height, fontScale, sheetTop: up.sheet.y, listTop: up.list.y, listEnd: low, padTop: height - pad, amount: [up.amount.y, up.amount.height], log: [up.log.y, up.log.height], another: [up.another.y, up.another.height], scroll }));
  expect(low).toBeLessThanOrEqual(height - pad);
  expect(up.sheet.y).toBeGreaterThanOrEqual(top - 0.5);
  for (const p of [up.log, up.another]) { // scrolled to the end, both are whole between the list's edges
    expect(p.y - scroll + p.height).toBeLessThanOrEqual(low + 0.5);
    expect(p.y - scroll).toBeGreaterThanOrEqual(up.list.y - 0.5);
  }
  expect(up.amount.height).toBeLessThanOrEqual(up.list.height);
  await act(async () => { DeviceEventEmitter.emit('keyboardWillHide', { endCoordinates: { screenX: 0, screenY: height, width, height: 0 }, duration: 0, easing: 'keyboard' }); });
});
