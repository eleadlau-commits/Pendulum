import * as THREE from 'three';
import {
  makeParams, MODELS, initialState, kinematics, forceTerms, tensionAccel, theoryRateDegPerHour,
  SIDEREAL_OMEGA, SOLAR_OMEGA, TOGGLEABLE,
} from './physics.js';
import { Run, Series } from './sim.js';
import { LabScene, TERM_KEYS, TERM_LABELS } from './scene3d.js';
import { GlobeScene } from './globe.js';
import { drawChart } from './charts.js';

const $ = (id) => document.getElementById(id);
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

// ---------------------------------------------------------------- terms table
const TERMS = [
  { k: 't1', name: 'Gravity', hint: 'straight down; always on', fixed: true },
  { k: 't2', name: 'Centrifugal, constant', hint: 'points south; its vertical part is inside g' },
  { k: 't3', name: 'Tension', hint: 'from the constraint; always on', fixed: true },
  { k: 't4', name: 'Friction', hint: 'choose the law below' },
  { k: 't5a', name: 'Coriolis, vertical Ω', hint: 'Ω cos σ: turns the swing' },
  { k: 't5b', name: 'Coriolis, horizontal Ω', hint: 'Ω sin σ: east–west and along the string' },
  { k: 't6', name: 'Centrifugal about the pivot', hint: 'about 10⁻⁸ g' },
];
const NOT_IN_EQ5 = new Set(['t5b', 't6']);

const on = { main: {}, ghost: {} };
for (const k of TOGGLEABLE) { on.main[k] = true; on.ghost[k] = true; }

function buildTable() {
  const tb = $('terms').querySelector('tbody');
  tb.innerHTML = '';
  for (const t of TERMS) {
    const tr = document.createElement('tr');
    tr.dataset.k = t.k;
    tr.innerHTML = `<td class="num" style="color:var(--${t.k})">${TERM_LABELS[t.k]}</td>
      <td class="lbl">${t.name}<small>${t.hint}</small></td>
      <td><input type="checkbox" data-run="main" ${t.fixed ? 'checked disabled' : ''}></td>
      <td><input type="checkbox" data-run="ghost" ${t.fixed ? 'checked disabled' : ''}></td>
      <td class="mag">–</td>`;
    tb.appendChild(tr);
  }
  tb.addEventListener('change', (e) => {
    const cb = e.target; if (!cb.dataset.run) return;
    on[cb.dataset.run][cb.closest('tr').dataset.k] = cb.checked;
    restart();
  });
  syncTable();
}

function syncTable() {
  for (const tr of $('terms').querySelectorAll('tbody tr')) {
    const k = tr.dataset.k;
    for (const run of ['main', 'ghost']) {
      const cb = tr.querySelector(`input[data-run=${run}]`);
      if (TERMS.find(t => t.k === k).fixed) continue;
      const model = $(run === 'main' ? 'mainModel' : 'ghostModel').value;
      const absent = model === 'eq5' && NOT_IN_EQ5.has(k);
      cb.disabled = absent || model === 'none';
      cb.checked = !absent && on[run][k];
      cb.title = absent ? 'This term is not in equation (5)' : '';
    }
  }
}

for (const id of ['mainModel', 'ghostModel']) {
  const sel = $(id);
  if (id === 'ghostModel') sel.add(new Option('None', 'none'));
  for (const [k, m] of Object.entries(MODELS)) sel.add(new Option(m.label, k));
}
$('mainModel').value = 'exact';
$('ghostModel').value = 'eq5';

// ---------------------------------------------------------------- inputs
const PRESETS = {
  paris: { lat: 48.846, L: 67, A: 3 },
  pole: { lat: 90, L: 67, A: 3 },
  equator: { lat: 0, L: 67, A: 3 },
  sydney: { lat: -33.87, L: 67, A: 3 },
  short: { lat: 48.846, L: 2, A: 0.15 },
};

