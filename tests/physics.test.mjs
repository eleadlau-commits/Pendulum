// Run with: node --test tests/
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  makeParams, accelExact, accelEq4, accelEq5, rk4, jacobi, kinematics, forceTerms,
  tensionAccel, restPoint, initialState, theoryRateDegPerHour, SOLAR_OMEGA,
  accelGeneral, accelEq1, accelEq3, presetOn,
} from '../js/physics.js';
import { Run } from '../js/sim.js';

const noSpin = (extra = {}) => makeParams({ Omega: 0, L: 67, g: 9.81, ...extra });

function integrate(s, p, accel, h, T) {
  const n = Math.round(T / h);
  for (let i = 0; i < n; i++) s = rk4(s, h, p, accel);
  return s;
}

test('with no spin and no friction, the exact equations are the brief\'s equation (3)', () => {
  const p = noSpin();
  const L = p.L, g = p.g;
  for (let i = 0; i < 200; i++) {
    const x = (Math.random() - 0.5) * 60, y = (Math.random() - 0.5) * 60;
    const xd = (Math.random() - 0.5) * 4, yd = (Math.random() - 0.5) * 4;
    const [ax, ay] = accelExact([x, y, xd, yd], p);
    const r2 = x * x + y * y;
    const bracket = (L * L * (xd * xd + yd * yd) - (x * yd - y * xd) ** 2) / (L * L - r2) + g * Math.sqrt(L * L - r2);
    assert.ok(Math.abs(ax - (-x / (L * L)) * bracket) < 1e-12);
    assert.ok(Math.abs(ay - (-y / (L * L)) * bracket) < 1e-12);
  }
});

test('the exact acceleration is E plus the tension, in x and y', () => {
  const p = makeParams({ Omega: 1e-2, friction: 'quadIso', gammaOverM: 0.01 }); // large Omega so every term counts
  for (let i = 0; i < 100; i++) {
    const s = [(Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, Math.random() - 0.5, Math.random() - 0.5];
    const k = kinematics(s, p);
    const { E } = forceTerms(k, p);
    const T = tensionAccel(k, E, p);
    const a = accelExact(s, p);
    assert.ok(Math.abs(a[0] - (E[0] + T[0])) < 1e-12);
    assert.ok(Math.abs(a[1] - (E[1] + T[1])) < 1e-12);
  }
});

test('energy: exact keeps it to round-off, printed (4) loses about 1% (derivation note, check 3)', () => {
  const p = noSpin();
  const s0 = [30, 0, 0, 1];
  const e0 = jacobi(s0, p);
  const sE = integrate(s0, p, accelExact, 0.01, 200);
  const s4 = integrate(s0, p, accelEq4, 0.01, 200);
  // relative to the total energy |e0|, as in the derivation note
  const relE = Math.abs(jacobi(sE, p) - e0) / Math.abs(e0);
  const rel4 = Math.abs(jacobi(s4, p) - e0) / Math.abs(e0);
  assert.ok(relE < 1e-12, `exact drift ${relE}`);
  assert.ok(rel4 > 5e-3 && rel4 < 2e-2, `eq4 drift ${rel4}`);
});

test('with every term on and no friction, the Jacobi integral is conserved', () => {
  const p = makeParams({ latitudeDeg: 48.846 });
  const s0 = initialState(p, { A: 3, bearingDeg: 0 });
  const scale = p.g * 9 / (2 * p.L);
  const s = integrate(s0, p, accelExact, 0.01, 1800);
  const drift = Math.abs(jacobi(s, p) - jacobi(s0, p)) / scale;
  assert.ok(drift < 1e-8, `drift ${drift}`);
});

test('rest point sits about 11 cm south at Paris', () => {
  const p = makeParams({ latitudeDeg: 48.846, Omega: SOLAR_OMEGA });
  const [x0] = restPoint(p);
  assert.ok(x0 > 0.10 && x0 < 0.12, `x0 = ${x0}`);
});

test('measured precession rate matches Omega cos(sigma) to 0.5% at Paris', () => {
  const p = makeParams({ latitudeDeg: 48.846 });
  const s0 = initialState(p, { A: 3, bearingDeg: 0 });
  const run = new Run('general', p, s0, 0.02);
  for (let i = 0; i < 2 * 3600 / 0.02; i++) run.step();
  const rate = run.rate(10000);
  const th = theoryRateDegPerHour(p);
  assert.ok(Math.abs(rate / th - 1) < 5e-3, `rate ${rate} vs ${th}`);
});

test('equation (5) and the exact equations agree for a small swing over a few periods', () => {
  const p = makeParams({});
  const s0 = initialState(p, { A: 0.5 });
  const a = integrate(s0, p, accelExact, 0.01, 60);
  const b = integrate(s0, p, accelEq5, 0.01, 60);
  assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.01);
});

