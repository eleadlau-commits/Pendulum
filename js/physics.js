// Foucault pendulum physics.
//
// Axes are the brief's lab axes: x south, y east, z away from the Earth's
// centre, origin at the pivot. The state is [x, y, xdot, ydot]; the bob hangs
// below the pivot, so z = -sqrt(L^2 - x^2 - y^2).
//
// Force terms (per unit mass), numbered as on the "Force Term Directions" page:
//   1   gravity                       (0, 0, -g), always on
//   2   constant centrifugal c(o)     horizontal part (C, 0, 0); its vertical
//                                     part is already inside the measured g
//   3   tension                       eliminated through the constraint
//   4   friction                      several laws, see frictionAccel
//   5a  Coriolis, vertical part of Omega
//   5b  Coriolis, horizontal part of Omega
//   6   centrifugal about the pivot   c(triangle-x)
//
// E is the sum of every force per unit mass except the tension. The exact
// equations (derivation note, eq "result") are then
//   xddot = [(L^2 - x^2) Ex - x y Ey - x z Ez + (x/z^2) K] / L^2
//   yddot = [(L^2 - y^2) Ey - x y Ex - y z Ez + (y/z^2) K] / L^2
//   K = (xdot y - ydot x)^2 - L^2 (xdot^2 + ydot^2)
// Switching a term off removes it from E only, so the bob always stays on the
// sphere |triangle-x| = L whatever is switched off.

export const SIDEREAL_OMEGA = 2 * Math.PI / 86164.0905; // rad/s, the Earth's true spin
export const SOLAR_OMEGA = 2 * Math.PI / 86400;         // rad/s, the brief's value
export const EARTH_RADIUS = 6.371e6;                    // m, |o| at the lab

export const TOGGLEABLE = ['t2', 't3b', 't4', 't5a', 't5b', 't6'];

export function makeParams(opts = {}) {
  const {
    L = 67,
    g = 9.81,
    latitudeDeg = 48.846,
    Omega = SIDEREAL_OMEGA,
    oNorm = EARTH_RADIUS,
    friction = 'none',     // 'none' | 'linear' | 'quadIso' | 'quadComp'
    gammaOverM = 0,        // 1/s for 'linear', 1/m for the quadratic laws
    on = {},
  } = opts;
  const sigma = (90 - latitudeDeg) * Math.PI / 180; // co-latitude
  const cs = Math.cos(sigma), ss = Math.sin(sigma);
  return {
    L, g, latitudeDeg, Omega, oNorm, friction, gammaOverM,
    sigma, cs, ss,
    C: Omega * Omega * oNorm * cs * ss, // horizontal (south) part of term 2
    on: { t2: true, t3b: true, t4: true, t5a: true, t5b: true, t6: true, ...on },
  };
}

// Height and vertical speed from the constraint.
export function kinematics(s, p) {
  const [x, y, xd, yd] = s;
  const z = -Math.sqrt(Math.max(p.L * p.L - x * x - y * y, 1e-300));
  const zd = -(x * xd + y * yd) / z;
  return { x, y, z, xd, yd, zd };
}

const ZERO = [0, 0, 0];

export function frictionAccel(v, p) {
  const k = p.gammaOverM;
  if (!p.on.t4 || p.friction === 'none' || k === 0) return ZERO;
  const [a, b, c] = v;
  switch (p.friction) {
    case 'linear':   // Stokes: -(gamma/m) v
      return [-k * a, -k * b, -k * c];
    case 'quadIso': { // isotropic quadratic: -(gamma/m) |v| v
      const s = Math.hypot(a, b, c);
      return [-k * s * a, -k * s * b, -k * s * c];
    }
    case 'quadComp': // the brief's per-component form: -(gamma/m) |v_i| v_i
      return [-k * Math.abs(a) * a, -k * Math.abs(b) * b, -k * Math.abs(c) * c];
    default:
      return ZERO;
  }
}

