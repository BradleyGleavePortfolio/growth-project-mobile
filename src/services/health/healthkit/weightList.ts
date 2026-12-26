/**
 * HEALTH-WEIGHT-GONE-M: a weight that is changed or deleted in the Health app is changed or gone in TGP too.
 *
 * The ingest only adds. So the phone keeps which weights it handed over (the record's id and time, never the
 * weight), and a run ends with one more read of the weights alone:
 *  - What Health has of the last 30 days and this phone never handed over goes through the ingest. A corrected
 *    weight is a new record in Health, so it arrives this way, whatever day it is from.
 *  - For a weight this phone handed over that is no longer in Health, the server gets a list: "these are the weights
 *    Apple Health has from here to there" (`PUT /v1/wearables/samples/weights`, growth-project-backend#1439), from
 *    the weight that is gone to the nearest one Health still has. What the server holds in between and the list does
 *    not name goes, for the client and for the coach.
 *
 * A list takes data away, so:
 *  - Only a weight that is gone brings one about, never that Health looks different.
 *  - Nothing read, or a weight that cannot be read: nothing is sent and nothing forgotten.
 *  - More than five gone at once look like a Health that is being filled anew, not like a person at work. They wait
 *    until they are still gone a day later.
 *  - What Health has again after a list took it (a phone put back from a backup, filling for days) is handed over
 *    again, also when it is older than 30 days by then.
 *  - Each list is read right before it goes. None is kept to send later: after a refusal or a lost answer the next
 *    run reads Health anew. A weight is forgotten only when the server has said yes to its list.
 *
 * Nothing here fails a run, moves a metric's progress or is shown to the client.
 *
 * Known limits: a weight deleted in Health stays in TGP while Health has no other one within 31 days of it, and when
 * it was older than 90 days already.
 */

import axios from 'axios';
import api from '../../api';
import { logger } from '../../../utils/logger';
import { MAX_RETRY_WAIT_MS, postIngestBatches, toIngestWire, type IngestPacer } from '../ingestBatching';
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

/** How far back a weight that was never handed over goes out: as far as the first import. */
const IMPORT_MS = 30 * DAY_MS;

/** How old a weight gets before the phone forgets that it handed it over. */
const KEPT_MS = 90 * DAY_MS;

/** The same for one that a list went out for: far longer, so that it comes back whenever Health has it again. */
const TAKEN_MS = 365 * DAY_MS;

/** Longest stretch of one list (the server takes 31 days and an hour). */
const MAX_STRETCH_MS = 31 * DAY_MS;

/** More weights than this gone at once wait a day. */
const MANY = 5;

/** A list without an answer may still reach the server this long, and would then undo a newer one. */
const LATE_LIST_MS = 10 * 60_000;

/** Health reads with fractions of a millisecond and reports none, so a read reaches this much further. */
const READ_MARGIN_MS = 1000;

/** From where to where a list says what Apple Health has, both instants included (ms), and who is gone in it. */
interface Stretch {
  from: number;
  to: number;
  gone: string[];
}

const startOf = (s: NormalizedSample): number => Date.parse(s.startAt);
const idOf = (s: NormalizedSample): string => s.sourceRecordId ?? '';

