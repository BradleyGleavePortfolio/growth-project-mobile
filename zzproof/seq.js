const Sequencer = require('@jest/test-sequencer').default;
/** Runs the suites in the order LO_ORDER names them. */
module.exports = class extends Sequencer {
  sort(tests) {
    const order = (process.env.LO_ORDER || '').split('|');
    const at = (t) => order.findIndex((name) => t.path.endsWith(name));
    return [...tests].sort((a, b) => at(a) - at(b));
  }
};
