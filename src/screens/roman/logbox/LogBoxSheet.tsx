/**
 * ROMAN-LOGS-M: the sheet over Roman's chat for one food of the box: its amount (the amount page of Food, which logs nothing
 * here), or the food search with the client's word typed in. It is Food's own Add food sheet. "Back to breakfast" and closing the
 * amount page both keep the amount on it. After Confirm a food that was not in the list is logged from here ("Log food").
 */
import React, { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import FoodSearchModal from '../../../components/log/FoodSearchModal';
import type { ManualFields } from '../../../components/log/ManualFoodEntryForm';
import { QuantityPickerContent } from '../../../components/log/QuantityPickerModal';
import type { LogFood } from '../../../api/romanLogBox';
import { useFoodBrowse } from '../../../hooks/useFoodBrowse';
import { useClientStore } from '../../../store/clientStore';
import { errorMessage } from '../../../types/common';
import type { MealType } from '../../../types';
import { capital, firstAmount, foodOf, itemOf, mealName, portionOf, SOURCE_WORDS, type ShownLine } from '../../../utils/log/logBox';
import { makeTypedFood } from '../../../utils/log/logBoxSave';
import { parseQuantityInput } from '../../../utils/log/macros';
import type { SearchResult } from '../../../utils/log/types';
import { useFoodBank } from '../../coach/meals/useFoodBank';

export interface LogBoxSheetProps {
  line: ShownLine;
  /** The page it opens on. */
  start: 'amount' | 'search';
  mealType: MealType;
  day: string;
  userId?: string;
  /** Logs the food now (a food added after Confirm); absent while the box waits for Confirm. */
  onLog?: (food: LogFood) => Promise<boolean>;
  onKeep: (food: LogFood) => void;
  onRemove: () => void;
  onClose: () => void;
}
const NOT_ADDED = { title: "Couldn't log food", message: 'This food was not added. Check the connection and try again.' };

export default function LogBoxSheet({ line, start, mealType, day, userId, onLog, onKeep, onRemove, onClose }: LogBoxSheetProps) {
  const { recentFoods, frequentFoods, browseUnavailable, browseLoading, loadBrowseFoods } = useFoodBrowse(userId, day);
  const bank = useFoodBank(recentFoods, frequentFoods);
  const carbsFatOptional = useClientStore((s) => s.carbsFatOptional);
  const [tab, setTab] = useState<'recent' | 'frequent'>('recent');
  const own = start === 'amount' ? itemOf(line.food) : null;
  const [picked, setPicked] = useState<{ food: SearchResult; own: boolean } | null>(own && { food: own, own: true });
  // A word without a weight, of a food without measures: the page opens in grams.
  const [{ quantity, unit }, setAmount] = useState(() => firstAmount(own, line.food, line.status === 'ask_amount' && !line.measures.length));
  const opened = useRef({ quantity, unit });
  const [manual, setManual] = useState<ManualFields | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  const search = () => {
    setPicked(null);
    bank.view.onSearchChange(line.asked);
    void loadBrowseFoods();
  };
  useEffect(() => { if (!own) search(); }, []);

  const amount = parseQuantityInput(quantity);
  const portion = picked && amount ? portionOf(picked.food, amount, unit) : null;
  const chosen = (): LogFood | null => {
    if (!picked || !portion) return null;
    const before = picked.own ? line.food : null;
    // Opened and left as it was: the box keeps its own words for it ("1 slice").
    if (before?.save && Math.abs(before.save.quantity_multiplier - (portion.save?.quantity_multiplier ?? 0)) < 0.0005) return before;
    return foodOf(picked.food, portion, before);
  };
  const log = async (food: LogFood) => {
    if (!onLog) { onKeep(food); return; }
    setSaving(true);
    setFailed(false);
    const isIn = await onLog(food);
    setSaving(false);
    if (isIn) onClose();
    else setFailed(true);
  };
  const done = () => { const food = chosen(); if (food) void log(food); };
  const close = () => {
    if (saving) return;
    // A question is not answered by looking at its page: the amount it opened with was not the client's.
    const isOnlyLooked = line.status === 'ask_amount' && quantity === opened.current.quantity && unit === opened.current.unit;
    const food = picked?.own && !isOnlyLooked ? chosen() : null;
    if (food) onKeep(food);
    else if (picked && !picked.own) { setPicked(null); setFailed(false); } // back to the foods found
    else onClose();
  };
  const logTyped = async () => {
    if (!manual || saving) return;
    setSaving(true);
    try {
      const made = await makeTypedFood({ ...manual, date: day, mealType, carbsFatOptional });
      const typed = portionOf(made.food, made.quantity, made.unit);
      if (!typed) throw new Error('This food has no calories.');
      const food = { ...foodOf(made.food, typed), source: 'own' as const };
      if (onLog && !(await onLog(food))) throw new Error(NOT_ADDED.message);
      if (onLog) onClose();
      else onKeep(food);
    } catch (err) {
      Alert.alert(onLog ? NOT_ADDED.title : "Couldn't save food", errorMessage(err, 'These food details were not added. Check the connection and try again.'));
    } finally {
      setSaving(false);
    }
  };

  const meal = mealName(mealType);
  const sourceOf = picked?.own ? line.food?.source : picked && foodOf(picked.food, portion ?? line.food ?? NO_PORTION).source;
  return (
    <FoodSearchModal
      visible
      activeMealType={mealType}
      onClose={close}
      fromBox={{ title: line.status === 'not_found' ? undefined : 'Choose another food', manualLabel: onLog ? undefined : 'Use this food' }}
      {...bank.view}
      recentTab={tab}
      onRecentTabChange={(next) => { if (next !== 'saved') setTab(next); }}
      recentFoods={recentFoods}
      frequentFoods={frequentFoods}
      browseUnavailable={browseUnavailable}
      browseLoading={browseLoading}
      onSelectFood={(food) => {
        const first = bank.first(food);
        setAmount(firstAmount(food, { ...NO_PORTION, name: food.name, brand: null, source: null, item: null, ...first }, false));
        setPicked({ food, own: false });
      }}
      manualMode={!!manual}
      onEnterManualMode={(name) => setManual({ foodName: name || capital(line.asked), calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' })}
      onExitManualMode={() => setManual(null)}
      manualFields={manual ?? { foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' }}
      onManualFieldChange={(field, value) => setManual((now) => now && { ...now, [field]: value })}
      onManualLog={() => void logTyped()}
      carbsFatOptional={carbsFatOptional}
      saving={saving}
      portionPicker={picked ? (
        <QuantityPickerContent
          inSheet
          selectedFood={picked.food}
          quantityInput={quantity}
          selectedUnit={unit}
          onQuantityChange={(next) => setAmount({ quantity: next, unit })}
          onUnitChange={(next, same) => setAmount({ quantity: same, unit: next })}
          onConfirm={done}
          onCancel={close}
          saving={saving}
          mealLabel={meal}
          confirmLabel={onLog ? 'Log food' : `Back to ${meal.toLowerCase()}`}
          emptyHint="Enter a quantity greater than zero."
          notice={amount && !portion ? 'This is more than one line can hold.' : null}
          blocked={!portion}
          saveFailure={failed ? { ...NOT_ADDED, retry: 'confirm' } : null}
          inBox={{
            source: sourceOf ? SOURCE_WORDS[sourceOf].all.replace(/^From /, 'Numbers from ') : null,
            onOther: search,
            onRemove: picked.own && !onLog ? onRemove : undefined,
          }}
        />
      ) : undefined}
    />
  );
}
const NO_PORTION = { label: '', quantity: 1, unit: 'serving', grams: null, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, save: null };
