// Line icons on a 24 grid, drawn for this app. One stroke weight, as the brand kit asks.
"use strict";
const ICONS = {
  folder: "M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  pictures: "M4 5h16v14H4zM4 16l4.5-5 4 4 2.5-2.5 5 5M15.5 9.2v.1",
  video: "M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5",
  audio: "M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  documents: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  archives: "M4 4h16v5H4zM5.5 9v11h13V9M10 13h4",
  installers: "M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9",
  home: "M4 11l8-7 8 7v9h-5v-6H9v6H4z",
  desktop: "M3 5h18v11H3zM9 20h6M12 16v4",
  downloads: "M12 4v11M7.5 11L12 15.5 16.5 11M4 20h16",
  music: "M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM19 16a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z",
  videos: "M3 6h12v12H3zM15 10.5l6-3.5v10l-6-3.5",
  camera: "M4 8h4l1.5-3h5L16 8h4v11H4zM15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0z",
  drive: "M5 5h14l2 9v5H3v-5zM3 14h18M17 16.8v.1",
  bin: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5",
  history: "M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4.5l3 2",
  star: "M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7l5.6-.7z",
  vault: "M4 4h16v16H4zM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM12 5.5v3M12 15.5v3",
  back: "M14.5 5l-7 7 7 7", next: "M9.5 5l7 7-7 7", up: "M12 20V5M5.5 11.5L12 5l6.5 6.5",
  add: "M12 5v14M5 12h14", more: "M5 12h1M11.5 12h1M18 12h1", view: "M4 6h16M4 12h10M4 18h6",
  menu: "M4 7h16M4 12h16M4 17h16", close: "M6 6l12 12M18 6L6 18", check: "M5 12.5l4.5 4.5L19 7.5",
  link: "M9 15l6-6M10.5 7l2-2a4 4 0 0 1 6 6l-2 2M13.5 17l-2 2a4 4 0 0 1-6-6l2-2",
};
function icon(name, size = 22) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.75, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", ICONS[name] || ICONS.file);
  svg.append(path);
  return svg;
}
