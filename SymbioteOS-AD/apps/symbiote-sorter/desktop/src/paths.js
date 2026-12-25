import { homedir } from "node:os";
import { join } from "node:path";
/** Rules, records and the bin. In the data folder, because they are the person's, not a cache. */
export const dataFolder = () => join(process.env.XDG_DATA_HOME?.startsWith("/") ? process.env.XDG_DATA_HOME : join(homedir(), ".local", "share"), "symbiote-sorter");
