// Seat LO, never committed: after each drawn()/allAnswered() of a case: which reads are still out, and does more waiting change the page?
jest.mock('./src/testSupport/answers', () => {
  const real = jest.requireActual('./src/testSupport/answers');
  const { act } = require('react');
  const fs = require('fs');
  const say = (o) => fs.appendFileSync(process.env.ZZSPY, JSON.stringify(o) + '\n');
  const wait = setTimeout; // as this file loads: the machine's own
  const snap = () => {
    try {
      const seen = [];
      const walk = (n) => { if (n == null) return; if (typeof n === 'string') { seen.push(`"${n}"`); return; } if (Array.isArray(n)) { n.forEach(walk); return; }
        const p = n.props || {}; seen.push([n.type, p.testID, p.accessibilityLabel, JSON.stringify(p.accessibilityState), p.value, p.editable, p.visible].filter((x) => x !== undefined).join('|')); (n.children || []).forEach(walk); };
      walk(require('@testing-library/react-native').screen.toJSON()); return seen;
    } catch (e) { return [`no screen: ${e.message.slice(0, 60)}`]; }
  };
  const look = (name) => async (...clients) => {
    await real[name](...clients);
    const extra = Number(process.env.ZZEXTRA || 0);
    const out = () => clients.flatMap((c) => c.getQueryCache().findAll({ fetchStatus: 'fetching' }).map((r) => r.queryHash));
    const saving = () => clients.flatMap((c) => c.getMutationCache().getAll().filter((m) => m.state.status === 'pending')).length;
    const [before, m, a] = [out(), saving(), snap()];
    if (extra) await act(() => new Promise((r) => wait(r, extra)));
    const b = snap();
    const changed = JSON.stringify(a) !== JSON.stringify(b);
    say({ w: name, f: expect.getState().testPath.split('/').pop(), t: expect.getState().currentTestName, line: (new Error().stack.match(/__tests__\/[^)]*:(\d+):\d+/g) || []).slice(0, 2).join(' < ').replace(/__tests__\/[^:]*/g, ''),
      out: before, m, outAfter: out(), changed, gone: changed ? a.filter((x) => !b.includes(x)).slice(0, 6) : undefined, came: changed ? b.filter((x) => !a.includes(x)).slice(0, 6) : undefined });
  };
  return { ...real, drawn: look('drawn'), allAnswered: look('allAnswered') };
});
