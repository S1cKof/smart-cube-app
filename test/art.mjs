// Drawings for test/icon.cjs: the cube for the app icon and the medals
import * as THREE from '../app/vendor/three.module.js';
import { RoundedBoxGeometry } from '../app/vendor/RoundedBoxGeometry.js';

const COLOR = { U: '#f7f7f2', F: '#0fae4b', R: '#e0202b', D: '#ffd21c', L: '#ff7a1a', B: '#1f62d6' };

/** Soft boxes around the cube: they give the reflections */
function studio(renderer) {
  const s = new THREE.Scene(); s.background = new THREE.Color('#20283a');
  const panel = (w, h, x, y, z, power) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(7, 5, 0, 9, 1, 9); panel(4, 8, -9, 3, 5, 4); panel(3, 8, 9, 2, 4, 3); panel(8, 2, 0, -8, 3, .8);
  const p = new THREE.PMREMGenerator(renderer), env = p.fromScene(s, .035).texture; return env;
}

const round = (h, r) => { const s = new THREE.Shape(); s.moveTo(-h + r, -h); s.lineTo(h - r, -h); s.quadraticCurveTo(h, -h, h, -h + r); s.lineTo(h, h - r); s.quadraticCurveTo(h, h, h - r, h); s.lineTo(-h + r, h); s.quadraticCurveTo(-h, h, -h, h - r); s.lineTo(-h, -h + r); s.quadraticCurveTo(-h, -h, -h + r, -h); return s; };

/** n - stickers in a row, turn - angle of the top layer in degrees */
export function cube({ size = 256, n = 3, turn = 0, plate = false, gap = 1 } = {}) {
  const S = Math.max(size * 4, 256), canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(S, S, false); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene(); scene.environment = studio(renderer);
  const key = new THREE.DirectionalLight('#fff', 1.6), side = new THREE.DirectionalLight('#fff', 2.4); key.position.set(-3, 7, 6); side.position.set(9, 2, 1); scene.add(key, side);
  const camera = new THREE.PerspectiveCamera(22, 1, .1, 60); camera.position.set(6.1, 5.4, 6.1).multiplyScalar(plate ? 1.42 : 1.27); camera.lookAt(0, plate ? -.02 : -.05, 0);
  const root = new THREE.Group(); scene.add(root);
  const a = 3 / n, body = new RoundedBoxGeometry(a * .985, a * .985, a * .985, 5, a * .12), black = new THREE.MeshPhysicalMaterial({ color: '#0b0c10', roughness: .32, clearcoat: .7 });
  const tile = new THREE.ExtrudeGeometry(round(a * (.41 - .02 * (gap - 1)), a * .12), { depth: a * .035, bevelEnabled: true, bevelThickness: a * .02, bevelSize: a * .02, bevelSegments: 4, curveSegments: 8 });
  const mats = Object.fromEntries(Object.entries(COLOR).map(([k, c]) => [k, new THREE.MeshPhysicalMaterial({ color: c, roughness: .28, clearcoat: 1, clearcoatRoughness: .12, envMapIntensity: .75 })]));
  const top = new THREE.Group(); root.add(top); top.rotation.y = THREE.MathUtils.degToRad(turn);
  const dirs = { U: [0, 1, 0], F: [0, 0, 1], R: [1, 0, 0], L: [-1, 0, 0], B: [0, 0, -1] };
  for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
    const g = new THREE.Group(); g.position.set((x - (n - 1) / 2) * a, (y - (n - 1) / 2) * a, (z - (n - 1) / 2) * a); (y === n - 1 ? top : root).add(g); g.add(new THREE.Mesh(body, black));
    for (const [f, d] of Object.entries(dirs)) {
      if (!((f === 'U' && y === n - 1) || (f === 'F' && z === n - 1) || (f === 'R' && x === n - 1) || (f === 'L' && x === 0) || (f === 'B' && z === 0))) continue;
      const m = new THREE.Mesh(tile, mats[f]), v = new THREE.Vector3(...d); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), v); m.position.copy(v).multiplyScalar(a * .478); g.add(m);
    }
  }
  renderer.render(scene, camera);
  const out = document.createElement('canvas'); out.width = out.height = size; const g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
  if (plate) {
    const k = size / 256, bg = g.createLinearGradient(0, 0, 0, size); bg.addColorStop(0, '#22335c'); bg.addColorStop(1, '#080d1a');
    g.fillStyle = bg; g.beginPath(); g.roundRect(6 * k, 6 * k, 244 * k, 244 * k, 56 * k); g.fill();
    const glow = g.createRadialGradient(128 * k, 120 * k, 0, 128 * k, 120 * k, 120 * k); glow.addColorStop(0, 'rgba(90,140,255,.5)'); glow.addColorStop(1, 'rgba(90,140,255,0)'); g.fillStyle = glow; g.fill();
    g.strokeStyle = 'rgba(255,255,255,.14)'; g.lineWidth = 2 * k; g.stroke();
  }
  // Halving step by step keeps small sizes clean
  let from = canvas, s = S;
  while (s / 2 > size) { const h = document.createElement('canvas'); h.width = h.height = s / 2; const c = h.getContext('2d'); c.imageSmoothingQuality = 'high'; c.drawImage(from, 0, 0, s / 2, s / 2); from = h; s /= 2; }
  g.drawImage(from, 0, 0, size, size);
  renderer.dispose(); renderer.forceContextLoss();
  return out;
}

