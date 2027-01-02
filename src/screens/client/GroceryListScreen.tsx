import React, { useState, useCallback, useEffect, useMemo } from 'react';
import {
  AppState,
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Pressable,
  TextInput,
  Alert,
  RefreshControl,
  ActivityIndicator,
  Keyboard,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query';
import { listsApi } from '../../services/api';
import { given, recipeRead } from '../../lib/recipeRead';

import FadeInView from '../../components/FadeInView';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import { colors as palette, layout, typography, radius, withAlpha } from '../../theme/tokens';
import { PrimaryButton, TextLink, Screen } from '../../ui';
import { HapticService } from '../../ui/haptics/haptics.service';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { SpaceToast } from '../../components/community/space-chat/SpaceToast';
import { bringBackChanges, fetchOneList, finishTakeOff, GROCERY_KEY as QUERY_KEY, nameWaits, remove, sameName, sendAll, takeOff, tick, undoTakeOff, untick, useChangesWait, useTakenOff } from './grocery/changes';
import { linesOf, PLAN, sectionsOf, sourceOf, sourcesOf, type GroceryLine, type ListItem } from './grocery/lines';
import { StyleCCheck, StyleCDashes, StyleCEmpty, StyleCLoadingLines, StyleCMasthead, StyleCNotice, StyleCPaper, useBottomInset, usePullToRefresh, useStyleCScreen } from '../../ui/layout/StyleCPage';

// SHOP-SWITCH-M (owner 203-D16 op 1, ctx#527 style 1): the switch under the title chooses which list the page shows. Both are
// one read (grocery/changes.ts), which the Kitchen shares.
export { fetchOneList };
const fromShopping = (item: ListItem) => item.list_type === 'shopping';

// Each list's words, all main's: the grocery ones from this screen, the shopping ones from the old Shopping list screen.
const LISTS = {
  grocery: {
    tab: 'Grocery', title: 'Grocery list', loading: 'Loading grocery list…', failed: "Couldn't load grocery list.",
    empty: 'Your grocery list is empty', addFailed: 'Could not add grocery item', clearFailed: 'Could not clear grocery items',
    clearLine: 'Checked items could not be removed. Refresh the grocery list before clearing them again.',
  },
  shopping: {
    tab: 'Shopping', title: 'Shopping list', loading: 'Loading shopping list…', failed: "Couldn't load shopping list.",
    empty: 'Your shopping list is empty', addFailed: 'Could not add shopping item', clearFailed: 'Could not clear shopping items',
    clearLine: 'Checked items could not be removed. Refresh the shopping list before clearing them again.',
  },
} as const;
type ListType = keyof typeof LISTS;
const LIST_TYPES = Object.keys(LISTS) as ListType[];
/** A row is on Shopping when it came from the shopping read (above), else on Grocery. */
const onList = (type: ListType) => (item: ListItem) => fromShopping(item) === (type === 'shopping');
/** What is still to get, one food once (GROCERY-PAGE-M). */
export const toGet = (rows: ListItem[], type: ListType) => linesOf(rows.filter(onList(type))).filter((line) => !line.checked).length;

/** ctx#527 style 1, the Masthead switch (src/build.py:120-123): equal segments inside a 1 pt forest-band line, 4 pt
 *  inset and gap; the chosen one bone with ink, a check and weight 600, so it is told by more than colour; a label with
 *  its to-get count wraps under it at large text, never cut. Spoken as a tab: "Grocery, 4 to get". */
export function ListSwitch<T extends string>({ tabs, chosen, onChoose }: { tabs: { id: T; tab: string; left?: number }[]; chosen: T; onChoose: (id: T) => void }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View accessibilityRole="tablist" style={[switchStyles.bar, { borderColor: sc.surface.forestBandLine }]}>
      {tabs.map(({ id, tab, left }) => {
        const on = id === chosen;
        // The bone fill is bone in both themes, so its words stay ink (the theme's textPrimary turns light in dark mode).
        const ink = on ? palette.ink : withAlpha(sc.textOnAccent, 0.86);
        return (
          <Pressable
            key={id}
            accessibilityRole="tab"
            accessibilityLabel={left === undefined ? tab : `${tab}, ${left} to get`}
            accessibilityState={{ selected: on }}
            onPress={() => onChoose(id)}
            style={[switchStyles.segment, on && { backgroundColor: sc.textOnAccent }]}
          >
            {on ? (
              <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Ionicons name="checkmark" size={14} color={ink} />
              </View>
            ) : null}
            <Text maxFontSizeMultiplier={1.3} style={[switchStyles.label, on && switchStyles.labelOn, { color: ink }]}>{tab}</Text>
            {left === undefined ? null : <Text maxFontSizeMultiplier={1.3} style={[switchStyles.label, switchStyles.count, { color: ink }]}>{left}</Text>}
          </Pressable>
        );
      })}
    </View>
  );
}