// Every force term per unit mass, as 3-vectors in lab axes, plus their sum E.
export function forceTerms(k, p) {
  const { x, y, z, xd, yd, zd } = k;
  const W = p.Omega, cs = p.cs, ss = p.ss, W2 = W * W;
  const t1 = [0, 0, -p.g];
  const t2 = p.on.t2 ? [p.C, 0, 0] : ZERO;
  const t4 = frictionAccel([xd, yd, zd], p);
  const t5a = p.on.t5a ? [2 * W * cs * yd, -2 * W * cs * xd, 0] : ZERO;
  const t5b = p.on.t5b ? [0, -2 * W * ss * zd, 2 * W * ss * yd] : ZERO;
  const t6 = p.on.t6
    ? [W2 * (cs * cs * x + ss * cs * z), W2 * y, W2 * (ss * cs * x + ss * ss * z)]
    : ZERO;
  const E = [0, 1, 2].map(i => t1[i] + t2[i] + t4[i] + t5a[i] + t5b[i] + t6[i]);
  return { t1, t2, t4, t5a, t5b, t6, E };
}

// Tension per unit mass, -(triangle-x / L^2)(triangle-x . E + |v|^2).
export function tensionAccel(k, E, p) {
  const { x, y, z, xd, yd, zd } = k;
  const lam = (x * E[0] + y * E[1] + z * E[2] + xd * xd + yd * yd + zd * zd) / (p.L * p.L);
  return [-lam * x, -lam * y, -lam * z];
}

// --- the three models -----------------------------------------------------

// Our exact equations.
export function accelExact(s, p) {
  const k = kinematics(s, p);
  const { x, y, z, xd, yd } = k;
  const [Ex, Ey, Ez] = forceTerms(k, p).E;
  const L2 = p.L * p.L;
  const K = (xd * y - yd * x) ** 2 - L2 * (xd * xd + yd * yd);
  const q = K / (z * z);
  return [
    ((L2 - x * x) * Ex - x * y * Ey - x * z * Ez + x * q) / L2,
    ((L2 - y * y) * Ey - x * y * Ex - y * z * Ez + y * q) / L2,
  ];
}

// The brief's equation (4) exactly as printed (same E, different prefactor
// and coefficients). Kept so the difference can be seen, not because it is right.
export function accelEq4(s, p) {
  const k = kinematics(s, p);
  const { x, y, z, xd, yd } = k;
  const [Ex, Ey, Ez] = forceTerms(k, p).E;
  const L2 = p.L * p.L;
  const K = (xd * y - yd * x) ** 2 - L2 * (xd * xd + yd * yd);
  const q = K / (z * z);
  const pre = 1 / (L2 + x * x + y * y);
  return [
    pre * (Ex * (L2 + y * y - x * x) - 2 * Ey * x * y - Ez * x * z + x * q),
    pre * (Ey * (L2 + x * x - y * y) - 2 * Ex * x * y - Ez * y * z + y * q),
  ];
}

// The brief's small-swing equation (5): restoring term, term 5a and term 2.
// Terms 5b and 6 do not appear in it. Friction uses the horizontal velocity.
export function accelEq5(s, p) {
  const [x, y, xd, yd] = s;
  const w2 = p.g / p.L;
  const W = p.Omega;
  const f = frictionAccel([xd, yd, 0], p);
  let ax = -w2 * x + f[0];
  let ay = -w2 * y + f[1];
  if (p.on.t5a) { ax += 2 * W * p.cs * yd; ay -= 2 * W * p.cs * xd; }
  if (p.on.t2) ax += p.C;
  return [ax, ay];
}

// The brief's equation (3): large swings, no Earth rotation. Exact for a
// non-rotating Earth when gamma = 0; friction acts on the horizontal velocity
// only and is added straight to xddot, as the brief writes it.
export function accelEq3(s, p) {
  const [x, y, xd, yd] = s;
  const L2 = p.L * p.L, r2 = x * x + y * y, h2 = L2 - r2;
  const cen = (L2 * (xd * xd + yd * yd) - (x * yd - y * xd) ** 2) / (L2 * h2);
  const grav = (p.g / L2) * Math.sqrt(h2);
  const f = frictionAccel([xd, yd, 0], p);
  return [-x * cen - grav * x + f[0], -y * cen - grav * y + f[1]];
}

