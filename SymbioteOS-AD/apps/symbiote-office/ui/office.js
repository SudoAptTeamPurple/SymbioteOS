import { docs, inside as docsInside } from "./docs.js";
import { inside as sheetsInside, sheets } from "./sheets.js";
import { inside as pdfInside, pdf } from "./pdf.js";
import { start } from "./common.js";

start([docs, sheets, pdf]);
if (new URLSearchParams(location.search).has("test")) window.officeTest = { docs: docsInside, sheets: sheetsInside, pdf: pdfInside };