function readInputs() {
  const lat = +$('lat').value, L = +$('L').value;
  let A = +$('A').value;
  A = Math.min(A, 0.9 * L);
  const fr = $('friction').value;
  const gam = Math.pow(10, +$('gam').value);
  return {
    lat, L, A, g: +$('g').value || 9.81,
    Omega: $('omega').value === 'solar' ? SOLAR_OMEGA : SIDEREAL_OMEGA,
    kind: $('kind').value, bearing: +$('bear').value, friction: fr, gammaOverM: fr === 'none' ? 0 : gam,
  };
}

function showOutputs() {
  const lat = +$('lat').value;
  $('latOut').textContent = `${Math.abs(lat).toFixed(2)}° ${lat > 0 ? 'N' : lat < 0 ? 'S' : ''}`;
  $('LOut').textContent = `${(+$('L').value).toFixed(1)} m`;
  const A = Math.min(+$('A').value, 0.9 * +$('L').value);
  $('AOut').textContent = `${A.toFixed(2)} m`;
  $('bearOut').textContent = `${$('bear').value}°`;
  const fr = $('friction').value;
  $('gammaUnit').textContent = fr === 'linear' ? '(1/s)' : fr === 'none' ? '' : '(1/m)';
  $('gamOut').textContent = fr === 'none' ? 'off' : Math.pow(10, +$('gam').value).toExponential(2);
  $('gam').disabled = fr === 'none';
  const F = {
    none: 'No friction: the Jacobi integral should stay constant, so its drift measures the integration error.',
    linear: 'Stokes: f/m = −(γ/m) v⃗, with v⃗ the velocity relative to the floor (3D, including ż).',
    quadIso: 'Quadratic: f/m = −(γ/m) |v⃗| v⃗. Does not depend on the choice of axes.',
    quadComp: "The brief's form: f_i/m = −(γ/m) |v_i| v_i for each axis. It depends on the axes.",
  };
  $('fricFormula').textContent = F[fr];
}

$('preset').addEventListener('change', () => {
  const p = PRESETS[$('preset').value];
  if (!p) return;
  $('lat').value = p.lat; $('L').value = p.L; $('A').value = p.A;
  $('A').max = Math.min(30, 0.9 * p.L);
  showOutputs(); restart(true);
});
for (const id of ['lat', 'L', 'A']) $(id).addEventListener('input', () => {
  $('preset').value = 'custom';
  if (id === 'L') $('A').max = Math.min(30, 0.9 * +$('L').value);
  showOutputs();
});
for (const id of ['lat', 'L', 'A', 'bear']) $(id).addEventListener('change', () => restart(id !== 'bear'));
$('bear').addEventListener('input', showOutputs);
for (const id of ['kind', 'g', 'omega', 'friction']) $(id).addEventListener('change', () => { showOutputs(); restart(); });
$('gam').addEventListener('input', showOutputs);
$('gam').addEventListener('change', () => restart());
for (const id of ['mainModel', 'ghostModel']) $(id).addEventListener('change', () => { syncTable(); restart(); });

let playing = true;
$('play').addEventListener('click', () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; });
$('reset').addEventListener('click', () => restart());

// ---------------------------------------------------------------- 3D
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
const lab = new LabScene(renderer);
const globe = new GlobeScene(renderer);
let view = 'lab', camKind = 'floor';

for (const b of document.querySelectorAll('[data-view]')) b.addEventListener('click', () => {
  view = b.dataset.view;
  document.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x === b));
  $('camSeg').classList.toggle('disabled', view === 'globe');
  lab.controls.enabled = view !== 'globe';
  globe.controls.enabled = view === 'globe';
  if (view !== 'turn') lab.setFrameRotation(0);
  $('spaceWrap').hidden = view !== 'globe';
  if (view === 'globe') globe.lookAtLab(sim.I.lat);
  renderLegend();
});
for (const b of document.querySelectorAll('[data-cam]')) b.addEventListener('click', () => {
  camKind = b.dataset.cam;
  document.querySelectorAll('[data-cam]').forEach(x => x.classList.toggle('on', x === b));
  lab.setCamera(camKind, sim.main.rest);
});
$('showArrows').addEventListener('change', renderLegend);

