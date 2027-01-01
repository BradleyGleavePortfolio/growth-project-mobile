/**
 * PROFILE-PICTURE-M: the pictures of the signed-in client or coach (services/profilePictures). Mounted once, in
 * RootNavigator. It asks the server for nothing itself: the first page with a person on it does. Each return to the app
 * asks again about the people on the page, and a person who was blocked loses their picture here at once.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { profilePictureApi } from '../api/profilePictureApi';
import { readUserCacheSync } from '../lib/userCache';
import { askAgain, openPictures } from '../services/profilePictures';
import { useBlockedUsersStore } from '../store/blockedUsersStore';

export function usePictures(signedIn: boolean): void {
  const blocked = useBlockedUsersStore((s) => s.blocked);
  useEffect(() => {
    if (!signedIn) return undefined;
    const id = readUserCacheSync()?.id;
    if (id) openPictures(id, profilePictureApi.people);
    let away = false;
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'background') away = true;
      if (state !== 'active' || !away) return;
      away = false;
      askAgain();
    });
    return () => app.remove();
  }, [signedIn]);
  useEffect(() => { if (signedIn) askAgain(blocked.map((b) => b.id), true); }, [signedIn, blocked]);
}
