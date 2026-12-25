// Export and import of solves. Import trusts nothing: only known fields of the right type get in
const text = (v, max = 4000) => (typeof v === 'string' && v.length <= max ? v : undefined);
const RAW = /^[URFDLB]'?\d+( [URFDLB]'?\d+)*$/;
const METHODS = ['layers', 'cfop', 'roux'], MODES = ['timer', 'ao5', 'comp', 'race', 'calm'];

/** A clean copy of a solve or null */
function clean(s) {
  if (!s || typeof s !== 'object') return null;
  const at = new Date(s.date);
  if (!text(s.date) || Number.isNaN(+at) || !Number.isFinite(s.time) || s.time <= 0 || s.time > 864e5 || !Number.isInteger(s.turns) || s.turns < 0) return null;
  const out = { date: at.toISOString(), time: s.time, turns: s.turns, scramble: text(s.scramble) ?? '', solution: text(s.solution, 20000) ?? '', notes: (Array.isArray(s.notes) ? s.notes : []).filter((n) => /^[a-z]{1,20}$/.test(n)) };
  if (text(s.raw, 60000) && RAW.test(s.raw)) out.raw = s.raw;
  if (METHODS.includes(s.method)) out.method = s.method;
  if (MODES.includes(s.mode) && s.mode !== 'timer') out.mode = s.mode;
  if (s.penalty === 2000) out.penalty = 2000;
  if (s.dnf === true) out.dnf = true;
  return out;
}

const write = (solves, version) => JSON.stringify({ app: 'smart-cube', version, exported: new Date().toISOString(), solves }, null, 1);

/** { solves, skipped }. Throws if the file is not an export at all */
function read(content) {
  const json = JSON.parse(content.replace(/^\uFEFF/, '')), list = Array.isArray(json) ? json : json?.solves;
  if (!Array.isArray(list)) throw new Error('no solves in the file');
  const solves = list.map(clean).filter(Boolean);
  return { solves, skipped: list.length - solves.length };
}

module.exports = { read, write };