// ---------------------------------------------------------------- simulation state
const sim = {};

function restart(rebuild = true) {
  const I = readInputs();
  const base = { L: I.L, g: I.g, latitudeDeg: I.lat, Omega: I.Omega, friction: I.friction, gammaOverM: I.gammaOverM };
  const mm = $('mainModel').value, gm = $('ghostModel').value;
  const eff = (run, model) => {
    const o = { ...on[run] };
    if (model === 'eq5') for (const k of NOT_IN_EQ5) o[k] = false;
    return o;
  };
  const pMain = makeParams({ ...base, on: eff('main', mm) });
  const pGhost = makeParams({ ...base, on: eff('ghost', gm) });
  const s0 = initialState(pMain, { A: I.A, bearingDeg: I.bearing, kind: I.kind });
  const T0 = 2 * Math.PI * Math.sqrt(I.L / I.g);
  const h = Math.min(0.02, T0 / 800);
  Object.assign(sim, {
    I, T0, h, pMain, pGhost,
    main: new Run(mm, pMain, s0, h),
    ghost: gm === 'none' ? null : new Run(gm, pGhost, s0, h),
    trailMain: [], trailGhost: [], nextTrail: 0, trailDt: T0 / 60, trailMax: 60 * 30,
    sPlaneMain: new Series(), sPlaneGhost: new Series(), sJac: new Series(), sSep: new Series(),
    nTurnMain: 0, nTurnGhost: 0, wallSpeed: 0,
    energyScale: I.g * I.A * I.A / (2 * I.L),
  });
  sim.sPlaneMain.reset(0); sim.sPlaneGhost.reset(0);
  sim.sJac.reset(T0 / 4); sim.sSep.reset(T0 / 4);
  sim.bearing0 = (I.kind === 'release' || I.kind === 'push') ? I.bearing % 180 : null;
  if (rebuild || !lab.built) {
    lab.build(I.L, I.A, sim.main.rest);
    lab.setCamera(camKind, sim.main.rest);
  } else lab.resetDots();
  lab.resetDots();
  $('showGhost').disabled = !sim.ghost;
  renderLegend();
  lastUi = 0;
  showSizeNote();
}

function stepSim(simSeconds, budgetMs) {
  const t0 = performance.now();
  const n = Math.max(0, Math.round(simSeconds / sim.h));
  let done = 0;
  for (; done < n; done++) {
    sim.main.step();
    if (sim.ghost) sim.ghost.step();
    const t = sim.main.t;
    if (t >= sim.nextTrail) {
      sim.trailMain.push([sim.main.s[0], sim.main.s[1]]);
      if (sim.ghost) sim.trailGhost.push([sim.ghost.s[0], sim.ghost.s[1]]);
      if (sim.trailMain.length > sim.trailMax * 1.2) {
        sim.trailMain.splice(0, sim.trailMain.length - sim.trailMax);
        sim.trailGhost.splice(0, Math.max(0, sim.trailGhost.length - sim.trailMax));
      }
      sim.nextTrail = t + sim.trailDt;
    }
    if (t >= sim.sJac.next) sim.sJac.push(t, [sim.main.jacobiDrift(sim.energyScale), sim.ghost ? sim.ghost.jacobiDrift(sim.energyScale) : NaN]);
    if (sim.ghost && t >= sim.sSep.next) {
      const a = sim.main.position3(), b = sim.ghost.position3();
      sim.sSep.push(t, [Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])]);
    }
    if ((done & 127) === 127 && performance.now() - t0 > budgetMs) { done++; break; }
  }
  // turning points to chart series
  for (; sim.nTurnMain < sim.main.turns.length; sim.nTurnMain++) { const q = sim.main.turns[sim.nTurnMain]; sim.sPlaneMain.push(q.t, [q.bearing]); }
  if (sim.ghost) for (; sim.nTurnGhost < sim.ghost.turns.length; sim.nTurnGhost++) { const q = sim.ghost.turns[sim.nTurnGhost]; sim.sPlaneGhost.push(q.t, [q.bearing]); }
  return done * sim.h;
}

