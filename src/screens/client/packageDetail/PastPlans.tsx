/**
 * PLAN-FILES-DOOR-M: "Past plans", the door to files a client was given with a plan that has no card on the page: it
 * ended, was refunded, is no longer on sale, or the coach is gone (owner #162-2, #COACH-GONE-FILES). One quiet row for
 * each plan of which something was delivered; no status, no money, no button to buy. It says nothing while it reads
 * and nothing when a read fails: what stood there stays, and the page's own reads ask again.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { clientPaymentsApi, type ClientPurchase } from '../../../api/clientPaymentsApi';
import { listClientPlans } from '../../../lib/packagePayment';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { buyerStatusOf } from '../deliverables/dropRow';
import { PaySection, payText } from './PayPage';

export const PLAN_FILES_COPY = { door: "View what's included", past: 'Past plans' };

/** A checkout that was left, failed or ran out: nothing was paid, so nothing was given. */
const NEVER_PAID = ['pending', 'payment_failed', 'expired', 'incomplete', 'incomplete_expired'];

const boughtOn = (p: ClientPurchase) =>
  new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * The names of plans that are neither renewing nor on sale. The server's list of purchases carries no name. Its
 * receipts do, though not for which purchase: so a name counts only when all receipts are here and every one of that
 * amount has the same name.
 */
async function namesFromReceipts(rows: ClientPurchase[], paid: ClientPurchase[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const read = rows.length ? await clientPaymentsApi.getReceipts() : null;
  if (!read?.ok || read.data.next_cursor) return names;
  for (const p of rows) {
    // Another plan was paid with this amount too: a receipt of that amount may be its own.
    if (paid.some((o) => o.package_id !== p.package_id && o.currency === p.currency && [o.first_charge_cents, o.amount_cents].includes(p.first_charge_cents ?? undefined))) continue;
    const same = read.data.receipts.filter((r) => r.amount_cents !== null && r.amount_cents === p.first_charge_cents && r.currency === p.currency);
    const name = same[0]?.plan_name;
    if (name && same.every((r) => r.plan_name === name)) names.set(p.id, name);
  }
  return names;
}

type Row = { id: string; name: string | null; day: string };

/** null: not known now, because a read failed. `cards`: see PastPlans. */
async function readPastPlans(cards: string[] | null, drawn: Row[]): Promise<Row[] | null> {
  const bought = await clientPaymentsApi.getPurchases();
  if (!bought.ok) return null;
  const paid = bought.data.filter((p) => !NEVER_PAID.includes(p.status) && !cards?.includes(p.id));
  if (!paid.length) return [];
  const [plans, onSale, files] = await Promise.all([
    listClientPlans(), clientPaymentsApi.getPackages(), Promise.all(paid.map((p) => clientPaymentsApi.getPurchaseDrops(p.id))),
  ]);
  const planOf = (p: ClientPurchase) => plans.find((x) => x.purchaseId === p.id);
  const given = paid.filter((p, i) => {
    // A renewing plan that runs has its card in Your plans, also when that list did not load a moment ago.
    if (cards && (planOf(p)?.state ?? 'ended') !== 'ended') return false;
    const read = files[i];
    return read.ok ? read.data.some((d) => buyerStatusOf(d) === 'delivered') : drawn.some((r) => r.id === p.id);
  });
  const known = (p: ClientPurchase) =>
    planOf(p)?.packageName || (onSale.ok && onSale.data.find((x) => x.id === p.package_id)?.name) || null;
  const paidFor = await namesFromReceipts(given.filter((p) => !known(p)), bought.data.filter((p) => !NEVER_PAID.includes(p.status)));
  return given.map((p) => ({ id: p.id, name: known(p) ?? paidFor.get(p.id) ?? drawn.find((r) => r.id === p.id)?.name ?? null, day: boughtOn(p) }));
}

export function PastPlans({ cards, reloadKey, onOpen }: {
  /** The purchases that have a card on this page; null on a page without plan cards (no coach): then every plan is a row. */
  cards: string[] | null;
  /** Another number reads again. */
  reloadKey: number;
  onOpen: (purchaseId: string, name: string | null) => void;
}): React.ReactElement | null {
  const { semanticColors: sc } = useTheme();
  const [rows, setRows] = useState<Row[]>([]);
  const drawn = React.useRef(rows);
  const cardKey = cards && cards.join(' ');
  useEffect(() => {
    let live = true;
    readPastPlans(cardKey === null ? null : cardKey.split(' '), drawn.current).then(
      (next) => { if (live && next) { drawn.current = next; setRows(next); } },
      () => undefined,
    );
    return () => { live = false; };
  }, [cardKey, reloadKey]);

  const shown = rows.filter((r) => !cards?.includes(r.id));
  if (!shown.length) return null;
  return (
    <View style={s.group} testID="past-plans">
      <PaySection header>{PLAN_FILES_COPY.past}</PaySection>
      {shown.map((r) => (
        <TouchableOpacity key={r.id} style={[s.row, { borderBottomColor: sc.border }]} onPress={() => onOpen(r.id, r.name)}
          accessibilityRole="button" accessibilityLabel={`${PLAN_FILES_COPY.door}, ${r.name ?? r.day}`} testID={`past-plan-${r.id}`}>
          <View style={s.words}>
            <Text style={[s.name, { color: sc.textPrimary }]}>{r.name ?? r.day}</Text>
            <Text style={[payText.small, { color: sc.accentText }]}>{PLAN_FILES_COPY.door}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={sc.textPrimary} />
        </TouchableOpacity>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  group: { marginBottom: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: layout.rowMinHeight, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  words: { flex: 1, gap: 2 },
  name: { ...typography.bodyMd, lineHeight: 22, letterSpacing: 0 },
});
