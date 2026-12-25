// Interface language. Texts in the code are in English, translations live in ru.js
import ru from './ru.js';

const SAME = /^(PLL|OLL|F2L|ao\d|TPS|[^a-z]*$|F \()/; // the same in every language
let current = 'en';
const lost = new Set();

export const lang = () => current;
export const setLang = (id) => { current = id; };
export const locale = () => (current === 'ru' ? 'ru-RU' : 'en-GB');
export const missing = () => [...lost]; // texts that had no translation, for the tests

/** Text in the current language. {name} is replaced with values.name */
export function t(text, values = {}) {
  let out = text;
  if (current === 'ru') { out = ru[text]; if (out === undefined) { out = text; if (!SAME.test(text)) lost.add(text); } }
  return out.replace(/\{(\w+)\}/g, (all, key) => values[key] ?? all);
}

/** Object of texts that are translated when read */
export const labels = (map) => Object.defineProperties({}, Object.fromEntries(Object.entries(map).map(([key, text]) => [key, { enumerable: true, get: () => t(text) }])));

/** Writes a text into a node and remembers it, so that it follows the language */
export function put(node, text, values) {
  node.dataset.t = text;
  node.dataset.values = JSON.stringify(values ?? {});
  node.textContent = t(text, values);
}

/** Translates everything marked with data-t and data-t-title */
export function localize() {
  document.documentElement.lang = current;
  document.querySelectorAll('[data-t]').forEach((n) => { n.dataset.t ||= n.textContent; n.textContent = t(n.dataset.t, JSON.parse(n.dataset.values || '{}')); });
  document.querySelectorAll('[data-t-title]').forEach((n) => { n.dataset.tTitle ||= n.title; n.title = t(n.dataset.tTitle); if (n.ariaLabel) n.ariaLabel = n.title; });
}
