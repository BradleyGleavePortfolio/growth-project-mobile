/**
 * CHAT-PHOTO-SEE-M: the photos of a message in the chat between a coach and a client (MOCK-C3 Style B: a photo has no
 * bubble). StyleBBubble draws them, so both chats do. One in its own shape, two or three as squares in a row; the place is
 * known before the picture came, so the list never jumps. A tap opens the photo at full size, a hold the message's menu.
 * A photo this phone just sent (`photos.own`) stands from its own file, under the server's picture until that is there.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type RefObject, type SetStateAction } from 'react';
import { ActivityIndicator, Image, Keyboard, Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useWindowInsets } from '../../ui/layout/ScreenArea';
import { useNextWindow } from '../../hooks/useNextWindow';
import { coverChat } from '../../hooks/useReadOnScreen';
import { useTheme } from '../../theme/ThemeProvider';
import { colors as palette, forestPop, layout, radius, spacing, typography, withAlpha } from '../../theme/tokens';
import { THREAD_PAGE, withPhotosOf, withoutLink, type Row } from './threadPage';
import type { ThreadPhotos } from './threadV2';

const MINUTE = 60_000;
/** Told with the message's id: this link did not load, or, with no link, a photo of it still has none a minute later. */
export type PhotoGone = (id: string, url?: string) => void;

/**
 * The one call a page hands to its bubbles for a picture that is not there: the link that did not load leaves the row, and
 * the row is read again, once a minute at most. `read` answers with the newest message before a time. A picture that is only
 * waiting is left to the page's own read each minute if that covers it; older messages are read by nobody else.
 */
export function usePhotoGone<M extends Row>(there: RefObject<M[]>, setRows: Dispatch<SetStateAction<M[]>>, read: (before: string) => Promise<M[]>): PhotoGone {
  const asked = useRef(new Map<string, number>()).current;
  const reads = useRef(read);
  reads.current = read;
  return useCallback(async (id, url) => {
    const row = there.current.find((m) => m.id === id);
    if (!row) return;
    if (url) setRows((rows) => rows.map((m) => (m.id === id ? withoutLink(m, url) : m)));
    else if (there.current.slice(-THREAD_PAGE).includes(row)) return;
    if (Date.now() - (asked.get(id) ?? 0) < MINUTE) return;
    asked.set(id, Date.now());
    try {
      const now = (await reads.current(new Date(Date.parse(row.created_at) + 1).toISOString())).find((m) => m.id === id);
      if (now) setRows((rows) => rows.map((m) => (m.id === id ? withPhotosOf(m, now) : m)));
    } catch {
      /* the image sign stays, and the next minute asks again */
    }
  }, [there, setRows, asked]);
}

export function ChatPhotos({ id, photos, said, edge, onSendAgain, onLongPress, onGone }: {
  id: string;
  photos: ThreadPhotos;
  /** What a screen reader hears of the message, when no bubble stands under the photos to say it. */
  said?: string;
  /** The line around each photo of a message that waits or failed. */
  edge?: StyleProp<ViewStyle>;
  /** The message failed: a tap sends it again, as a tap on its words does. */
  onSendAgain?: () => void;
  onLongPress: () => void;
  onGone?: PhotoGone;
}): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const loaded = useRef(new Set<number>()).current;
  const full = useNextWindow<number>();
  // Of each photo the last link that did not load, on the page and at full size, also on a page that has no call for it: one
  // place each, so no link comes round again. A picture that stands on the page `stays` under its link when only its full
  // size failed: the next link would empty it on a weak signal. That one is for the full size, which a new opening tries anew.
  const [lost, setLost] = useState<Record<number, { small?: string; full?: string; stays?: string }>>({});
  const items = photos.items.map((p, i) => {
    const { small, full: big, stays } = lost[i] ?? {};
    const but = (gone: string | undefined, url: string | null | undefined) => (url && url !== gone ? url : null);
    const own = photos.own?.uris[i];
    return { ...p, own, url: but(small, stays ?? p.url), full: own ?? but(big, p.url ?? stays) };
  });
  const failed = (i: number, url: string, small: boolean) => {
    setLost((was) => ({ ...was, [i]: small ? { small: url, full: url } : { ...was[i], full: url, stays: was[i]?.stays ?? url } }));
    onGone?.(id, url);
  };
  const gone = useRef(onGone);
  gone.current = onGone;
  const waits = items.some((p) => !p.url || !p.full);
  useEffect(() => {
    if (!waits) return undefined;
    const timer = setInterval(() => gone.current?.(id), MINUTE);
    return () => clearInterval(timer);
  }, [waits, id]);
  useEffect(() => (full.visible ? coverChat() : undefined), [full.visible]);
  const n = items.length;
  const there = (i: number) => {
    if (loaded.add(i).size === n) photos.own?.there();
  };
  const name = (i: number) => (n > 1 ? `Photo ${i + 1} of ${n}` : 'Photo');

  return (
    <View style={[s.row, n === 3 && s.three]}>
      {said ? <Pressable onLongPress={onLongPress} delayLongPress={350} accessibilityLabel={said} style={StyleSheet.absoluteFill} /> : null}
      {items.map(({ url, own, width, height }, i) => (
        <Pressable
          key={i}
          testID={`chat-photo-${id}-${i}`}
          onPress={onSendAgain ?? (url || own ? () => {
            Keyboard.dismiss();
            void HapticService.softImpact();
            setLost((was) => Object.fromEntries(Object.entries(was).map(([k, { small, stays }]) => [k, { small, stays }])));
            full.open(i);
          } : undefined)}
          onLongPress={onLongPress}
          delayLongPress={350}
          accessibilityRole="button"
          accessibilityLabel={name(i)}
          accessibilityHint={onSendAgain ? 'Not sent. Tap to send again' : url || own ? 'Opens the photo full size' : undefined}
          style={({ pressed }) => [s.photo, { aspectRatio: n > 1 ? 1 : Math.min(2, Math.max(0.75, width / height)) }, edge, pressed && s.pressed]}
        >
          {own ? <Image source={{ uri: own }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors testID={`chat-photo-own-${id}-${i}`} /> : null}
          {url ? (
            <Image source={{ uri: url }} style={StyleSheet.absoluteFill} resizeMode="cover" onLoad={() => there(i)} onError={() => failed(i, url, true)} accessibilityIgnoresInvertColors testID={`chat-photo-image-${id}-${i}`} />
          ) : own || photos.kept ? null : <Ionicons name="image-outline" size={28} color={sc.textMuted} />}
        </Pressable>
      ))}
      {full.there ? (
        <Modal key={full.opening} visible={full.visible} onDismiss={full.onGone} onRequestClose={() => full.close()} animationType="fade" statusBarTranslucent supportedOrientations={['portrait', 'landscape']}>
          <FullSize links={items.map((p) => p.full)} first={full.of ?? 0} name={name} onFailed={(i, url) => failed(i, url, false)} onClose={() => full.close()} />
        </Modal>
      ) : null}
    </View>
  );
}

