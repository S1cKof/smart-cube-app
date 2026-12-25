// Link log: data\logs\*.log, one JSON line per event: [ms since start, kind, data]
let buffer = [];
export function log(kind, info) {
  buffer.push(JSON.stringify(info === undefined ? [Math.round(performance.now()), kind] : [Math.round(performance.now()), kind, info]));
}
export function flush() {
  if (!buffer.length) return;
  window.host.log(buffer.join('\n') + '\n');
  buffer = [];
}
setInterval(flush, 500);
addEventListener('beforeunload', flush);

// Stalls of the app itself, to tell them apart from link problems
let last = performance.now();
setInterval(() => {
  const t = performance.now();
  if (t - last > 200) log('stall', Math.round(t - last));
  last = t;
}, 50);

const hex = (bytes) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/** Records everything that comes from the cube and goes to it */
export function watch(conn) {
  const { driver } = conn;
  const handle = driver.handleStateEvent.bind(driver);
  driver.handleStateEvent = async (raw, message) => {
    const events = await handle(raw, message);
    if (events.length && events.every((e) => e.type === 'GYRO')) log('g');
    else log('rx', { raw: hex(message), ev: events.map((e) => (e.type === 'MOVE' ? `${e.move}#${e.serial}` : e.type === 'FACELETS' ? `S#${e.serial}` : e.type)) });
    return events;
  };
  const send = conn.sendCommandMessage.bind(conn);
  conn.sendCommandMessage = async (message) => {
    const t = performance.now(), code = hex(message.subarray(0, 2));
    try { await send(message); log('tx', { code, ms: Math.round(performance.now() - t) }); } catch (e) {
      log('tx-error', { code, ms: Math.round(performance.now() - t), error: `${e.name}: ${e.message}` });
      throw e;
    }
  };
  conn.device.addEventListener('gattserverdisconnected', () => log('gatt-disconnected'), { once: true });
}
