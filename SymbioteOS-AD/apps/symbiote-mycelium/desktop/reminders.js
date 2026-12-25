/** Shows a reminder when its time comes, while the app is open. `show(items)` gets what is due. */
export function createReminders(show, clock = { now: Date.now, set: setTimeout, clear: clearTimeout }) {
  const LONGEST = 60 * 60 * 1000; // look again at least hourly: the computer may have slept
  const told = new Set();
  const key = (r) => `${r.v}\n${r.path}\n${r.title}\n${r.at}`;
  let list = [], timer = null, first = true;
  function look() {
    clock.clear(timer);
    const now = clock.now();
    const due = list.filter((r) => r.at <= now && !told.has(key(r)));
    for (const r of due) told.add(key(r));
    if (due.length) show(due, first);
    first = false;
    const next = Math.min(...list.filter((r) => r.at > now).map((r) => r.at - now), LONGEST);
    timer = list.length ? clock.set(look, next) : null;
  }
  return {
    set(items) {
      list = items.filter((r) => typeof r?.at === "number" && typeof r.path === "string" && typeof r.title === "string").slice(0, 5000);
      look();
    },
    look,
  };
}
