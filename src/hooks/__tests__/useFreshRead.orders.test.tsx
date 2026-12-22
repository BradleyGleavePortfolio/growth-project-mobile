/**
 * PLANS-REREAD-2-M: every order of up to four events on the read rule alone (useFreshRead), with a check
 * after each event. The events: a page read or a front read starts, any read on its way answers well or
 * badly, a notice, a tap on Buy, this phone's own payment (starts, then ends), a sign-out. An event that can
 * do nothing at that moment is left out, because that order is the shorter one without it.
 *
 *  - Buy is off only while a read is on its way or the line to try again shows.
 *  - A tap on Buy opens the card step, or waits, or ends in the line, or in "Current plan". It is never lost.
 *  - A tap that is over (it failed, another payment started, a sign-out) never goes on later.
 *  - A package that is already paid is never sold once a read has started after the payment.
 *  - Whatever happened, answers (or the line) lead out of it without leaving the page.
 */
import { useState } from 'react';
import { AppState } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import * as freshRead from '../useFreshRead';
import { FOREGROUND_GAP_MS, useFreshRead, type FreshAnswer } from '../useFreshRead';
import { authEvents } from '../../utils/authEvents';
import type { PurchasablePackage } from '../../lib/planTerms';

const PKG = { id: 'pkg-once' } as PurchasablePackage;
/** The packages a payment of which may be on its way (the rule before PLANS-REREAD-3-M knew none). */
const maybePaid = (freshRead as { maybePaid?: Set<string> }).maybePaid ?? new Set<string>();
type Sent = { end: (good: boolean) => void };

let clock = 0;
let toFront: () => void = () => undefined;
let spies: { mockRestore: () => void }[] = [];
beforeEach(() => {
  clock = 1_000_000;
  spies = [
    jest.spyOn(Date, 'now').mockImplementation(() => clock),
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_t: string, handler: (s: string) => void) => {
      toFront = () => handler('active');
      return { remove: () => undefined };
    }) as never),
  ];
});
afterEach(() => spies.forEach((spy) => spy.mockRestore()));

/** A page with one package. `paid`: it was paid on another device before the first event. */
async function openPage(paid: boolean) {
  const w = { reads: [] as Sent[], started: 0, shown: false, paying: false, own: false, waits: false, sold: 0, faults: [] as string[] };
  const ask = () => new Promise<FreshAnswer>((resolve) => {
    // What the server knows when the read is sent, so a late answer is an old one.
    const bought = paid || w.own;
    w.started += 1;
    const sent: Sent = {
      end: (good) => {
        w.reads = w.reads.filter((r) => r !== sent);
        resolve({ good, show: () => { if (good) w.shown = bought; } });
      },
    };
    w.reads.push(sent);
  });
  let draw: (n: number) => void = () => undefined;
  const { result, unmount } = await renderHook(() => {
    draw = useState(0)[1];
    return useFreshRead(ask, {
      canRead: () => !w.paying,
      goOn: (pkg) => {
        if (!w.waits) w.faults.push('a tap that was over went on');
        if (w.shown) w.waits = false;
        else buy(pkg);
      },
      onAccountChange: () => { w.shown = false; },
    });
  });
  const hook = () => result.current;
  const buy = (pkg: PurchasablePackage) => {
    w.waits = !hook().mayBuy(pkg);
    if (w.waits) return;
    if (w.own || (paid && w.started > 0)) w.faults.push('sold a package that is already paid');
    w.sold += 1;
    w.paying = true;
  };
  let n = 0;
  const events: Record<string, () => boolean | void> = {
    'page read': () => { void hook().read('page'); },
    'front read': () => {
      if (w.paying) return false;
      clock += FOREGROUND_GAP_MS;
      toFront();
    },
    notice: () => { void hook().read('notice'); },
    tap: () => {
      if (hook().held || w.paying || w.shown) return false;
      buy(PKG);
    },
    'own payment': () => {
      w.waits = false;
      w.paying = !w.paying;
      draw((n += 1));
      if (w.paying) return;
      w.own = true;
      void hook().read('notice');
    },
    'sign-out': () => {
      authEvents.emit('logout');
      Object.assign(w, { paying: false, own: false, waits: false, started: 0 });
      paid = false;
    },
  };
  const check = () => {
    const { held, failed, reading } = hook();
    if (held && !failed && !w.reads.length) w.faults.push('Buy is off, nothing is on its way and there is no line');
    if (reading !== (held && !failed)) w.faults.push('the busy look is wrong');
    if (failed) w.waits = false; // the line is the word the tap gets
    if (w.waits && !held) w.faults.push('a tap was lost without a word');
  };
  const run = async (step: () => boolean | void) => {
    let did: boolean | void = true;
    await act(async () => { did = step(); });
    check();
    return (did as boolean | void) !== false;
  };
  return { w, hook, events, run, unmount };
}

