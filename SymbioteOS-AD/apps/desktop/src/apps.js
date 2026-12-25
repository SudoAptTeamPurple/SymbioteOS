// The apps in this package. Each one has its own profile folder, so their data stays apart.
// Mail and Calendar are two entries for one app: the calendar can fill an email.
export const APPS = {
  code: { id: "symbiote-code", title: "Symbiote Genome", web: "code", policy: "code" },
  notes: { id: "symbiote-notes", title: "Symbiote Hypha", web: "notes", policy: "notes" },
  mail: { id: "symbiote-mail", title: "Symbiote Synapse", web: "mail", policy: "mail", view: "mail" },
  calendar: { id: "symbiote-mail", title: "Symbiote Circadian", web: "mail", policy: "mail", view: "calendar" },
};

/** Read --app=<name> and the optional path after it from a command line. */
export function parseArgs(argv) {
  const at = argv.findIndex((a) => a.startsWith("--app="));
  const name = at < 0 ? "" : argv[at].slice(6);
  const path = at < 0 ? "" : argv.slice(at + 1).find((a) => a.startsWith("/")) || "";
  return { name: Object.hasOwn(APPS, name) ? name : "notes", path };
}