// ---------------------------------------------------------------- readouts
function fmtTime(t) {
  if (t < 120) return `${t.toFixed(1)} s`;
  if (t < 7200) return `${Math.floor(t / 60)} min ${Math.floor(t % 60).toString().padStart(2, '0')} s`;
  return `${Math.floor(t / 3600)} h ${Math.floor((t % 3600) / 60).toString().padStart(2, '0')} min`;
}
const sig = (v, n = 4) => (v === null || !Number.isFinite(v)) ? '–' : (Math.abs(v) < 1e-3 && v !== 0 ? v.toExponential(2) : v.toPrecision(n));

function readouts() {
  const m = sim.main, g = sim.ghost, p = sim.pMain;
  const th = theoryRateDegPerHour(p);
  const rate = (r) => r.rate();
  const full = Math.abs(th) > 1e-9 ? 360 / Math.abs(th) : Infinity;
  const ghostSpan = (txt) => g ? ` <span class="ghost">· ${txt}</span>` : '';
  const conical = sim.bearing0 === null;
  const cards = [];
  cards.push(['Swing direction turns at',
    conical ? '<span class="th">Not defined for a conical start: watch the orbit instead.</span>' :
    `<b class="main">${sig(rate(m))}</b>${ghostSpan(sig(g && rate(g)))} °/h<br><span class="th">Theory Ω sin λ = ${sig(th)} °/h, one full turn in ${Number.isFinite(full) ? sig(full, 3) + ' h' : 'never'}. Positive = clockwise from above.</span>`]);
  cards.push(['Swing period',
    `<b class="main">${sig(m.period(), 6)}</b>${ghostSpan(sig(g && g.period(), 6))} s<br><span class="th">Small-swing 2π√(L/g) = ${sig(sim.T0, 6)} s</span>`]);
  const last = (r) => r.turns.length ? r.turns[r.turns.length - 1].r : null;
  cards.push(['Amplitude now',
    `<b class="main">${sig(last(m))}</b>${ghostSpan(sig(g && last(g)))} m<br><span class="th">Started at ${sim.I.A.toFixed(2)} m. Shrinks only with friction.</span>`]);
  cards.push(['Rest point',
    `<b class="main">${(m.rest[0] * 100).toFixed(2)} cm</b> south of the point under the pivot<br><span class="th">From ②, the constant centrifugal term.</span>`]);
  const fr = sim.I.friction !== 'none';
  cards.push(['Jacobi integral drift',
    fr ? '<span class="th">Friction is on, so it is not conserved.</span>' :
    `<b class="main">${sig(m.jacobiDrift(sim.energyScale), 2)}</b>${ghostSpan(sig(g && g.jacobiDrift(sim.energyScale), 2))}<br><span class="th">Fraction of the swing energy. Exact model: integration error only.</span>`]);
  if (g) {
    const a = m.position3(), b = g.position3();
    cards.push(['Distance between the bobs', `<b>${sig(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), 3)} m</b><br><span class="th">Main: ${MODELS[m.model].label}. Comparison: ${MODELS[g.model].label}.</span>`]);
  }
  $('readouts').innerHTML = cards.map(([h, v]) => `<div class="ro"><h3>${h}</h3><div class="v">${v}</div></div>`).join('');

  // live magnitudes
  const k = kinematics(m.s, p);
  const T = forceTerms(k, p);
  const terms = { ...T, t3: tensionAccel(k, T.E, p) };
  for (const tr of $('terms').querySelectorAll('tbody tr')) {
    const key = tr.dataset.k;
    const a = terms[key];
    const mag = a ? Math.hypot(...a) : 0;
    const active = key === 't1' || key === 't3' || (p.on[key] && !(key === 't4' && sim.I.friction === 'none'));
    tr.classList.toggle('off', !active);
    tr.querySelector('.mag').textContent = active ? fmtSize(mag) : 'off';
  }
}

