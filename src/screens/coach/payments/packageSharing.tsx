/**
 * PACKAGE-SHARE-M: what the list of packages and Edit package share when a coach shares a package: which package can be
 * shared, whether the coach can be paid, the one link of a package with its share sheet and its QR page, and the two buttons.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Share, StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { NavigationProp, ParamListBase } from '@react-navigation/native';

import { coachCodesApi } from '../../../api/coachCodesApi';
import { coachSetupApi } from '../../../api/coachSetupApi';
import { coachPackagesApi, isLivePackage, type CoachPackage } from '../../../api/packagesApi';
import { useNextWindow } from '../../../hooks/useNextWindow';
import { useReducedMotion } from '../../../hooks/useReducedMotion';
import { track } from '../../../lib/analytics';
import { isSubCoachBillingBlocked } from '../../../lib/coachSetup/errors';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius } from '../../../theme/tokens';
import { formatCurrencyCents } from '../../../utils/currency';
import { mediumTap } from '../../../utils/haptics';
import { isFreePackage } from '../../../utils/packagePrice';
import { buildJoinUrl, buildPackageShareUrl, isValidPackageShareToken } from '../../../utils/packageShare';
import PackageCodePage from './PackageCodePage';

/** The buyer pages answer 404 for a draft, an archived or a non-USD package. */
export const isShareable = (pkg: CoachPackage) => isLivePackage(pkg) && pkg.currency === 'usd';

const UNIT: Record<string, string> = { weekly: 'wk', monthly: 'mo', quarterly: 'qtr' };
/** A price in the words of the card: "$180.00" and " / mo", or nothing after it when it is paid once; "Free" for a free one. */
export function priceWords(pkg: CoachPackage): { price: string; per: string } {
  const per = pkg.billingInterval === 'one_time' ? '' : ` / ${pkg.intervalCount > 1 ? `${pkg.intervalCount} ` : ''}${UNIT[pkg.billingInterval] ?? 'yr'}`;
  return { price: isFreePackage(pkg) ? 'Free' : formatCurrencyCents(pkg.priceCents, pkg.currency), per };
}

/**
 * Can this coach take payments? From GET /coach/connect/status, read the way
 * the Get paid tick and Money read it (state "active"). "head_coach": a
 * sub-coach, whose money is the head coach's (403 sub_coach_billing_blocked).
 */
export type PayGate = 'loading' | 'ready' | 'not_ready' | 'error' | 'head_coach';

/**
 * FIX-1085-2, ALM-D119 Option 1 (#ALM-E131): a package is shared only once the coach can take payments. Asked once for the
 * page, only while it has something to share (`asked`), and again on each return, so coming back from Get paid shows Share.
 * A failed first read is "error" and `again` asks anew; a failed re-read keeps the last answer.
 */
export function usePayGate(navigation: NavigationProp<ParamListBase>, asked: boolean): [PayGate, () => void] {
  const [gate, setGate] = useState<PayGate>('loading');
  const reading = useRef(false);
  const read = useCallback(async () => {
    if (reading.current) return;
    reading.current = true;
    try {
      const view = await coachSetupApi.connectStatus();
      setGate(view.state === 'active' ? 'ready' : 'not_ready');
    } catch (err) {
      setGate((prev) => (isSubCoachBillingBlocked(err) ? 'head_coach' : prev === 'ready' || prev === 'not_ready' ? prev : 'error'));
    } finally {
      reading.current = false;
    }
  }, []);
  useEffect(() => {
    if (!asked) return undefined;
    void read();
    return navigation.addListener?.('focus', () => void read());
  }, [asked, navigation, read]);
  return [gate, () => { setGate('loading'); void read(); }];
}

/**
 * The link of a free package: the one of a coach code that gives it to whoever joins. Its own link cannot, that web page takes
 * a card. Asked for at each tap, and one code for each package: the key is made of the package's id, so the server hands the
 * first code back. One that the coach turned off, or that lost the package when it had a price, is followed by one new code.
 */
async function freeLink({ id, title }: CoachPackage): Promise<string | null> {
  const input = { label: title.length <= 60 ? title : undefined, package_id: id, grant_mode: 'free' as const };
  for (let key = id, n = 0; n < 5; n += 1) {
    const { code } = await coachCodesApi.create(input, `free-package-${key}`);
    if (code.status === 'active' && code.grant_mode === 'free' && code.package?.id === id) return buildJoinUrl(code.code);
    key = code.id;
  }
  return null;
}
/** The link that is there without asking: a package that is sold has its own. */
const ownLink = (pkg: CoachPackage) =>
  !isFreePackage(pkg) && isValidPackageShareToken(pkg.shareToken) ? buildPackageShareUrl(pkg.shareToken) : null;

