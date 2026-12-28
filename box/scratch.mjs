// The box's one maker of temp folders: a folder made here is removed when its process ends, a folder that a step or a test shut opened
// first (room.mjs's emptied), so a full test run leaves the temp folder as it found it. No other file of the box makes one itself.
// "When its process ends" is: at node's "exit", and when Ctrl-C (SIGINT), SIGTERM or a closed terminal (SIGHUP) ends it. node does no
// "exit" work for a signal, so the box listens for these three, does its last work (atEnd, then the folders) and ends the process by the
// same signal, as it would have ended without the box. A program that listens for one of them itself keeps it: the box does nothing
// then, and its last work is done when that program ends. A process killed outright (SIGKILL) does none of this.
import { mkdtempSync, realpathSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { emptied } from "./room.mjs";

const made = new Set(), last = new Set(), ENDING = ["SIGINT", "SIGTERM", "SIGHUP"];
let armed = false;

/** The process's last work: what atEnd named, then every folder scratch made. Once more is no harm. */
function leave() {
  for (const work of [...last]) { last.delete(work); try { work(); } catch (error) { console.error(`the box's last work failed: ${error.code ?? error.message}`); } }
  sweep();
}
function arm() {
  if (armed) return;
  armed = true; process.once("exit", leave);
  for (const signal of ENDING) {
    const heard = () => {
      if (process.listenerCount(signal) > 1) return;   // the program has its own way with this signal
      leave(); process.removeListener(signal, heard); process.kill(process.pid, signal);
    };
    process.on(signal, heard);
  }
}
/** Names work to do when the process ends, before its folders go: it must not wait for the loop, which turns no more. Named twice, done once. */
export function atEnd(work) { last.add(work); arm(); }

/** The system's temp folder where it really lies: a closed step sees a folder only at the path the box binds it at, its real
 *  one, so a TMPDIR through a link is resolved here, once, and nothing made under it names the link. */
export const temp = () => realpathSync(tmpdir());

/** A new folder, prefix and six characters, under `under` (the system's temp folder unless another), removed when the process ends. Its
 *  path is its real one, under a link too. */
export function scratch(prefix, under = tmpdir()) {
  const dir = mkdtempSync(path.join(realpathSync(under), prefix));
  made.add(dir); arm();
  return dir;
}

/** Removes a folder scratch made, now, what was shut in it opened first, and forgets it, so that a process that runs for days (one
 *  that runs step after step, a folder for each) does not keep every name it ever made. Throws when the folder cannot go. */
export function drop(dir) {
  made.delete(dir);
  // emptied() opens what was shut, leaves no path too long to be removed and follows no link; so the folder itself goes with one call,
  // and nothing here walks a tree by its paths. A link or a file somebody put in the folder's place is removed itself.
  // emptied() ends also when somebody keeps writing into the folder: then the folder stays, and that is thrown
  try { if (!emptied(dir)) throw Object.assign(new Error(`${dir} is still not empty: something keeps writing into it`), { code: "ENOTEMPTY" }); rmdirSync(dir); } catch (error) {
    if (error.code === "ENOTDIR") unlinkSync(dir); else if (error.code !== "ENOENT") throw error;
  }
}

/** Removes every folder scratch made that is still there. One that cannot go is named on stderr, never passed over in silence. */
export function sweep() {
  for (const dir of made) {
    try { drop(dir); } catch (error) { console.error(`scratch: the folder ${dir} stays: ${error.code ?? error.message}`); }
  }
}
