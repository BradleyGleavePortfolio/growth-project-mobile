/**
 * MEAL-PHOTO-M: the photo of a meal the open Add sheet keeps, in memory only, for the first food the client then logs
 * online to that sheet's meal and day (R5). It is let go when the sheet closes, at a sign-out or sign-in, and after its
 * attach, and the picker's file is deleted then too (R7). No food save waits on, fails with or changes because of it.
 * FIX-992R2 (LO-992R1 B1, LS-992R1 B1, B2 and C3, one class): a photo the client took is never let go without her
 * knowing. Every online save from the sheet takes it (search, Recent, Frequent, Quick add, Repeat), it follows the
 * sheet's meal choice, and a sheet that closes with it unused says one line (`closeMealPhoto`).
 * BOWL-PHONE: a sheet that closes for the restaurant builder hands it on (`handOnMealPhoto`); the builder lets it go.
 */
import { useSyncExternalStore } from 'react';
import { AccessibilityInfo, Alert, Linking, Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { deleteAsync, getInfoAsync } from 'expo-file-system/legacy';
import { mealPhotoApi, MEAL_PHOTO_MAX_BYTES, MEAL_PHOTO_MAX_SIDE, type MealPhotoLink } from '../../api/mealPhotoApi';
import { readsPicked } from '../../services/pickedPhotos';
import { useClientStore } from '../../store/clientStore';
import { authEvents } from '../authEvents';
import { dayForNewLog } from '../logDay';
import { photoArrived } from './mealPhotoLinks';

export type MealPhotoSource = 'camera' | 'library';

/**
 * Whether "Photo of a meal" stands anywhere on this phone: the iPhone. Android's picker copies the source's EXIF location
 * into its re-encoded file (R3), so there no page offers it.
 */
export const mealPhotoOffered = (): boolean => Platform.OS === 'ios';

/**
 * R3: a still photo, unedited, written as a new JPEG at 0.8 from its pixels (quality under 1 is what makes iOS re-encode
 * instead of copying the original, expo-image-picker 56.0.25 MediaHandler.swift:75, :129-131), no EXIF read back, and
 * an iPhone HEIC handed over as JPEG.
 */
export const MEAL_PHOTO_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  allowsEditing: false,
  quality: 0.8,
  exif: false,
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

interface Kept {
  uri: string;
  width: number;
  height: number;
  size: number;
  date: string;
  mealType: string;
  /** The upload, started at the pick: its key, or null when it failed. */
  link: Promise<MealPhotoLink | null>;
  /** The page that opens now has it: the sheet that closes for that page leaves it, once. */
  handedOn?: boolean;
}

let kept: Kept | null = null;
let sheet = 0; // moves on at every drop: a pick that ends after it lets its photo go
let account = 0; // moves on at sign-out and sign-in: an attach begun for the last account stops
let busy = false;
const attaching = new Set<string>(); // taken by a save: its file may have to go up again
readsPicked(() => ({ picking: busy, files: [...attaching, ...(kept ? [kept.uri] : [])] }));

/** FOOD-PHOTO-M: the one place the kept photo changes, so the row on the Add sheet always shows what is kept. */
const told = new Set<() => void>();
const keep = (photo: Kept | null) => {
  kept = photo;
  told.forEach((tell) => tell());
};
const listen = (tell: () => void) => {
  told.add(tell);
  return () => { told.delete(tell); };
};
/** The file of the photo that waits for the next food, or null; it stands from the pick on, while the upload still runs. */
export const useKeptMealPhoto = (): string | null => useSyncExternalStore(listen, () => kept?.uri ?? null);

/** What the Add sheet says of the kept photo (KeptPhotoRow). An iPhone has no live region, so the pick says it, once. */
export const PHOTO_READY = 'Photo ready. It goes with the next food you add.';

/** Operator ruling (a), approved (operator, #203-E15): what a sheet that closes with an unused photo says. */
const notKept = () => Alert.alert('Photo not saved — add a food to keep it');

const forget = (uri: string) => {
  void (async () => {
    try {
      await deleteAsync(uri, { idempotent: true });
    } catch {
      // Already gone; the picker's cache folder is the system's to clear.
    }
  })();
};

/** The sheet closed, the account changed or the client took it away (Remove): nothing kept outlives it (R7). */
export function dropMealPhoto(): void {
  sheet += 1;
  const was = kept;
  keep(null);
  if (was) forget(was.uri);
}

/** BOWL-PHONE: the sheet closes for a page that logs the food itself; that page calls `closeMealPhoto` when it goes. */
export function handOnMealPhoto(): void {
  if (kept) kept.handedOn = true;
}

/** FIX-992R2 (LS-992R1 C3): the sheet closed or unmounted. A photo no food took is let go, and she is told. */
export function closeMealPhoto(): void {
  if (kept?.handedOn) {
    kept.handedOn = false;
    return;
  }
  const unused = kept !== null;
  dropMealPhoto();
  if (unused) notKept();
}

/** FIX-992R2 (LS-992R1 B2): the sheet's meal choice moved. A kept photo goes with the meal the sheet now shows. */
export function mealPhotoFollows(mealType: string): void {
  if (kept) kept.mealType = mealType;
}

const accountChanged = () => {
  account += 1;
  dropMealPhoto();
};
authEvents.on('logout', accountChanged);
authEvents.on('login', accountChanged);

/** True while the picker is up: a second tap starts nothing (KT-3). A photo that still goes up is no bar: a new pick takes its place. */
export const mealPhotoBusy = (): boolean => busy;

const notAdded = (message: string) => Alert.alert('Photo not added', message);

async function sizeOf(uri: string): Promise<number> {
  try {
    const info = await getInfoAsync(uri);
    return info.exists ? info.size : 0;
  } catch {
    return 0;
  }
}

const within = (n: number, max: number) => n >= 1 && n <= max;

/** One pick for the sheet's meal: checked, then uploaded at once and kept (R4). A new pick replaces the kept one. */
export async function chooseMealPhoto(mealType: string, source: MealPhotoSource): Promise<void> {
  if (busy) return;
  busy = true;
  const mine = sheet;
  const signedIn = account;
  let photo: Kept;
  try {
    if (source === 'camera') {
      const access = await ImagePicker.requestCameraPermissionsAsync();
      if (!access.granted) {
        Alert.alert('Camera access is off', 'Turn it on in Settings to take a photo of a meal.', access.canAskAgain
          ? [{ text: 'OK' }]
          : [{ text: 'Not now', style: 'cancel' }, { text: 'Open Settings', onPress: () => { void Linking.openSettings(); } }]);
        return;
      }
    }
    let result: ImagePicker.ImagePickerResult;
    try {
      result = source === 'camera'
        ? await ImagePicker.launchCameraAsync(MEAL_PHOTO_OPTIONS)
        : await ((globalThis as any).__pick ?? ImagePicker.launchImageLibraryAsync)(MEAL_PHOTO_OPTIONS);
    } catch {
      notAdded('The request could not be completed. Try again in a moment.');
      return;
    }
    const asset = result.canceled ? null : result.assets?.[0];
    if (!asset) return;
    // The size of the written file itself (Android reports the source's), and the real pixel size (LS-1237R1 N2).
    const size = await sizeOf(asset.uri);
    const width = Math.round(asset.width);
    const height = Math.round(asset.height);
    if (sheet !== mine) {
      forget(asset.uri);
      if (account === signedIn) notKept(); // the sheet closed while the picker was up (FIX-992R2)
      return;
    }
    // Only a re-encoded JPEG leaves the phone: a source the picker passes through (TIFF, AVIF, WEBP, BMP, an
    // untranscoded HEIC) or writes as PNG or GIF is refused here (R3 table), as is anything over the server's limits.
    if (asset.mimeType !== 'image/jpeg' || !within(size, MEAL_PHOTO_MAX_BYTES)
      || !within(width, MEAL_PHOTO_MAX_SIDE) || !within(height, MEAL_PHOTO_MAX_SIDE)) {
      forget(asset.uri);
      notAdded("This photo can't be used. Take a new photo or choose another one.");
      return;
    }
    if (kept) forget(kept.uri); // its uploaded copy is left to the server's image_upload erasure
    const { selectedDate, selectedOn } = useClientStore.getState();
    photo = {
      uri: asset.uri, width, height, size, mealType,
      date: dayForNewLog({ selectedDate, selectedOn }),
      link: mealPhotoApi.upload(asset.uri, size).catch(() => null),
    };
    keep(photo);
    AccessibilityInfo.announceForAccessibility(PHOTO_READY);
  } finally {
    busy = false;
  }
  // Uploaded, or let go meanwhile, or already taken by a save (whose attach reports any failure).
  if ((await photo.link) || kept !== photo) return;
  keep(null);
  forget(photo.uri);
  notAdded('The upload did not finish. Check the connection and try again.');
}

const codeOf = (err: unknown): unknown =>
  (err as { response?: { data?: { code?: unknown } } } | null)?.response?.data?.code;

/**
 * R5: logSubmit's two online saves, Repeat (quickLog.ts, FIX-992R2) and a saved meal (kitchenAdd.ts) call this once the
 * server has answered with the entry. It never throws and is never awaited, so each save settles as it did before. The first food logged to the kept photo's
 * meal and day takes the photo.
 */
export function mealPhotoAfterSave(log: { date: string; meal_type: string }, entryId: string | null): void {
  const photo = kept;
  if (!photo || !entryId || photo.date !== log.date || photo.mealType !== log.meal_type) return;
  keep(null);
  void attach(photo, entryId, account);
}

async function attach(photo: Kept, entryId: string, mine: number): Promise<void> {
  let renewed = false;
  attaching.add(photo.uri);
  // Past the link's 600 s window, or refused as key_invalid: one new link and one new upload of the kept file.
  const renew = () => {
    renewed = true;
    return mealPhotoApi.upload(photo.uri, photo.size);
  };
  // The answer brings the photo with its link, so the day shows it at once.
  const send = async (link: MealPhotoLink) => {
    const { data } = await mealPhotoApi.attach(entryId, { key: link.key, width: photo.width, height: photo.height });
    if (account === mine) photoArrived(entryId, data?.photo);
  };
  try {
    let link = await photo.link;
    if (!link) throw new Error('not uploaded');
    if (Date.now() >= link.expiresAt) link = await renew();
    if (account !== mine) return;
    try {
      await send(link);
    } catch (err) {
      // 409 exists, has_location and every other refusal are final; key_invalid gets one new link.
      if (renewed || codeOf(err) !== 'log.photo.key_invalid') throw err;
      link = await renew();
      if (account !== mine) return;
      await send(link);
    }
  } catch {
    if (account === mine) Alert.alert('Photo not saved', 'Your food was added, but its photo was not saved.');
  } finally {
    attaching.delete(photo.uri);
    forget(photo.uri);
  }
}
