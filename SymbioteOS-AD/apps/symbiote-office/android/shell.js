// Gives the page the same calls as the desktop, answered by MainActivity.java.
"use strict";
(() => {
  const waiting = new Map(), early = [];
  let next = 1, listener = null;
  const pack = (v) => { if (!(v instanceof Uint8Array)) return v; let s = ""; for (let i = 0; i < v.length; i += 32768) s += String.fromCharCode.apply(null, v.subarray(i, i + 32768)); return { base64: btoa(s) }; };
  // Files come in through an address that only this app answers, once.
  const unpack = async (v) => { if (v && typeof v === "object" && v.bytesAt) { const r = await fetch(v.bytesAt); if (!r.ok) throw new Error("The file could not be read."); v.bytes = new Uint8Array(await r.arrayBuffer()); delete v.bytesAt; } return v; };
  window.officeShell = {
    call: (name, ...args) => new Promise((ok, no) => { waiting.set(next, { ok, no }); window.OfficePhone.call(next++, name, JSON.stringify(args.map(pack))); }),
    on: (f) => { listener = f; early.splice(0).forEach(f); },
  };
  window.officeReply = (id, { value, error }) => { const w = waiting.get(id); waiting.delete(id); if (error) w?.no(new Error(error)); else unpack(value).then(w?.ok, w?.no); };
  window.officeEvent = (event) => { if (listener) listener(event); else early.push(event); };
})();