/** One line of a list: the ring, the name, how much, why it is there, and the cross that takes it off. */
export function ListRow({ line, from, done = line.checked, styles, onToggle, onRemove }: {
  line: GroceryLine; from: string | null; done?: boolean; styles: ReturnType<typeof makeStyles>; onToggle: () => void; onRemove: () => void;
}) {
  const { semanticColors: sc } = useTheme();
  return (
    <View style={styles.itemRow}>
      <TouchableOpacity
        accessibilityRole="checkbox" accessibilityLabel={`${done ? 'Uncheck' : 'Check'} ${line.name}`} accessibilityState={{ checked: done }}
        style={styles.checkbox}
        onPress={onToggle}
        activeOpacity={0.7}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <StyleCCheck checked={done} />
      </TouchableOpacity>
      {/* One hand in the shop: the name and the amount tick too. A screen reader has the ring for it and reads these as words. */}
      <Pressable accessible={false} onPress={onToggle} style={styles.itemContent}>
        <Text style={[styles.itemName, from ? styles.itemNameOver : null, done && styles.itemNameChecked]}>{line.name}</Text>
        {line.amount ? <Text style={[styles.itemMeta, from ? styles.itemMetaOver : null]}>{line.amount}</Text> : null}
        {from ? <Text style={styles.itemFrom}>{from}</Text> : null}
      </Pressable>
      <TouchableOpacity
        accessibilityRole="button" accessibilityLabel={`Remove ${line.name}`}
        style={styles.deleteBtn}
        onPress={onRemove}
        activeOpacity={0.7}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <Ionicons name="close" size={20} color={sc.textMuted} />
      </TouchableOpacity>
    </View>
  );
}

