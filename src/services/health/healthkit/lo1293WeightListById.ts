/**
 * LO round 1, a trial of another trigger (never to merge). The phone keeps the record ids of the weights it has read
 * in Health, with their time and no weight. A list goes out only when one of them is no longer there, and only from that
 * minute to the nearest weight Health has. What Health has and this phone never handed over goes through the ingest,
 * which only adds. For the trial the ids travel in the field `digest`.
 */
import axios from 'axios';
import api from '../../api';
import { logger } from '../../../utils/logger';
import { MAX_RETRY_WAIT_MS, MAX_SAMPLES_PER_REQUEST, postIngestBatches, toIngestWire, type IngestWireSample } from '../ingestBatching';
import { getLocalAuthorization, setSyncProgress } from '../onDeviceState';
import { isOnDeviceStop, OnDeviceSessionChangedError } from '../sessionFence';
import { normalizeHealthKitResult, type NormalizedSample } from './healthKitNormalizer';

const DAY_MS = 24 * 60 * 60_000;
const LATE_LIST_MS = 10 * 60_000;
const startOf = (s: IngestWireSample): number => Date.parse(s.startAt);

export class WeightList {
  private readonly seen: Record<string, number>;
  private readonly lastRun: string | undefined;

  private constructor(private readonly run: any, private readonly connectedAt: string | null) {
    const { progress } = run;
    if (progress.weights?.connectedAt !== connectedAt) delete progress.weights;
    this.seen = progress.weights?.digest ? JSON.parse(progress.weights.digest) : {};
    this.lastRun = progress.completedThrough.weight;
  }

  static async begin(run: any): Promise<WeightList> {
    const grant = await getLocalAuthorization(run.scope.userId, run.scope.source);
    return new WeightList(run, grant?.connectionId === run.scope.connectionId ? grant!.grantedAt : null);
  }

  async beforePost(samples: NormalizedSample[]): Promise<void> {
    const weights = samples.filter((s) => s.metric === 'BODY_WEIGHT_KG' && s.sourceRecordId);
    if (!this.connectedAt || weights.length === 0) return;
    try {
      await this.assertOn();
      for (const s of weights) this.seen[s.sourceRecordId as string] = Date.parse(s.startAt as string);
      await this.keep(this.seen, this.run.progress.weights?.unansweredAt);
    } catch {
      // As in the pull request.
    }
  }

  afterPost(): void {}

  async send(): Promise<boolean> {
    let changed = false;
    try {
      const { client, pacer, fence, scope, ctx, progress, now } = this.run;
      if (!this.connectedAt) return false;
      const read = async () => {
        await this.assertOn();
        const until: Date = now ?? new Date();
        const lastRunDay = this.lastRun ? new Date(this.lastRun).setHours(0, 0, 0, 0) : Infinity;
        const from = new Date(Math.min(until.getTime() - 30 * DAY_MS, lastRunDay)).setMinutes(0, 0, 0);
        const raw = await client.readWeights({ since: new Date(from), until });
        fence.throwIfStopped();
        const list = normalizeHealthKitResult({ weight: raw }, ctx).map(toIngestWire);
        if (raw.length === 0 || list.length < raw.length || !list.every((s) => Number.isFinite(startOf(s)))) return null;
        list.sort((a, b) => startOf(a) - startOf(b));
        const has = new Set(list.map((s) => s.sourceRecordId));
        const gone = Object.entries(this.seen).filter(([id, at]) => at >= from && at < until.getTime() && !has.has(id)).map(([, at]) => at);
        return { until, from, list, gone };
      };
      let health = await read();
      if (health && health.gone.length > 0) {
        await pacer.acquire();
        health = await read();
      }
      if (!health) return false;
      const { until, from, list, gone } = health;
      const { unansweredAt } = progress.weights ?? {};
      let settled = true;
      if (gone.length > 0) {
        let [a, b] = [Math.min(...gone), Math.max(...gone) + 1];
        if (!list.some((s) => startOf(s) >= a && startOf(s) <= b)) {
          const next = list.find((s) => startOf(s) > b);
          if (next) b = startOf(next);
          else a = startOf(list[list.length - 1]);
        }
        const samples = list.filter((s) => startOf(s) >= a && startOf(s) <= b);
        settled = !unansweredAt || Math.abs(until.getTime() - Date.parse(unansweredAt)) >= LATE_LIST_MS;
        await this.keep(this.seen, until.toISOString());
        if (samples.length > MAX_SAMPLES_PER_REQUEST) throw new RangeError('split as in the pull request');
        await this.assertOn();
        const { data } = await api.put<{ removed: number; added: number }>('/v1/wearables/samples/weights', {
          connectionId: scope.connectionId, from: new Date(a).toISOString(), to: new Date(b).toISOString(), samples,
        });
        changed = data.removed + data.added > 0 || unansweredAt !== undefined;
      }
      const late = list.filter((s) => !((s.sourceRecordId ?? '') in this.seen));
      if (late.length > 0) {
        const { inserted } = await postIngestBatches(late, { pacer, beforeEachRequest: () => this.assertOn() });
        changed = changed || inserted > 0;
      }
      await this.assertOn();
      const now2 = Object.fromEntries(list.map((s) => [s.sourceRecordId, startOf(s)]));
      const older = Object.fromEntries(Object.entries(this.seen).filter(([, at]) => at < from));
      await this.keep(settled ? now2 : { ...this.seen, ...now2, ...older }, settled ? undefined : unansweredAt);
    } catch (err) {
      if (isOnDeviceStop(err)) return changed;
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 429) this.run.pacer.hold(MAX_RETRY_WAIT_MS);
      logger.warn('[health] the list of weights was not taken', { status });
    }
    return changed;
  }

  private async assertOn(): Promise<void> {
    const grant = await getLocalAuthorization(this.run.scope.userId, this.run.scope.source);
    if ((grant?.connectionId === this.run.scope.connectionId ? grant!.grantedAt : null) !== this.connectedAt) throw new OnDeviceSessionChangedError();
    await this.run.fence.assertCurrent();
  }

  private async keep(seen: Record<string, number>, unansweredAt?: string): Promise<void> {
    const at = this.connectedAt as string;
    this.run.progress.weights = { connectedAt: at, firstSentAt: at, oldestSent: at, digest: JSON.stringify(seen), unansweredAt };
    await setSyncProgress(this.run.scope, this.run.progress);
  }
}
