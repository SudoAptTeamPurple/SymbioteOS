// Gives the page the same calls as the desktop, answered by MainActivity.java.
"use strict";
(() => {
  const waiting = new Map();
  let next = 1;
  let listener = () => {};
  const call = (name, ...args) => new Promise((ok, no) => { waiting.set(next, { ok, no }); window.FilesPhone.call(next++, name, JSON.stringify(args)); });
  window.filesShell = {
    call,
    on: (f) => { listener = f; },
    canPicture: /\.(jpe?g|png|gif|webp|avif|bmp|heic|heif|dng)$/i,
    canThumb: /\.(jpe?g|png|gif|webp|avif|bmp|heic|heif|dng|mp4|mkv|mov|webm|3gp|m4v)$/i,
    picture: async (path, small) => `data:image/jpeg;base64,${await call("picture", path, small)}`,
  };
  window.filesReply = (id, { value, error }) => { const w = waiting.get(id); waiting.delete(id); if (error) w?.no(new Error(error)); else w?.ok(value); };
  window.filesEvent = (event) => listener(event);
})();
