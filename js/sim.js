// One integrated run of one model, with the measurements the page shows.
import { MODELS, rk4, jacobi, restPoint, bearingOf, kinematics, isPlanar } from './physics.js';

export class Run {
  constructor(model, p, s0, h) {
    this.model = model;
    this.accel = MODELS[model].accel;
    this.p = p;
    this.s = s0.slice();
    this.t = 0;
    this.h = h;
    this.rest = restPoint(p, model);
    this.J0 = jacobi(s0, p, model);
    this.turns = [];          // turning points: {t, bearing (unwrapped, deg), r}
    this.prevRdot = this.rdot();
    this.unwrapped = null;
    this.failed = false;
  }

  rdot() {
    const [x, y, xd, yd] = this.s;
    return (x - this.rest[0]) * xd + (y - this.rest[1]) * yd;
  }

  step() {
    if (this.failed) return;
    const s = rk4(this.s, this.h, this.p, this.accel);
    if (!s.every(Number.isFinite) || s[0] * s[0] + s[1] * s[1] >= this.p.L * this.p.L) {
      this.failed = true;
      return;
    }
    this.s = s;
    this.t += this.h;
    const rd = this.rdot();
    if (this.prevRdot > 0 && rd <= 0) this.recordTurn();
    this.prevRdot = rd;
  }

  // Outermost point of a swing: record which way the swing points.
  recordTurn() {
    const dx = this.s[0] - this.rest[0], dy = this.s[1] - this.rest[1];
    const raw = bearingOf(dx, dy) % 180; // a swing line has no head or tail
    if (this.unwrapped === null) this.unwrapped = raw;
    else {
      let d = raw - (this.unwrapped % 180 + 180) % 180;
      if (d > 90) d -= 180;
      if (d < -90) d += 180;
      this.unwrapped += d;
    }
    this.turns.push({ t: this.t, bearing: this.unwrapped, r: Math.hypot(dx, dy), x: this.s[0], y: this.s[1] });
  }

  jacobiDrift(scale) {
    return (jacobi(this.s, this.p, this.model) - this.J0) / scale;
  }

  position3() {
    if (isPlanar(this.model, this.p)) {
      // with 3b off (eq (1), eq (5)) there is no z; draw it on the sphere so the two bobs can be compared
      const [x, y] = this.s;
      return [x, y, -Math.sqrt(Math.max(this.p.L ** 2 - x * x - y * y, 0))];
    }
    const k = kinematics(this.s, this.p);
    return [k.x, k.y, k.z];
  }

  // Least-squares precession rate (deg/h) over the last n turning points.
  rate(n = 400) {
    const pts = this.turns.slice(-n);
    if (pts.length < 6) return null;
    const m = pts.length;
    let st = 0, sb = 0;
    for (const q of pts) { st += q.t; sb += q.bearing; }
    st /= m; sb /= m;
    let num = 0, den = 0;
    for (const q of pts) { num += (q.t - st) * (q.bearing - sb); den += (q.t - st) ** 2; }
    if (den === 0) return null;
    return num / den * 3600;
  }

  // Mean swing period from turning points (two per period).
  period(n = 40) {
    const pts = this.turns.slice(-n);
    if (pts.length < 3) return null;
    return 2 * (pts[pts.length - 1].t - pts[0].t) / (pts.length - 1);
  }
}

// Fixed-size store for chart series that halves its resolution when full,
// so a run of any length fits.
export class Series {
  constructor(cap = 1500) { this.cap = cap; this.dt = null; this.next = 0; this.t = []; this.v = []; }
  reset(dt) { this.dt = dt; this.next = 0; this.t = []; this.v = []; }
  push(t, vals) {
    if (t < this.next) return;
    this.t.push(t); this.v.push(vals);
    this.next = t + this.dt;
    if (this.t.length >= this.cap) {
      this.t = this.t.filter((_, i) => i % 2 === 0);
      this.v = this.v.filter((_, i) => i % 2 === 0);
      this.dt *= 2;
    }
  }
}
