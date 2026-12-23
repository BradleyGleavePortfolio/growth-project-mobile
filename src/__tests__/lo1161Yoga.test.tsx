/** LO seat, round 1 on #1161 (scratch, never merge): You with and without the piece above its top, laid out by the phone's own engine. */
import React from 'react';
import * as RN from 'react-native';
import { render } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

let mockTop = 47;
jest.mock('react-native-safe-area-context', () => {
  const real = jest.requireActual('react-native-safe-area-context');
  return { ...real, useSafeAreaInsets: () => ({ top: mockTop, bottom: 0, left: 0, right: 0 }) };
});
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: () => undefined, getParent: () => undefined }), useFocusEffect: () => undefined }));
jest.mock('../config/featureFlags', () => ({ featureFlags: new Proxy({}, { get: (_t, k: string) => ['youTabV2', 'romanChat', 'healthPages', 'clientPathCopilot'].includes(k) }) }));
let mockName = 'Jo Lee';
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'u1', name: mockName, email: 'jo@example.org', role: 'student', coach_id: 'c1' }) }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => null }));
jest.mock('../hooks/useCoachlessClient', () => ({ useCoachlessClient: () => false }));
jest.mock('../hooks/useCoachChatClosed', () => ({ useCoachChatClosed: () => ({ known: true, closed: false }) }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: async () => ({ data: { id: 'c1', name: 'Sam Rivera' } }) } }));
jest.mock('../lib/packagePayment', () => ({ ...jest.requireActual('../lib/packagePayment'), listClientPlans: async () => [] }));
jest.mock('../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: async () => [] } }));
import YouScreen from '../screens/client/YouScreen';

const without = (p: Part | string): Part | string => (typeof p === 'string' ? p : { ...p, children: p.children ? p.children.filter((c) => typeof c === 'string' || c.props?.testID !== 'you-masthead-bleed').map(without) : null });
const find = (all: Placed[], id: string) => all.filter((x) => x.part.props?.testID === id);
const PHONES = [[320, 568, 20], [360, 800, 24], [390, 844, 47]] as const;
const CASES = PHONES.flatMap((p) => [1, 1.3, 2].flatMap((t) => ['Jo Lee', 'Alexandria Featherstonehaugh-Montgomery'].map((n) => [...p, t, n] as const)));
it.each(CASES)('%s x %s, inset %s, text %s, %s: the piece is as wide as the page, stands right on its top and moves nothing', async (width, height, inset, fontScale, name) => {
  mockTop = inset; mockName = name;
  jest.spyOn(RN, 'useWindowDimensions').mockReturnValue({ width, height, scale: 3, fontScale });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  const v = await render(<QueryClientProvider client={client}><YouScreen /></QueryClientProvider>);
  await v.findByTestId('you-coach');
  const json = v.toJSON() as unknown as Part | Part[];
  const tree = Array.isArray(json) ? json : [json];
  const phone = { width, height, fontScale, insets: { top: inset, bottom: 0, left: 0, right: 0 } };
  const now = onPhone(tree, phone);
  const then = onPhone(tree.map(without) as Part[], phone);
  const [piece] = find(now, 'you-masthead-bleed');
  expect([piece.x, piece.y, piece.width, piece.height]).toEqual([0, -1000, width, 1000]);
  const place = (all: Placed[]) => all.filter((x) => x.part.props?.testID !== 'you-masthead-bleed').map((x) => [x.part.type, x.x, x.y, x.width, x.height]);
  expect(place(now)).toEqual(place(then));
  expect(now.length).toBe(then.length + 1);
  const edit = find(now, 'you-edit')[0];
  expect(edit.height).toBeGreaterThanOrEqual(44);
  expect(edit.x + edit.width).toBeLessThanOrEqual(width);
  client.clear();
  jest.restoreAllMocks();
});
