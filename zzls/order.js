const Sequencer = require('@jest/test-sequencer').default;
module.exports = class extends Sequencer {
  sort(tests) {
    const order = JSON.parse(process.env.LS_ORDER || '[]');
    const at = (t) => order.findIndex((f) => t.path.endsWith(f));
    return [...tests].sort((a, b) => at(a) - at(b));
  }
};