// The brief's equation (1) (and (2), the same equation as four first-order
// ones): small swing, no Earth rotation.
export function accelEq1(s, p) {
  const [x, y, xd, yd] = s;
  const w2 = p.g / p.L;
  const f = frictionAccel([xd, yd, 0], p);
  return [-w2 * x + f[0], -w2 * y + f[1]];
}

// Small-swing form: the tension is replaced by its leading part 3a, the
// restoring pull -(g/L)(x, y), and only the horizontal parts of the other
// terms are kept. This is what switching 3b off means. Friction acts on the
// horizontal velocity, as in the brief's equations (1) and (5).
export function accelSmall(s, p) {
  const k = kinematics(s, p);
  const { x, y, xd, yd } = k;
  const T = forceTerms(k, p);
  const f = frictionAccel([xd, yd, 0], p);
  const w2 = p.g / p.L;
  return [
    -w2 * x + T.t2[0] + T.t5a[0] + T.t5b[0] + T.t6[0] + f[0],
    -w2 * y + T.t2[1] + T.t5a[1] + T.t5b[1] + T.t6[1] + f[1],
  ];
}

// One general model: every term has a switch, including 3b.
export function accelGeneral(s, p) {
  return p.on.t3b ? accelExact(s, p) : accelSmall(s, p);
}

export const MODELS = {
  general: { label: 'Our equations', accel: accelGeneral },
  eq4printed: { label: 'Equation (4) as printed', accel: accelEq4 },
};

// Is this run planar (no z of its own)? True when 3b is off.
export function isPlanar(model, p) { return model === 'general' && !p.on.t3b; }

// The brief's equations as switch settings of the general model.
// Pieces: 2v vertical part of the constant centrifugal (always inside the
// measured g); 2h its horizontal part (switch t2); 3a the leading restoring
// pull (always on); 3b the large-swing geometry of the tension: height change,
// centripetal, string tilt (switch t3b).
export const PRESETS = {
  exact: { label: 'Exact (everything)', on: {} , has: '① ②v ②h ③a ③b ④ ⑤a ⑤b ⑥' },
  eq4: { label: 'Equation (4), corrected', on: { t6: false }, has: '① ②v ②h ③a ③b ④ ⑤a ⑤b' },
  eq5: { label: 'Equation (5), small swing', on: { t3b: false, t5b: false, t6: false }, has: '① ②v ②h ③a ④ ⑤a' },
  eq3: { label: 'Equation (3), large swing, no spin', on: { t2: false, t5a: false, t5b: false, t6: false }, has: '① ③a ③b ④' },
  eq1: { label: 'Equation (1)/(2), small swing, no spin', on: { t2: false, t3b: false, t5a: false, t5b: false, t6: false }, has: '① ③a ④' },
};
export function presetOn(key) { return { t2: true, t3b: true, t4: true, t5a: true, t5b: true, t6: true, ...PRESETS[key].on }; }

// Classical fourth-order Runge-Kutta, one step of size h.
export function rk4(s, h, p, accel) {
  const f = (u) => { const a = accel(u, p); return [u[2], u[3], a[0], a[1]]; };
  const k1 = f(s);
  const s2 = s.map((v, i) => v + 0.5 * h * k1[i]);
  const k2 = f(s2);
  const s3 = s.map((v, i) => v + 0.5 * h * k2[i]);
  const k3 = f(s3);
  const s4 = s.map((v, i) => v + h * k3[i]);
  const k4 = f(s4);
  return s.map((v, i) => v + (h / 6) * (k1[i] + 2 * k2[i] + 2 * k3[i] + k4[i]));
}