type PhoneWindow = Pick<ReturnType<typeof useNextWindow>, 'there' | 'visible' | 'close'>;
type Code = { pkg: CoachPackage; url: string };
const NO_WORD_MS = 1000;

/**
 * The link of a package (SWITCH-ON-M B, OR-DYN-16): its own token, else the server is asked once and `keep` puts the new one
 * in the page. The address is built only from a token that passes isValidPackageShareToken, never from the reply's share_url.
 * A slow link holds only its own package: the package tapped last counts, and a link that comes late for another one is kept
 * and opens nothing. The same when the page has another one over it by then (`inFront`), or when the package is off sale.
 * `row`: the package as it is now; `over`: the page's own window, which may still be on its way out.
 */
export function usePackageLink({ keep, inFront, row, over }: {
  keep: (id: string, token: string) => void;
  inFront: () => boolean;
  row: (id: string) => CoachPackage | undefined;
  over?: PhoneWindow;
}) {
  const w = useNextWindow<Code>();
  const latest = useRef({ keep, inFront, row, windows: [w, over] });
  latest.current = { keep, inFront, row, windows: [w, over] };
  const newest = useRef('');
  const sheetIsOpen = useRef(false);
  const [underSheet, setUnderSheet] = useState(false); // the same, for what is drawn
  const asked = useRef<readonly string[]>([]); // the packages whose link is being made
  const [making, setMaking] = useState(asked.current);
  const still = useReducedMotion();

  const make = async (pkg: CoachPackage) => {
    if (isFreePackage(pkg)) return freeLink(pkg);
    const token = (await coachPackagesApi.mintShareLink(pkg.id)).data.shareToken;
    if (!isValidPackageShareToken(token)) return null;
    latest.current.keep(pkg.id, token);
    return buildPackageShareUrl(token);
  };

  const withLink = async (tapped: CoachPackage, failed: [title: string, line: string], use: (pkg: CoachPackage, url: string) => unknown, there?: string) => {
    const { id } = tapped;
    if (sheetIsOpen.current) return;
    newest.current = id;
    if (asked.current.includes(id)) return;
    mediumTap();
    let pkg: CoachPackage | undefined = tapped;
    let url = there ?? ownLink(tapped);
    if (!url) {
      setMaking((asked.current = [...asked.current, id]));
      url = await make(tapped).catch(() => null);
      setMaking((asked.current = asked.current.filter((one) => one !== id)));
      pkg = latest.current.row(id);
      if (newest.current !== id || !latest.current.inFront() || !pkg || !isShareable(pkg)) return;
    }
    if (url) await use(pkg, url);
    else Alert.alert(...failed);
  };

  // An iPhone refuses a window that is asked for while another one leaves, and a refused share sheet never answers. So the
  // code and the share sheet wait for the phone's word that it is gone. Of two taps meanwhile the newest counts, and only
  // while its package is still on sale. If the word does not come in a second, the next tap opens at once.
  const waits = useRef<{ id: string; go: (waited: boolean) => unknown; since: number } | null>(null);
  const afterWindow = (id: string, go: (waited: boolean) => unknown) => {
    const now = performance.now();
    const since = waits.current?.since ?? now;
    const leaving = latest.current.windows.find((one) => one?.there && !one.visible);
    waits.current = leaving && now - since < NO_WORD_MS ? { id, go, since } : null;
    if (!waits.current) return go(false);
    leaving?.close(() => {
      const next = waits.current;
      waits.current = null;
      const pkg = next && latest.current.row(next.id);
      if (next && pkg && isShareable(pkg) && latest.current.inFront()) next.go(true);
    });
  };

  const share = (tapped: CoachPackage, there?: string) =>
    withLink(tapped, ['Could not share', 'The share link could not be made. Tap Share to try again.'], (pkg, url) => afterWindow(pkg.id, async () => {
      sheetIsOpen.current = true;
      setUnderSheet(true);
      try {
        await Share.share({ message: `Join my coaching package: ${pkg.title}\n${url}`, url });
        track('coach_package_shared', { package_id: pkg.id });
      } catch {
        // User dismissed; non-actionable.
      } finally {
        sheetIsOpen.current = false;
        setUnderSheet(false);
      }
    }), there);

  const stands = useRef(false); // opened after that word, so nothing can have refused it
  const openCode = (code: Code) => {
    if (stands.current) return;
    afterWindow(code.pkg.id, (waited) => {
      stands.current = waited;
      w.open(code);
    });
  };
  const closeCode = () => {
    stands.current = false;
    w.close();
  };
  const showCode = (tapped: CoachPackage) =>
    withLink(tapped, ['Could not show the code', 'The QR code could not be made. Tap QR code to try again.'], (pkg, url) => openCode({ pkg, url }));

  // The page draws the package as it is now, a new price or link too. Off sale its link opens nothing, so the page goes; not
  // under its open share sheet, though: an iPhone would take the sheet away and leave the page for good.
  const code = w.there ? w.of : null;
  const pkg = code && row(code.pkg.id);
  const offSale = w.visible && !underSheet && !(pkg && isShareable(pkg));
  useEffect(() => {
    if (offSale) closeCode();
  }, [offSale]); // eslint-disable-line react-hooks/exhaustive-deps -- closeCode is made anew on each draw
  const drawn = code && (pkg ?? code.pkg);
  const url = drawn && (ownLink(drawn) ?? code.url);
  const words = drawn && priceWords(drawn);
  const page = drawn && url && words ? (
    <PackageCodePage key={`code-${w.opening}`} visible={w.visible} onGone={w.onGone} name={drawn.title} price={words.price + words.per}
      url={url} still={still} onShare={() => void share(drawn, url)} onClose={closeCode} />
  ) : null;
  return { share, showCode, isMaking: (id: string) => making.includes(id), page };
}

