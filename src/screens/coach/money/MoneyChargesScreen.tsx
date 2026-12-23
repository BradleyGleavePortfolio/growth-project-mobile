/**
 * S-COACH-MOB-2 — "See all" charges from the Money page, filtered by
 * All / Paid / Failed / Refunded / Disputed, newest first, paged by the server cursor
 * (GET /v1/coach/money/charges). Tap a charge for its fee breakdown.
 * COACH-MONEY-C-M: the green top stays while the rows move under it (K4V3
 * A-26); an empty list is read again when the page comes back to the front.
 */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useTheme } from "../../../theme/ThemeProvider";
import {
  CHARGE_FILTERS,
  coachMoneyApi,
  type ChargeFilter,
  type MoneyCharge,
} from "../../../api/coachMoneyApi";
import {
  describeError,
  type FriendlyError,
} from "../../../lib/coachSetup/errors";
import {
  chargeIsProblem,
  chargeRowLabel,
  chargeStateLabel,
  FILTER_LABEL,
  money,
  movedAwayLine,
  shortDate,
} from "../../../lib/money/moneyCopy";
import { useNetworkStatus } from "../../../hooks/useNetworkStatus";
import { useRefreshOnOpen } from "../../../hooks/useRefreshOnOpen";
import { layout, typography } from "../../../theme/tokens";
import SetupNotice from "../../../components/coach/setup/SetupNotice";
import type { SettingsStackParamList } from "../../../navigation/CoachNavigator";
import { makeStyles } from "./MoneyScreen";
import { LARGE_TEXT, MoneyTop, StillBar } from "./moneyStyleC";

type Props = NativeStackScreenProps<
  SettingsStackParamList,
  "CoachMoneyCharges"
>;

const EMPTY: Record<ChargeFilter, string> = {
  all: "No charges yet.",
  paid: "No paid charges yet.",
  failed: "No failed payments. Good news.",
  refunded: "No refunds or chargebacks.",
  disputed: "No disputed charges.",
};

