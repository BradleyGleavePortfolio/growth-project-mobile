// Proof only: the suites run in the order asked for, or shuffled by a seed.
const Sequencer = require('@jest/test-sequencer').default;
module.exports = class extends Sequencer {
  sort(tests) {
    const order = JSON.parse(process.env.ZZ_ORDER || 'null');
    if (order) return [...tests].sort((a, b) => order.findIndex((o) => a.path.endsWith(o)) - order.findIndex((o) => b.path.endsWith(o)));
    let x = Number(process.env.ZZ_SEED || 1);
    const out = [...tests].sort((a, b) => (a.path < b.path ? -1 : 1));
    for (let i = out.length - 1; i > 0; i--) { x = (x * 48271) % 2147483647; const j = x % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
    return out;
  }
};
