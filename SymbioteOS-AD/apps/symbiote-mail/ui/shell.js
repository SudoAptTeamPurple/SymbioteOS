// The page's only way out: calls answered by MainActivity.java.
"use strict";
(() => {
  const waiting = new Map();
  let next = 1;
  window.mailReply = (id, { value, error }) => { const w = waiting.get(id); waiting.delete(id); if (error) w?.no(new Error(error)); else w?.ok(value); };
  window.phone = (name, ...args) => new Promise((ok, no) => { waiting.set(next, { ok, no }); window.MailPhone.call(next++, name, JSON.stringify(args)); });
})();
