/**
 * HEALTH-WEIGHT-GONE-M: a weight that is changed or deleted in the Health app is changed or gone in TGP too.
 *
 * The ingest only adds. So a run ends with one more read, of the weights alone, and hands them over as a list:
 * "these are the weights Apple Health has in this window" (`PUT /v1/wearables/samples/weights`,
 * growth-project-backend#1439). What the server holds in that window and the list does not name goes, for the
 * client and for the coach.
 *
 * Because a list takes data away, it goes out only where it is the whole truth:
 *  - It covers only days this phone handed over itself: never earlier than the oldest weight it has sent since
 *    Connect, and none before the day after it first sent one. On a new phone Health may still be filling.
 *  - Nothing read, nothing sent; a list that may miss a weight is not sent either.
 *  - Each list is read right before it goes, one at a time. None is kept to send later or sent a second time: after
 *    a refusal or a lost answer the next run reads Health anew.
 *  - It is sent only when it may differ from what the server holds. A digest of the last list the server took says
 *    so. The digest leaves storage before anything is sent that may change those weights and comes back after, so a
 *    run that ends in between is followed by a list.
 *
 * Nothing here fails a run, moves a metric's progress or is shown to the client.
 *
 * Known limits: the only weight of a window, deleted in Health, stays until another one joins that window; a weight
 * from before the window stays.
 */

import axios from 'axios';
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import api from '../../api';
import { logger } from '../../../utils/logger';
import {
  MAX_RETRY_WAIT_MS,
  MAX_SAMPLES_PER_REQUEST,
  toIngestWire,
  type IngestPacer,
  type IngestWireSample,
} from '../ingestBatching';
import {
  getLocalAuthorization,
  setSyncProgress,
  type HandedWeights,
  type OnDeviceScope,
  type SyncProgress,
} from '../onDeviceState';
import { isOnDeviceStop, OnDeviceSessionChangedError, type SessionFence } from '../sessionFence';
import type { HealthKitClient } from './healthKitClient';
import { normalizeHealthKitResult, type NormalizationContext, type NormalizedSample } from './healthKitNormalizer';

const DAY_MS = 24 * 60 * 60_000;

/** How far back a list reaches: as far as the first import. */
const LIST_DAYS = 30;

/** Longest window of one request (the server takes 31 days and an hour). */
const MAX_WINDOW_MS = 31 * DAY_MS;

/** A list without an answer may still reach the server this long, and would then replace a newer one. */
const LATE_LIST_MS = 10 * 60_000;

/** One request: every weight Apple Health has from `from` to `to`, both instants included (ms). */
export interface WeightWindow {
  from: number;
  to: number;
  samples: IngestWireSample[];
}

const startOf = (s: IngestWireSample): number => Date.parse(s.startAt);

/** What makes two weights the same one, whatever time zone the phone is in. */
const lineOf = (s: IngestWireSample): string => `${startOf(s)} ${Date.parse(s.endAt)} ${s.value}`;

function startOfLocalDay(ms: number): number {
  return new Date(ms).setHours(0, 0, 0, 0);
}

/**
 * Split `from..to` into windows that follow each other without sharing an instant, each with every weight between
 * its ends, at most 250 of them and at most 31 days. A window without a weight is left out: an empty list is
 * refused, and says nothing. `list` is sorted by start.
 */
export function weightWindows(list: IngestWireSample[], from: number, to: number): WeightWindow[] {
  const windows: WeightWindow[] = [];
  let rest = list;
  for (let start = from; start < to; ) {
    let end = (globalThis as unknown as { MUT?: string }).MUT === 'window31' ? to : Math.min(to, start + MAX_WINDOW_MS - 1);
    const over = rest[MAX_SAMPLES_PER_REQUEST];
    if ((globalThis as unknown as { MUT?: string }).MUT !== 'split' && over && startOf(over) <= end) end = (globalThis as unknown as { MUT?: string }).MUT === 'sharedinstant' ? startOf(over) : startOf(over) - 1;
    if (end <= start) throw new RangeError('More weights at one instant than a request holds.');
    const samples = rest.filter((s) => startOf(s) <= end);
    if (samples.length > 0 || (globalThis as unknown as { MUT?: string }).MUT === 'empty' || (globalThis as unknown as { MUT?: string }).MUT === 'emptywindow') windows.push({ from: start, to: end, samples });
    rest = rest.slice(samples.length);
    start = end + 1;
  }
  return windows;
}

