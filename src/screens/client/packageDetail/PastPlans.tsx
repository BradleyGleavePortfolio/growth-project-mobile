/**
 * PLAN-FILES-DOOR-M: "Your other plans", the door to files a client was given with a plan that has no card on the page: it
 * ended, was refunded, is no longer on sale, or the coach is gone (owner #162-2, #COACH-GONE-FILES). One quiet row for
 * each plan with files, delivered or still to come; no status, no money, no button to buy. It says nothing while it reads
 * and nothing when a read fails: what stood there stays, and the page's own reads ask again.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { clientPaymentsApi, type ClientCoachPackage, type ClientPurchase } from '../../../api/clientPaymentsApi';
import { makeStyles as yourPlansStyles, YOUR_PLANS_COPY } from '../../../components/purchase/YourPlansPanel';
import { listClientPlans, type ClientPlan } from '../../../lib/packagePayment';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { nothingListed } from '../deliverables/dropRow';
import { payText } from './PayPage';

export const PLAN_FILES_COPY = { door: "View what's included", other: 'Your other plans' };

/** A checkout that was left, failed or ran out, or waits for a yes to its terms: nothing was paid, so nothing was given. */
const NEVER_PAID = ['pending', 'pending_consent', 'payment_failed', 'expired', 'incomplete', 'incomplete_expired', 'revoked', 'canceled'];

const boughtOn = (p: ClientPurchase) =>
  new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** `listed`: whether the files page lists something for a plan, or could not be read. Left out: no answer yet. */
type PlanFiles = { paid: ClientPurchase[]; listed: Record<string, boolean>; person?: number };
const NOTHING: PlanFiles = { paid: [], listed: {} };
/** The plans that were paid for, and which of them have a door. A first read of a list that failed leaves the door; a later one changes nothing. */
export function usePlanFiles(reloadKey: number, person: number): PlanFiles {
  const [files, setFiles] = useState(NOTHING);
  useEffect(() => {
    let live = reloadKey > 0;
    const read = async () => {
      const bought = await clientPaymentsApi.getPurchases();
      if (!bought.ok || !live) return;
      const paid = bought.data.filter((p) => !NEVER_PAID.includes(p.status));
      setFiles((was) => ({ paid, person, listed: was.person === person ? was.listed : {} }));
      await Promise.all(paid.map(async ({ id }) => {
        const list = await clientPaymentsApi.getPurchaseDrops(id);
        if (live) setFiles((was) => ({ ...was, listed: { ...was.listed, [id]: list.ok ? !nothingListed(list) : was.listed[id] ?? true } }));
      }));
    };
    if (live) read().catch(() => undefined);
    return () => { live = false; };
  }, [reloadKey, person]);
  return files.person === person ? files : NOTHING;
}

/**
 * The names of plans that are neither renewing nor on sale. The server's list of purchases carries no name. Its
 * receipts do, though not for which purchase: so a name counts only when all receipts are here and every one of that
 * amount has the same name, and no other plan that was paid for cost the same.
 */