/** The photos over the whole phone: a swipe goes to the next, two fingers zoom to three times, the clock is light. Also the Food day's (FOOD-PHOTO-M). */
export function FullSize({ links, asking = false, first, name, onFailed, onClose }: {
  links: (string | null)[];
  /** The links that are missing are being asked for: their photos load, they are not lost. */
  asking?: boolean;
  first: number;
  name: (i: number) => string;
  onFailed: (i: number, url: string) => void;
  onClose: () => void;
}): React.ReactElement {
  const { top } = useWindowInsets(); // a Modal draws from the window's top
  const { width, height } = useWindowDimensions();
  const [at, setAt] = useState(first);
  // Where the pages begin. Only a phone that is turned changes it: a new place would pull the page from under the finger.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const start = useMemo(() => ({ x: at * width, y: 0 }), [width]);
  return (
    <View style={s.full} accessibilityViewIsModal testID="chat-photo-viewer">
      <StatusBar style="light" />
      <ScrollView
        key={width}
        testID="chat-photo-pages"
        horizontal
        pagingEnabled
        contentOffset={start}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={16}
        onScroll={(e) => setAt(Math.min(links.length - 1, Math.max(0, Math.round(e.nativeEvent.contentOffset.x / width))))}
      >
        {links.map((url, i) => (
          <ScrollView
            key={i}
            testID={`chat-photo-page-${i}`}
            style={{ width, height }}
            contentContainerStyle={s.page}
            maximumZoomScale={3}
            minimumZoomScale={1}
            centerContent
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
          >
            {url || asking ? (
              <FullPhoto url={url} i={i} size={{ width, height }} name={name(i)} onFailed={(gone) => onFailed(i, gone)} />
            ) : <Ionicons name="image-outline" size={28} color={palette.bone} />}
          </ScrollView>
        ))}
      </ScrollView>
      {links.length > 1 ? (
        <View style={[s.count, { top: top + spacing.sm }]} pointerEvents="none">
          <View style={s.countGround}><Text style={s.countText}>{`${at + 1} of ${links.length}`}</Text></View>
        </View>
      ) : null}
      <Pressable
        onPress={() => {
          void HapticService.softImpact();
          onClose();
        }}
        accessibilityRole="button"
        accessibilityLabel="Close photo"
        hitSlop={8}
        style={({ pressed }) => [s.close, { top: top + spacing.sm }, pressed && s.pressed]}
      >
        <View style={s.disc}><Ionicons name="close" size={24} color={palette.bone} /></View>
      </Pressable>
    </View>
  );
}

/** One photo at full size, with a small spinner until it is there, also while its link is still asked for. Under a new link the photo that is there stays. */
function FullPhoto({ url, i, size, name, onFailed }: { url: string | null; i: number; size: { width: number; height: number }; name: string; onFailed: (url: string) => void }): React.ReactElement {
  const [there, setThere] = useState(false);
  return (
    <View style={size}>
      {url ? <Image source={{ uri: url }} style={size} resizeMode="contain" onLoad={() => setThere(true)} onError={() => onFailed(url)} accessible accessibilityLabel={name} accessibilityIgnoresInvertColors testID={`chat-photo-full-${i}`} /> : null}
      {url && there ? null : <ActivityIndicator size="small" color={palette.bone} style={StyleSheet.absoluteFill} testID={`chat-photo-loading-${i}`} />}
    </View>
  );
}

const s = StyleSheet.create({
  // One or two photos are 240 wide as drawn, three as wide as a shared card, and none wider than the bubble may be.
  row: { width: 240, maxWidth: '100%', flexDirection: 'row', gap: 4 },
  three: { width: 288 },
  photo: { flex: 1, borderRadius: radius.card, overflow: 'hidden', backgroundColor: forestPop.sage, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.85 },
  full: { flex: 1, backgroundColor: palette.ink },
  page: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  count: { position: 'absolute', left: 0, right: 0, minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  // Ink of their own under the count and Close: a white screenshot fills the window, and on an iPhone Close is the only way out.
  countGround: { paddingHorizontal: spacing.sm, borderRadius: radius.chip, backgroundColor: palette.ink },
  countText: { ...typography.bodyMd, color: palette.bone },
  close: { position: 'absolute', right: spacing.lg, borderRadius: radius.chip, backgroundColor: palette.ink },
  disc: { width: layout.touchMin, height: layout.touchMin, borderRadius: radius.chip, alignItems: 'center', justifyContent: 'center', backgroundColor: withAlpha(palette.bone, 0.16) },
});