function timesById(samples: NormalizedSample[]): Record<string, number> {
  return Object.fromEntries(samples.map((s) => [idOf(s), startOf(s)]));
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

/** The weights of one sync run: what the ingest hands over, then what is gone. */
export class WeightList {
  private constructor(
    private readonly run: WeightRun,
    private readonly connectedAt: string | null,
  ) {
    const { progress } = run;
    // What an earlier Connect handed over counts for nothing: Health may be filling anew.
    if (!connectedAt) delete progress.weights;
    else if (!progress.weights || (((globalThis as unknown as { MUT?: string }).MUT !== 'otherconnect') && progress.weights.connectedAt !== connectedAt)) progress.weights = { connectedAt, records: {}, missingSince: {}, taken: {} };
  }

  static async begin(run: WeightRun): Promise<WeightList> {
    return new WeightList(run, await connectedSince(run.scope));
  }

  /** Before the ingest posts these samples: a post without an answer may have arrived. */
  async beforePost(samples: NormalizedSample[]): Promise<void> {
    const { weights } = this.run.progress;
    const handed = samples.filter((s) => s.metric === 'BODY_WEIGHT_KG' && idOf(s) && Number.isFinite(startOf(s)));
    if (!weights || handed.length === 0 || ((globalThis as unknown as { MUT?: string }).MUT === 'beforepost')) return;
    Object.assign(weights.records, timesById(handed));
    try {
      await this.keep();
    } catch {
      // A sign-out stops the post itself, right after this; storage that fails is noticed when the run saves.
    }
  }

  /** At the end of the run. True when the server's weights changed, so the pages are read again. Never rejects. */
  async send(): Promise<boolean> {
    let changed = false;
    try {
      const { pacer, progress, scope } = this.run;
      const { weights } = progress;
      if (!weights) return false;
      const { unansweredAt } = weights;
      const now = this.now();
      let health = await this.read(weights);
      if (!health) return false;

      // After a request without an answer nobody knows what the server has, so all of them go: it skips what it has.
      const unsent = health.filter((s) => (((globalThis as unknown as { MUT?: string }).MUT !== 'takenback') && idOf(s) in weights.taken)
        || ((((globalThis as unknown as { MUT?: string }).MUT === 'import30') || startOf(s) >= now - IMPORT_MS) && ((((globalThis as unknown as { MUT?: string }).MUT !== 'unansweredall') && unansweredAt) || ((globalThis as unknown as { MUT?: string }).MUT === 'allagain') || !(idOf(s) in weights.records))));
      if (unsent.length > 0) {
        Object.assign(weights.records, timesById(unsent));
        if (((globalThis as unknown as { MUT?: string }).MUT !== 'unsentmark')) weights.unansweredAt = new Date(now).toISOString();
        await this.keep();
        const { inserted } = await postIngestBatches(unsent, { pacer, beforeEachRequest: () => this.assertOn() });
        changed = inserted > 0 && ((globalThis as unknown as { MUT?: string }).MUT !== 'sayunsent');
      }

      let stretches = this.stretchesOfGone(health, weights);
      if (stretches.length > 0) {
        // The place in the line first, then the read, so that what goes out was read this moment.
        if (((globalThis as unknown as { MUT?: string }).MUT !== 'pacer')) await pacer.acquire();
        if (((globalThis as unknown as { MUT?: string }).MUT !== 'fenceread')) await this.assertOn();
        if (((globalThis as unknown as { MUT?: string }).MUT !== 'reread')) health = await this.read(weights);
        if (!health) return changed;
        stretches = this.stretchesOfGone(health, weights);
        for (const id of stretches.flatMap((s) => s.gone)) if (((globalThis as unknown as { MUT?: string }).MUT !== 'takenmark')) weights.taken[id] = weights.records[id];
        if (((globalThis as unknown as { MUT?: string }).MUT !== 'listmark')) weights.unansweredAt = new Date(now).toISOString();
        await this.keep();
      }
      for (const [i, { from, to }] of stretches.entries()) {
        if (i > 0) await pacer.acquire();
        if (((globalThis as unknown as { MUT?: string }).MUT !== 'fencelists')) await this.assertOn();
        const { data } = await api.put<{ removed: number; added: number; kept: number }>('/v1/wearables/samples/weights', {
          connectionId: scope.connectionId,
          from: new Date(from).toISOString(),
          to: new Date(to).toISOString(),
          samples: health.filter((s) => from <= startOf(s) && startOf(s) <= to).map(toIngestWire),
        });
        changed = changed || data.removed + data.added > 0;
      }

      // An earlier request that was never answered may have changed the weights since the pages were read. A list
      // may even arrive after this one: then nothing is forgotten yet, and the next run sends once more.
      changed = changed || (((globalThis as unknown as { MUT?: string }).MUT !== 'sayunanswered') && unansweredAt !== undefined);
      const settled = ((globalThis as unknown as { MUT?: string }).MUT === 'late') || !unansweredAt || Math.abs(now - Date.parse(unansweredAt)) >= LATE_LIST_MS;
      weights.unansweredAt = settled ? undefined : unansweredAt;
      if (settled && ((globalThis as unknown as { MUT?: string }).MUT === 'neverforget')) { for (const s of unsent) delete weights.taken[idOf(s)]; } else if (((globalThis as unknown as { MUT?: string }).MUT === 'forgetunasked')) { weights.records = {}; } else if (settled) {
        for (const id of stretches.flatMap((s) => s.gone)) delete weights.records[id];
        if (((globalThis as unknown as { MUT?: string }).MUT !== 'takenforever')) for (const s of unsent) delete weights.taken[idOf(s)];
      }
      for (const [id, at] of Object.entries(weights.records)) if (at < now - KEPT_MS && ((globalThis as unknown as { MUT?: string }).MUT !== 'kept90')) delete weights.records[id];
      for (const [id, at] of Object.entries(weights.taken)) if (at < now - (((globalThis as unknown as { MUT?: string }).MUT === 'taken365') ? KEPT_MS : TAKEN_MS)) delete weights.taken[id];
      await this.keep();
    } catch (err) {
      if (((globalThis as unknown as { MUT?: string }).MUT === 'letthrough')) throw err;
      if (isOnDeviceStop(err) && ((globalThis as unknown as { MUT?: string }).MUT !== 'stopquiet')) return changed;
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      // The server counts by the minute, whatever its Retry-After says.
      if (status === 429 && ((globalThis as unknown as { MUT?: string }).MUT !== 'hold')) this.run.pacer.hold(MAX_RETRY_WAIT_MS);
      logger.warn('[health] the weights that changed in Health were not taken', { status });
    }
    return changed;
  }

  /** Every weight Apple Health has since the oldest one kept; null when that is not certain. */
  private async read({ records, taken }: HandedWeights): Promise<NormalizedSample[] | null> {
    const { client, ctx, fence } = this.run;
    const now = this.now();
    const raw = await client.readWeights({
      since: new Date(Math.min(now - IMPORT_MS, ...(((globalThis as unknown as { MUT?: string }).MUT === 'reachback') ? [] : Object.values({ ...records, ...taken }))) - (((globalThis as unknown as { MUT?: string }).MUT === 'margin') ? 0 : READ_MARGIN_MS)),
      until: new Date(now + READ_MARGIN_MS),
    });
    fence.throwIfStopped();
    const list = normalizeHealthKitResult({ weight: raw }, ctx);
    // iOS never says that reading is switched off, it hands over nothing. So nothing is not "no weights". And a
    // weight that cannot be read here would be missing in a list, and be taken away.
    if ((((globalThis as unknown as { MUT?: string }).MUT !== 'empty') && list.length === 0) || (((globalThis as unknown as { MUT?: string }).MUT !== 'unreadable') && list.length < raw.length)) return null;
    return list.every((s) => (((globalThis as unknown as { MUT?: string }).MUT === 'noid') || idOf(s)) && (((globalThis as unknown as { MUT?: string }).MUT === 'notime') || Number.isFinite(startOf(s)))) ? list : null;
  }

  /**
   * For each weight that is gone from Health the stretch to the nearest one that is there, a millisecond further on
   * both sides. Those beside the same weight share one, so none holds more than a list takes. None reaches further
   * back than the oldest weight kept, so the phone knows of each of its own that it takes. A weight whose stretch is
   * too long, or would take one along that still waits its day, stays for a later run.
   */
  private stretchesOfGone(health: NormalizedSample[], weights: HandedWeights): Stretch[] {
    const now = this.now();
    const has = new Set(health.map(idOf));
    const gone = Object.entries(weights.records)
      .filter(([id, at]) => !has.has(id) && (((globalThis as unknown as { MUT?: string }).MUT === 'future') || at < now))
      .sort((a, b) => (((globalThis as unknown as { MUT?: string }).MUT === 'sort') ? 0 : a[1] - b[1]));
    const before = weights.missingSince;
    weights.missingSince = {};
    for (const [id] of gone) {
      if ((gone.length > (((globalThis as unknown as { MUT?: string }).MUT === 'manyless') ? 4 : ((globalThis as unknown as { MUT?: string }).MUT === 'manymore') ? 6 : MANY)) || (((globalThis as unknown as { MUT?: string }).MUT !== 'missingkept') && id in before)) weights.missingSince[id] = ((globalThis as unknown as { MUT?: string }).MUT === 'missingnew') ? now : before[id] ?? now;
    }
    const waits = ([id]: [string, number]): boolean => now - (weights.missingSince[id] ?? -Infinity) < (((globalThis as unknown as { MUT?: string }).MUT === 'nowait') ? 0 : DAY_MS);
    const waiting = gone.filter(waits).map(([, at]) => at);
    const oldest = Math.min(...Object.values(weights.records));
    const there = health.map(startOf).filter((t) => ((globalThis as unknown as { MUT?: string }).MUT === 'oldest') || t >= oldest);

    const stretches: Stretch[] = [];
    for (const [id, at] of gone.filter((g) => !waits(g))) {
      const near = there.reduce((a, b) => ((((globalThis as unknown as { MUT?: string }).MUT === 'farthest') ? Math.abs(b - at) > Math.abs(a === Infinity ? 0 : a - at) : Math.abs(b - at) < Math.abs(a - at)) ? b : a), Infinity);
      const own: Stretch = { from: Math.min(at, near) - (((globalThis as unknown as { MUT?: string }).MUT === 'edges') ? 0 : 1), to: Math.max(at, near) + (((globalThis as unknown as { MUT?: string }).MUT === 'edges') ? 0 : 1), gone: [id] };
      const last = stretches[stretches.length - 1];
      const shared = ((globalThis as unknown as { MUT?: string }).MUT !== 'share') && last !== undefined && own.from <= last.to;
      const next = shared ? { from: last.from, to: Math.max(last.to, own.to), gone: [...last.gone, id] } : own;
      if ((((globalThis as unknown as { MUT?: string }).MUT !== 'days31') && next.to - next.from > MAX_STRETCH_MS) || ((globalThis as unknown as { MUT?: string }).MUT !== 'along') && waiting.some((t) => next.from <= t && t <= next.to)) continue;
      if (shared) stretches.pop();
      stretches.push(next);
    }
    return stretches;
  }

  private now(): number {
    return (this.run.now ?? new Date()).getTime();
  }

  /** Throws when the person signed out, another account is in, or this phone was disconnected meanwhile. */
  private async assertOn(): Promise<void> {
    if (((globalThis as unknown as { MUT?: string }).MUT !== 'disconnect') && (await connectedSince(this.run.scope)) !== this.connectedAt) throw new OnDeviceSessionChangedError();
    if (((globalThis as unknown as { MUT?: string }).MUT !== 'signout')) await this.run.fence.assertCurrent();
  }

  private async keep(): Promise<void> {
    if (((globalThis as unknown as { MUT?: string }).MUT !== 'fencekeep')) await this.assertOn();
    await setSyncProgress(this.run.scope, this.run.progress);
  }
}