/** With the page open, the list is read again this often: two phones in one shop see each other's ticks. */
const READ_AGAIN_MS = 20_000;
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** What is on the list, in words: "Beef and Bean Chili", "8 recipes and your meal plan". */
const sourceWords = (ids: string[], titleOf: (id: string) => string) => {
  const recipes = ids.filter((id) => id !== PLAN);
  const titles = recipes.map(titleOf);
  const plan = ids.length > recipes.length ? ['your meal plan'] : [];
  // Two titles still on their way are "2 recipes", never "a recipe and a recipe".
  return [...(titles.length > 2 || new Set(titles).size < titles.length ? [count(titles.length, 'recipe')] : titles), ...plan].join(' and ');
};
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Point 5: where the foods come from, and one tap that takes a recipe's foods off. One recipe stands as it is, more fold out. */
function Sources({ sources, titleOf, onTakeOff }: { sources: ReturnType<typeof sourcesOf>; titleOf: (id: string) => string; onTakeOff: (source: { id: string; rows: string[] }) => void }) {
  const { semanticColors: sc } = useTheme();
  const [open, setOpen] = useState(false);
  if (sources.length === 0) return null;
  const folds = sources.length > 1;
  return (
    <View style={sourceStyles.block}>
      {folds ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={sourceStyles.row}>
          <Text style={[sourceStyles.title, sourceStyles.words, { color: sc.textMuted }]}>{`From ${sourceWords(sources.map(({ id }) => id), titleOf)}`}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={sc.textMuted} />
        </Pressable>
      ) : null}
      {!folds || open ? sources.map((source) => (
        <View key={source.id} style={sourceStyles.row}>
          <View style={sourceStyles.words}>
            <Text style={[sourceStyles.title, { color: sc.textPrimary }]}>{capital(titleOf(source.id))}</Text>
            <Text style={[sourceStyles.foods, { color: sc.textMuted }]}>{count(source.foods, 'food')}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Take off ${titleOf(source.id)}`} onPress={() => onTakeOff(source)} style={sourceStyles.takeOff}>
            <Text style={[sourceStyles.title, sourceStyles.link, { color: sc.accentText }]}>Take off</Text>
          </Pressable>
        </View>
      )) : null}
    </View>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function GroceryListScreen() {
  const page = useStyleCScreen();
  const { semanticColors: sc } = useTheme();
  const colors = useMemo(() => ({
    background: sc.bgPrimary, surface: sc.bgPrimary, primary: sc.accent,
    textPrimary: sc.textPrimary, textMuted: sc.textMuted, textOnPrimary: sc.textOnAccent,
    border: sc.border, success: sc.textMuted, error: sc.textMuted,
  }), [sc]);
  const { fontScale } = useWindowDimensions();
  const styles = useMemo(() => makeStyles(colors, fontScale), [colors, fontScale]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const queryClient = useQueryClient();

  const [newItemName, setNewItemName] = useState('');
  const [newItemQty, setNewItemQty] = useState('1');
  const [newItemUnit, setNewItemUnit] = useState('');
  // The list on show: Grocery every time the screen opens (operator R2, every drawn frame), held while it stays mounted.
  const [chosen, setChosen] = useState<ListType>('grocery');
  const list = LISTS[chosen];

  // GROCERY-OFFLINE-KEEP-M (SWEEP-KITCHEN B1): a re-read that fails (offline in the shop, a weak pull, the re-read after
  // a failed tick or remove, a cold start on a saved list whose last read failed) keeps her list; the failed state is
  // only for a list with no answer yet (react-query's isLoadingError: an error and no data).
  const { data, isLoading, isLoadingError: failed, refetch, isRefetching } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: fetchOneList,
    staleTime: 60 * 1000,
  });
  const { pulling, onRefresh } = usePullToRefresh(refetch);

  // Ticks kept from an earlier start of the app stand over the saved list before the first read answers.
  useEffect(() => { void bringBackChanges(queryClient); }, [queryClient]);
  const wait = useChangesWait(queryClient);
  useEffect(() => {
    const again = setInterval(() => {
      if (AppState.currentState !== 'active' || navigation.isFocused?.() === false) return;
      void (wait ? sendAll(queryClient) : refetch());
    }, READ_AGAIN_MS);
    return () => clearInterval(again);
  }, [navigation, queryClient, refetch, wait]);

  // A recipe taken off is out of sight at once and leaves the list when its Undo goes: after eight seconds, with the next one, or
  // with the page (grocery/changes.ts). Until then nothing is sent, so Undo needs no signal.
  const off = useTakenOff(queryClient);
  useEffect(() => () => finishTakeOff(queryClient), [queryClient]);
  const bottomInset = useBottomInset();

  const { items, lines, counts } = useMemo(() => {
    const rows = (data ?? []).filter((row) => !off?.ids.includes(row.id));
    const shown = rows.filter(onList(chosen));
    return { items: shown, lines: linesOf(shown), counts: { grocery: toGet(rows, 'grocery'), shopping: toGet(rows, 'shopping') } };
  }, [data, off, chosen]);
  const sources = useMemo(() => sourcesOf(lines), [lines]);
  const checked = lines.filter((line) => line.checked);

  const recipeIds = sources.flatMap(({ id }) => (id === PLAN ? [] : [id]));
  const recipes = useQueries({
    queries: recipeIds.map((id) => ({ ...recipeRead<{ title?: string }>(id), staleTime: Infinity })),
  });
  const titleOf = (id: string) => (id === PLAN ? 'your meal plan' : given(recipes[recipeIds.indexOf(id)]?.data)?.title?.trim() || 'a recipe');

  const choose = useCallback((type: ListType) => {
    if (type === chosen) return;
    void HapticService.selection(); // docs/HAPTICS.md: a tab switch is a selection tick
    setChosen(type);
  }, [chosen]);

  // The list rides with the add, so the row lands on the list chosen at the tap even if the client switches before it is sent.
  const addMutation = useMutation({
    // The single add joins a row of the same name on the server. A typed line never goes into a recipe's, also not of a recipe whose
    // Undo still stands, nor into a row that this phone has ticked or taken off and the server still has as open: it is added beside it.
    mutationFn: async ({ type, ...item }: { type: ListType; name: string; quantity: number; unit?: string }) => {
      const beside = nameWaits(queryClient, item.name) || (data ?? []).filter(onList(type)).some((row) => !row.is_checked && sourceOf(row) && sameName(row.name, item.name));
      await (beside ? listsApi.bulkAdd(type, [item]) : listsApi.addItem(type, item));
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      setNewItemName('');
      setNewItemQty('1');
      setNewItemUnit('');
      Keyboard.dismiss();
      void HapticService.softImpact();
    },
    onError: (_err, { type }) => Alert.alert(LISTS[type].addFailed, 'Your item is still in the form. Check your connection and tap Add again.'),
  });

  // Clears one list: the one on show when the client confirmed (never the list she cannot see).
  const clearCheckedMutation = useMutation({
    mutationFn: async (type: ListType) => {
      // The server clears what it has as ticked, so the ticks that wait here go first.
      if (!(await sendAll(queryClient))) throw new Error('ticks wait on this phone');
      return listsApi.clearChecked(type);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      void HapticService.success();
    },
    onError: (_err, type) => Alert.alert(LISTS[type].clearFailed, LISTS[type].clearLine),
  });

  const handleAdd = useCallback(() => {
    const name = newItemName.trim();
    if (!name) return;
    addMutation.mutate({ type: chosen, name, quantity: parseFloat(newItemQty) || 1, unit: newItemUnit.trim() || undefined });
  }, [newItemName, newItemQty, newItemUnit, chosen, addMutation]);

  const handleToggle = (line: GroceryLine) => {
    void HapticService.selection(); // C2 section 5: a check is a selection tick
    const ids = line.rows.map((row) => row.id);
    if (line.checked) untick(queryClient, ids); else tick(queryClient, ids, true);
  };
  const handleDelete = (line: GroceryLine) => {
    void HapticService.mediumImpact();
    remove(queryClient, line.rows.map((row) => row.id));
  };
  const handleTakeOff = ({ id, rows }: { id: string; rows: string[] }) => {
    void HapticService.mediumImpact();
    takeOff(queryClient, `${capital(titleOf(id))} is off the list.`, rows, false);
  };

  const handleClearChecked = useCallback(() => {
    if (checked.length === 0) return;
    const type = chosen;
    Alert.alert(
      'Clear checked items?',
      `Remove ${checked.length} checked item${checked.length > 1 ? 's' : ''}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear', style: 'destructive', onPress: () => { finishTakeOff(queryClient); clearCheckedMutation.mutate(type); } },
      ],
    );
  }, [checked.length, chosen, clearCheckedMutation, queryClient]);

  const renderLine = (line: GroceryLine) => (
    <ListRow line={line} from={sources.length > 1 && line.from.length > 0 ? capital(sourceWords(line.from, titleOf)) : null} styles={styles}
      onToggle={() => handleToggle(line)} onRemove={() => handleDelete(line)} />
  );

  const listData: Array<GroceryLine | { type: 'header'; label: string; count: number }> = sectionsOf(lines)
    .flatMap((section) => [{ type: 'header' as const, label: section.title, count: section.lines.length }, ...section.lines]);

  return (
    <Screen edges={['top']} scroll={false} {...page} testID="grocery-prep-screen">
      <AndroidKeyboardSpace style={{ backgroundColor: sc.bgPrimary }}><FlatList
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        testID="list-scroll"
        style={{ backgroundColor: sc.bgPrimary }}
        ListHeaderComponent={(
        <View style={{ backgroundColor: sc.surface.forestBand }}>
      <StyleCMasthead title={list.title} onBack={() => navigation.goBack()}>
        {/* ctx#527 style 1: the switch once the read has answered (operator R3), then the chosen list's summary. */}
        {!isLoading && !failed ? (
          <ListSwitch tabs={LIST_TYPES.map((id) => ({ id, tab: LISTS[id].tab, left: counts[id] }))} chosen={chosen} onChoose={choose} />
        ) : null}
        {!isLoading && !failed && items.length > 0 ? (
          <View style={switchStyles.summary}>
            <StyleCDashes total={lines.length} done={checked.length} label={counts[chosen] > 0 ? `${counts[chosen]} to get.` : 'All items checked.'} />
          </View>
        ) : null}
      </StyleCMasthead>
      <StyleCPaper scrolls style={styles.paper}>

      {/* Add item input */}
      <View style={styles.addRow}>
        <View style={styles.addInputs}>
          <TextInput
            style={styles.nameInput}
            placeholder="Add item…"
            accessibilityLabel="Item name"
            placeholderTextColor={colors.textMuted}
            value={newItemName}
            onChangeText={setNewItemName}
            returnKeyType="done"
            onSubmitEditing={handleAdd}
          />
          <TextInput
            style={styles.qtyInput}
            placeholder="Qty"
            accessibilityLabel="Quantity"
            placeholderTextColor={colors.textMuted}
            value={newItemQty}
            onChangeText={setNewItemQty}
            keyboardType="numeric"
            returnKeyType="done"
          />
          <TextInput
            style={styles.unitInput}
            placeholder="Unit"
            accessibilityLabel="Unit"
            placeholderTextColor={colors.textMuted}
            value={newItemUnit}
            onChangeText={setNewItemUnit}
            returnKeyType="done"
          />
          <TouchableOpacity
            accessibilityRole="button" accessibilityLabel="Add item"
            style={[styles.addBtn, !newItemName.trim() && styles.addBtnDisabled]}
            onPress={handleAdd}
            disabled={!newItemName.trim() || addMutation.isPending}
            activeOpacity={0.8}
          >
            {addMutation.isPending ? (
              <ActivityIndicator size="small" color={colors.textOnPrimary} />
            ) : (
              <Ionicons name="add" size={22} color={colors.textOnPrimary} />
            )}
          </TouchableOpacity>
        </View>
        {isLoading || failed ? null : <Sources sources={sources} titleOf={titleOf} onTakeOff={handleTakeOff} />}
        {wait ? <Text style={styles.waitLine}>Your changes are saved on this phone and sync when you reconnect.</Text> : null}
      </View>
      </StyleCPaper>
      </View>
      )}

      ListEmptyComponent={isLoading ? (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>{list.loading}</Text>
          <StyleCLoadingLines lead="ring" rows={5} />
        </View>
      ) : failed ? (
        <View style={styles.errorBlock}>
          <StyleCNotice>{list.failed}</StyleCNotice>
          <PrimaryButton label="Try again" onPress={() => refetch()} disabled={isRefetching} haptic={false} />
        </View>
      ) : items.length === 0 ? (
        <FadeInView>
          <StyleCEmpty
            icon="bag-outline"
            title={list.empty}
            subtitle="Add items using the field above."
          />
        </FadeInView>
      ) : null}
          data={isLoading || failed ? [] : listData}
          keyExtractor={(item) =>
            'type' in item ? `header-${item.label}` : item.key
          }
          refreshControl={
            <RefreshControl
              testID="list-refresh"
              refreshing={pulling}
              onRefresh={onRefresh}
              enabled={!isLoading && !failed && items.length > 0}
              tintColor={colors.primary}
            />
          }
          contentContainerStyle={styles.listContent}
          ListFooterComponent={!isLoading && !failed && checked.length > 0 ? (
            <TextLink label="Clear checked" tone="accent" align="start" onPress={handleClearChecked} disabled={clearCheckedMutation.isPending} style={styles.clearBtn} />
          ) : null}
          renderItem={({ item }) => {
            if ('type' in item) {
              return (
                <View style={styles.sectionHeader}>
                  <Text accessibilityRole="header" style={styles.sectionHeaderText}>
                    {item.label} ({item.count})
                  </Text>
                </View>
              );
            }
            return renderLine(item);
          }}
          showsVerticalScrollIndicator={false}
        /></AndroidKeyboardSpace>
      {off ? (
        <View style={[styles.toast, { bottom: bottomInset }]} pointerEvents="box-none">
          <SpaceToast key={off.ids[0]} text={off.words} action="Undo" onAction={() => undoTakeOff(queryClient)} testID="grocery-toast" />
        </View>
      ) : null}
    </Screen>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
// A field grows and shrinks with the system text size but is never under the 44 pt target.
const fieldSize = (size: number, fontScale: number) => Math.max(layout.touchMin, size * fontScale);
// Inter's normal line box is 1.21em. Fill the space above it so the text keeps the drawing's 10 pt bottom baseline.
const fieldPaddingTop = (textSize: number, fontScale: number) => Math.max(0, fieldSize(48, fontScale) - textSize * 1.21 * fontScale - 10);

// ctx#457 .fld.sm underline #B9B2A7: stone at 0.9 over the paper is #B8B0A8.
const smallFieldLine = withAlpha(palette.stone, 0.9);

const makeStyles = (colors: Pick<ThemeColors, 'background' | 'surface' | 'primary' | 'textPrimary' | 'textMuted' | 'textOnPrimary' | 'border' | 'error'>, fontScale = 1) =>
  StyleSheet.create({
  // Screen owns the inset top (forest via useStyleCScreen); the masthead and paper are Style C; the paper holds the list.
  paper: { paddingTop: 22 },
  // TextLink keeps 4 pt each side inside its 44 pt target; 20 + 4 puts the words on the 24 pt gutter (ctx#457 .clear).
  clearBtn: { marginLeft: 20, marginRight: 24, paddingVertical: 16 },

  addRow: { paddingHorizontal: 24, marginBottom: 0 },
  // Underlined fields (C_grocery, ctx#457), not boxes: the name on its own line, then Qty, Unit and the round add.
  addInputs: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: 14, rowGap: 14 },
  nameInput: {
    fontFamily: typography.body.fontFamily,
    flexBasis: '100%',
    width: '100%',
    height: fieldSize(48, fontScale),
    paddingTop: fieldPaddingTop(18, fontScale),
    paddingBottom: 10,
    textAlignVertical: 'bottom',
    borderBottomWidth: 1.5,
    borderColor: colors.textPrimary,
    fontSize: 18,
    color: colors.textPrimary,
  },
  qtyInput: {
    fontFamily: typography.body.fontFamily,
    width: fieldSize(52, fontScale),
    height: fieldSize(48, fontScale),
    paddingTop: fieldPaddingTop(16, fontScale),
    paddingBottom: 10,
    textAlignVertical: 'bottom',
    borderBottomWidth: 1.5,
    borderColor: smallFieldLine,
    paddingHorizontal: 0,
    fontSize: 16,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  unitInput: {
    fontFamily: typography.body.fontFamily,
    width: fieldSize(70, fontScale),
    height: fieldSize(48, fontScale),
    paddingTop: fieldPaddingTop(16, fontScale),
    paddingBottom: 10,
    textAlignVertical: 'bottom',
    borderBottomWidth: 1.5,
    borderColor: smallFieldLine,
    paddingHorizontal: 0,
    fontSize: 16,
    color: colors.textPrimary,
  },
  addBtn: {
    width: 44,
    height: 44,
    marginBottom: 2,
    backgroundColor: colors.primary,
    borderRadius: radius.chip,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnDisabled: { opacity: 0.42 },

  loadingContainer: { paddingHorizontal: 24, paddingTop: 26, gap: 4 },
  // The drawn error state (ctx#457 shopping-error): Try again 16 pt under the notice.
  errorBlock: { paddingHorizontal: 24, paddingTop: 26, gap: 16 },
  loadingText: { ...typography.bodySmall, lineHeight: 20.3, color: colors.textMuted },

  waitLine: { ...typography.bodySmall, lineHeight: 20.3, color: colors.textMuted, paddingTop: 12 },
  toast: { position: 'absolute', left: 0, right: 0 },

  listContent: { flexGrow: 1, paddingBottom: 48 },

  sectionHeader: {
    marginHorizontal: 24,
    paddingTop: 26,
    paddingBottom: 0,
  },
  sectionHeaderText: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 11.5, lineHeight: 14, letterSpacing: 2, color: colors.textMuted, fontVariant: ['tabular-nums'] },

  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    // A hairline row, not a boxed card (CATALOG: hairline sections).
    minHeight: 64 * fontScale,
    paddingVertical: 0,
    paddingHorizontal: 0,
    marginHorizontal: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 6,
  },
  // ctx#457: the ring at the left edge, the serif name, the amount at the right on one line, the cross at the edge. The
  // name keeps at least half the row so a word never breaks mid-word; when the amount does not fit beside it (narrow
  // phones at large text) the amount moves under the name, still at the right, whole.
  // The ring's 44 pt target reaches 2 pt into the gutter; the cross's ends at it (ctx#457 .chk, .rm), so both sit at the content edges.
  checkbox: { width: 44, height: 44, marginLeft: -2, alignItems: 'flex-start', justifyContent: 'center' },
  itemContent: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', columnGap: 12 },
  itemName: { ...typography.h3, fontSize: 21, lineHeight: 26.25, letterSpacing: 0, paddingVertical: 10, color: colors.textPrimary, flexGrow: 1, flexShrink: 1, flexBasis: 'auto', minWidth: '50%' },
  itemNameChecked: { textDecorationLine: 'line-through', color: colors.textMuted },
  itemMeta: { fontFamily: typography.body.fontFamily, fontSize: 15, letterSpacing: 0, color: colors.textMuted, fontVariant: ['tabular-nums'], textAlign: 'right', flexShrink: 0, marginLeft: 'auto' },
  // Where it comes from, on a line of its own under the name (and under an amount that did not fit beside it).
  itemNameOver: { paddingBottom: 2 },
  itemMetaOver: { alignSelf: 'flex-end', lineHeight: 20, paddingBottom: 4 },
  itemFrom: { ...typography.bodySmall, fontSize: 13, lineHeight: 17, color: colors.textMuted, flexBasis: '100%', paddingBottom: 10 },
  // ctx#457 .rm: the 44 pt box ends at the gutter with the cross at its right edge, so the amount ends 50 pt in.
  deleteBtn: { width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'center' },

  });