test('switching terms off never takes the bob off the sphere', () => {
  for (const off of ['t2', 't4', 't5a', 't5b', 't6']) {
    const p = makeParams({ Omega: 1e-3, friction: 'linear', gammaOverM: 1e-3, on: { [off]: false } });
    const s = integrate(initialState(p, { A: 20, kind: 'conicalCW' }), p, accelExact, 0.01, 100);
    assert.ok(s[0] ** 2 + s[1] ** 2 < p.L ** 2 && s.every(Number.isFinite));
  }
});

const rnd = () => [(Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, Math.random() - 0.5, Math.random() - 0.5];
function sameAccel(p, f, g, tol = 1e-12) {
  for (let i = 0; i < 200; i++) {
    const s = rnd(), a = f(s, p), b = g(s, p);
    assert.ok(Math.abs(a[0] - b[0]) < tol && Math.abs(a[1] - b[1]) < tol, `${a} vs ${b}`);
  }
}

test('the eq (5) preset is the brief\'s equation (5), with friction', () => {
  sameAccel(makeParams({ Omega: 1e-2, friction: 'quadComp', gammaOverM: 0.01, on: presetOn('eq5') }), accelGeneral, accelEq5);
});

test('the eq (1) preset is the brief\'s equation (1)', () => {
  sameAccel(makeParams({ Omega: 1e-2, friction: 'quadComp', gammaOverM: 0.01, on: presetOn('eq1') }), accelGeneral, accelEq1);
});

test('the eq (3) preset is the brief\'s equation (3) when gamma = 0', () => {
  sameAccel(makeParams({ Omega: 1e-2, on: presetOn('eq3') }), accelGeneral, accelEq3);
});

test('the corrected eq (4) preset differs from exact only by term 6', () => {
  const p4 = makeParams({ Omega: 1e-2, on: presetOn('eq4') });
  const pE = makeParams({ Omega: 1e-2, on: { t6: false } });
  sameAccel(p4, accelGeneral, (s) => accelExact(s, pE));
});

test('with 3b off, the reduced energy is conserved unless 5b or 6 is on', () => {
  const run = (on) => {
    const p = makeParams({ Omega: 1e-3, on: { t3b: false, t2: false, ...on } }); // t2 off: at this Omega it would exceed g
    const s0 = initialState(p, { A: 10, bearingDeg: 30 });
    const s = integrate(s0, p, accelGeneral, 0.01, 600);
    return Math.abs(jacobi(s, p) - jacobi(s0, p)) / (p.g * 100 / (2 * p.L));
  };
  assert.ok(run({ t5b: false, t6: false }) < 1e-9);
  assert.ok(run({ t5b: true, t6: false }) > 1e-6);
  assert.ok(run({ t5b: false, t6: true }) > 1e-6);
});

test('Airy precession: eq (3) with a sideways push turns at (3/8) A v / L^2, in the sense of the orbit', () => {
  for (const v of [0.1, -0.1]) {
    const p = makeParams({ on: presetOn('eq3') });
    const s0 = initialState(p, { A: 3, bearingDeg: 0, kind: 'releaseSide', vPerp: v });
    const run = new Run('general', p, s0, 0.02);
    for (let i = 0; i < 3600 / 0.02; i++) run.step();
    const airy = 3 / 8 * 3 * v / (p.L * p.L) * 180 / Math.PI * 3600; // b = v / omega, so omega a b = A v
    const rate = run.rate(10000);
    assert.ok(Math.abs(rate / airy - 1) < 0.05, `rate ${rate} vs Airy ${airy}`);
  }
});
