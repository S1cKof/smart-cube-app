// Link quality. Windows does not expose the signal level (RSSI) of a connected device.
// While the cube sends data by itself, watch the gaps between packets and request nothing.
// When it is silent, ask for the battery now and then and measure the reply time.
const SILENCE_MS = 700;        // silence before asking
const PROBE_MS = 2000;         // gap between probes
const IDLE_PROBE_MS = 10000;   // the cube has not been touched for long
const IDLE_AFTER_MS = 5 * 60000;
const LOST_MS = 1500;          // no reply for this long counts as lost
const TICK_MS = 250;           // graph step

/** Bluetooth does not take two writes at once, so all commands go one by one. */
export function serialize(conn) {
  const send = conn.sendCommandMessage.bind(conn);
  let tail = Promise.resolve();
  conn.pending = 0;
  conn.sendCommandMessage = (message) => {
    conn.pending++;
    const job = tail.then(() => send(message)).finally(() => { conn.pending--; });
    tail = job.catch(() => {});
    return job;
  };
}

export class LinkMonitor {
  constructor(conn) {
    this.conn = conn;
    this.packets = [];         // times of the latest packets
    this.replies = [];         // reply times of the latest probes, null - no reply
    this.samples = [];         // values for the graph
    this.sentAt = null;
    this.endedAt = this.activeAt = this.lastAt = performance.now();
    this.timer = setInterval(() => this.step(), 50);
    this.graph = setInterval(() => {
      const q = this.quality;
      if (q) this.samples = [...this.samples.slice(-39), q.level ? q.ms : null];
    }, TICK_MS);
  }
  stop() { clearInterval(this.timer); clearInterval(this.graph); }
  touch() { this.activeAt = performance.now(); }

  /** Any packet from the cube */
  packet(isReply) {
    const t = performance.now();
    this.lastAt = t;
    if (isReply) { if (this.sentAt !== null) this.end(t - this.sentAt); return; }
    this.packets = [...this.packets.filter((x) => t - x < 2000), t];
  }

  step() {
    const t = performance.now();
    if (this.sentAt !== null) {
      if (t - this.sentAt > LOST_MS) this.end(null);
      return;
    }
    const gap = t - this.activeAt > IDLE_AFTER_MS ? IDLE_PROBE_MS : PROBE_MS;
    if (t - this.lastAt < SILENCE_MS || t - this.endedAt < gap || this.conn.pending) return;
    this.sentAt = t;
    this.conn.sendCubeCommand({ type: 'REQUEST_BATTERY' }).catch(() => { if (this.sentAt === t) this.end(null); });
  }

  end(ms) {
    this.replies = [...this.replies.slice(-2), ms];
    this.sentAt = null;
    this.endedAt = performance.now();
  }

  /** { level: 0..4, ms } or null while there is little data */
  get quality() {
    const t = performance.now();
    const waiting = this.sentAt === null ? 0 : t - this.sentAt;
    if (waiting > 1000) return { level: 0, ms: waiting };
    const recent = this.packets.filter((x) => t - x < 1500);
    let ms;
    if (recent.length >= 4 && t - this.lastAt < SILENCE_MS) {
      ms = Math.max(...recent.map((x, i) => (recent[i + 1] ?? t) - x));
    } else {
      if (!this.replies.length) return null;
      if (this.replies.at(-1) === null) return { level: 0, ms: LOST_MS };
      ms = Math.max(this.replies.at(-1), waiting);
    }
    return { level: ms <= 120 ? 4 : ms <= 220 ? 3 : ms <= 450 ? 2 : 1, ms };
  }
}
