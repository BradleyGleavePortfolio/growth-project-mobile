/**
 * The coach Home (spec #688 6295886580, Style A of planning/MOCKUP3/HOME3), behind featureFlags.coachHomeV11. Hero:
 * date, bell, gear, setup checklist until done, "{n} wins this week" with one win in turn (opens the wins list), tiles,
 * the day's rings. Page (NEEDS-YOU-M, GOAL planning/MOCKUP3/NEEDS-YOU-R2, owner #197-E5): Needs you first, always above
 * Roman, with an open safety alert folded in (gold edge, #197-E3) and no Open alerts row; the push ask and brief;
 * Roman, whose tiles include the workout changes waiting (counted once); Business; Clients rows. Only real numbers: a
 * server without b#1123's `home` gets the hero and tiles from the overview, and no rings.
 */
import React, { useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { forestPop, layout, radius, typography } from '../../../theme/tokens';
import { FitText } from '../../../ui/text/FitText';
import { useScreenInsets } from '../../../ui';
import { useStatusBarBandWhile } from '../../../components/StatusBarBand';
import { QuietError, QuietLoading, loadFailureMessage } from '../../../ui/states/QuietStates';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { rosterDisplayName } from '../../../utils/coach/clientRoster';
import { formatCount } from '../../../components/home/rings/homeRings';
import type { CoachHomeSources } from '../command-center/coachHomeSources';
import { dateOverline, heroAmount, monthOverline, paceLine, payoutWords, retentionPct } from '../command-center/coachHomeCopy';
import { hasMonthMoney } from '../command-center/CoachHomeSections';
import { DayRing, EYEBROW, LinkRow, MiniTile, SEMI, styleA, useCardStyles } from './HomeParts';
import { HomeSheet, reachOutAsk, type DraftAsk, type SheetList } from './DraftSheets';
import { firstWord, ringSpecs, ringsCaption, winLine, winsHeadline, type HomeWin } from './homeDay';
import { useCoachHomeV11 } from './useCoachHomeV11';
import { WinTurn, useWinFade, useWinTurn } from './WinTurn';
import { usePlanEnded } from './planEndedData';
import { needsLead } from '../../../utils/coach/needsYou';
import { featureFlags } from '../../../config/featureFlags';
import { safetyGold } from '../../../theme/safetyGold';
import { PlanEndedHomeRow, PlanEndedList } from './PlanEnded';
import { NewClientsCard, NewClientsList } from './NewClients';
import RomanDisclosure from '../../../components/roman/RomanDisclosure';
import { ROMAN_DISCLOSURE } from '../../../components/roman/romanVoice';
import { RomanMark } from './RomanMark';
import { UnpaidCard } from './UnpaidCard';
import { Place, asTall, heard, useHeld, useKeptPlaces } from './keptPlaces';
import { draftChips } from '../romanDraftsCount';

/** Reach-outs: the ring's goal is at most five of the at-risk set (b#1123), so the sheet offers its five most urgent. */
const REACH_ROWS = 5;

type Go = () => void;
interface Props {
  onOpenNeedsYou: Go; onOpenClients: Go; onOpenStreaks: Go; onOpenMoney: Go; onOpenDrafts: Go; onOpenNotifications: Go; onOpenSettings: Go;
  /** Only when Roman's coach chat is on. */
  onAskRoman?: Go;
  /** The setup checklist (CoachHomeCards 'setup'), on the hero until setup is done. */
  setup?: React.ReactNode;
  /** The push ask and brief (CoachHomeCards 'below'); `zero`: no clients, so no brief (#161-16, ruling 6296068749). */
  belowHero?: (zero: boolean) => React.ReactNode;
  sources?: CoachHomeSources;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default function CoachHomeV11(p: Props) {
  const { colors, semanticColors: sc } = useTheme();
  const cs = useCardStyles();
  const { top, bottom } = useScreenInsets();
  const bigText = useWindowDimensions().fontScale > 1.15; // no win line, Approve over the kinds: on the first screen (LS B2)
  const { data, dayWhole, blockList, reload, retryMonth, retryRoster, retryDrafts, focused } = useCoachHomeV11(p.sources, undefined, featureFlags.clientPathCopilot);
  useStatusBarBandWhile(forestPop.deep, focused); // YOU-TOP-BAND-M: the hero's green behind the clock
  const [ask, setAsk] = useState<DraftAsk | null>(null);
  const [list, setList] = useState<'wins' | 'reach' | null>(null);
  const planEnded = usePlanEnded(blockList);
  const [ended, setEnded] = useState(false); // the plan-ended list, over the Home
  const [freshOpen, setFreshOpen] = useState(false); // the new clients' list, over the Home (NEW-CLIENTS)
  const { kept, keep } = useKeptPlaces(); // CALM-LOAD: what comes finds its place
  const dayHeld = useHeld(kept, keep, 'day', dayWhole && !!data.overview);
  const romanHeld = useHeld(kept, keep, 'roman', data.draftsState === 'ok');
  const away = !focused || data.refreshing;
  const o = data.overview;
  const home = data.home;
  const roster = o?.roster_size ?? 0;
  const rosterN = formatCount(roster);
  const items = home?.wins.items ?? [];
  // Paused while another tab is in front (LO C2), and at 130 % text, where no win line is drawn.
  const { turn, still, calm } = useWinTurn(focused && !bigText ? items.length : 0);
  const newest = items.slice(0, 3); // the newest three take turns (spec item 2), each a cross-fade (#167-1)
  const win = newest.length > 0 ? newest[turn % newest.length] : undefined;
  // What the win line draws: nothing until the wins hero is up (Loading, an error, no clients) or for a win at 130 %.
  const line = !o || roster === 0 || !home || (win && bigText) ? undefined : win ?? null;
  const fade = useWinFade(line, focused, calm, (
    <Text style={s.onDeepMuted}>{(home?.wins.count ?? 0) === 0 ? 'Wins show here as your clients hit them.' : 'Pull down to see them.'}</Text>
  ));
  const bell = data.unreadNotifications;
  const rings = home?.rings ? ringSpecs(home.rings) : null;
  const retention = retentionPct(data.ltv);
  const monthOk = data.month.kind === 'ok' ? data.month.summary : null;

  const askWin = (w: HomeWin) => setAsk({ clientName: w.client_name, about: `A congratulations for ${firstWord(w.client_name)}: ${winLine(w)}.`, request: w.draft });
  const winLabel = (w: HomeWin) => `${winLine(w)}. Ask Roman to congratulate ${firstWord(w.client_name)}`;
  const reach = (data.reachOuts ?? []).slice(0, REACH_ROWS);
  const reached = new Set(home?.rings?.reach_outs.contacted_ids ?? []); // REACHED-TODAY: an older server marks none
  const sheetList: SheetList | null = list === 'wins'
    ? { title: 'Wins this week', rows: items.map((w) => ({ id: w.id, title: winLine(w), label: winLabel(w), onPick: () => askWin(w) })) }
    : list === 'reach'
      ? { title: 'Reach-outs', rows: reach.map((r) => {
        const mark = reached.has(r.user_id) ? 'Reached out today' : undefined;
        const title = `Reach out to ${r.display_name}?`;
        return { id: r.user_id, title, line: r.top_factor, mark, label: mark ? `${title} ${mark}` : title, onPick: () => setAsk(reachOutAsk(r)) };
      }) }
      : null;
  const tap = (go: () => void) => () => { void HapticService.softImpact(); go(); };

  const hero = (() => {
    if (!o && data.overviewFailed) {
      return (
        <View style={s.heroBlock}>
          <Text style={s.onDeep}>Your numbers did not load.</Text>
          <Pressable style={s.retry} onPress={() => void reload(false)} accessibilityRole="button" accessibilityLabel="Try again" testID="home-retry">
            <Text style={s.retryText}>Try again</Text>
          </Pressable>
        </View>
      );
    }
    if (!o) return <View style={s.heroBlock} accessible accessibilityLabel="Loading" testID="home-loading"><Text style={s.onDeepMuted}>Loading your day</Text></View>;
    if (roster === 0) {
      return (
        <View style={s.heroBlock} testID="home-hero-zero">
          <View style={s.heroLine}><Text style={s.heroValue}>0</Text><Text style={s.heroUnit}>clients · None yet</Text></View>
          <View style={s.bar} />
        </View>
      );
    }
    if (home) {
      const h = winsHeadline(home.wins.count);
      return (
        <Pressable
          style={({ pressed }) => [s.heroBlock, pressed && s.pressed]} disabled={!win} onPress={tap(() => setList('wins'))} testID="home-wins-all"
          accessibilityRole={win ? 'button' : 'header'} accessibilityLabel={`${h.value} ${h.unit}${win ? '. See all' : ''}`}
        >
          <View style={s.heroLine} testID="home-hero-wins">
            <Text style={s.heroValue} maxFontSizeMultiplier={1.15}>{h.value}</Text><Text style={s.heroUnit}>{h.unit}</Text>
            {win ? <Ionicons name="chevron-forward" size={22} color={forestPop.onDeepMuted} /> : null}
          </View>
          <WinTurn
            wins={still && win ? [win] : newest} fade={fade} // nothing turns: the row fits the one win (LO C2)
            line={(w, id) => <Text style={s.winText} numberOfLines={2} testID={id}>{winLine(w)}</Text>}
          />
        </Pressable>
      );
    }
    // No `home` from this server: the overview's own figure, as the Home drew it before (no new number).
    const share = Math.min(1, o.active_today / roster);
    return (
      <View style={s.heroBlock} testID="home-hero-today">
        <View style={s.heroLine}>
          <Text style={s.heroValue}>{formatCount(o.active_today)}</Text><Text style={s.heroUnit}>of {rosterN}</Text>
          <Text style={s.heroRight}>CHECKED IN TODAY</Text>
        </View>
        <View style={s.bar}><View style={[s.barFill, { width: `${share * 100}%` }]} /></View>
      </View>
    );
  })();

  const tiles = o && roster > 0 ? (
    <View style={s.tiles} testID="home-tiles">
      {home ? <MiniTile value={formatCount(o.active_today)} label={`of ${rosterN} checked in today`} testID="home-tile-active" /> : null}
      {retention ? <MiniTile value={retention} label="stayed · this month" testID="home-tile-stayed" /> : null}
    </View>
  ) : null;

  const needsTile = (() => {
    const a = data.areas;
    const n = a.total;
    const gold = a.safety.length > 0; // an open safety alert folds in here: gold edge and ring, its row first (#197-E5)
    const box = (value: string | null) => (
      <View style={gold ? s.needsRing : null} testID={gold ? 'home-needs-ring' : undefined}>
        <View style={s.needsBox}>
          {value === null ? <Ionicons name="people-outline" size={30} color={forestPop.leaf} /> : <FitText style={s.needsNum} room={52}>{value}</FitText>}
        </View>
      </View>
    );
    const safetyMark = (
      <Text style={[s.bold, { color: safetyGold.text }]} testID="home-needs-safety">
        <Ionicons name="shield-outline" size={14} color={safetyGold.text} />{' Safety alert'}
      </Text>
    );
    const rosterHeld = data.rosterState === 'error' ? (
      <View style={cs.card}><QuietError layout="inline" message="Who needs you could not load." onRetry={retryRoster} testID="home-needs-error" /></View>
    ) : data.rosterState === 'loading' ? (
      <View style={[cs.card, asTall(kept?.needs)]}><QuietLoading label="Loading who needs you" rows={1} testID="home-needs-loading" /></View>
    ) : null;
    const alertsHeld = data.alertsState === 'error' ? (
      <View style={cs.card}><QuietError layout="inline" message="Alerts did not load. Pull down to try again." onRetry={() => void reload(false)} testID="home-needs-alerts-error" /></View>
    ) : data.alertsState === 'loading' ? (
      <View style={[cs.card, asTall(kept?.needs)]}><QuietLoading label="Loading who needs you" rows={1} testID="home-needs-loading" /></View>
    ) : null;
    const held = rosterHeld || alertsHeld;
    // A verified safety alert never waits on another counted read: its gold lead and tap stay without a partial
    // total, while each failed read's existing error/retry stays visible under it.
    if (gold && (held || data.rosterState === 'off')) {
      const name = a.safety[0].client_name;
      return (
        <>
          <Pressable
            style={({ pressed }) => [cs.card, s.needs, s.needsGold, pressed && s.pressed]} onPress={tap(p.onOpenNeedsYou)}
            accessibilityRole="button" accessibilityLabel={`Needs you. ${name}, Safety alert`} testID="home-needs"
          >
            {box(null)}
            <View style={s.grow}>
              <Text style={cs.title}>Needs you</Text>
              <Text style={[cs.body, s.small]} testID="home-needs-lead"><Text style={s.bold}>{name}</Text>{' · '}{safetyMark}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
          </Pressable>
          {rosterHeld}
          {data.alertsState === 'error' || !rosterHeld ? alertsHeld : null}
        </>
      );
    }
    if (held) return <>{rosterHeld}{data.alertsState === 'error' || !rosterHeld ? alertsHeld : null}</>;
    if (o && roster === 0 && !gold) {
      return (
        <View style={[cs.card, s.needs]} {...heard(keep, 'needs')} testID="home-needs">
          {box('0')}
          <View style={s.grow}><Text style={cs.title}>Needs you, 0</Text><Text style={cs.body}>Clients who need you show here, most urgent first.</Text></View>
        </View>
      );
    }
    const lead = needsLead(a);
    const off = data.rosterState === 'off';
    const leadName = !lead ? '' : lead.kind === 'client' ? rosterDisplayName(lead.row.client) : lead.name;
    const leadText = !lead ? '' : lead.kind === 'safety' ? 'Safety alert' : lead.kind === 'alert' ? lead.text : lead.row.reason.text;
    const more = n > 1 ? `, and ${n - 1} more` : '';
    const split = `Attention ${a.attention}, Routine ${a.routineCount}`;
    const label = off && !gold ? 'Needs you. Open the list' : n === 0 ? 'Needs you, 0. Nobody needs you right now'
      : `Needs you, ${n}. ${leadName}, ${leadText.replace(/\.$/, '')}${more}. ${split}`;
    return (
      <Pressable
        style={({ pressed }) => [cs.card, s.needs, gold && s.needsGold, pressed && s.pressed]} onPress={tap(p.onOpenNeedsYou)}
        accessibilityRole="button" accessibilityLabel={label} testID="home-needs" {...heard(keep, 'needs')}
      >
        {box(off && !gold ? null : String(n))}
        <View style={s.grow}>
          <Text style={cs.title}>{off && !gold ? 'Needs you' : `Needs you, ${n}`}</Text>
          {off && !gold ? <Text style={cs.body}>Open the list</Text> : n === 0 || !lead ? <Text style={cs.body}>Nobody needs you right now.</Text> : (
            <Text style={[cs.body, s.small]} testID="home-needs-lead">
              <Text style={s.bold}>{leadName}</Text>{' · '}
              {lead.kind === 'safety' ? safetyMark : leadText}
              {n > 1 ? <Text style={s.bold}>{`  +${n - 1} more`}</Text> : null}
            </Text>
          )}
          {n > 0 && !(off && !gold) ? (
            <Text style={[cs.body, s.small, s.split]} testID="home-needs-split">
              {'Attention '}<Text style={s.bold}>{a.attention}</Text>{'    Routine '}<Text style={s.bold}>{a.routineCount}</Text>
            </Text>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
      </Pressable>
    );
  })();

  const roman = (() => {
    const n = data.draftsWaiting;
    // DRAFTS-COUNT-M: the one chip list, which the Messages card draws too (#197-E5: the workout changes are tiles here).
    const chips = draftChips(data.draftKinds).map((c) => [c.count, c.label] as const);
    const approve = n > 0 ? (
      <Pressable
        onPress={() => { void HapticService.mediumImpact(); p.onOpenDrafts(); }} accessibilityRole="button"
        accessibilityLabel={`Approve Roman's drafts, ${n}`} testID="home-drafts"
        style={({ pressed }) => [s.approve, { backgroundColor: sc.accent }, pressed && s.pressed]}
      >
        <Text style={[s.approveText, { color: sc.textOnAccent }]} maxFontSizeMultiplier={1.3}>{"Approve Roman's drafts\u00a0→"}</Text>
        <View style={s.approveBadge}><Text style={s.approveBadgeText} maxFontSizeMultiplier={1.2}>{n}</Text></View>
      </Pressable>
    ) : null;
    const ask = p.onAskRoman ? ( // beside the title while drafts wait (first-screen fold, LS B2); last row otherwise
      <Pressable style={s.askRoman} onPress={tap(p.onAskRoman)} accessibilityRole="button" accessibilityLabel={`Ask Roman. ${ROMAN_DISCLOSURE}`} testID="home-ask-roman">
        <Text style={[cs.strong, s.small, { color: sc.accentText }]}>Ask Roman</Text>
      </Pressable>
    ) : null;
    const askUp = n > 0 && !bigText;
    return (
      <View style={[cs.card, data.draftsState === 'loading' && { minHeight: romanHeld.minHeight }]} onLayout={romanHeld.onLayout} testID="home-roman">
        <View style={s.romanHead}>
          <RomanMark size={35} r={20} testID="home-roman-mark" />
          <View style={s.grow}>
            <Text style={cs.title}>{n > 0 ? `Roman has ${n} ${n === 1 ? 'draft' : 'drafts'} ready` : 'Roman'}</Text>
            {data.draftsState === 'ok' && n === 0 ? (
              <Text style={cs.body}>{roster === 0 ? 'Roman drafts replies and workout changes for you once clients join.' : 'Nothing to approve right now.'}</Text>
            ) : null}
          </View>
          {askUp ? ask : null}
        </View>
        {data.draftsState === 'loading' && n === 0 ? <QuietLoading label="Loading Roman's drafts" rows={1} testID="home-drafts-loading" /> : null}
        {data.draftsState === 'error' ? (
          <QuietError layout="inline" message={loadFailureMessage(data.draftsError, "Roman's drafts")} onRetry={retryDrafts} retrying={data.draftsRetrying} testID="home-drafts-error" />
        ) : null}
        {bigText ? approve : null}
        {chips.length > 0 ? (
          <View style={s.chips}>
            {chips.map(([c, label]) => (
              <View key={label} style={[s.chip, { backgroundColor: sc.bgPrimary, borderColor: sc.border }]}><Text style={[cs.strong, s.small]}>{c} <Text style={[cs.body, s.small]}>{label}</Text></Text></View>
            ))}
          </View>
        ) : null}
        {bigText ? null : approve}
        {!ask ? null : askUp || bigText ? <><RomanDisclosure inLabel />{askUp ? null : ask}</> : <View style={s.askRow}><RomanDisclosure inLabel style={s.grow} />{ask}</View>}
      </View>
    );
  })();

  const business = (() => {
    if (data.month.kind === 'blocked') return null;
    const pace = monthOk && hasMonthMoney(monthOk) ? paceLine(monthOk.totals.netCents, monthOk.currency, data.now) : null;
    return (
      <View testID="home-business">
        <Text style={cs.section} accessibilityRole="header">BUSINESS</Text>
        {data.month.kind === 'error' ? (
          <View style={cs.card}><QuietError layout="inline" message="This month's earnings could not load." onRetry={retryMonth} testID="home-month-error" /></View>
        ) : data.month.kind === 'loading' ? (
          <View style={[cs.card, asTall(kept?.month)]}><QuietLoading label="Loading earnings" rows={1} testID="home-month-loading" /></View>
        ) : monthOk ? (
          <Pressable {...heard(keep, 'month')} style={({ pressed }) => [cs.card, s.biz, pressed && s.pressed]} onPress={tap(p.onOpenMoney)} accessibilityRole="button" accessibilityLabel={`Earnings this month, ${heroAmount(monthOk.totals.netCents, monthOk.currency)}`} testID="home-month">
            <View style={s.bizMark} testID="home-month-mark"><Text style={s.bizSign} allowFontScaling={false}>$</Text></View>
            <View style={s.grow}>
              <Text style={cs.muted}>Earnings · this month</Text>
              <FitText style={s.bizAmount} room={(w) => w - 2 * layout.gutter - 117} maxFontSizeMultiplier={1.15}>{heroAmount(monthOk.totals.netCents, monthOk.currency)}</FitText>
              <Text style={cs.muted}>{pace ? `${monthOverline(data.now)} · ${pace}` : hasMonthMoney(monthOk) ? monthOverline(data.now) : 'Nothing earned yet this month.'}</Text>
              {data.payout ? <Text style={cs.muted}>{`Next payout ${heroAmount(data.payout.amountCents, data.payout.currency)} · ${cap(payoutWords(data.payout, data.now))}`}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={20} color={cs.chevron.color} />
          </Pressable>
        ) : null}
      </View>
    );
  })();

  const clientsCard = o && roster > 0 ? (
    <View testID="home-clients">
      <Text style={cs.section} accessibilityRole="header">CLIENTS</Text>
      <View style={[cs.card, s.flush]} testID="home-clients-card">
        <LinkRow first title={roster === 1 ? 'Your 1 client' : `All ${rosterN} clients`} line="Open Clients" onPress={tap(p.onOpenClients)} testID="home-row-all" />
        {data.rosterState === 'ok' ? (
          <LinkRow
            title={`Steady, ${data.steady.count}`} line={data.steady.loggedToday !== null ? `${data.steady.loggedToday} logged today` : null}
            onPress={tap(p.onOpenClients)} testID="home-row-steady"
          />
        ) : null}
        <LinkRow title="Streaks" count={o.win_streak_count} onPress={tap(p.onOpenStreaks)} testID="home-row-streaks" />
      </View>
    </View>
  ) : null;

  return (
    <View style={[s.fill, { backgroundColor: sc.bgPrimary }]}>
      <ScrollView
        style={s.fill} contentContainerStyle={{ paddingBottom: 32 + bottom }} testID="coach-home-v11"
        importantForAccessibility={ended || freshOpen ? 'no-hide-descendants' : 'auto'} // TalkBack stays in the list over it (LO C1)
        refreshControl={<RefreshControl refreshing={data.refreshing} onRefresh={() => { void reload(true); void planEnded.reload(); }} tintColor={sc.accent} />}
      >
        <View style={[s.hero, { paddingTop: top + 4 }]} testID="home-hero">
          <View style={s.topRow}>
            <Text style={s.date} maxFontSizeMultiplier={1.3}>{dateOverline(data.now).toUpperCase()}</Text>
            <Pressable
              onPress={tap(p.onOpenNotifications)} hitSlop={8} style={s.icon} testID="home-bell"
              accessibilityRole="button" accessibilityLabel={bell > 0 ? `Notifications, ${bell > 99 ? '99+' : bell} unread` : 'Notifications'}
            >
              <Ionicons name="notifications-outline" size={26} color={styleA.onDeep} />
              {bell > 0 ? <View style={s.bellBadge}><Text style={s.bellBadgeText} maxFontSizeMultiplier={1.2}>{bell > 99 ? '99+' : bell}</Text></View> : null}
            </Pressable>
            <Pressable onPress={tap(p.onOpenSettings)} hitSlop={8} style={s.icon} accessibilityRole="button" accessibilityLabel="Settings" testID="home-gear">
              <Ionicons name="settings-outline" size={26} color={styleA.onDeep} />
            </Pressable>
          </View>
          {/* The checklist hides itself once setup is done. */}
          {p.setup}
          <View style={[s.day, !dayWhole && { minHeight: dayHeld.minHeight }]} onLayout={dayHeld.onLayout} testID="home-day">
            {hero}
            {tiles}
            {o && rings ? (
              <View testID="home-rings">
                <Text style={s.dayLabel} accessibilityRole="header">YOUR DAY</Text>
                <View style={s.rings}>
                  {rings.map((r) => (
                    // Reach-outs opens its own at-risk list, only when the ring has a goal and the list has someone in it.
                    <DayRing key={r.key} ring={r} onPress={r.key === 'reach_outs' && r.of > 0 && reach.length > 0 ? tap(() => setList('reach')) : undefined} />
                  ))}
                </View>
                <Text style={s.onDeepMuted}>{ringsCaption(rings, roster)}</Text>
              </View>
            ) : null}
          </View>
          {/* Only when the server returns the list (FEATURE_PLAN_RENEWAL off is a 404) and somebody's plan ended. */}
          <Place id="ended" kept={kept} keep={keep} waiting={planEnded.loading && !planEnded.page} failed={!!planEnded.error} away={away} bare>
            {planEnded.page && planEnded.page.total > 0 && planEnded.page.items[0] ? <View><PlanEndedHomeRow page={planEnded.page} onOpen={() => { setEnded(true); void planEnded.reload(); }} /></View> : null}
          </Place>
        </View>
        <View style={s.page} testID="home-page">
          {/* The heights are this phone's own, there at once: the cards wait for them, so the first drawing has every place. */}
          {kept ? needsTile : null /* first under the masthead, always above Roman (#197-E5) */}
          {/* Asks for its list at once, and draws nothing before the heights are there. */}
          <UnpaidCard focused={focused} pulled={data.refreshing} kept={kept} keep={keep} />
          {kept ? (
            <>
              <Place id="new" kept={kept} keep={keep} waiting={data.rosterState === 'loading'} failed={data.rosterState !== 'ok'} away={away}>
                {data.rosterState === 'ok' && data.fresh.total > 0 ? <NewClientsCard data={data.fresh} onOpen={() => setFreshOpen(true)} /> : null}
              </Place>
              {p.belowHero?.(!!o && roster === 0)}
              {roman}
              {business}
              {clientsCard}
            </>
          ) : null}
        </View>
      </ScrollView>
      {ended && planEnded.page ? (
        <PlanEndedList page={planEnded.page} loading={planEnded.loading} error={planEnded.error} onReload={() => void planEnded.reload()} onClose={() => setEnded(false)} onAsk={(a) => setAsk({ ...a, onGone: () => void planEnded.reload() })} covered={!!ask} />
      ) : null}
      {freshOpen ? (
        <NewClientsList data={data.fresh} now={data.now} refreshing={data.refreshing} failed={data.rosterState === 'error'} onReload={() => void reload(true)} onClose={() => setFreshOpen(false)} />
      ) : null}
      <HomeSheet list={sheetList} ask={ask} onCloseList={() => setList(null)} onCloseAsk={() => setAsk(null)} onSent={() => { void reload(false); void planEnded.reload(); }} />
    </View>
  );
}

const s = StyleSheet.create({
  fill: { flex: 1 },
  hero: { backgroundColor: forestPop.deep, paddingHorizontal: layout.gutter, paddingBottom: 12, borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet, gap: 6 },
  topRow: { flexDirection: 'row', alignItems: 'center', minHeight: 44, gap: 8 },
  date: { ...EYEBROW, color: forestPop.onDeepMuted, flex: 1 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  bellBadge: { position: 'absolute', top: -2, right: -10, minWidth: 22, height: 22, borderRadius: radius.chip, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: forestPop.leaf },
  bellBadgeText: { ...typography.caption, fontSize: 12, lineHeight: 15, letterSpacing: 0, fontFamily: SEMI, color: forestPop.deep },
  day: { gap: 6 }, // the hero's own gap, so the block stands as its parts did
  heroBlock: { gap: 0 },
  heroLine: { flexDirection: 'row', alignItems: 'baseline', gap: 10 },
  heroValue: { fontFamily: SEMI, fontSize: 48, lineHeight: 56, letterSpacing: -1, color: styleA.figure },
  heroUnit: { ...typography.body, fontSize: 20, lineHeight: 26, color: forestPop.onDeepMuted, flexShrink: 1 },
  heroRight: { ...EYEBROW, color: forestPop.onDeepMuted, marginLeft: 'auto' },
  bar: { height: 8, borderRadius: radius.chip, backgroundColor: styleA.track, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: radius.chip, backgroundColor: forestPop.leaf },
  winText: { ...typography.body, color: styleA.onDeep },
  onDeep: { ...typography.body, color: styleA.onDeep },
  onDeepMuted: { ...typography.bodySmall, color: forestPop.onDeepMuted },
  retry: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, borderRadius: radius.button, borderWidth: 1, borderColor: styleA.line },
  retryText: { ...typography.bodyMd, color: styleA.onDeep },
  tiles: { flexDirection: 'row', gap: 10 },
  dayLabel: { ...EYEBROW, color: forestPop.gold, marginBottom: 2 },
  rings: { flexDirection: 'row', justifyContent: 'space-around', marginBottom: 2 },
  page: { paddingHorizontal: layout.gutter, paddingTop: 10, gap: 10 },
  grow: { flex: 1, minWidth: 0 },
  bold: { fontFamily: SEMI },
  small: { fontSize: 14, lineHeight: 20 }, // the kinds and the Needs you line, on one and two rows (Style A A-2)
  // LS-934 B4: GOAL NEEDS-YOU-R2 gen.py `.need` (gap 14, padding 12 x 14) and `.nbox` (64, number 28).
  needs: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 12, paddingHorizontal: 14 },
  needsBox: { width: 64, height: 64, borderRadius: radius.card, backgroundColor: forestPop.deep, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  needsNum: { fontFamily: SEMI, fontSize: 28, lineHeight: 34, color: forestPop.leaf },
  needsGold: { borderWidth: 2, borderColor: safetyGold.edge, backgroundColor: safetyGold.card },
  needsRing: { borderWidth: 2, borderColor: safetyGold.edge, borderRadius: radius.card + 4, padding: 2 },
  split: { marginTop: 4 },
  romanHead: { flexDirection: 'row', alignItems: 'center', gap: 12 }, // GOAL `.rom .row` gap 12 beside the 38 pt `.rav`
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  chip: { minHeight: 32, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.button, paddingHorizontal: 10, justifyContent: 'center' },
  approve: { minHeight: 52, marginTop: 12, borderRadius: radius.button, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  approveText: { ...typography.bodyMd, fontSize: 17, lineHeight: 22, flexShrink: 1, textAlign: 'center' },
  approveBadge: { minWidth: 28, height: 28, borderRadius: radius.chip, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: forestPop.leaf },
  approveBadgeText: { ...typography.bodyMd, fontSize: 15, lineHeight: 18, color: forestPop.deep },
  askRow: { flexDirection: 'row', alignItems: 'center', gap: 12 }, // what Roman is, beside the words that are tapped
  askRoman: { minHeight: 44, alignSelf: 'flex-end', justifyContent: 'center', paddingLeft: 4 },
  // A `.mon`, `.dol`, `.mv2`: the glance card, its 40-point mark and the amount.
  biz: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14 },
  bizMark: { width: 40, height: 40, borderRadius: radius.button, backgroundColor: forestPop.deep, alignItems: 'center', justifyContent: 'center' },
  bizSign: { fontFamily: 'Inter_400Regular', fontSize: 20, lineHeight: 22, color: forestPop.leaf },
  bizAmount: { fontFamily: SEMI, fontSize: 26, lineHeight: 30, letterSpacing: -0.5, color: styleA.ink },
  // Longhands: the card's own paddingVertical and paddingHorizontal would beat a `padding` shorthand.
  flush: { paddingVertical: 0, paddingHorizontal: 0 },
  pressed: { opacity: 0.7 },
});
