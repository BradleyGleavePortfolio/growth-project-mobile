/**
 * ONE-WEIGHT-M: the two answers the one line of weights is made of (screens/client/progress/weightReads.ts), as the app's cache knows them:
 * the weigh-ins typed in TGP and the weights of every device.
 */
import type { QueryClient } from '@tanstack/react-query';

const TYPED = ['weight', 'history', 'line'] as const;
const OF_DEVICES = ['wearables', 'samples', 'weights'] as const;

/** Under ['weight', 'history'], so that a changed weigh-in asks for it again too (useWeighInChanges). */
export const weighInsKey = (userId: string) => [...TYPED, userId] as const;
/** Under the key of all samples (useWearableSamples): a weight that Apple Health brings or takes back asks for these again at once. */
export const deviceWeightsKey = (userId: string | undefined) => [...OF_DEVICES, userId ?? null] as const;

/**
 * Both stay `ms` long while no page reads them, for a phone without a signal. The cache is told before its saved file is read back: an
 * answer gets its time when it is put in, and from the second start of the app on it is the file that puts it in, not a page.
 */
export const keepWeights = (cache: QueryClient, ms: number) =>
  [TYPED, OF_DEVICES].forEach((queryKey) => cache.setQueryDefaults(queryKey, { gcTime: ms }));
