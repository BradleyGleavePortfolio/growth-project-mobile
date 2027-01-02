/**
 * CHAT-PHOTO-M: photos on their way into a message of the coach and client chat, for both sides' pages (MOCK-C3 Style B,
 * B_attach): the plus left of the box with its sheet, and the tray above the box.
 *
 * A tray belongs to one account and one chat. It is in memory, so it is there again with the half-typed words when the page
 * comes back, and it holds its files (services/chatPhotos). It is let go, files too, when the chat closes and at every
 * sign-out and sign-in; what the library hands over after that is let go as well.
 */
import React, { useEffect, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, Image, Keyboard, Modal, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNextWindow } from '../../hooks/useNextWindow';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { drop, letGo, makeSmall, MAX_PHOTOS, pickFromLibrary, TOO_SLOW, uri, type ChatPhoto } from '../../services/chatPhotos';
import { clearPicked, readsPicked } from '../../services/pickedPhotos';
import { colors, forestPop, layout, lightTokens, radius, spacing, typography, withAlpha } from '../../theme/tokens';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useWindowInsets } from '../../ui/layout/ScreenArea';
import { authEvents } from '../../utils/authEvents';

/** `making`: how many are still being made small; one from the tap on the library until it says how many come. */
interface Kept { account: string; photos: ChatPhoto[]; making: number }
const NOTHING: Kept = { account: '', photos: [], making: 0 };
const trays = new Map<string, Kept>();
const pages = new Set<() => void>();
let picking = false;
readsPicked(() => ({ picking, files: [] }));

const put = (key: string, tray: Kept) => { trays.set(key, tray); pages.forEach((draw) => draw()); };
const listen = (draw: () => void) => { pages.add(draw); return () => { pages.delete(draw); }; };
/** Nobody sends these: their files go. */
function discard(account: string, photos: ChatPhoto[]): void {
  const names = photos.map((p) => p.name);
  drop(account, names);
  letGo(account, names);
}
/** The tray is empty; who took its photos has them, and what is still being made finds no tray. */
function takeAll(key: string): Kept {
  const tray = trays.get(key) ?? NOTHING;
  if (trays.delete(key)) pages.forEach((draw) => draw());
  return tray;
}
const forget = (key: string) => { const { account, photos } = takeAll(key); discard(account, photos); };
const forgetAll = () => [...trays.keys()].forEach(forget);
try {
  authEvents.on('logout', forgetAll);
  authEvents.on('login', forgetAll);
} catch {
  // A test double without named events; a real sign-out also deletes the account's folder (services/chatPhotos, wipe).
}

/** The library, then each photo made small in turn. What did not work is said once. */
async function addTo(key: string, account: string): Promise<void> {
  const free = MAX_PHOTOS - (trays.get(key)?.photos.length ?? 0);
  if (picking || free < 1) return;
  picking = true;
  // An iPhone closes the library at once and fetches the photos after that: all that time the page shows that they come.
  put(key, { account, photos: trays.get(key)?.photos ?? [], making: 1 });
  /** Its tray, if it was not let go meanwhile. */
  const change = (photos: ChatPhoto[], making: number) => {
    const tray = trays.get(key);
    if (tray) put(key, { account, photos: [...tray.photos, ...photos], making });
    else discard(account, photos);
  };
  let trouble = '';
  try {
    const files = await pickFromLibrary(free);
    change([], files.length);
    for (const [i, file] of files.entries()) {
      const photo = await makeSmall(account, file).catch((err) => { if (err === TOO_SLOW) throw err; return undefined; });
      if (!photo) trouble ||= photo === null ? "This photo can't be used. Take a new photo or choose another one." : 'Free up some space on the device if it is full, then try again.';
      change(photo ? [photo] : [], files.length - i - 1);
    }
  } catch {
    trouble = 'The request could not be completed. Try again in a moment.';
    change([], 0);
  } finally {
    picking = false;
  }
  void clearPicked(); // a library that failed in the middle names none of the copies it made
  if (trouble && trays.has(key)) Alert.alert('Photo not added', trouble);
}

/** The tray of `chat` for this account. `shut`: the chat takes no message any more, so its photos go. */
export function useChatPhotoTray(account: string | null | undefined, chat: string, shut: boolean) {
  const key = `${account ?? ''}:${chat}`;
  const { photos, making } = useSyncExternalStore(listen, () => trays.get(key) ?? NOTHING);
  useEffect(() => { if (shut) forget(key); }, [shut, key]);
  return {
    photos, making,
    add: () => { if (account) void addTo(key, account); },
    remove: (photo: ChatPhoto) => {
      const tray = trays.get(key);
      if (!tray?.photos.includes(photo)) return;
      put(key, { ...tray, photos: tray.photos.filter((p) => p !== photo) });
      discard(tray.account, [photo]);
    },
    /** The photos, for the message that goes now; none if an earlier tap took them. */
    take: () => takeAll(key).photos,
    from: (photo: ChatPhoto) => ({ uri: uri(account ?? '', photo.name) }),
  };
}
export type PhotoTray = ReturnType<typeof useChatPhotoTray>;

