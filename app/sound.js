// Event sounds are built from Kenney Interface Sounds (CC0) by test/make-sounds.cjs
import { labels } from './i18n.js';
export const SOUNDS = labels({
  ready: 'Scramble done, ready to start',
  wrong: 'Scramble mistake',
  finish: 'Solve finished',
  record: 'New record',
  medal: 'Second or third best time',
  badge: 'Achievement earned',
  connect: 'Cube connected',
  lost: 'Cube connection lost',
  stage: 'During a solve: a stage is done',
  tick: 'Correct scramble move',
  inspect: 'Inspection: 8 and 12 seconds',
});
const FILES = { inspect: 'ready' }; // these reuse the recording of another event
const DEFAULTS = { volume: 0.6, muted: false, off: ['stage', 'tick'], volumes: {} };

export class Sounds {
  constructor(saved) {
    this.settings = { ...DEFAULTS, ...saved, volumes: { ...saved?.volumes } };
    this.buffers = {};
    this.played = []; // for the tests
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.gain = this.ctx.createGain();
    this.gain.connect(this.ctx.destination);
    this.apply();
    // Decode ahead of time so that the sound is not late
    this.ready = Promise.all(Object.keys(SOUNDS).map(async (id) => {
      try { this.buffers[id] = await this.ctx.decodeAudioData(await (await fetch(`sounds/${FILES[id] ?? id}.wav`)).arrayBuffer()); } catch (e) { console.warn(`Sound ${id}`, e); }
    }));
  }
  apply() { this.gain.gain.value = this.settings.muted ? 0 : this.settings.volume ** 2; } // loudness grows evenly to the ear
  /** force: preview from the settings even if the event sound is off */
  play(id, { delay = 0, force = false } = {}) {
    if (this.settings.muted || (!force && this.settings.off.includes(id))) return;
    this.played.push(id);
    if (!this.buffers[id]) return;
    if (this.ctx.state === 'suspended') this.ctx.resume();
    const source = this.ctx.createBufferSource();
    source.buffer = this.buffers[id];
    const own = this.ctx.createGain();
    own.gain.value = (this.settings.volumes[id] ?? 1) ** 2;
    source.connect(own).connect(this.gain);
    source.start(this.ctx.currentTime + delay);
  }
}
