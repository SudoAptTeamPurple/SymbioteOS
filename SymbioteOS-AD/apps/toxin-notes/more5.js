'use strict';
/* Toxin Notes: Obsidian hand-off and the private map view. Loaded after more4.js.
   - Notes: "Open in Obsidian" on every note, "Open vault in Obsidian" on the notes list, and a setting that
     makes tapping a note open it in Obsidian (obsidian://open?vault=…&file=…). The vault is the same folder.
   - Maps: on the phone, Google Maps links open in Toxin's own private map view (adapted from GMaps WV). */
Object.assign(P, { obsidian: '<path d="M9 3 5 10l2.5 8.5L13 21l5-4.5L16.5 8z"/><path d="M9 3l3 9 4.5-4M12 12l1 9M7.5 18.5 12 12"/>' });

const obsVault = () => {
  const s = (S.settings.obsidianVault || '').trim(); if (s) return s;
  const a = window.ToxinAndroid?.vaultName?.() || localVault();
  return String(a).replace(/\/+$/, '').split(/[/:]/).pop() || 'Mobile';
};
const obsUrl = p => 'obsidian://open?vault=' + encodeURIComponent(obsVault()) + (p ? '&file=' + encodeURIComponent(p.replace(/\.md$/i, '')) : '');
async function openInObsidian(p) {
  // make sure Obsidian sees the newest text: write this app's changes to the vault first
  if (S.dk?.fs && typeof syncVault === 'function') { try { await syncVault(() => {}); } catch {} }
  const url = obsUrl(p);
  if (window.ToxinAndroid?.openObsidian) { if (!ToxinAndroid.openObsidian(url)) toast('Obsidian isn’t installed, or it hasn’t opened this vault yet', 5000); return; }
  const a = el('a', { href: url }); document.body.append(a); a.click(); a.remove();
}

const _vNote5 = vNote;
vNote = function (b, arg) { _vNote5(b, arg); if (S.notes.has(arg.p)) $('#aactions').prepend(ib('obsidian', 'Open in Obsidian', () => openInObsidian(arg.p))); };
const _vFolder5 = vFolder;
vFolder = function (b, dir) { _vFolder5(b, dir); $('#aactions').prepend(ib('obsidian', 'Open vault in Obsidian', () => openInObsidian(''))); };
const _openNote5 = openNote;
openNote = function (p, o = {}) { if (S.settings.obsidianOpen && !o.edit && !o.fresh && S.notes.has(p)) return openInObsidian(p); return _openNote5(p, o); };

const _vSettings5 = vSettings;
vSettings = function (b) {
  _vSettings5(b); const s = S.settings;
  const name = el('input', { value: s.obsidianVault || '', placeholder: obsVault(), spellcheck: 'false' });
  name.onchange = async () => { s.obsidianVault = name.value.trim(); await S.store.saveSettings(); toast('Saved'); };
  const c = el('input', { type: 'checkbox' }); c.checked = !!s.obsidianOpen;
  c.onchange = async () => { s.obsidianOpen = c.checked; await S.store.saveSettings(); toast(c.checked ? 'Notes open in Obsidian' : 'Notes open here'); };
  b.firstChild.append(el('div', { class: 'sec', text: 'Obsidian' }),
    el('label', { class: 'field' }, el('span', { text: 'Obsidian vault name' }), name, el('small', { text: 'The name Obsidian shows for this vault folder. Left empty, Toxin uses the folder’s name.' })),
    el('label', { class: 'field', style: 'flex-direction:row;align-items:center' }, c, el('span', { text: 'Tapping a note opens it in Obsidian (new notes and the edit button stay here)' })));
};

/* Maps: private in-app map view on the phone */
const _openOut5 = openOut;
openOut = function (url) {
  if (/^(https:\/\/(www\.)?google\.[a-z.]+\/maps|https:\/\/maps\.google\.|geo:)/.test(url) && window.ToxinAndroid?.openMap && ToxinAndroid.openMap(url)) return;
  return _openOut5(url);
};
