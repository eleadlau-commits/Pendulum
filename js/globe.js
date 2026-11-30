// The Earth seen from space, with the lab and its swing line.
// Three.js Y is the spin axis (north up). In the space frame the Earth turns
// by Omega t; in the Earth frame the camera turns with it.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

function css(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888'; }

export class GlobeScene {
  constructor(renderer) {
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    this.camera.position.set(2.6, 1.6, 3.4);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.enabled = false;
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(5, 3, 4);
    this.scene.add(sun);

    this.earth = new THREE.Group();
    this.scene.add(this.earth);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 32),
      new THREE.MeshStandardMaterial({ color: 0x3a6ea5, roughness: 0.85 }));
    this.earth.add(sphere);
    // graticule every 15 degrees; the equator and the Greenwich-like meridian brighter
    const g = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.25 });
    const gB = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
    for (let lat = -75; lat <= 75; lat += 15) {
      const pts = [], r = Math.cos(lat * Math.PI / 180) * 1.002, y = Math.sin(lat * Math.PI / 180) * 1.002;
      for (let i = 0; i <= 128; i++) { const a = i / 128 * 2 * Math.PI; pts.push(new THREE.Vector3(r * Math.cos(a), y, -r * Math.sin(a))); }
      this.earth.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lat === 0 ? gB : g));
    }
    for (let lon = 0; lon < 360; lon += 15) {
      const pts = [];
      for (let i = 0; i <= 64; i++) {
        const lat = -Math.PI / 2 + i / 64 * Math.PI, a = lon * Math.PI / 180;
        pts.push(new THREE.Vector3(Math.cos(lat) * Math.cos(a), Math.sin(lat), -Math.cos(lat) * Math.sin(a)).multiplyScalar(1.002));
      }
      this.earth.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), lon === 0 ? gB : g));
    }
    // spin axis, fixed in space
    this.scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -1.5, 0), new THREE.Vector3(0, 1.5, 0)]),
      new THREE.LineBasicMaterial({ color: 0xaaaaaa })));
    const n = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 16), new THREE.MeshBasicMaterial({ color: 0xaaaaaa }));
    n.position.y = 1.55; this.scene.add(n);

    // the lab: a tangent disc, a north tick and the swing line, carried by the Earth
    this.lab = new THREE.Group();
    this.earth.add(this.lab);
    this.disc = new THREE.Mesh(new THREE.CircleGeometry(0.3, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    this.lab.add(this.disc);
    // thin rods instead of lines, so they stay visible (WebGL lines are 1 px)
    const rod = (color, r) => new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 8), new THREE.MeshBasicMaterial({ color }));
    this.northTick = rod(0xc2560f, 0.006);
    this.swing = rod(0x1d4ed8, 0.011);
    this.swing0 = rod(0x777777, 0.006);
    this.lab.add(this.northTick, this.swing, this.swing0);
  }

  // Local unit vectors at latitude lat (deg), longitude 0 on the Earth.
  frame(latDeg) {
    const la = Math.max(-89.9, Math.min(89.9, latDeg)) * Math.PI / 180;
    const up = new THREE.Vector3(Math.cos(la), Math.sin(la), 0);
    const east = new THREE.Vector3(0, 1, 0).cross(up).normalize();   // direction of the Earth's motion
    const north = up.clone().cross(east).normalize();
    return { up, east, north };
  }

  setLab(latDeg, bearingDeg, bearing0Deg) {
    const { up, east, north } = this.frame(latDeg);
    // the disc is flat, so lift it clear of the curved surface (sagitta r^2/2 = 0.045)
    const c = up.clone().multiplyScalar(1.05);
    this.disc.position.copy(c);
    this.disc.lookAt(c.clone().add(up));
    const Y = new THREE.Vector3(0, 1, 0);
    const place = (mesh, dir, len, centre, lift) => {
      mesh.scale.set(1, len, 1);
      mesh.quaternion.setFromUnitVectors(Y, dir.clone().normalize());
      mesh.position.copy(centre).addScaledVector(up, lift);
    };
    const along = (b) => {
      const t = b * Math.PI / 180;
      return north.clone().multiplyScalar(Math.cos(t)).add(east.clone().multiplyScalar(Math.sin(t)));
    };
    place(this.northTick, north, 0.29, c.clone().addScaledVector(north, 0.145), 0.004);
    place(this.swing, along(bearingDeg), 0.56, c, 0.012);
    place(this.swing0, along(bearing0Deg), 0.56, c, 0.008);
  }

  // Point the camera at the lab, from above its latitude.
  lookAtLab(latDeg) {
    const { up } = this.frame(latDeg);
    const dir = up.clone().add(new THREE.Vector3(0, 0.35, 0)).normalize();
    this.camera.position.copy(dir.multiplyScalar(3.6));
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  render(aspect, earthAngle, spaceFrame) {
    // space frame: the Earth turns; Earth frame: it stays put and so does the camera
    this.earth.rotation.y = spaceFrame ? earthAngle : 0;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.controls.update();
    this.scene.background = new THREE.Color(css('--stage'));
    this.renderer.render(this.scene, this.camera);
  }
}
