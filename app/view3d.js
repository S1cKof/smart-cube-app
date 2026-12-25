import * as THREE from './vendor/three.module.js';
import { RoundedBoxGeometry } from './vendor/RoundedBoxGeometry.js';
import { STICKERS, NORMALS, SOLVED } from './cube.js';

export const COLORS = { U: '#f4f5f2', R: '#d9262e', F: '#13a24a', D: '#ffd21c', L: '#ff7a1a', B: '#1f62d6' };
const TURN_MS = 110;
const HOME = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.52, -0.62, 0, 'XYZ'));

export class CubeView {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(devicePixelRatio);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
    this.camera.position.z = 11.5;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f98, 1.5));
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(3, 6, 8);
    this.scene.add(key);

    // Soft shadow on the mat
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(0,0,0,.5)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
    const shadow = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 1.7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }));
    shadow.position.set(0, -2.3, -1.5);
    this.scene.add(shadow);

    this.root = new THREE.Group();
    this.root.quaternion.copy(HOME);
    this.scene.add(this.root);
    this.materials = Object.fromEntries(Object.entries(COLORS).map(([f, c]) => [f, new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.38, roughness: 0.5 })]));
    this.build();

    this.turning = null;
    this.basis = null;
    this.target = HOME.clone();
    this.set(SOLVED);
    this.bindDrag();
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.resize();
    this.renderer.setAnimationLoop((t) => this.frame(t));
  }

  build() {
    const body = new RoundedBoxGeometry(0.985, 0.985, 0.985, 3, 0.1);
    const black = new THREE.MeshStandardMaterial({ color: '#0c0d0f', roughness: 0.6 });
    const h = 0.43, r = 0.13;
    const shape = new THREE.Shape();
    shape.moveTo(-h + r, -h); shape.lineTo(h - r, -h); shape.quadraticCurveTo(h, -h, h, -h + r);
    shape.lineTo(h, h - r); shape.quadraticCurveTo(h, h, h - r, h);
    shape.lineTo(-h + r, h); shape.quadraticCurveTo(-h, h, -h, h - r);
    shape.lineTo(-h, -h + r); shape.quadraticCurveTo(-h, -h, -h + r, -h);
    const tile = new THREE.ShapeGeometry(shape, 6);

    this.cubies = new Map();
    this.tiles = STICKERS.map(({ p, n, face }) => {
      const k = p.join();
      if (!this.cubies.has(k)) {
        const g = new THREE.Group();
        g.position.set(...p);
        g.userData.home = new THREE.Vector3(...p);
        g.add(new THREE.Mesh(body, black));
        this.root.add(g);
        this.cubies.set(k, g);
      }
      const mesh = new THREE.Mesh(tile, this.materials[face]);
      const nv = new THREE.Vector3(...n);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nv);
      mesh.position.copy(nv).multiplyScalar(0.497);
      this.cubies.get(k).add(mesh);
      return mesh;
    });
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  paint(state) { this.tiles.forEach((m, i) => { m.material = this.materials[state[i]]; }); }

  finishTurn() {
    if (!this.turning) return;
    for (const g of this.turning.layer) { g.position.copy(g.userData.home); g.quaternion.identity(); }
    this.paint(this.turning.after);
    this.turning = null;
  }

  set(state) { this.finishTurn(); this.paint(state); }

  /** Smooth face turn, after - state after the move */
  turn(move, after) {
    this.finishTurn();
    const axis = new THREE.Vector3(...NORMALS[move[0]]);
    this.turning = {
      axis, after, start: performance.now(),
      angle: (Math.PI / 2) * (move[1] === "'" ? 1 : move[1] === '2' ? -2 : -1),
      layer: [...this.cubies.values()].filter((g) => g.userData.home.dot(axis) > 0.5),
    };
  }

  /** Cube sensor: +X red, +Y blue, +Z white */
  gyro({ x, y, z, w }) {
    const q = new THREE.Quaternion(x, z, -y, w).normalize();
    this.basis ??= q.clone().conjugate();
    this.target.copy(q.premultiply(this.basis).premultiply(HOME));
  }

  align() { this.basis = null; this.target.copy(HOME); }

  bindDrag() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => c.setPointerCapture(e.pointerId));
    c.addEventListener('pointermove', (e) => {
      if (!c.hasPointerCapture(e.pointerId)) return;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(e.movementY * 0.008, e.movementX * 0.008, 0));
      this.target.premultiply(q).normalize();
    });
    c.addEventListener('dblclick', () => this.align());
  }

  frame() {
    // With no cube connected the model slowly turns by itself
    if (this.idle && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.target.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.004));
    this.root.quaternion.slerp(this.target, 0.35);
    const t = this.turning;
    if (t) {
      const k = Math.min(1, (performance.now() - t.start) / TURN_MS);
      const q = new THREE.Quaternion().setFromAxisAngle(t.axis, t.angle * (1 - (1 - k) ** 2));
      for (const g of t.layer) { g.position.copy(g.userData.home).applyQuaternion(q); g.quaternion.copy(q); }
      if (k === 1) this.finishTurn();
    }
    this.renderer.render(this.scene, this.camera);
  }
}
