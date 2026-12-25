// Gives the page the same calls as the desktop, answered by MainActivity.java.
"use strict";
(() => {
  const waiting = new Map();
  let next = 1;
  let listener = () => {};
  window.sorterShell = {
    call: (name, ...args) => new Promise((ok, no) => { waiting.set(next, { ok, no }); window.SorterPhone.call(next++, name, JSON.stringify(args)); }),
    on: (f) => { listener = f; },
  };
  window.sorterReply = (id, { value, error }) => { const w = waiting.get(id); waiting.delete(id); if (error) w?.no(new Error(error)); else w?.ok(value); };
  window.sorterEvent = (event) => listener(event);
})();