// ---------------------------------------------------------------- size units
// 'abs': m/s^2. 'rest': percentage of g A / L, the horizontal restoring force
// per unit mass at full swing, the reference used in the approximations
// tables. 'g': percentage of g. A is the starting amplitude, so the reference
// stays fixed during a run and a term that shrinks with friction is seen to shrink.
let sizeMode = 'abs';
function sizeRef() {
  if (sizeMode === 'rest') return sim.I.g * sim.I.A / sim.I.L;
  if (sizeMode === 'g') return sim.I.g;
  return 1;
}
function fmtSize(mag) {
  if (sizeMode === 'abs') return mag.toExponential(1);
  const pct = 100 * mag / sizeRef();
  if (pct >= 0.001) return (pct >= 100 ? Math.round(pct).toString() : pct.toPrecision(2)) + '%';
  return pct.toExponential(1) + '%';
}
function showSizeNote() {
  $('magHead').textContent = sizeMode === 'abs' ? 'Now (m/s²)' : sizeMode === 'rest' ? 'Now (% of gA/L)' : 'Now (% of g)';
  const note = $('sizeNote');
  note.hidden = sizeMode === 'abs';
  if (sizeMode === 'rest') note.textContent = `Reference: gA/L = ${sizeRef().toPrecision(3)} m/s², the restoring force per unit mass at full swing (A = ${sim.I.A.toFixed(2)} m, the starting amplitude). This is the yardstick in the approximations tables. Sizes are live: velocity terms (④, ⑤a, ⑤b) peak as the bob passes the centre.`;
  if (sizeMode === 'g') note.textContent = `Reference: g = ${sim.I.g} m/s². Gravity ① and the tension ③ sit near 100% by construction; the horizontal terms are tiny on this scale.`;
}
for (const b of document.querySelectorAll('[data-size]')) b.addEventListener('click', () => {
  sizeMode = b.dataset.size;
  document.querySelectorAll('[data-size]').forEach(x => x.classList.toggle('on', x === b));
  showSizeNote();
  readouts();
});

function charts() {
  const t = sim.main.t;
  const [u, us] = t < 600 ? [1, 's'] : t < 3 * 3600 ? [60, 'min'] : [3600, 'h'];
  const tt = (arr) => arr.map(x => x / u);
  const main = css('--accent'), ghost = css('--ghost'), mut = css('--mut');
  const showG = sim.ghost && $('showGhost').checked;
  const plane = [{ t: tt(sim.sPlaneMain.t), v: sim.sPlaneMain.v.map(x => x[0]), color: main }];
  if (showG) plane.push({ t: tt(sim.sPlaneGhost.t), v: sim.sPlaneGhost.v.map(x => x[0]), color: ghost });
  if (sim.bearing0 !== null && sim.sPlaneMain.t.length) {
    const b0 = sim.main.turns[0].bearing - theoryRateDegPerHour(sim.pMain) * sim.main.turns[0].t / 3600;
    const th = theoryRateDegPerHour(sim.pMain) / 3600;
    plane.push({ t: [0, t / u], v: [b0, b0 + th * t], color: mut, dash: [5, 4], width: 1.2 });
  }
  drawChart($('chPlane'), plane, { xLabel: `time (${us})`, yLabel: 'bearing (°)' });
  const jac = [{ t: tt(sim.sJac.t), v: sim.sJac.v.map(x => x[0]), color: main }];
  if (showG) jac.push({ t: tt(sim.sJac.t), v: sim.sJac.v.map(x => x[1]), color: ghost });
  drawChart($('chJac'), jac, { xLabel: `time (${us})`, yLabel: 'ΔJ / (gA²/2L)', empty: 'Waiting for data' });
  drawChart($('chSep'), sim.ghost ? [{ t: tt(sim.sSep.t), v: sim.sSep.v.map(x => x[0]), color: css('--fg') }] : [],
    { xLabel: `time (${us})`, yLabel: 'distance (m)', empty: 'Choose a comparison run to see this' });
}