// The width of each word at 1 pt in Inter SemiBold, from the font and a hair more.
const PAIR = [
  { word: 'Share', em: 2.83, icon: 'share-outline' },
  { word: 'QR code', em: 4.09, icon: 'qr-code-outline' },
] as const;
const PAIR_GAP = 8;
const PAIR_SIDE = 14;

/**
 * Share and QR code beside each other, as wide as each other; the wider word takes what it needs, and only when both no
 * longer fit in `room` they stand under each other. `large`: at the top of a page. `still`: their place, empty and unspoken,
 * just as tall at this text size, while Get paid is asked.
 */
export function ShareButtons({ name, room, large = false, still = false, busy = false, shareLabel = `Share ${name}`, onShare, onCode }: {
  name: string;
  room: number;
  large?: boolean;
  still?: boolean;
  busy?: boolean;
  shareLabel?: string;
  onShare: () => void;
  onCode: () => void;
}) {
  const { semanticColors: sc } = useTheme();
  const { fontScale } = useWindowDimensions();
  const [size, icon] = large ? [16, 20] : [15, 19];
  const needs = PAIR.map(({ em }) => Math.ceil(em * size * fontScale) + icon + PAIR_GAP + 2 * (PAIR_SIDE + 1));
  const beside = needs[0] + PAIR_GAP + needs[1] <= room;
  // Counted here, not left to minWidth: the phone's engine adds what is left over to it, so the two would never be even.
  const even = 2 * Math.max(...needs) + PAIR_GAP <= room;
  return (
    <View style={[styles.pair, beside && styles.beside]}>
      {PAIR.map(({ word, icon: sign }, i) => {
        const box = [styles.button, beside && { flexGrow: 1, flexShrink: 1, flexBasis: even ? 0 : needs[i] }, {
          minHeight: large ? layout.buttonHeight : layout.touchMin,
          backgroundColor: sc.bgSurface, borderColor: large ? sc.accent : sc.surface.sageLine,
        }];
        const inside = (
          <>
            <Ionicons name={sign} size={icon} color={still ? 'transparent' : sc.accent} />
            <Text style={[styles.word, { fontSize: size, lineHeight: size + 5, color: still ? 'transparent' : sc.accent }]}>{word}</Text>
          </>
        );
        // The grey of the still rows: white with an edge it would look like an empty text box.
        return still ? (
          <View key={word} style={[box, { backgroundColor: sc.data.trackLight, borderColor: sc.data.trackLight }]} testID="package-share-checking"
            accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {inside}
          </View>
        ) : (
          <TouchableOpacity key={word} style={[box, busy && styles.busy]} onPress={i ? onCode : onShare} disabled={busy} accessibilityRole="button"
            accessibilityLabel={i ? `QR code for ${name}` : shareLabel} accessibilityState={{ busy, disabled: busy }}>
            {inside}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { gap: PAIR_GAP },
  beside: { flexDirection: 'row' },
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: PAIR_GAP,
    paddingHorizontal: PAIR_SIDE, paddingVertical: 7, borderWidth: 1, borderRadius: radius.button,
  },
  busy: { opacity: 0.6 },
  word: { flexShrink: 1, fontFamily: 'Inter_600SemiBold', fontWeight: '600', textAlign: 'center' },
});
