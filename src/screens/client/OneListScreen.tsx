/**
 * SHOP-V1-M (the owner's drawing, frames 4 to 9): the one shopping list. The food of the planned week, of the chosen recipes and what
 * the client typed, one line for one food with what it is for. A tap means one thing, bought; that works without a signal
 * (grocery/changes.ts). What the page says is made in grocery/shopPage.ts; it stands beside the recipes in ShopTabs.tsx.
 */
import React, { useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { ActivityIndicator, Alert, AppState, FlatList, Keyboard, Pressable, RefreshControl, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { TakenOffToast } from '../../components/recipes/ToBuyButton';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { PrimaryButton, Screen, TextLink } from '../../ui';
import { HapticService } from '../../ui/haptics/haptics.service';
import { AndroidKeyboardSpace } from '../../ui/layout/KeyboardAvoidingView';
import { StyleCDashes, StyleCEmpty, StyleCLoadingLines, StyleCMasthead, StyleCNotice, StyleCPaper, StyleCThumb, useBottomInset, usePullToRefresh, useStyleCScreen } from '../../ui/layout/StyleCPage';
import { ListRow, makeListStyles } from './GroceryListScreen';
import { need, ONE_LIST_KEY, sendAll, takeOff, tick, untick, useChangesWait, useNeeded } from './grocery/changes';
import { sectionsOf, type GroceryLine } from './grocery/lines';
import { addTyped, type OneList } from './grocery/oneList';
import { cupboardKey, fromWords, planWords, reasonOf, shopLines, whereFrom, type ShopLine, type Source, type Sources } from './grocery/shopPage';

/** With the page open, the list is read again this often: two phones in one shop see each other's ticks. */
const READ_AGAIN_MS = 20_000;
/** A ticked food stays crossed out in its place this long, then it goes to "Checked". */
const STAYS_MS = 3000;

interface Row { key: string; draw: () => ReactElement }

/** `list`: undefined until the first answer. `tabs`: the switch to the recipes. `shown`: the other tab is not in front of it. */
export default function OneListScreen({ list, read, tabs, shown, onRecipes }: {
  list: OneList | undefined; read: UseQueryResult<OneList | null>; tabs?: ReactNode; shown: boolean; onRecipes: () => void;
}) {
  const page = useStyleCScreen();
  const { semanticColors: sc } = useTheme();
  const { fontScale } = useWindowDimensions();
  const rows = useMemo(() => makeListStyles({ background: sc.bgPrimary, surface: sc.bgPrimary, primary: sc.accent, textPrimary: sc.textPrimary, textMuted: sc.textMuted,
    textOnPrimary: sc.textOnAccent, border: sc.border, error: sc.textMuted }, fontScale), [sc, fontScale]);
  const s = useMemo(() => makeStyles(sc, fontScale), [sc, fontScale]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const client = useQueryClient();
  const { refetch } = read;
  const { pulling, onRefresh } = usePullToRefresh(refetch);
  const bottomInset = useBottomInset();

  const wait = useChangesWait(client);
  useEffect(() => {
    if (!shown) return undefined;
    const again = setInterval(() => {
      if (AppState.currentState !== 'active' || navigation.isFocused?.() === false) return;
      void (wait ? sendAll(client) : refetch());
    }, READ_AGAIN_MS);
    return () => clearInterval(again);
  }, [client, navigation, refetch, shown, wait]);

  // Ticked a moment ago: still in their place.
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const leaving = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => { const timers = leaving.current; return () => timers.forEach(clearTimeout); }, []);
  const settle = (ids: string[]) => setFresh((now) => new Set([...now].filter((id) => !ids.includes(id))));
  const stay = (ids: string[]) => {
    setFresh((now) => new Set([...now, ...ids]));
    const timer = setTimeout(() => { leaving.current.delete(timer); settle(ids); }, STAYS_MS);
    leaving.current.add(timer);
  };

  const needed = useNeeded(client);
  const { lines, home, left } = useMemo(() => (list ? shopLines(list, needed, fresh) : { lines: [], home: [], left: 0 }), [list, needed, fresh]);
  const sources = useMemo(() => (list ? whereFrom(list) : null), [list]);
  const checked = lines.filter((line) => line.checked);
  const bought = lines.length > 0 && checked.length === lines.length;
  // From the first tick on, nothing stands between the client and the next aisle: what may be at home is one line.
  const [homeOpen, setHomeOpen] = useState<boolean | null>(null);
  const homeStands = homeOpen ?? !lines.some((line) => line.done);

  const [name, setName] = useState('');
  const adding = useMutation({
    mutationFn: (typed: string) => addTyped(client, typed),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ONE_LIST_KEY });
      setName('');
      Keyboard.dismiss();
      void HapticService.softImpact();
    },
    onError: () => Alert.alert('Could not add shopping item', 'Your item is still in the form. Check your connection and tap Add again.'),
  });
  const onAdd = () => { if (name.trim() && !adding.isPending) adding.mutate(name.trim()); };

  const idsOf = (its: GroceryLine[]) => its.flatMap((line) => line.rows.map((row) => row.id));
  const onTick = (line: ShopLine) => {
    void HapticService.selection(); // docs/HAPTICS.md: a check is a selection tick
    const ids = idsOf([line]);
    const key = cupboardKey(line);
    // Bought, the cupboard has it again: next week it is offered as before.
    if (key) need(client, key, line.done);
    if (line.done) { untick(client, ids, true); settle(ids); } else { stay(ids); tick(client, ids, true, true); }
  };
  const onRemove = (line: ShopLine) => {
    void HapticService.mediumImpact();
    const key = cupboardKey(line);
    if (key && !line.done) need(client, key, false); // back to where it came from
    else takeOff(client, `${line.name} is off the list.`, idsOf([line]), true);
  };
  const onTakeOff = ({ name: what, ids }: Source) => {
    void HapticService.mediumImpact();
    takeOff(client, `${what} is off the list.`, ids, true);
  };
  const onClear = () => {
    void HapticService.mediumImpact();
    takeOff(client, 'Checked items are off the list.', idsOf(lines.filter((line) => line.done)), true);
  };

  const head = (title: string, n: number) => <View style={rows.sectionHeader}><Text accessibilityRole="header" style={rows.sectionHeaderText}>{title} ({n})</Text></View>;
  const sections = sectionsOf(lines).map(({ title, lines: its }) => ({ title, rows: [
    { key: `header-${title}`, draw: () => head(title, its.length) },
    ...its.map((line): Row => ({ key: line.key, draw: () => <ListRow line={line} done={line.done} from={list ? reasonOf(list, line) : null} styles={rows} onToggle={() => onTick(line)} onRemove={() => onRemove(line)} /> })),
  ] }));
  const part = (isChecked: boolean) => sections.filter(({ title }) => (title === 'Checked') === isChecked).flatMap((section) => section.rows);
  const atHome: Row[] = home.length === 0 ? [] : [
    { key: 'home', draw: () => (
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: homeStands }} onPress={() => setHomeOpen(!homeStands)} style={s.homeHead}>
        <View style={s.flex}>
          <Text style={rows.sectionHeaderText}>{`You may have these at home (${home.length})`}</Text>
          {homeStands ? <Text style={s.homeLine}>Tap what you need to buy.</Text> : null}
        </View>
        <Ionicons name={homeStands ? 'chevron-up' : 'chevron-down'} size={18} color={sc.textMuted} />
      </Pressable>
    ) },
    ...(homeStands ? home.map((line): Row => ({ key: `home-${line.key}`, draw: () => (
      <Pressable accessibilityRole="button" accessibilityLabel={`Add ${line.name}`} onPress={() => { void HapticService.selection(); need(client, cupboardKey(line) ?? '', true); }}
        style={({ pressed }) => [rows.itemRow, s.homeRow, pressed && s.pressed]}>
        <View style={rows.checkbox}><View style={s.plus}><Ionicons name="add" size={18} color={sc.accent} /></View></View>
        <View style={rows.itemContent}>
          <Text style={[rows.itemName, s.homeName]}>{line.name}</Text>
          {line.amount ? <Text style={rows.itemMeta}>{line.amount}</Text> : null}
        </View>
      </Pressable>
    ) })) : []),
  ];
  const data = bought ? [...part(true), ...atHome] : [...part(false), ...atHome, ...part(true)];

  return (
    <Screen edges={['top']} scroll={false} {...page} testID="one-list-screen">
      <AndroidKeyboardSpace style={{ backgroundColor: sc.bgPrimary }}>
        <FlatList
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          testID="list-scroll"
          style={{ backgroundColor: sc.bgPrimary }}
          contentContainerStyle={rows.listContent}
          showsVerticalScrollIndicator={false}
          data={data}
          keyExtractor={(row) => row.key}
          renderItem={({ item }) => item.draw()}
          refreshControl={<RefreshControl testID="list-refresh" refreshing={pulling} onRefresh={onRefresh} enabled={!!list} tintColor={sc.accent} />}
          ListHeaderComponent={(
            <View style={{ backgroundColor: sc.surface.forestBand }}>
              <StyleCMasthead title="Shopping list" onBack={() => navigation.goBack()}>
                {tabs}
                {lines.length > 0 ? <View style={s.summary}><StyleCDashes total={lines.length} done={lines.length - left} label={left > 0 ? `${left} to get.` : 'All items checked.'} /></View> : null}
              </StyleCMasthead>
              <StyleCPaper scrolls style={rows.paper}>
                {list ? (
                  <View style={rows.addRow}>
                    <View style={s.add}>
                      <TextInput style={[rows.nameInput, s.addField]} placeholder="Add item…" accessibilityLabel="Add item…" placeholderTextColor={sc.textMuted} value={name} onChangeText={setName}
                        maxLength={200} returnKeyType="done" onSubmitEditing={onAdd} />
                      <Pressable accessibilityRole="button" accessibilityLabel="Add item" accessibilityState={{ disabled: !name.trim(), busy: adding.isPending }} disabled={!name.trim() || adding.isPending} onPress={onAdd} style={s.addTarget}>
                        <View style={[s.addDot, !name.trim() && s.addOff]}>
                          {adding.isPending ? <ActivityIndicator size="small" color={sc.textOnAccent} /> : <Ionicons name="add" size={22} color={sc.textOnAccent} />}
                        </View>
                      </Pressable>
                    </View>
                    {sources && lines.length > 0 && !bought ? <From sources={sources} onTakeOff={onTakeOff} s={s} /> : null}
                    {wait ? <Text style={rows.waitLine}>Your changes are saved on this phone and sync when you reconnect.</Text> : null}
                    {bought ? (
                      <View style={s.block}>
                        <StyleCThumb icon="bag-check-outline" size={72} />
                        <Text style={s.blockTitle}>Everything is bought</Text>
                        <PrimaryButton wrap label="Clear checked" onPress={onClear} haptic={false} style={s.wide} />
                      </View>
                    ) : lines.length === 0 ? (
                      <View style={s.empty}>
                        <StyleCEmpty icon="bag-outline" title="Your shopping list is empty" subtitle="Add food from a recipe, or type it above." />
                        <PrimaryButton wrap label="See recipes" onPress={onRecipes} />
                      </View>
                    ) : null}
                  </View>
                ) : read.isError ? (
                  <View style={rows.errorBlock}>
                    <StyleCNotice>Couldn&apos;t load shopping list.</StyleCNotice>
                    <PrimaryButton label="Try again" onPress={() => void refetch()} disabled={read.isFetching} haptic={false} />
                  </View>
                ) : (
                  <View style={rows.loadingContainer}>
                    <Text style={rows.loadingText}>Loading shopping list…</Text>
                    <StyleCLoadingLines lead="ring" rows={5} />
                  </View>
                )}
              </StyleCPaper>
            </View>
          )}
          ListFooterComponent={checked.length > 0 && !bought ? <TextLink label="Clear checked" tone="accent" align="start" onPress={onClear} style={rows.clearBtn} /> : null}
        />
      </AndroidKeyboardSpace>
      <View style={[rows.toast, { bottom: bottomInset }]} pointerEvents="box-none"><TakenOffToast /></View>
    </Screen>
  );
}