/** The list styles, read by the kitchen style tests (one look for both lists, drawn by this screen). */
export const makeListStyles = makeStyles;

const sourceStyles = StyleSheet.create({
  block: { paddingTop: 14 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: layout.touchMin, gap: 12 },
  words: { flex: 1, paddingVertical: 6 },
  title: { ...typography.body, fontSize: 15, lineHeight: 20 },
  foods: { ...typography.bodySmall, fontSize: 13, lineHeight: 17 },
  takeOff: { minHeight: layout.touchMin, minWidth: layout.touchMin, justifyContent: 'center' },
  link: { textDecorationLine: 'underline' },
});

// ctx#527 style 1 (src/build.py:120-123, :199-206): 16 pt under the title, 4 pt inset and gap, radius.card outside and
// radius.input per segment, 44 pt segments, a 15 pt label over 19 that wraps; the count tabular at 0.72.
const switchStyles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: 4, padding: 4, marginTop: 16, borderWidth: 1, borderRadius: radius.card },
  segment: {
    flex: 1, minHeight: layout.touchMin, minWidth: layout.touchMin, borderRadius: radius.input,
    flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'center',
    columnGap: 5, paddingVertical: 6, paddingHorizontal: 2,
  },
  label: { fontFamily: typography.body.fontFamily, fontSize: 15, lineHeight: 19, letterSpacing: 0, textAlign: 'center' },
  labelOn: { fontFamily: 'Inter_600SemiBold', fontWeight: '600' },
  count: { fontVariant: ['tabular-nums'], opacity: 0.72 },
  // The drawn summary sits 12 pt under the switch; StyleCDashes keeps its own 10 above it.
  summary: { marginTop: 2 },
});