export default function MoneyChargesScreen({ navigation, route }: Props) {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  const { width, fontScale } = useWindowDimensions();
  const largeText = fontScale > LARGE_TEXT;
  const { isOnline } = useNetworkStatus();
  const [filter, setFilter] = useState<ChargeFilter>(
    route.params?.filter ?? "all",
  );
  // A refund or dispute link that reaches this list while it is open swaps
  // its params in place: follow them and read the list again, also when it
  // already shows that filter (m#1088 LS C2, LO B2). A chip the coach picks
  // holds until new params arrive; a tab press or Back keeps the params.
  const [link, setLink] = useState({ params: route.params, n: 0 });
  if (link.params !== route.params) {
    setLink({ params: route.params, n: link.n + 1 });
    setFilter(route.params?.filter ?? "all");
  }
  const [items, setItems] = useState<MoneyCharge[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<FriendlyError | null>(null);
  const seq = useRef(0);

  const load = useCallback(
    async (reset: boolean) => {
      const mine = ++seq.current;
      setLoading(true);
      setError(null);
      try {
        const page = await coachMoneyApi.charges(filter, {
          cursor: reset ? null : cursor,
          limit: 20,
        });
        if (mine !== seq.current) return;
        setItems((prev) => (reset ? page.charges : [...prev, ...page.charges]));
        setCursor(page.nextCursor);
        setDone(page.nextCursor === null);
      } catch (err) {
        if (mine !== seq.current) return;
        setError(describeError(err, "load your charges"));
      } finally {
        if (mine === seq.current) setLoading(false);
      }
    },
    [filter, cursor],
  );

  useEffect(() => {
    setItems([]);
    setCursor(null);
    setDone(false);
    void load(true);
    // Reload only when the filter changes or a new link arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, link.n]);

  // The page stays open under another tab: with nothing on it, coming back
  // reads again before "No charges yet." is said again. Rows stay as they are.
  useRefreshOnOpen(() => {
    if (done && !loading && !error && items.length === 0) void load(true);
  });

  // The five filters stand in one row wider than a phone: the picked one comes into view.
  const chipRow = useRef<ScrollView>(null);
  const [places, setPlaces] = useState<Partial<Record<ChargeFilter, { x: number; width: number }>>>({});
  const picked = places[filter];
  useEffect(() => {
    if (picked) chipRow.current?.scrollTo({ x: Math.max(0, picked.x - (width - picked.width) / 2), animated: false });
  }, [picked, width]);

  return (
    <View ph-no-capture style={styles.page} testID="money-charges-screen">
      <View style={own.head}>
        <MoneyTop title="Charges">
          {!isOnline ? (
            <View style={styles.offline} accessibilityRole="alert">
              <Text style={styles.offlineTitle}>You are offline</Text>
              <Text style={styles.offlineBody}>
                Connect to the internet to load more charges.
              </Text>
            </View>
          ) : null}
          <ScrollView
            ref={chipRow}
            horizontal
            showsHorizontalScrollIndicator={false}
            style={own.bleed}
            contentContainerStyle={own.chipRow}
            accessibilityRole="tablist"
            accessibilityLabel="Filter charges"
          >
            {CHARGE_FILTERS.map((f) => (
              <TouchableOpacity
                key={f}
                onPress={() => setFilter(f)}
                onLayout={({ nativeEvent: { layout: at } }) =>
                  setPlaces((prev) => ({ ...prev, [f]: { x: at.x, width: at.width } }))
                }
                style={[styles.chip, f === filter && styles.chipOn]}
                accessibilityRole="tab"
                accessibilityState={{ selected: f === filter }}
                accessibilityLabel={FILTER_LABEL[f]}
                testID={`money-filter-${f}`}
              >
                <Text
                  style={[styles.chipText, own.chipText, f === filter && styles.chipTextOn]}
                >
                  {FILTER_LABEL[f]}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </MoneyTop>
      </View>
      <FlatList
        data={items}
        keyExtractor={(c) => c.id}
        contentContainerStyle={own.list}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (!loading && !done && !error && items.length > 0) void load(false);
        }}
        renderItem={({ item: ch }) => (
          <TouchableOpacity
            style={[styles.row, largeText && styles.rowDown]}
            onPress={() =>
              navigation.navigate("CoachMoneyCharge", { chargeId: ch.id })
            }
            accessibilityRole="button"
            accessibilityLabel={chargeRowLabel(ch)}
            testID={`money-charges-row-${ch.id}`}
          >
            <View style={largeText ? null : styles.rowText}>
              <Text style={styles.rowTitle}>{ch.client.name}</Text>
              <Text style={styles.rowSub}>
                {[ch.packageName, shortDate(ch.createdAt)]
                  .filter(Boolean)
                  .join(", ")}
              </Text>
              {movedAwayLine(ch) ? (
                <Text style={styles.rowSub}>{movedAwayLine(ch)}</Text>
              ) : null}
            </View>
            <View style={largeText ? null : styles.chargeRowEnd}>
              <Text style={styles.rowAmount}>
                {money(ch.amountCents, ch.currency)}
              </Text>
              <Text
                style={[
                  styles.rowSub,
                  !largeText && styles.rowEndText,
                  chargeIsProblem(ch) && styles.problem,
                ]}
              >
                {chargeStateLabel(ch)}
              </Text>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          loading ? (
            <View accessible accessibilityRole="progressbar" accessibilityLabel="Loading charges">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <View key={i} style={[styles.row, own.stillRow]}>
                  <View style={own.stillWords}>
                    <StillBar onWhite width="45%" height={14} />
                    <StillBar onWhite width="75%" height={10} />
                  </View>
                  <StillBar onWhite width={64} height={14} />
                </View>
              ))}
            </View>
          ) : !error ? (
            <View style={[styles.card, own.under]}>
              <Text style={styles.body} testID="money-charges-empty">
                {EMPTY[filter]}
              </Text>
            </View>
          ) : null
        }
        ListFooterComponent={
          <View>
            {loading && items.length > 0 ? (
              <ActivityIndicator
                style={own.under}
                color={sc.accent}
                accessibilityLabel="Loading charges"
              />
            ) : null}
            {error ? (
              <View style={own.notice}>
                <SetupNotice
                  card
                  error={error}
                  onRetry={() => void load(items.length === 0)}
                  testID="money-charges-screen-error"
                />
              </View>
            ) : null}
          </View>
        }
      />
    </View>
  );
}

const own = StyleSheet.create({
  head: { paddingHorizontal: layout.gutter },
  // The row runs to both edges of the page.
  bleed: { marginHorizontal: -layout.gutter, marginTop: 8, flexGrow: 0 },
  chipRow: { paddingHorizontal: layout.gutter, gap: 8 },
  chipText: { ...typography.bodyMd },
  list: { paddingHorizontal: layout.gutter, paddingBottom: 48 },
  under: { marginTop: 16 },
  notice: { marginTop: 8 },
  stillRow: { justifyContent: "space-between" },
  stillWords: { flex: 1, gap: 8 },
});
