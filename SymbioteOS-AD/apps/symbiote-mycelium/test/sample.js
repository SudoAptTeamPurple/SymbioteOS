// Made-up notes for the tests and the screenshots. Dates follow the clock, so the brief always has something in it.
import * as fs from "node:fs";
import { dirname, join } from "node:path";
import { dayOf } from "../ui/src/text.js";
import { shiftDay } from "../ui/src/plan.js";

export function sample(home, clock = new Date()) {
  const now = dayOf(clock), day = (n) => shiftDay(now, n), monday = shiftDay(now, -((clock.getDay() + 6) % 7));
  const note = (text, props = "") => `---\ntype: note\ncreated: ${now}\ntags: [${props || "ideas"}]\n---\n\n${text}\n`;
  const vaults = {
    os: ["SymbioteOS", {
      "1.Home/Home.md": note("# Home\n\nStart here: [[Garden Plan]] and [[Reading List]].", "home"),
      "1.Home/Calendar.md": `---\ntype: tracker\ncreated: ${now}\ntags: [calendar]\n---\n\n# Calendar\n\n- ${now} 09:30-10:00 Weekly review 🔁 weekly 🔔 10\n- ${now} 14:00-15:30 Repot the tomatoes\n- ${now} 14:30-15:00 Call about the shelf\n- ${day(1)} Library day\n- ${day(2)} 11:00-12:00 Bike check 🔔 30\n- ${monday} 18:00-19:00 Choir practice 🔁 weekly\n`,
      "0.Inbox/To Do.md": `---\ntype: tracker\ncreated: ${now}\ntags: [todo]\n---\n\n# To Do\n\n- [ ] Order seed trays 📅 ${now}\n- [ ] Water the balcony 📅 ${now} 18:00\n- [ ] Return library books 📅 ${day(1)}\n- [ ] Sharpen the pruning shears\n- [ ] Fix the squeaky door 📅 ${day(-2)}\n- [x] Buy potting soil\n`,
      "2.Projects/Garden Plan.md": note(`# Garden Plan\n\nThe balcony gets **six hours of sun**, so tomatoes go on the south side. See [[Reading List]] for the book on soil. #garden\n\n## Beds\n\n- [x] Measure the boxes\n- [ ] Draw the layout\n- [ ] Pick seeds with [[Seed Swap]]\n\n> [!tip] Water early\n> Morning water dries off the leaves before the sun is strong.\n\n| Bed | Plant | Sow |\n| --- | --- | --- |\n| 1 | Tomato | March |\n| 2 | Basil | April |\n\nKeep ==one box free== for salad.`, "garden, plan"),
      "2.Projects/Shelf Build.md": note("# Shelf Build\n\nPine, three boards, two brackets each. Measure twice.\n\nGarden Plan needs one shelf for pots.", "home"),
      "3.Library/Reading List.md": note("# Reading List\n\n1. A book on soil\n2. A book on bread\n3. Field guide to birds\n\nBack to [[Garden Plan]].", "books").replace("tags: [books]", "tags: [books]\npinned: true"),
      "3.Library/Seed Swap.md": note("# Seed Swap\n\nBring labelled bags. Ask for purple basil.", "garden").replace("tags: [garden]", `tags: [garden]\nremind: ${day(1)}T09:00\nrepeat: weekly`),
      "3.Library/Bread Notes.md": note("# Bread Notes\n\n70% water, long rest, hot oven.\n\n```\nflour 500 g\nwater 350 g\n```", "kitchen"),
      "6.Templates/Meeting.md": "# {{title}}\n\n{{date}} {{time}}\n\n## Notes\n\n",
    }],
    colony: ["Symbiote Colony", {
      "Moss Atlas.md": note("# Moss Atlas\n\nPhotos and places. Start with [[River Walk]].", "moss"),
      "River Walk.md": note("# River Walk\n\nThree stops, one bridge.\n\n- [ ] Print the map", "moss").replace("tags: [moss]", `tags: [moss]\nremind: ${day(-1)}T17:00`),
      "Calendar.md": `# Calendar\n\n- ${now} 16:00-17:00 Moss walk\n`,
      "To Do.md": `# To Do\n\n- [ ] Label the new samples 📅 ${now}\n- [ ] Clean the magnifier\n`,
    }],
    work: ["Work-Personal", {
      "Invoice Notes.md": note("# Invoice Notes\n\nNumbering starts at 100.", "office"),
      "Calendar.md": `# Calendar\n\n- ${now} 10:00-10:30 Plan the week\n`,
      "To Do.md": `# To Do\n\n- [ ] Tidy the desk 📅 ${now}\n`,
    }],
  };
  const paths = {};
  for (const [v, [folder, files]] of Object.entries(vaults)) {
    paths[v] = join(home, folder);
    let age = 0;
    for (const [path, text] of Object.entries(files)) {
      const file = join(paths[v], path), t = clock / 1000 - 3600 * ++age;
      fs.mkdirSync(dirname(file), { recursive: true });
      fs.writeFileSync(file, text);
      fs.utimesSync(file, t, t);
    }
  }
  return paths;
}
