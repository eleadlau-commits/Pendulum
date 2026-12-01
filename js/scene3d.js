// The lab scene: pivot, string, bob, floor, traces and force arrows.
// Lab axes (x south, y east, z up) map to three.js as X = east, Y = up,
// Z = south. Both are right-handed (south x east = up, Z x X = Y).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export const toV = (a) => new THREE.Vector3(a[1], a[2], a[0]);

export const TERM_KEYS = ['t1', 't2', 't3', 't4', 't5a', 't5b', 't6'];
export const TERM_LABELS = { t1: '①', t2: '②h', t3: '③', t4: '④', t5a: '⑤a', t5b: '⑤b', t6: '⑥' };

function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'; }

function textSprite(text, color, px = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.font = `600 ${px}px system-ui, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,0.35)';
  g.strokeText(text, 64, 66);
  g.fillStyle = color; g.fillText(text, 64, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.renderOrder = 10;
  return s;
}

export class LabScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.01, 2000);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.root = new THREE.Group();          // everything fixed to the floor
    this.scene.add(this.root);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.7));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(30, 80, 40);
    this.scene.add(sun);
    this.arrows = {};
    this.arrowLabels = {};
    this.built = false;
  }

  // (Re)build everything that depends on L and A.
  build(L, A, rest) {
    this.L = L; this.A = A;
    this.root.clear();
    const R = Math.max(A * 1.5, 1.2) + 0.5;
    this.floorY = -L - 0.02;
    const ink = css('--fg'), mut = css('--mut');

    // ceiling plate and pivot
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(L * 0.05 + 0.3, L * 0.05 + 0.3, 0.15, 32),
      new THREE.MeshStandardMaterial({ color: 0x8a8f99, metalness: 0.4, roughness: 0.5 }));
    plate.position.y = 0.1;
    this.root.add(plate);

    // floor: a disc with rings every metre and a compass
    const floor = new THREE.Mesh(new THREE.CircleGeometry(R, 96),
      new THREE.MeshStandardMaterial({ color: new THREE.Color(css('--card')), roughness: 0.95, side: THREE.DoubleSide }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = this.floorY - 0.002;
    this.root.add(floor);
    const ringMat = new THREE.LineBasicMaterial({ color: new THREE.Color(mut), transparent: true, opacity: 0.35 });
    const step = R > 12 ? 5 : R > 4 ? 1 : 0.25;
    for (let r = step; r < R; r += step) {
      const pts = [];
      for (let i = 0; i <= 128; i++) { const a = i / 128 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * r, this.floorY, Math.sin(a) * r)); }
      this.root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat));
    }
    const axisMat = new THREE.LineBasicMaterial({ color: new THREE.Color(mut), transparent: true, opacity: 0.6 });
    this.root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-R, this.floorY, 0), new THREE.Vector3(R, this.floorY, 0),
      new THREE.Vector3(0, this.floorY, -R), new THREE.Vector3(0, this.floorY, R)]), axisMat));
    const lab = [['N', [-1, 0]], ['S', [1, 0]], ['E', [0, 1]], ['W', [0, -1]]];
    for (const [t, [sx, ey]] of lab) {
      const s = textSprite(t, t === 'N' ? css('--accent2') : ink, 60);
      s.position.copy(toV([sx * R * 1.09, ey * R * 1.09, 0]));
      s.position.y = this.floorY + 0.05;
      s.scale.setScalar(R / 6);
      this.root.add(s);
    }

    // rest point marker
    const rp = new THREE.Mesh(new THREE.RingGeometry(R * 0.012, R * 0.022, 24), new THREE.MeshBasicMaterial({ color: new THREE.Color(css('--accent2')), side: THREE.DoubleSide }));
    rp.rotation.x = -Math.PI / 2;
    rp.position.copy(toV([rest[0], rest[1], 0])); rp.position.y = this.floorY + 0.004;
    this.root.add(rp);

    // theory line (where Omega cos sigma says the swing should point)
    this.theory = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
      new THREE.LineDashedMaterial({ color: new THREE.Color(mut), dashSize: R / 30, gapSize: R / 40 }));
    this.root.add(this.theory);

    // pendulum(s)
    const bobR = Math.min(0.18 * Math.max(1, L / 67), Math.max(A * 0.06, 0.03));
    this.bobR = bobR;
    this.main = this.makePendulum(css('--accent'), 1, bobR);
    this.ghost = this.makePendulum(css('--ghost'), 0.45, bobR);

    // traces
    this.trailMain = this.makeTrail(css('--accent'), 0.9);
    this.trailGhost = this.makeTrail(css('--ghost'), 0.6);
    this.dotsMain = this.makeDots(css('--accent'));
    this.dotsGhost = this.makeDots(css('--ghost'));

    // force arrows
    for (const k of TERM_KEYS) {
      const col = new THREE.Color(css('--' + k));
      const a = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 1, col, 0.2, 0.1);
      a.line.material.depthTest = false; a.cone.material.depthTest = false;
      a.renderOrder = 5;
      this.root.add(a);
      this.arrows[k] = a;
      const lbl = textSprite(TERM_LABELS[k], css('--' + k), 56);
      this.root.add(lbl);
      this.arrowLabels[k] = lbl;
    }
    this.R = R;
    this.built = true;
  }

  makePendulum(color, opacity, bobR) {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color), metalness: 0.6, roughness: 0.3, transparent: opacity < 1, opacity });
    const bob = new THREE.Mesh(new THREE.SphereGeometry(bobR, 32, 16), mat);
    const str = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, -1, 0)]),
      new THREE.LineBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity: 0.7 * opacity }));
    const shadow = new THREE.Mesh(new THREE.CircleGeometry(bobR * 0.9, 24), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.18 * opacity }));
    shadow.rotation.x = -Math.PI / 2;
    g.add(bob, str, shadow);
    this.root.add(g);
    return { g, bob, str, shadow };
  }

  makeTrail(color, opacity) {
    const N = 4000;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setDrawRange(0, 0);
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: new THREE.Color(color), transparent: true, opacity }));
    line.frustumCulled = false;
    this.root.add(line);
    return { line, N };
  }

  makeDots(color) {
    const N = 40000;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setDrawRange(0, 0);
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: new THREE.Color(color), size: 3, sizeAttenuation: false }));
    pts.frustumCulled = false;
    this.root.add(pts);
    return { pts, N, n: 0 };
  }

  setPendulum(P, pos, visible = true) {
    P.g.visible = visible;
    if (!visible) return;
    const v = toV(pos);
    P.bob.position.copy(v);
    const a = P.str.geometry.attributes.position;
    a.setXYZ(1, v.x, v.y, v.z); a.needsUpdate = true;
    P.shadow.position.set(v.x, this.floorY + 0.003, v.z);
  }

  setTrail(T, pts, visible = true) {
    T.line.visible = visible;
    const a = T.line.geometry.attributes.position;
    const n = Math.min(pts.length, T.N);
    const off = pts.length - n;
    for (let i = 0; i < n; i++) { const p = pts[off + i]; a.setXYZ(i, p[1], this.floorY + 0.006, p[0]); }
    a.needsUpdate = true;
    T.line.geometry.setDrawRange(0, n);
  }

  // turning points: append only the new ones
  syncDots(D, turns, visible = true) {
    D.pts.visible = visible;
    const a = D.pts.geometry.attributes.position;
    while (D.n < turns.length && D.n < D.N) {
      const q = turns[D.n];
      a.setXYZ(D.n, q.y, this.floorY + 0.008, q.x);
      D.n++;
    }
    a.needsUpdate = true;
    D.pts.geometry.setDrawRange(0, D.n);
  }
  resetDots() { if (!this.built) return; this.dotsMain.n = 0; this.dotsGhost.n = 0; }

  setTheory(rest, bearingDeg) {
    const b = bearingDeg * Math.PI / 180;
    const u = [-Math.cos(b), Math.sin(b)];
    const r = this.R * 0.98;
    const p1 = toV([rest[0] + u[0] * r, rest[1] + u[1] * r, 0]); p1.y = this.floorY + 0.01;
    const p2 = toV([rest[0] - u[0] * r, rest[1] - u[1] * r, 0]); p2.y = this.floorY + 0.01;
    this.theory.geometry.setFromPoints([p1, p2]);
    this.theory.computeLineDistances();
  }

  // Log-scaled arrows: every term spans many decades (gravity ~10, term 6 ~1e-8),
  // so length grows with log10 |a| between 1e-9 and 20 m/s^2.
  setArrows(pos, terms, visible) {
    const base = toV(pos);
    const Lvis = Math.max(this.A * 0.7, 0.4);
    for (const k of TERM_KEYS) {
      const a = terms[k];
      const arrow = this.arrows[k], lbl = this.arrowLabels[k];
      const m = a ? Math.hypot(a[0], a[1], a[2]) : 0;
      if (!visible || !a || m < 1e-12) { arrow.visible = false; lbl.visible = false; continue; }
      const f = Math.min(1, Math.max(0.06, (Math.log10(m) + 9) / (Math.log10(20) + 9)));
      const len = Lvis * f;
      const dir = toV(a).normalize();
      arrow.position.copy(base);
      arrow.setDirection(dir);
      arrow.setLength(len, Math.min(len * 0.3, Lvis * 0.12), Math.min(len * 0.15, Lvis * 0.06));
      arrow.visible = true;
      lbl.visible = true;
      lbl.position.copy(base).addScaledVector(dir, len + Lvis * 0.07);
      lbl.scale.setScalar(Lvis * 0.16);
    }
  }

  setCamera(kind, rest) {
    const L = this.L, R = this.R;
    const c = toV([rest[0], rest[1], 0]); c.y = this.floorY;
    if (kind === 'whole') {
      this.controls.target.set(0, -L * 0.55, 0);
      this.camera.position.set(L * 0.95, -L * 0.35, L * 1.25);
    } else if (kind === 'top') {
      this.controls.target.copy(c);
      this.camera.position.set(c.x, this.floorY + R * 3.2, c.z + R * 0.001); // tiny southward offset keeps north at the top
    } else {
      this.controls.target.set(c.x, this.floorY + R * 0.15, c.z);
      this.camera.position.set(c.x + R * 1.25, this.floorY + R * 1.25, c.z + R * 1.9);
    }
    this.camera.near = Math.max(0.005, R * 0.005);
    this.camera.far = L * 10 + 100;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  setFrameRotation(angle) { this.root.rotation.y = angle; }

  render(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.scene.background = new THREE.Color(css('--stage'));
    this.renderer.render(this.scene, this.camera);
  }
}