/** When the signed-in person tapped Connect on this phone for this connection; null without that. */
async function connectedSince(scope: OnDeviceScope): Promise<string | null> {
  const grant = await getLocalAuthorization(scope.userId, scope.source);
  return grant?.connectionId === scope.connectionId ? grant.grantedAt : null;
}

interface WeightRun {
  client: HealthKitClient;
  scope: OnDeviceScope;
  fence: SessionFence;
  pacer: IngestPacer;
  ctx: NormalizationContext;
  /** The run's progress; `weights` in it is this module's. */
  progress: SyncProgress;
  /** Testing seam (default: the wall clock). */
  now?: Date;
}

/** The weights of one sync run: what the ingest hands over, then the list. */
export class WeightList {
  /** The weights the ingest handed over in this run, as {@link lineOf}, with their start. */
  private readonly handed: { at: number; line: string }[] = [];
  private readonly digestBefore: string | undefined;
  private readonly lastRun: string | undefined;

  private constructor(
    private readonly run: WeightRun,
    private readonly connectedAt: string | null,
  ) {
    const { progress } = run;
    // What an earlier Connect handed over counts for nothing: Health may be filling anew.
    if ((globalThis as unknown as { MUT?: string }).MUT !== 'otherconnect' && progress.weights?.connectedAt !== connectedAt) delete progress.weights;
    this.digestBefore = progress.weights?.digest;
    this.lastRun = progress.completedThrough.weight;
  }

  static async begin(run: WeightRun): Promise<WeightList> {
    return new WeightList(run, await connectedSince(run.scope));
  }

  /** Before the ingest posts these samples. */
  async beforePost(samples: NormalizedSample[]): Promise<void> {
    const { weights } = this.run.progress;
    if ((globalThis as unknown as { MUT?: string }).MUT === 'digestonpost' || !weights?.digest || !samples.some(isWeight)) return;
    try {
      await this.assertOn();
      await this.keep({ ...weights, digest: undefined });
    } catch {
      // A sign-out stops the post itself, right after this; storage that fails is noticed when the run saves.
    }
  }

  /** After the server took them, before the run saves its progress. */
  afterPost(samples: NormalizedSample[]): void {
    const { progress } = this.run;
    const sent = samples.filter(isWeight).map(toIngestWire).filter((s) => Number.isFinite(startOf(s)));
    if (!this.connectedAt || sent.length === 0) return;
    this.handed.push(...sent.map((s) => ({ at: startOf(s), line: lineOf(s) })));
    const before = progress.weights ? [Date.parse(progress.weights.oldestSent)] : [];
    progress.weights = {
      ...progress.weights,
      connectedAt: this.connectedAt,
      firstSentAt: progress.weights?.firstSentAt ?? (this.run.now ?? new Date()).toISOString(),
      oldestSent: new Date(Math.min(...before, ...sent.map(startOf))).toISOString(),
    };
  }

