// Line icons on a 24 grid, drawn for the Symbiote apps. One stroke weight, as the brand kit asks.
"use strict";
const ICONS = {
  mail: "M3 6h18v12H3zM3 7l9 6.5L21 7", calendar: "M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8",
  inbox: "M4 5h16v14H4zM4 13h4.5l1.5 2.5h4l1.5-2.5H20", sent: "M4 12l16-7-6.5 15-2.5-6.5zM11 13.5L20 5", drafts: "M5 19l1-4L16.5 4.5l3 3L9 18zM14.5 6.5l3 3",
  trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5", junk: "M8 3.5h8l4.5 4.5v8L16 20.5H8L3.5 16V8zM12 8v5M12 16v.1", archive: "M4 4h16v5H4zM5.5 9v11h13V9M10 13h4",
  all: "M4 7l8-4 8 4-8 4zM4 12l8 4 8-4M4 16.5l8 4 8-4", flagged: "M12 4l2.4 5 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.7l5.6-.7z", folder: "M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  menu: "M4 7h16M4 12h16M4 17h16", back: "M14.5 5l-7 7 7 7", next: "M9.5 5l7 7-7 7", close: "M6 6l12 12M18 6L6 18", add: "M12 5v14M5 12h14", more: "M12 5v.1M12 12v.1M12 19v.1", search: "M16 10.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0zM14.5 14.5L20 20",
  reply: "M9 6l-5 5 5 5M4 11h9a7 7 0 0 1 7 7", clip: "M8 12.5l5.5-5.5a3 3 0 0 1 4.2 4.2L10 19a5 5 0 0 1-7-7l7.5-7.5", settings: "M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4", refresh: "M20 12a8 8 0 1 1-2.5-5.8L20 8.5M20 4v4.5h-4.5", unread: "M3 6h12M21 11v7H3V6l9 7.5 3-2.5M21 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
};
function icon(name, size = 22) {
  const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.75, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  path.setAttribute("d", ICONS[name] || ICONS.folder);
  svg.append(path);
  return svg;
}
