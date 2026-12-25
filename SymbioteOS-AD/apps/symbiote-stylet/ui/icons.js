// Line icons on a 24 grid, drawn for this app. One stroke weight, as the brand kit asks.
const ICONS = {
  fresh: "M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2zM19 17v4M17 19h4",
  history: "M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4.5l3 2",
  later: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0zM12 7.5V12l3 2",
  list: "M4 6h16M4 12h10M4 18h7M17 12v7M13.5 15.5h7",
  people: "M12.5 8a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0zM2.5 20c.4-4 3-6 6.5-6s6.100 2 6.500 6M16 5a3.500 3.500 0 0 1 0 6.500M18 14.500c2 .8 3.200 2.600 3.500 5.500",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M17 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM11 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
  back: "M14.500 5l-7 7 7 7", close: "M6 6l12 12M18 6L6 18", more: "M12 5.500v.1M12 12v.1M12 18.500v.1", check: "M5 12.500l4.500 4.500L19 7.500", add: "M12 5v14M5 12h14",
  link: "M9 15l6-6M10.500 7l2-2a4 4 0 0 1 6 6l-2 2M13.500 17l-2 2a4 4 0 0 1-6-6l2-2", out: "M13 4h7v7M20 4l-9 9M17 14v6H4V7h6", bin: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5", refresh: "M20 12a8 8 0 1 1-2.500-5.800L20 8.500M20 4v4.500h-4.500", play: "M7 4.500v15l12-7.500z",
};
export function icon(name, size = 20) {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: size, height: size, fill: "none", stroke: "currentColor", "stroke-width": 1.75, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) svg.setAttribute(k, v);
  const path = document.createElementNS(NS, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}