function renderLegend() {
  const items = [];
  if (view === 'globe') {
    items.push('<span><i style="background:#1d4ed8"></i>swing line now</span>', '<span><i style="background:#555"></i>swing line at the start</span>', '<span><i style="background:#c2560f"></i>north</span>');
  } else {
    items.push(`<span><i style="background:var(--accent)"></i>${MODELS[$('mainModel').value].label}</span>`);
    if ($('ghostModel').value !== 'none') items.push(`<span><i style="background:var(--ghost)"></i>${MODELS[$('ghostModel').value].label}</span>`);
    items.push('<span><i style="background:var(--mut)"></i>dashed: theory line</span>');
    if ($('showArrows').checked) items.push('<span>Arrows: length grows with log |a|</span>');
  }
  $('legend').innerHTML = items.join('');
}

// ---------------------------------------------------------------- loop
let lastFrame = performance.now(), lastUi = 0;
function frame(now) {
  const dtWall = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;
  if (playing && dtWall > 0) {
    const want = +$('speed').value * dtWall;
    const got = stepSim(want, 14);
    sim.wallSpeed = 0.9 * sim.wallSpeed + 0.1 * (got / dtWall);
  }

  const W = canvas.clientWidth, H = canvas.clientHeight;
  if (canvas.width !== Math.round(W * renderer.getPixelRatio()) || canvas.height !== Math.round(H * renderer.getPixelRatio())) renderer.setSize(W, H, false);
  const showG = !!sim.ghost && $('showGhost').checked;
  const m = sim.main;

  if (view === 'globe') {
    const lastB = m.turns.length ? ((m.turns[m.turns.length - 1].bearing % 180) + 180) % 180 : (sim.bearing0 ?? 0);
    globe.setLab(sim.I.lat, lastB, sim.bearing0 ?? lastB);
    globe.render(W / H, sim.pMain.Omega * m.t, $('spaceFrame').checked);
  } else {
    const pos = m.position3();
    lab.setPendulum(lab.main, pos, true);
    lab.setPendulum(lab.ghost, sim.ghost ? sim.ghost.position3() : pos, showG);
    lab.setTrail(lab.trailMain, sim.trailMain, true);
    lab.setTrail(lab.trailGhost, sim.trailGhost, showG);
    lab.syncDots(lab.dotsMain, m.turns, true);
    if (sim.ghost) lab.syncDots(lab.dotsGhost, sim.ghost.turns, showG); else lab.dotsGhost.pts.visible = false;
    lab.theory.visible = sim.bearing0 !== null;
    if (sim.bearing0 !== null) lab.setTheory(m.rest, sim.bearing0 + theoryRateDegPerHour(sim.pMain) * m.t / 3600);
    const k = kinematics(m.s, sim.pMain);
    const T = forceTerms(k, sim.pMain);
    const terms = { ...T, t3: tensionAccel(k, T.E, sim.pMain) };
    if (m.model === 'eq5') { terms.t3 = null; }
    lab.setArrows(pos, terms, $('showArrows').checked);
    lab.setFrameRotation(view === 'turn' ? sim.pMain.Omega * sim.pMain.cs * m.t : 0);
    lab.render(W / H);
  }

  $('hud').innerHTML = `t = ${fmtTime(m.t)}<br>speed ≈ ${sim.wallSpeed >= 10 ? Math.round(sim.wallSpeed) : sim.wallSpeed.toFixed(1)}×` +
    (m.failed ? '<br><b>Run stopped: the bob left the model\'s range</b>' : '') +
    (view === 'turn' ? '<br>camera turns with Ω cos σ (not an inertial frame)' : '') +
    (view === 'globe' ? ($('spaceFrame').checked ? '<br>space frame: the Earth turns under the swing' : '<br>Earth frame: the swing line turns on the floor') : '');

  if (now - lastUi > 250) { readouts(); charts(); lastUi = now; }
  requestAnimationFrame(frame);
}

buildTable();
showOutputs();
restart(true);
requestAnimationFrame(frame);
window.__sim = sim; // for debugging in the console