const NAMES = ['page read', 'front read', 'notice', 'tap', 'own payment', 'sign-out'];

it.each([['nothing bought', false], ['paid on another device', true]] as const)(
  '%s: no order of four events leaves a dead Buy, loses a tap or sells twice', async (_name, paid) => {
    const faults = new Map<string, string>();
    let orders = 0;
    const walk = async (order: string[]): Promise<void> => {
      const page = await openPage(paid);
      let alive = true;
      for (const name of order) {
        const [what, nth] = name.split(' #');
        alive = await page.run(nth === undefined ? page.events[what] : () => page.w.reads[Number(nth)].end(what === 'good'));
      }
      if (!alive) {
        await page.unmount();
        return;
      }
      orders += 1;
      const open = page.w.reads.length;
      // The way out: everything on its way fails, then one read (the line, or a pull) answers well.
      while (page.w.reads.length) await page.run(() => page.w.reads[0].end(false));
      if (page.hook().held && !page.hook().failed) page.w.faults.push('stuck after the last answer');
      await page.run(page.events['page read']);
      await page.run(() => page.w.reads[page.w.reads.length - 1].end(true));
      if (page.hook().held || page.hook().failed) page.w.faults.push('a good read does not lead out');
      page.w.faults.forEach((f) => faults.has(f) || faults.set(f, order.join(', ')));
      await page.unmount();
      if (order.length === 4) return;
      const answers = Array.from({ length: open }, (_, i) => [`good #${i}`, `bad #${i}`]).flat();
      for (const next of [...NAMES, ...answers]) await walk([...order, next]);
    };
    await walk([]);
    expect(Object.fromEntries(faults)).toEqual({});
    expect(orders).toBeGreaterThan(1000);
  }, 60_000);

it('the older of two answers does not turn Buy on for the read a notice asked for', async () => {
  const { w, hook, events, run, unmount } = await openPage(false);
  await run(events['page read']);
  await run(events.notice);
  await run(() => w.reads[0].end(true));
  expect(hook().held).toBe(true);
  await run(() => w.reads[0].end(true));
  expect(hook().held).toBe(false);
  await unmount();
});

it('a front read that answers after a payment has started does not move the page', async () => {
  const { w, events, run, unmount } = await openPage(true);
  await run(events['front read']);
  await run(events['own payment']);
  await run(() => w.reads[0].end(true));
  expect(w.shown).toBe(false);
  await unmount();
});

it('a tap in the moment between a good answer and its drawing still waits for the read after it', async () => {
  const { w, hook, events, run, unmount } = await openPage(false);
  await run(events['page read']);
  await act(async () => {
    w.reads[0].end(true);
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    void hook().read('page');
    events.tap();
  });
  expect(w.sold).toBe(0);
  await run(() => w.reads[0].end(true));
  expect(w.sold).toBe(1);
  await unmount();
});

it('another payment starts while a tap waits: that tap is over, also after the payment has ended', async () => {
  const { w, events, run, unmount } = await openPage(false);
  await run(events['front read']);
  await run(events.tap);
  await run(events['own payment']);
  await run(events['own payment']);
  await run(() => w.reads[1].end(true));
  expect(w.faults).toEqual([]);
  expect(w.sold).toBe(0);
  await unmount();
});

