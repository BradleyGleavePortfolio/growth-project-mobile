/** LO round 1 of growth-project-mobile#1293: a read that iOS never answers. At this head, and as main has it. */
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as here from '../onDeviceSync';
import * as before from '../lo1293OnDeviceSyncMain';
import { recordLocalAuthorization } from '../onDeviceState';
import type { WearableConnection } from '../../../api/wearablesConnectionsApi';

const REMOTE = [{ id: 'conn-1', provider: 'APPLE_HEALTHKIT' as const, status: 'connected' as const }];
const wait = () => new Promise((r) => { setTimeout(r, 200); });

describe.each([['main', before], ['this head', here]])('%s', (_name, sync) => {
  it('Home has a read that never ends: Health and Connect still run', async () => {
    Object.defineProperty(Platform, 'OS', { get: () => 'ios', configurable: true });
    await AsyncStorage.clear();
    await recordLocalAuthorization({ userId: 'maya', connectionId: 'conn-1', source: 'APPLE_HEALTHKIT' });
    const readUserId = async () => 'maya';
    void sync.refreshOnDevice('APPLE_HEALTHKIT', REMOTE, { readUserId, syncHealthKit: () => new Promise(() => undefined) });
    await wait();
    const ran: string[] = [];
    const run = (who: string) => async () => { ran.push(who); return { postedCount: 1, complete: true }; };
    void sync.refreshOnDevice('APPLE_HEALTHKIT', REMOTE, { readUserId, syncHealthKit: run('Health') });
    const fence = await sync.beginOnDeviceConnect({ readUserId });
    void sync.connectOnDevice('APPLE_HEALTHKIT', fence, { readUserId, register: async () => ({ id: 'conn-1' }) as WearableConnection, syncHealthKit: run('Connect') });
    await wait();
    expect(ran.sort()).toEqual(['Connect', 'Health']);
  });
});
