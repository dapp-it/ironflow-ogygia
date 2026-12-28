// The walls a step can stand behind, the strongest first: the most secure comes first, then the most flexible. A step that names none stands behind the strongest. A lighter one is an exception its entry declares, with its reason:
//   wall: {room: closed, lighterBecause: "..."}
// A wall that cannot be had here is never replaced by a lighter one: the step does not run and says so.
// What each is meant to hold, and the test that shows it: docs/walls.md of the repository ogygia, section 3.
import { accessSync, constants, statSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { RUNTIME, runtimeFault } from "./gvisor.mjs";

/** Where the box looks for the programs it starts itself (bwrap, prlimit, sh, python3, flock): the system's own folders, never
 *  the PATH of a step or of the caller, which may begin with a folder a step can write. OGYGIA_PROGRAMS, absolute folders with a colon between
 *  them, names others where the system keeps them elsewhere; anything else in it is a fault that refuses every step. */
export function programFolders(value) {
  if (value === undefined) return { folders: ["/usr/bin", "/bin", "/usr/sbin", "/sbin"] };
  const folders = value.split(delimiter);
  return folders.every(isAbsolute) ? { folders } : { folders: [], fault: `OGYGIA_PROGRAMS is ${JSON.stringify(value)}: absolute folders with a colon between them, or unset for the system's own` };
}
export const FOLDERS = programFolders(process.env.OGYGIA_PROGRAMS);
/** The environment of the programs the box starts itself: ours, nothing of the step's and nothing of the caller's. */
export const OURS = { PATH: FOLDERS.folders.join(delimiter) };
const runs = (file) => { try { accessSync(file, constants.X_OK); return statSync(file).isFile(); } catch { return false; } };
/** One of those programs by its absolute path, or null when none of the folders has it. */
export const program = (name, folders = FOLDERS.folders) => folders.map((folder) => join(folder, name)).find(runs) ?? null;

// gvisor: a kernel of its own, gVisor's (gvisor.mjs), inside our closed box. closed: our box, only the runtime, its reads and its outputs. open: the whole computer read-only,
// with its network, its programs and its Docker socket.
export const ROOMS = ["gvisor", "closed", "open"], STRONGEST = ROOMS[0];
export const roomOf = (entry) => entry?.wall === undefined ? STRONGEST : entry.wall?.room;

// the programs each wall is made of; gvisor is made of its declared runtime, too
const MADE_OF = { gvisor: ["bwrap", "prlimit"], closed: ["bwrap", "prlimit"], open: ["bwrap"] };

/** What is wrong with the wall an entry declares, or asks for by declaring none. */
export function wallFaults(entry) {
  const { wall } = entry ?? {}, room = roomOf(entry), because = wall?.lighterBecause, confined = entry?.reads !== undefined;
  if (wall !== undefined && (wall === null || typeof wall !== "object" || Array.isArray(wall))) return ["wall must be {room, lighterBecause}"];
  const other = Object.keys(wall ?? {}).find((key) => !["room", "lighterBecause"].includes(key));
  if (other !== undefined) return [`wall knows no ${other}`];
  if (!ROOMS.includes(room)) return [`wall: room must be one of ${ROOMS.join(", ")}, the strongest first`];
  const faults = [];
  if (room !== STRONGEST && !(typeof because === "string" && because.trim())) faults.push(`its wall ${room} is lighter than ${STRONGEST} and lighterBecause is missing, so nobody can challenge it`);
  if (room === STRONGEST && because !== undefined) faults.push(`lighterBecause stands beside the strongest wall ${STRONGEST}: one of the two is wrong`);
  if (room === "open" && confined) faults.push("it declares its reads and asks for the open room, where it would reach everything else too");
  if (room !== "open" && !confined) faults.push(`it declares no reads, so the wall ${room} cannot stand around it`);
  return faults;
}

/** Why the wall of this entry cannot be had on this computer, or null. runtime: gVisor's (gvisor.mjs), asked for the room gvisor only. */
export function wallMissing(entry, path = OURS.PATH, runtime = RUNTIME) {
  if (FOLDERS.fault) return FOLDERS.fault;
  const room = roomOf(entry), gone = MADE_OF[room].find((part) => !program(part, path.split(delimiter)));
  const why = gone === undefined ? room === "gvisor" ? runtimeFault(runtime) : null : `${gone} is missing on this computer`;
  return why === null ? null : `its wall ${room} is not here: ${why}`;
}
