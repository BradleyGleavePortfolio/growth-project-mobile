import { useEffect, useState } from 'react';
import { onUserCacheChange } from '../lib/userCache';
import { useCurrentUser, type CurrentUser } from './useCurrentUser';

/**
 * PROFILE-TRUE-M: the signed-in user as saved on this phone now. useCurrentUser reads the copy when a page is mounted
 * and at sign-in; Home stays mounted under its tab, so it never saw what Edit profile saved. This one follows every
 * change of the copy, so Home is right before it comes back to the front. It asks the server nothing. Null until the
 * first read.
 */
export function useSavedUser(): CurrentUser | null {
  const user = useCurrentUser();
  const [changed, setChanged] = useState<CurrentUser | null>(null);
  useEffect(() => { onUserCacheChange(setChanged); }, []);
  return user && changed?.id === user.id ? changed : user;
}
