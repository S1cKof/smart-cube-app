// Settings page. Controls are marked up in index.html: data-setting="name" on a group of buttons or a checkbox
import { t } from './i18n.js';
import { el } from './ui.js';
import { SOUNDS } from './sound.js';

export const DEFAULTS = { method: 'cfop', inspection: false, hideTime: false, pause: 500, link: true, auto: true, mode: 'timer', stage: 'cross', race: 'best' };
const $ = (id) => document.getElementById(id);

/** changed(name) is called after a setting has changed */
export function settingsPage({ settings, sounds, saveSounds, changed }) {
  const controls = [...document.querySelectorAll('[data-setting]')];
  const read = (v) => (v === 'true' ? true : v === 'false' ? false : v !== '' && Number.isFinite(+v) ? +v : v);
  const show = () => controls.forEach((c) => {
    const value = settings[c.dataset.setting];
    if (c.type === 'checkbox') c.checked = value;
    else for (const b of c.querySelectorAll('button')) b.ariaPressed = String(read(b.value) === value);
  });
  const set = (name, value) => { settings[name] = value; show(); changed(name); };
  controls.forEach((c) => {
    if (c.type === 'checkbox') c.onchange = () => set(c.dataset.setting, c.checked);
    else c.onclick = (e) => { const b = e.target.closest('button'); if (b) set(c.dataset.setting, read(b.value)); };
  });

  // ---------- sound ----------
  const percent = (v) => `${Math.round(v * 100)}%`;
  function showSound() {
    const { volume, muted, off, volumes } = sounds.settings;
    $('volume').value = volume * 100;
    $('volume-text').textContent = percent(volume);
    $('mute').checked = muted;
    for (const row of $('sound-list').children) {
      const id = row.dataset.id, [box, range] = row.querySelectorAll('input');
      box.checked = !off.includes(id);
      range.value = (volumes[id] ?? 1) * 100;
      range.disabled = !box.checked;
    }
  }
  function changeSound(next) { Object.assign(sounds.settings, next); sounds.apply(); showSound(); saveSounds(); }
  function fillSounds() {
    $('sound-list').replaceChildren(...Object.entries(SOUNDS).map(([id, text]) => {
      const box = el('input', { type: 'checkbox', name: id, className: 'switch' });
      box.onchange = () => changeSound({ off: box.checked ? sounds.settings.off.filter((k) => k !== id) : [...sounds.settings.off, id] });
      const range = el('input', { type: 'range', min: 0, max: 100, step: 5, ariaLabel: `${t('Volume')}: ${text}` });
      range.oninput = () => { sounds.settings.volumes[id] = range.value / 100; };
      range.onchange = () => { changeSound({}); sounds.play(id, { force: true }); };
      const listen = el('button', { type: 'button', textContent: t('Play') });
      listen.onclick = () => sounds.play(id, { force: true });
      const row = el('li', {}, el('label', {}, box, text), range, listen);
      row.dataset.id = id;
      return row;
    }));
    showSound();
  }
  $('volume').oninput = () => { sounds.settings.volume = $('volume').value / 100; sounds.settings.muted = false; sounds.apply(); showSound(); };
  $('volume').onchange = () => { changeSound({}); sounds.play('finish', { force: true }); };
  $('mute').onchange = () => changeSound({ muted: $('mute').checked });

  show();
  return { show, set, translate: fillSounds };
}