/** Where the food comes from, folded to one line; a single recipe or dish stands as it is. "Take off" takes its food off, the plan stays. */
function From({ sources, onTakeOff, s }: { sources: Sources; onTakeOff: (source: Source) => void; s: Styles }) {
  const { semanticColors: sc } = useTheme();
  const [open, setOpen] = useState(false);
  const { recipes, meals, days } = sources;
  if (recipes.length + meals.length === 0) return null;
  const folds = recipes.length + meals.length > 1;
  const row = (source: Source) => (
    <View key={source.id} style={s.source}>
      <View style={s.sourceWords}>
        <Text style={s.sourceName}>{source.name}</Text>
        {source.line ? <Text style={s.sourceLine}>{source.line}</Text> : null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Take off ${source.name}`} onPress={() => onTakeOff(source)} style={s.takeOff}>
        <Text style={s.link}>Take off</Text>
      </Pressable>
    </View>
  );
  return (
    <View style={s.from}>
      {folds ? (
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={s.fromRow}>
          <Text style={s.fromWords}>{fromWords(sources)}</Text>
          <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={sc.textMuted} />
        </Pressable>
      ) : null}
      {!folds || open ? (
        <>
          {recipes.map(row)}
          {folds && meals.length > 0 ? <Text style={[s.plan, recipes.length > 0 && s.planRule]}>{planWords(days)}</Text> : null}
          {meals.map(row)}
        </>
      ) : null}
    </View>
  );
}

type Styles = ReturnType<typeof makeStyles>;
const makeStyles = (sc: SemanticTokens, fontScale: number) => StyleSheet.create({
  flex: { flex: 1 },
  pressed: { opacity: 0.6 },
  summary: { marginTop: 2 },
  // One field, as it is said: "Paper towels, 2 rolls". The line runs under the field and its button.
  add: { flexDirection: 'row', alignItems: 'flex-end', borderBottomWidth: 1.5, borderColor: sc.textPrimary },
  addField: { flex: 1, flexBasis: 0, width: undefined, minWidth: 0, borderBottomWidth: 0 },
  addTarget: { width: layout.touchMin, height: layout.touchMin, marginBottom: 2, alignItems: 'flex-end', justifyContent: 'center' },
  addDot: { width: 36, height: 36, borderRadius: radius.chip, backgroundColor: sc.accent, alignItems: 'center', justifyContent: 'center' },
  addOff: { opacity: 0.42 },

  from: { paddingTop: 14 },
  fromRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: layout.touchMin },
  fromWords: { ...typography.body, flex: 1, fontSize: 15, lineHeight: 20, color: sc.textMuted },
  source: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  sourceWords: { flex: 1, paddingVertical: 5 },
  sourceName: { ...typography.body, fontSize: 15, lineHeight: 20, color: sc.textPrimary },
  sourceLine: { ...typography.bodySmall, fontSize: 13, lineHeight: 17, color: sc.textMuted },
  plan: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', fontWeight: '500', fontSize: 13, lineHeight: 18, color: sc.textMuted, marginTop: 6, paddingBottom: 2 },
  planRule: { borderTopWidth: StyleSheet.hairlineWidth, borderColor: sc.border, paddingTop: 12 },
  takeOff: { minHeight: layout.touchMin, minWidth: layout.touchMin, justifyContent: 'center' },
  link: { ...typography.body, fontSize: 15, lineHeight: 20, color: sc.accentText, textDecorationLine: 'underline' },

  homeHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: layout.touchMin, marginHorizontal: 24, marginTop: 14, paddingTop: 12, paddingBottom: 4 },
  homeLine: { ...typography.bodySmall, fontSize: 14, lineHeight: 20, color: sc.textMuted, marginTop: 4 },
  homeRow: { minHeight: 48 * fontScale },
  homeName: { paddingVertical: 4 },
  plus: { width: 28, height: 28, borderRadius: radius.chip, borderWidth: 1, borderColor: sc.surface.sageLine, backgroundColor: sc.surface.sage, alignItems: 'center', justifyContent: 'center' },

  block: { alignItems: 'center', gap: 18, paddingTop: 34 },
  blockTitle: { ...typography.h2, fontSize: 27, lineHeight: 32.4, letterSpacing: 0, color: sc.textPrimary, textAlign: 'center' },
  wide: { alignSelf: 'stretch' },
  empty: { paddingBottom: 12 },
});
