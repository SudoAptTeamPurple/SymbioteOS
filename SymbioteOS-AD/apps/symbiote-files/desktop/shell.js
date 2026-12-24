// Gives the shared page its calls and its thumbnails on the desktop.
"use strict";
window.filesShell = {
  call: window.desktopFiles.call,
  on: window.desktopFiles.on,
  canPicture: /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i,
  /** Resolves to an address for <img>. Small ones are shrunk first, so a folder of photos stays light. */
  async picture(path, small) {
    const url = `symfiles://picture${path.split("/").map(encodeURIComponent).join("/")}`;
    if (!small || /\.svg$/i.test(path)) return url;
    const answer = await fetch(url);
    if (!answer.ok) throw new Error("No picture");
    const bitmap = await createImageBitmap(await answer.blob());
    const scale = Math.min(1, 320 / Math.max(bitmap.width, bitmap.height));
    const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return URL.createObjectURL(await canvas.convertToBlob({ type: "image/webp", quality: 0.8 }));
  },
};
