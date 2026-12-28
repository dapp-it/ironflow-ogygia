// The box's one maker of temp folders: a folder made here is removed when its process ends, a folder that a step or a test shut opened
// first (room.mjs's emptied), so a full test run leaves the temp folder as it found it. No other file of the box makes one itself.
import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptied } from "./room.mjs";

const made = new Set();
let armed = false;

/** The system's temp folder where it really lies: a closed step sees a folder only at the path the box binds it at, its real
 *  one, so a TMPDIR through a link is resolved here, once, and nothing made under it names the link. */
export const temp = () => realpathSync(tmpdir());

/** A new folder, prefix and six characters, under `under` (the system's temp folder unless another), removed when the process ends. Its
 *  path is its real one, under a link too. */
export function scratch(prefix, under = tmpdir()) {
  const dir = mkdtempSync(path.join(realpathSync(under), prefix));
  made.add(dir);
  if (!armed) { armed = true; process.once("exit", sweep); }
  return dir;
}

/** Removes a folder scratch made, now, what was shut in it opened first, and forgets it, so that a process that runs for days (one
 *  that runs step after step, a folder for each) does not keep every name it ever made. Throws when the folder cannot go. */
export function drop(dir) {
  made.delete(dir);
  if (existsSync(dir)) emptied(dir);   // opens what was shut, and leaves no path too long to be removed
  rmSync(dir, { recursive: true, force: true });
}

/** Removes every folder scratch made that is still there. One that cannot go is named on stderr, never passed over in silence. */
export function sweep() {
  for (const dir of made) {
    try { drop(dir); } catch (error) { console.error(`scratch: the folder ${dir} stays: ${error.code ?? error.message}`); }
  }
}