export function ChatPhotoPlus({ tray }: { tray: PhotoTray }): React.ReactElement {
  const sheet = useNextWindow<null>();
  const { bottom } = useWindowInsets();
  const reduced = useReducedMotion();
  const off = tray.making > 0 || tray.photos.length >= MAX_PHOTOS;
  const close = () => sheet.close();
  const swipe = PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => g.dy > 10 && g.dy > Math.abs(g.dx),
    onPanResponderRelease: (_e, g) => { if (g.dy > 40) close(); },
  });
  return (
    <>
      <Pressable
        onPress={() => { Keyboard.dismiss(); void HapticService.softImpact(); sheet.open(null); }}
        disabled={off} accessibilityRole="button" accessibilityLabel="Add photos" accessibilityState={{ disabled: off }}
        style={({ pressed }) => [s.plus, pressed && s.pressed]}
      >
        <Ionicons name="add" size={24} color={off ? lightTokens.textMuted : colors.forest} />
      </Pressable>
      {sheet.there ? (
        <Modal key={sheet.opening} transparent visible={sheet.visible} animationType={reduced ? 'fade' : 'slide'} statusBarTranslucent onRequestClose={close} onDismiss={sheet.onGone}>
          <View style={s.over}>
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} testID="photo-sheet-scrim" />
            <View style={[s.sheet, { paddingBottom: Math.max(bottom, spacing.lg) }]} accessibilityViewIsModal onAccessibilityEscape={close} testID="photo-sheet" {...swipe.panHandlers}>
              <View style={s.grab} />
              <Text style={s.title} accessibilityRole="header">Add to your message</Text>
              {/* Only when the sheet has gone: an iPhone brings no picker up over a window that still leaves. */}
              <Pressable onPress={() => { void HapticService.selection(); sheet.close(tray.add); }} accessibilityRole="button" accessibilityLabel="Photo library" style={({ pressed }) => [s.tile, pressed && s.pressed]}>
                <Ionicons name="image-outline" size={24} color={colors.forest} />
                <Text style={s.tileText}>Photo library</Text>
              </Pressable>
              <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="Cancel" style={({ pressed }) => [s.cancel, pressed && s.pressed]}>
                <Text style={s.cancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </Modal>
      ) : null}
    </>
  );
}

export function ChatPhotoTray({ tray }: { tray: PhotoTray }): React.ReactElement | null {
  if (!tray.photos.length && !tray.making) return null;
  return (
    <View style={s.tray}>
      {tray.photos.map((photo, i) => (
        <View key={photo.name} style={s.cell} pointerEvents="box-none">
          <View style={s.small} pointerEvents="none">
            <Image source={tray.from(photo)} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors testID={`photo-tray-${i}`} />
          </View>
          <Pressable onPress={() => { void HapticService.selection(); tray.remove(photo); }} accessibilityRole="button" accessibilityLabel={`Remove photo ${i + 1}`} style={s.away}>
            <View style={s.disc}><Ionicons name="close" size={16} color={colors.bone} /></View>
          </Pressable>
        </View>
      ))}
      {Array.from({ length: tray.making }, (_x, i) => (
        <View key={i} style={s.cell}><View style={[s.small, s.made]}><ActivityIndicator size="small" color={colors.forest} accessibilityLabel="Loading" /></View></View>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  pressed: { opacity: 0.85 },
  plus: { width: layout.touchMin, height: layout.touchMin, borderRadius: radius.chip, backgroundColor: forestPop.sage, alignItems: 'center', justifyContent: 'center' },
  over: { flex: 1, justifyContent: 'flex-end', backgroundColor: withAlpha(colors.ink, 0.4) },
  sheet: { backgroundColor: lightTokens.bgSurface, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: spacing.xl, paddingTop: spacing.sm },
  grab: { width: 36, height: 5, borderRadius: radius.chip, alignSelf: 'center', marginBottom: spacing.lg, backgroundColor: lightTokens.border },
  title: { ...typography.h2, color: colors.ink, marginBottom: spacing.lg },
  tile: { minHeight: 104, borderRadius: radius.card, backgroundColor: forestPop.sage, padding: spacing.lg, gap: spacing.md, justifyContent: 'space-between' },
  tileText: { ...typography.bodyMd, color: colors.ink },
  cancel: { minHeight: layout.touchMin, marginTop: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  cancelText: { ...typography.bodyMd, color: colors.forest },
  // A picture of 72 with the middle of its x on the corner: a full tap reaches 18 over it, and three fit in 320.
  tray: { flexDirection: 'row', paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  cell: { width: 90, height: 90, marginRight: -6, justifyContent: 'flex-end' },
  small: { width: 72, height: 72, borderRadius: radius.input, overflow: 'hidden', backgroundColor: forestPop.sage },
  made: { alignItems: 'center', justifyContent: 'center' },
  away: { position: 'absolute', top: 0, right: 0, width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  disc: { width: 24, height: 24, borderRadius: radius.chip, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
});