it('a page read failed and a front read is on its way: a tap shows the busy look, not the line, while it waits', async () => {
  const { w, hook, events, run, unmount } = await openPage(false);
  await run(events['page read']);
  await run(() => w.reads[0].end(false));
  await run(events['front read']);
  expect(hook().failed).toBe(true);
  await run(events.tap);
  expect(hook()).toMatchObject({ held: true, failed: false, reading: true });
  await run(() => w.reads[0].end(true));
  expect(w.faults).toEqual([]);
  expect(w.sold).toBe(1);
  await unmount();
});

it('two reads fail, the newer one first, then a tap: it reads, so Buy is not left busy with nothing on its way', async () => {
  const { w, hook, events, run, unmount } = await openPage(false);
  await run(events['page read']);
  await run(events['front read']);
  await run(() => w.reads[1].end(false));
  await run(() => w.reads[0].end(false));
  await run(events.tap);
  expect(w.faults).toEqual([]);
  expect(w.reads).toHaveLength(1);
  await run(() => w.reads[0].end(true));
  expect(hook().held).toBe(false);
  expect(w.sold).toBe(1);
  await unmount();
});

it('a tap waits for the newest read and an older one fails: no line, and the tap still goes on', async () => {
  const { w, hook, events, run, unmount } = await openPage(false);
  await run(events['page read']);
  await run(events['front read']);
  await run(events.tap);
  await run(() => w.reads[0].end(false));
  expect(hook()).toMatchObject({ held: true, failed: false });
  await run(() => w.reads[0].end(true));
  expect(w.sold).toBe(1);
  await unmount();
});

/**
 * PLANS-REREAD-3-M: this phone paid and the payment is not in force yet. Until it is, the server refuses a new
 * start ("still being set up") and the page reads again; from then on nothing on the server refuses it.
 */
it('paid here and not confirmed yet: no order of five events sells it again once it is in force', async () => {
  const faults = new Map<string, string>();
  let orders = 0;
  const walk = async (order: string[]): Promise<void> => {
    maybePaid.clear();
    maybePaid.add(PKG.id);
    let [inForce, shown, inForceAtTap, asks] = [false, false, false, false];
    let reads: ((good: boolean) => void)[] = [];
    const start = () => {
      if (!result.current.mayBuy(PKG)) return;
      if (!inForce) asks = true;
      else if (inForceAtTap) faults.set('sold twice', order.join(', '));
    };
    const { result, unmount } = await renderHook(() => useFreshRead(() => new Promise<FreshAnswer>((resolve) => {
      const bought = inForce;
      const end = (good: boolean) => {
        reads = reads.filter((r) => r !== end);
        resolve({ good, show: () => { if (good) shown = bought; } });
      };
      reads.push(end);
    }), { canRead: () => true, goOn: () => { if (!shown) start(); } }));
    const run = async (name: string): Promise<boolean> => {
      let did = true;
      await act(async () => {
        if (name === 'in force') { did = !inForce; inForce = true; }
        else if (name === 'front read') { clock += FOREGROUND_GAP_MS; toFront(); }
        else if (name === 'tap') {
          did = !result.current.held && !shown;
          if (!did) return;
          inForceAtTap = inForce;
          start();
        } else reads[name.startsWith('older') ? 0 : reads.length - 1](name.endsWith('good'));
      });
      if (asks) { asks = false; await act(async () => { void result.current.read('notice'); }); }
      const { held, failed } = result.current;
      if (held && !failed && !reads.length) faults.set('dead Buy', order.join(', '));
      return did;
    };
    let alive = true;
    for (const name of order) alive = await run(name);
    const open = reads.length;
    if (alive) {
      orders += 1;
      while (reads.length) await run('newest good');
      if (result.current.failed) { // the line to try again
        await act(async () => { void result.current.read('page'); });
        while (reads.length) await run('newest good');
      }
      if (result.current.held || result.current.failed) faults.set('a good read does not lead out', order.join(', '));
    }
    await unmount();
    if (!alive || order.length === 5) return;
    const answers = open > 1 ? ['newest good', 'newest bad', 'older good', 'older bad'] : open ? ['newest good', 'newest bad'] : [];
    for (const next of ['tap', 'front read', 'in force', ...answers]) await walk([...order, next]);
  };
  await walk([]);
  maybePaid.clear();
  expect(Object.fromEntries(faults)).toEqual({});
  expect(orders).toBeGreaterThan(900);
}, 60_000);
