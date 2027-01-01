/**
 * PROFILE-PICTURE-M: the door of the profile pictures (services/profilePictures). Mounted once, in RootNavigator, for a
 * signed-in client or coach. GET /auth/me says whether the server knows pictures (`profile_pictures: true`); an older
 * server does not, and then every page is as it was. Each return to the app asks again about the people on the page, and a
 * person who was blocked loses their picture here at once.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { profilePictureApi } from '../api/profilePictureApi';
import { readUserCacheSync } from '../lib/userCache';
import { authApi } from '../services/api';
import { askAgain, clearPictures, keptFor, openPictures, picturesOpen } from '../services/profilePictures';
import { useBlockedUsersStore } from '../store/blockedUsersStore';

async function learn(): Promise<void> {
  const id = readUserCacheSync()?.id;
  if (!id) return;
  const still = () => readUserCacheSync()?.id === id;
  if (await keptFor(id) && still()) openPictures(id, profilePictureApi.people);
  const me = (await authApi.me())?.data as { id?: string; profile_pictures?: unknown } | undefined;
  if (me?.id !== id || !still()) return;
  if (me.profile_pictures === true) openPictures(id, profilePictureApi.people);
  else if (picturesOpen()) await clearPictures();
}

export function usePictures(signedIn: boolean): void {
  const blocked = useBlockedUsersStore((s) => s.blocked);
  useEffect(() => { if (signedIn) askAgain(blocked.map((b) => b.id), true); }, [signedIn, blocked]);
  useEffect(() => {
    if (!signedIn) return undefined;
    const open = () => { learn().catch(() => undefined); }; // no answer: what was there stands
    open();
    let away = false;
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'background') away = true;
      if (state !== 'active' || !away) return;
      away = false;
      askAgain();
      if (!picturesOpen()) open();
    });
    return () => app.remove();
  }, [signedIn]);
}