async function namesFromReceipts(rows: ClientPurchase[], paid: ClientPurchase[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  const read = rows.length ? await clientPaymentsApi.getReceipts() : null;
  if (!read?.ok || read.data.next_cursor || read.data.receipts.some((r) => r.amount_cents === null)) return names;
  for (const p of rows) {
    const mine = p.first_charge_cents ?? null;
    if (paid.some((o) => o.package_id !== p.package_id && (o.amount_cents === mine || (o.first_charge_cents ?? mine) === mine))) continue;
    const same = read.data.receipts.filter((r) => r.amount_cents === mine && r.currency === p.currency);
    const name = same[0]?.plan_name;
    if (name && same.every((r) => r.plan_name === name)) names.set(p.id, name);
  }
  return names;
}

type Row = { id: string; name: string | null; day: string };

/** Shows each row as soon as its name is known; an answer that is slow or fails holds back only the rows it may name. */
async function readPastPlans(paid: ClientPurchase[], onSale: ClientCoachPackage[], cards: string[] | null, drawn: Row[], show: (rows: Row[]) => void): Promise<void> {
  if (paid.every((p) => cards?.includes(p.id))) return show([]);
  let plans: ClientPlan[] | null = null; // the renewing ones: no answer yet, or none
  const receipts = new Map<string, string | null>(); // null: they do not name it either, so its day stands
  const was = (p: ClientPurchase) => drawn.find((r) => r.id === p.id);
  const planOf = (p: ClientPurchase) => plans?.find((x) => x.purchaseId === p.id);
  const known = (p: ClientPurchase) =>
    planOf(p)?.packageName || onSale.find((x) => x.id === p.package_id)?.name || was(p)?.name || receipts.get(p.id) || null;
  const once = (p: ClientPurchase) => p.billing_type === 'one_time';
  // A renewing plan that runs has its card in Your plans: beside the cards it is a row only once that list says that it ended.
  const stand = () => paid.filter((p) =>
    !cards || cards.includes(p.id) || once(p) || (plans ? (planOf(p)?.state ?? 'ended') === 'ended' : !!was(p)));
  const draw = () => show(stand().filter((p) => known(p) || was(p) || receipts.has(p.id)).map((p) => ({ id: p.id, name: known(p), day: boughtOn(p) })));
  const askReceipts = async (rows: ClientPurchase[]) => {
    const open = rows.filter((p) => !known(p) && !receipts.has(p.id) && !cards?.includes(p.id));
    const names = await namesFromReceipts(open, paid);
    open.forEach((p) => receipts.set(p.id, names.get(p.id) ?? null));
    draw();
  };
  draw();
  await Promise.all([askReceipts(paid.filter(once)), listClientPlans().then((list) => { plans = list; draw(); }, () => undefined)]);
  await askReceipts(stand());
}

export function PastPlans({ files: { paid, listed }, onSale, cards, titled, onOpen }: {
  files: PlanFiles;
  onSale: ClientCoachPackage[]; // the page's own list; it is read before the files
  /** The purchases that have a card on this page; null on a page without plan cards (no coach): then every plan is a row. */
  cards: string[] | null;
  titled: boolean; // "Your plans" stands above
  onOpen: (purchaseId: string, name: string | null) => void;
}): React.ReactElement | null {
  const { semanticColors: sc, tokens } = useTheme();
  const [rows, setRows] = useState<Row[]>([]);
  const drawn = React.useRef(rows);
  const sale = React.useRef(onSale);
  sale.current = onSale;
  const cardKey = cards && cards.join(' ');
  useEffect(() => {
    let live = true;
    readPastPlans(paid, sale.current, cardKey === null ? null : cardKey.split(' '), drawn.current,
      (next) => { if (live) { drawn.current = next; setRows(next); } }).catch(() => undefined);
    return () => { live = false; };
  }, [cardKey, paid, titled]); // `titled`: "Your plans" was read at last, so its plans can be read here too

  const ready = rows.filter((r) => listed[r.id] && !cards?.includes(r.id));
  const order = React.useRef<string[]>([]); // a row that comes later stands under the others, so none moves under a finger
  order.current = [...new Set([...order.current, ...ready.map((r) => r.id)])];
  const shown = order.current.flatMap((id) => ready.filter((r) => r.id === id));
  const says = (r: Row) => (!r.name ? r.day : rows.some((o) => o !== r && o.name === r.name && (cards?.includes(o.id) || shown.includes(o))) ? `${r.name}, ${r.day}` : r.name);
  if (!shown.length) return null;
  return (
    <View style={s.group} testID="past-plans">
      <Text style={yourPlansStyles(sc, tokens).title} accessibilityRole="header">{cards && (titled || cards.length) ? PLAN_FILES_COPY.other : YOUR_PLANS_COPY.title}</Text>
      {shown.map((r) => (
        <TouchableOpacity key={r.id} style={[s.row, { borderBottomColor: sc.border }]} onPress={() => onOpen(r.id, r.name)}
          accessibilityRole="button" accessibilityLabel={`${PLAN_FILES_COPY.door}, ${says(r)}`} testID={`past-plan-${r.id}`}>
          <View style={s.words}>
            <Text style={[s.name, { color: sc.textPrimary }]}>{says(r)}</Text>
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