  /** At the end of the run. True when the server's weights changed, so the pages are read again. Never rejects. */
  async send(): Promise<boolean> {
    let changed = false;
    try {
      const { client, pacer, fence, scope, ctx, progress, now } = this.run;
      const { weights } = progress;
      if (!weights) return false;
      if ((globalThis as unknown as { MUT?: string }).MUT !== 'firstday' && startOfLocalDay((now ?? new Date()).getTime()) <= startOfLocalDay(Date.parse(weights.firstSentAt))) return false;

      // The place in the line first, then the read, so that what goes out was read this moment.
      if ((globalThis as unknown as { MUT?: string }).MUT !== 'pacer') await pacer.acquire();
      if ((globalThis as unknown as { MUT?: string }).MUT !== 'fenceread' && (globalThis as unknown as { MUT?: string }).MUT !== 'fence') await this.assertOn();
      const until = now ?? new Date();
      const from = this.reachBack(until, weights);
      const raw = await client.readWeights({ since: new Date(from), until });
      fence.throwIfStopped();
      // iOS never says that reading is switched off, it hands over nothing. So nothing is not "no weights".
      if (raw.length === 0 && (globalThis as unknown as { MUT?: string }).MUT !== 'empty') return false;
      const list = normalizeHealthKitResult({ weight: raw }, ctx).map(toIngestWire);
      // A weight that cannot be read here would be missing in the list, and be taken away.
      if ((globalThis as unknown as { MUT?: string }).MUT !== 'unreadable' && (list.length < raw.length || !list.every((s) => Number.isFinite(startOf(s))))) return false;
      list.sort((a, b) => startOf(a) - startOf(b));

      const lines = list.map(lineOf).sort();
      const digest = await digestStringAsync(CryptoDigestAlgorithm.SHA256, lines.join('\n'));
      const stillThere = new Set(lines);
      if ((globalThis as unknown as { MUT?: string }).MUT !== 'nodigest' && digest === this.digestBefore && ((globalThis as unknown as { MUT?: string }).MUT === 'handed' || this.handed.every((w) => w.at < from || stillThere.has(w.line)))) {
        if (!weights.digest) {
          await this.assertOn();
          await this.keep({ ...weights, digest });
        }
        return false;
      }

      // The server counts both ends in, the reader leaves `until` out.
      const windows = weightWindows(list, from, until.getTime() - ((globalThis as unknown as { MUT?: string }).MUT === 'to' ? 0 : 1));
      await this.assertOn();
      await this.keep({ ...weights, digest: (globalThis as unknown as { MUT?: string }).MUT === 'digestfirst' ? digest : undefined, unansweredAt: until.toISOString() });
      for (const [i, w] of windows.entries()) {
        if (i > 0) await pacer.acquire();
        if (!(i > 0 && (globalThis as unknown as { MUT?: string }).MUT === 'fencewindows')) await this.assertOn();
        const { data } = await api.put<{ removed: number; added: number; kept: number }>('/v1/wearables/samples/weights', {
          connectionId: scope.connectionId,
          from: new Date(w.from).toISOString(),
          to: new Date(w.to).toISOString(),
          samples: w.samples,
        });
        changed = changed || data.removed + data.added > 0;
      }

      // An earlier list that was never answered may have changed the weights since the pages were read, and may
      // still arrive after this one: then the next run sends once more.
      const { unansweredAt } = weights;
      changed = changed || unansweredAt !== undefined;
      const settled = (globalThis as unknown as { MUT?: string }).MUT === 'late' || !unansweredAt || Math.abs(until.getTime() - Date.parse(unansweredAt)) >= LATE_LIST_MS;
      if ((globalThis as unknown as { MUT?: string }).MUT !== 'fencekeep') await this.assertOn();
      await this.keep(settled ? { ...weights, digest, unansweredAt: undefined } : { ...weights, digest: undefined });
    } catch (err) {
      if ((globalThis as unknown as { MUT?: string }).MUT === 'letthrough') throw err;
      if (isOnDeviceStop(err)) return changed;
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      // The server counts by the minute, whatever its Retry-After says.
      if (status === 429 && (globalThis as unknown as { MUT?: string }).MUT !== 'hold') this.run.pacer.hold(MAX_RETRY_WAIT_MS);
      logger.warn('[health] the list of weights was not taken', { status });
    }
    return changed;
  }

  /**
   * The start of the hour 30 days back; after a longer break the day of the last run, so that a weight from before
   * the break is put right too. Never earlier than the oldest weight this phone has sent.
   */
  private reachBack(until: Date, weights: HandedWeights): number {
    const lastRunDay = this.lastRun && (globalThis as unknown as { MUT?: string }).MUT !== 'lastrun' ? startOfLocalDay(Date.parse(this.lastRun)) : Infinity;
    const start = new Date(Math.min(until.getTime() - LIST_DAYS * DAY_MS, lastRunDay)).setMinutes(0, 0, 0);
    return (globalThis as unknown as { MUT?: string }).MUT === 'oldest' ? start : Math.max(start, Date.parse(weights.oldestSent));
  }

  /** Throws when the person signed out, another account is in, or this phone was disconnected meanwhile. */
  private async assertOn(): Promise<void> {
    if ((globalThis as unknown as { MUT?: string }).MUT === 'fence') return;
    if ((globalThis as unknown as { MUT?: string }).MUT !== 'disconnect' && (await connectedSince(this.run.scope)) !== this.connectedAt) throw new OnDeviceSessionChangedError();
    if ((globalThis as unknown as { MUT?: string }).MUT !== 'signout') await this.run.fence.assertCurrent();
  }

  private async keep(weights: HandedWeights): Promise<void> {
    this.run.progress.weights = weights;
    await setSyncProgress(this.run.scope, this.run.progress);
  }
}

function isWeight(s: NormalizedSample): boolean {
  return s.metric === 'BODY_WEIGHT_KG';
}
