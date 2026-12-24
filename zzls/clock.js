// Each case starts 10 ms before midnight (and before a new year), and the clock runs on.
const Real = Date;
const AT = Real.UTC(2026, 11, 31, 23, 59, 59, 990);
let shift = AT - Real.now();
class Shifted extends Real {
  constructor(...a) { if (a.length) super(...a); else super(Real.now() + shift); }
  static now() { return Real.now() + shift; }
}
globalThis.Date = Shifted;
beforeEach(() => { shift = AT - Real.now(); });