// Jacobi integral per unit mass. With no friction it is conserved, because
// the Coriolis terms do no work and terms 1, 2 and 6 have potentials:
//   J = |v|^2/2 + g z - C x - (Omega^2/2) |triangle-x_perp|^2
// (each of the last two only when its term is on). With 3b off the matching
// quantity is (xdot^2 + ydot^2)/2 + (g/2L)(x^2 + y^2) - C x. It is conserved
// only when 5b and 6 are off too: without 3b their horizontal parts do work.
export function jacobi(s, p, model = 'general') {
  if (isPlanar(model, p)) {
    const [x, y, xd, yd] = s;
    return 0.5 * (xd * xd + yd * yd) + (p.g / (2 * p.L)) * (x * x + y * y) - (p.on.t2 ? p.C * x : 0);
  }
  const k = kinematics(s, p);
  const { x, y, z, xd, yd, zd } = k;
  let J = 0.5 * (xd * xd + yd * yd + zd * zd) + p.g * z;
  if (p.on.t2) J -= p.C * x;
  if (p.on.t6) {
    const along = -p.ss * x + p.cs * z; // component along the spin axis n = (-sin sigma, 0, cos sigma)
    J -= 0.5 * p.Omega * p.Omega * (x * x + y * y + z * z - along * along);
  }
  return J;
}

// Rest point (on the x axis, y = 0): where E is parallel to the string.
export function restPoint(p, model = 'general') {
  if (isPlanar(model, p)) return [p.on.t2 ? p.C * p.L / p.g : 0, 0];
  let x = 0;
  for (let i = 0; i < 50; i++) {
    const z = -Math.sqrt(p.L * p.L - x * x);
    const W2 = p.Omega * p.Omega;
    const Ex = (p.on.t2 ? p.C : 0) + (p.on.t6 ? W2 * (p.cs * p.cs * x + p.ss * p.cs * z) : 0);
    const Ez = -p.g + (p.on.t6 ? W2 * (p.ss * p.cs * x + p.ss * p.ss * z) : 0);
    // string direction (x, z) parallel to (Ex, Ez): x / z = Ex / Ez
    const xn = p.L * Ex / Math.hypot(Ex, Ez);
    if (Math.abs(xn - x) < 1e-15) { x = xn; break; }
    x = xn;
  }
  return [x, 0];
}

// Compass bearing (degrees clockwise from north) of a horizontal offset.
// North is -x and east is +y in the brief's axes.
export function bearingOf(dx, dy) {
  return (Math.atan2(dy, -dx) * 180 / Math.PI + 360) % 360;
}

// Theoretical precession rate of the swing plane, degrees per hour,
// positive = clockwise seen from above.
export function theoryRateDegPerHour(p) {
  return p.Omega * p.cs * 180 / Math.PI * 3600;
}

// Initial state. kind: 'release' (let go from rest at amplitude A along the
// bearing), 'push' (start at the rest point moving along the bearing with the
// speed that reaches A), 'conicalCW' / 'conicalCCW' (Bravais: a circle of
// radius A, with the exact conical-pendulum speed).
// 'releaseSide': let go at amplitude A along the bearing with a sideways
// speed vPerp (m/s), positive = 90 deg clockwise from the bearing seen from
// above. This makes the slightly elliptical swing that shows Airy precession.
export function initialState(p, { A = 3, bearingDeg = 0, kind = 'release', vPerp = 0 } = {}) {
  const [x0, y0] = restPoint(p, 'general');
  const b = bearingDeg * Math.PI / 180;
  const ux = -Math.cos(b), uy = Math.sin(b);       // unit vector along the bearing
  const px = -Math.cos(b + Math.PI / 2), py = Math.sin(b + Math.PI / 2); // 90 deg clockwise
  if (kind === 'push') {
    const th = Math.asin(Math.min(A / p.L, 0.999));
    const v = Math.sqrt(2 * p.g * p.L * (1 - Math.cos(th)));
    return [x0, y0, v * ux, v * uy];
  }
  if (kind === 'conicalCW' || kind === 'conicalCCW') {
    const th = Math.asin(Math.min(A / p.L, 0.999));
    const v = Math.sqrt(p.g * p.L) * Math.sin(th) / Math.sqrt(Math.cos(th));
    const sgn = kind === 'conicalCW' ? 1 : -1;
    return [x0 + A * ux, y0 + A * uy, sgn * v * px, sgn * v * py];
  }
  if (kind === 'releaseSide') return [x0 + A * ux, y0 + A * uy, vPerp * px, vPerp * py];
  return [x0 + A * ux, y0 + A * uy, 0, 0];
}