const METAL = {
  1: { hi: '#fff3b8', light: '#ffd75a', mid: '#f0ac1c', dark: '#a8660a', ink: '#6b3d00' },
  2: { hi: '#ffffff', light: '#dfe8f0', mid: '#a9b8c8', dark: '#5f7084', ink: '#36445a' },
  3: { hi: '#ffe0c2', light: '#f0a873', mid: '#c97440', dark: '#7a3b17', ink: '#552408' },
};
const poly = (r, n = 6, turn = -90) => Array.from({ length: n }, (_, i) => { const a = (turn + (360 / n) * i) * Math.PI / 180; return `${(32 + r * Math.cos(a)).toFixed(2)},${(32 + r * Math.sin(a)).toFixed(2)}`; }).join(' ');
/** shape: hex - the outline of a cube, coin - round, ribbon - round on a ribbon */
export function medal(place, shape = 'hex') {
  const m = METAL[place], dy = shape === 'ribbon' ? 9 : 0, R = shape === 'ribbon' ? 22 : 30;
  const out = (r, fill, extra = '') => (shape === 'hex' ? `<polygon points="${poly(r)}" fill="${fill}" stroke="${fill}" stroke-width="5" stroke-linejoin="round" ${extra}/>` : `<circle cx="32" cy="${32 + dy}" r="${r + 1}" fill="${fill}" ${extra}/>`);
  const k = R / 30;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="256" height="256"><defs>
<linearGradient id="rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${m.hi}"/><stop offset=".35" stop-color="${m.mid}"/><stop offset=".6" stop-color="${m.dark}"/><stop offset=".85" stop-color="${m.light}"/><stop offset="1" stop-color="${m.dark}"/></linearGradient>
<linearGradient id="in" x1="1" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${m.hi}"/><stop offset=".5" stop-color="${m.mid}"/><stop offset="1" stop-color="${m.dark}"/></linearGradient>
<radialGradient id="face" cx=".36" cy=".26" r=".95"><stop offset="0" stop-color="${m.hi}"/><stop offset=".32" stop-color="${m.light}"/><stop offset=".78" stop-color="${m.mid}"/><stop offset="1" stop-color="${m.dark}"/></radialGradient>
<linearGradient id="sh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<clipPath id="c">${out(R * .74, '#000')}</clipPath></defs>
${shape === 'ribbon' ? '<path d="M14 0h14l8 22h-13z" fill="#c81f2a"/><path d="M50 0H36l-8 22h13z" fill="#1c55c0"/><path d="M50 0h-5l-8 22h4z" fill="#3d7bee"/><path d="M14 0h5l8 22h-4z" fill="#ef4a52"/>' : ''}
${out(R * .93, 'url(#rim)')}${out(R * .8, 'url(#in)')}${out(R * .72, 'url(#face)')}
<g clip-path="url(#c)"><polygon points="-6,${26 + dy} 30,-10 41,-10 -6,${37 + dy}" fill="url(#sh)" opacity=".8"/><polygon points="16,74 74,16 74,22 22,74" fill="#fff" opacity=".22"/></g>
<g font-family="Bahnschrift, Segoe UI, sans-serif" font-weight="700" font-size="${(36 * k).toFixed(1)}" text-anchor="middle"><text x="32" y="${(32 + dy + 13.8 * k).toFixed(1)}" fill="${m.hi}" opacity=".9">${place}</text><text x="32" y="${(32 + dy + 12.6 * k).toFixed(1)}" fill="${m.ink}">${place}</text></g></svg>`;
}
