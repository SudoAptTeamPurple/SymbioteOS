// Gives the page the same calls as the desktop, answered by MainActivity.java.
"use strict";
(() => {
  const waiting = new Map();
  let next = 1, listener = () => {};
  window.notesShell = {
    call: (name, ...args) => new Promise((ok, no) => { waiting.set(next, { ok, no }); window.NotesPhone.call(next++, name, JSON.stringify(args)); }),
    on: (f) => { listener = f; },
  };
  window.notesReply = (id, { value, error }) => { const w = waiting.get(id); waiting.delete(id); if (error) w?.no(new Error(error)); else w?.ok(value); };
  window.notesEvent = (event) => listener(event);
})();
